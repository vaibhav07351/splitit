package ledger

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
)

// errorCodes names each rule error the way fixtures/ledger-cases.json does.
var errorCodes = map[string]error{
	"amount_range":  ErrAmountRange,
	"no_members":    ErrNoMembers,
	"duplicate":     ErrDuplicate,
	"bad_weight":    ErrBadWeight,
	"percent_total": ErrPercentTotal,
	"exact_total":   ErrExactTotal,
}

type fixtures struct {
	Splits []struct {
		Name   string    `json:"name"`
		Total  int64     `json:"total"`
		Method Method    `json:"method"`
		Payer  string    `json:"payer"`
		Parts  []Portion `json:"parts"`
		Expect []int64   `json:"expect"`
		Error  string    `json:"error"`
	} `json:"splits"`
	Groups []struct {
		Name           string           `json:"name"`
		Members        []string         `json:"members"`
		Expenses       []Expense        `json:"expenses"`
		Settlements    []Settlement     `json:"settlements"`
		ExpectBalances map[string]int64 `json:"expectBalances"`
		ExpectPlan     []Transfer       `json:"expectPlan"`
	} `json:"groups"`
	Covers []struct {
		Name    string   `json:"name"`
		Members []string `json:"members"`
		Covers  []Cover  `json:"covers"`
		Bills   []struct {
			ID       string   `json:"id"`
			Category string   `json:"category"`
			Total    int64    `json:"total"`
			Payer    string   `json:"payer"`
			Between  []string `json:"between"`
		} `json:"bills"`
		ExpectTransfers []Transfer       `json:"expectTransfers"`
		ExpectBalances  map[string]int64 `json:"expectBalances"`
		ExpectPlan      []Transfer       `json:"expectPlan"`
	} `json:"covers"`
}

func loadFixtures(t *testing.T) fixtures {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "fixtures", "ledger-cases.json"))
	if err != nil {
		t.Fatalf("read fixtures: %v", err)
	}
	var f fixtures
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatalf("parse fixtures: %v", err)
	}
	if len(f.Splits) == 0 || len(f.Groups) == 0 || len(f.Covers) == 0 {
		t.Fatal("fixtures are empty")
	}
	return f
}

func TestSplitSharedCases(t *testing.T) {
	for _, c := range loadFixtures(t).Splits {
		t.Run(c.Name, func(t *testing.T) {
			got, err := Split(c.Total, c.Method, c.Parts, c.Payer)
			if c.Error != "" {
				want, known := errorCodes[c.Error]
				if !known {
					t.Fatalf("fixture names unknown error %q", c.Error)
				}
				if !errors.Is(err, want) {
					t.Fatalf("err = %v, want %v", err, want)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			amounts := make([]int64, len(got))
			for i, p := range got {
				amounts[i] = p.Amount
			}
			if !reflect.DeepEqual(amounts, c.Expect) {
				t.Fatalf("amounts = %v, want %v", amounts, c.Expect)
			}
		})
	}
}

func TestBalancesAndPlanSharedCases(t *testing.T) {
	for _, c := range loadFixtures(t).Groups {
		t.Run(c.Name, func(t *testing.T) {
			balances := Balances(c.Members, c.Expenses, c.Settlements)
			if !reflect.DeepEqual(balances, c.ExpectBalances) {
				t.Fatalf("balances = %v, want %v", balances, c.ExpectBalances)
			}
			plan := SettlePlan(balances)
			if len(plan) == 0 && len(c.ExpectPlan) == 0 {
				return
			}
			if !reflect.DeepEqual(plan, c.ExpectPlan) {
				t.Fatalf("plan = %v, want %v", plan, c.ExpectPlan)
			}
		})
	}
}

func TestCoversSharedCases(t *testing.T) {
	for _, c := range loadFixtures(t).Covers {
		t.Run(c.Name, func(t *testing.T) {
			var bills []CoverBill
			var expenses []Expense
			for _, b := range c.Bills {
				parts := make([]Portion, len(b.Between))
				for i, m := range b.Between {
					parts[i] = Portion{Member: m}
				}
				shares, err := Split(b.Total, MethodEqual, parts, b.Payer)
				if err != nil {
					t.Fatalf("%s: %v", b.ID, err)
				}
				bills = append(bills, CoverBill{ID: b.ID, Category: b.Category, Shares: shares})
				expenses = append(expenses, Expense{
					Payers: []Portion{{Member: b.Payer, Amount: b.Total}}, Shares: shares})
			}
			moved := CoverTransfers(c.Covers, bills)
			if !slices.Equal(moved, c.ExpectTransfers) {
				t.Fatalf("transfers = %v, want %v", moved, c.ExpectTransfers)
			}
			settlements := make([]Settlement, len(moved))
			for i, m := range moved {
				settlements[i] = Settlement(m)
			}
			balances := Balances(c.Members, expenses, settlements)
			if !reflect.DeepEqual(balances, c.ExpectBalances) {
				t.Fatalf("balances = %v, want %v", balances, c.ExpectBalances)
			}
			if plan := SettlePlan(balances); !slices.Equal(plan, c.ExpectPlan) {
				t.Fatalf("plan = %v, want %v", plan, c.ExpectPlan)
			}
		})
	}
}

// Invariants on random inputs: splits always add up exactly, balances always sum to zero,
// and the settle plan always clears every balance in at most members-1 transfers.
func TestInvariantsHoldOnRandomGroups(t *testing.T) {
	rng := rand.New(rand.NewPCG(7, 11))
	members := []string{"a", "b", "c", "d", "e", "f"}
	methods := []Method{MethodEqual, MethodShares, MethodPercent}
	for round := 0; round < 500; round++ {
		var expenses []Expense
		for i := 0; i < 1+rng.IntN(15); i++ {
			total := 1 + rng.Int64N(MaxAmountPaise)
			payer := members[rng.IntN(len(members))]
			in := pickMembers(rng, members)
			method := methods[rng.IntN(len(methods))]
			parts := make([]Portion, len(in))
			for k, m := range in {
				parts[k] = Portion{Member: m, Weight: 1 + rng.Int64N(5)}
			}
			if method == MethodPercent {
				parts = percentParts(rng, in)
			}
			shares, err := Split(total, method, parts, payer)
			if err != nil {
				t.Fatalf("round %d: split: %v", round, err)
			}
			var sum int64
			for _, s := range shares {
				sum += s.Amount
			}
			if sum != total {
				t.Fatalf("round %d: shares sum %d, total %d", round, sum, total)
			}
			expenses = append(expenses, Expense{
				Payers: []Portion{{Member: payer, Amount: total}},
				Shares: shares,
			})
		}
		balances := Balances(members, expenses, nil)
		var net int64
		for _, b := range balances {
			net += b
		}
		if net != 0 {
			t.Fatalf("round %d: balances sum to %d", round, net)
		}
		plan := SettlePlan(balances)
		if len(plan) > len(members)-1 {
			t.Fatalf("round %d: %d transfers for %d members", round, len(plan), len(members))
		}
		var settlements []Settlement
		for _, tr := range plan {
			if tr.Amount <= 0 {
				t.Fatalf("round %d: non-positive transfer %v", round, tr)
			}
			settlements = append(settlements, Settlement(tr))
		}
		for m, b := range Balances(members, expenses, settlements) {
			if b != 0 {
				t.Fatalf("round %d: %s still at %d after the plan", round, m, b)
			}
		}
	}
}

func pickMembers(rng *rand.Rand, members []string) []string {
	var in []string
	for _, m := range members {
		if rng.IntN(2) == 0 {
			in = append(in, m)
		}
	}
	if len(in) == 0 {
		in = append(in, members[rng.IntN(len(members))])
	}
	return in
}

// percentParts gives each member a random positive share of 100% (basis points).
func percentParts(rng *rand.Rand, in []string) []Portion {
	parts := make([]Portion, len(in))
	left := PercentBasis
	for i, m := range in {
		w := left
		if i < len(in)-1 {
			w = 1 + rng.Int64N(left-int64(len(in)-1-i))
		}
		parts[i] = Portion{Member: m, Weight: w}
		left -= w
	}
	return parts
}

func TestCheckPayers(t *testing.T) {
	cases := []struct {
		name   string
		total  int64
		payers []Portion
		want   error
	}{
		{"one payer, exact", 130000, []Portion{{Member: "a", Amount: 130000}}, nil},
		{"two payers adding up", 1000, []Portion{{Member: "a", Amount: 600}, {Member: "b", Amount: 400}}, nil},
		{"short", 1000, []Portion{{Member: "a", Amount: 900}}, ErrPayersTotal},
		{"nobody", 1000, nil, ErrNoMembers},
		{"twice", 1000, []Portion{{Member: "a", Amount: 500}, {Member: "a", Amount: 500}}, ErrDuplicate},
		{"zero payer", 1000, []Portion{{Member: "a", Amount: 1000}, {Member: "b", Amount: 0}}, ErrAmountRange},
	}
	for _, c := range cases {
		if err := CheckPayers(c.total, c.payers); !errors.Is(err, c.want) {
			t.Errorf("%s: err = %v, want %v", c.name, err, c.want)
		}
	}
}

func TestCheckSettlement(t *testing.T) {
	group := map[string]bool{"a": true, "b": true}
	cases := []struct {
		name string
		s    Settlement
		want error
	}{
		{"fine", Settlement{From: "a", To: "b", Amount: 126233}, nil},
		{"to self", Settlement{From: "a", To: "a", Amount: 1}, ErrSettleSelf},
		{"outsider", Settlement{From: "a", To: "x", Amount: 1}, ErrSettleNotFound},
		{"zero", Settlement{From: "a", To: "b", Amount: 0}, ErrAmountRange},
	}
	for _, c := range cases {
		if err := CheckSettlement(c.s, group); !errors.Is(err, c.want) {
			t.Errorf("%s: err = %v, want %v", c.name, err, c.want)
		}
	}
}

func TestSplitRejectsBadWeightsAndMethod(t *testing.T) {
	if _, err := Split(1000, MethodShares, []Portion{{Member: "a", Weight: 0}}, "a"); !errors.Is(err, ErrBadWeight) {
		t.Errorf("zero share weight: %v", err)
	}
	if _, err := Split(1000, Method("thirds"), []Portion{{Member: "a"}}, "a"); !errors.Is(err, ErrUnknownMethod) {
		t.Errorf("unknown method: %v", err)
	}
}
