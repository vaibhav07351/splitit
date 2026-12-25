// Package ledger holds SplitOuting's money rules as pure functions: splitting an amount between
// members, checking an expense adds up, working out balances and the settle-up plan.
// All amounts are integer paise. Nothing here does I/O, so every rule is unit-tested, and the
// app runs the same cases from fixtures/ledger-cases.json so phone and server always agree.
package ledger

import (
	"errors"
	"fmt"
	"slices"
	"sort"
)

// MaxAmountPaise is the largest single expense or settlement: Rs 10,00,000.
const MaxAmountPaise int64 = 10_00_000 * 100

// PercentBasis is 100% in basis points: a percent split's weights must add up to this.
const PercentBasis int64 = 10_000

// Method is how an expense is divided between the members in it.
type Method string

const (
	MethodEqual   Method = "equal"
	MethodExact   Method = "exact"
	MethodPercent Method = "percent"
	MethodShares  Method = "shares"
)

// Portion is one member's part of an expense: Weight is the input (1 for equal, basis points
// for percent, share count for shares, paise for exact); Amount is the resulting paise.
type Portion struct {
	Member string `json:"member"`
	Weight int64  `json:"weight"`
	Amount int64  `json:"amount"`
}

// Errors returned by the rules. Callers map them to a 400 with a clear message.
var (
	ErrAmountRange    = fmt.Errorf("amount must be between 1 paisa and %d paise", MaxAmountPaise)
	ErrNoMembers      = errors.New("an expense needs at least one member")
	ErrDuplicate      = errors.New("a member appears twice")
	ErrBadWeight      = errors.New("every weight must be positive")
	ErrPercentTotal   = errors.New("percentages must add up to 100%")
	ErrExactTotal     = errors.New("exact amounts must add up to the total")
	ErrUnknownMethod  = errors.New("unknown split method")
	ErrPayersTotal    = errors.New("what was paid must add up to the total")
	ErrSettleSelf     = errors.New("a payment needs two different members")
	ErrSettleNotFound = errors.New("member not in this group")
)

// Split divides total between the members by method. `parts` carries each member's Weight in
// the order shown to the person; Amount is filled in. Leftover paise (from rounding down) go
// one each to the payer first, then to members in the given order, so totals always match
// exactly: Rs 3,691 / 3 = 123034 (payer), 123033, 123033.
func Split(total int64, method Method, parts []Portion, payer string) ([]Portion, error) {
	if total < 1 || total > MaxAmountPaise {
		return nil, ErrAmountRange
	}
	if len(parts) == 0 {
		return nil, ErrNoMembers
	}
	seen := make(map[string]bool, len(parts))
	for _, p := range parts {
		if seen[p.Member] {
			return nil, ErrDuplicate
		}
		seen[p.Member] = true
	}
	switch method {
	case MethodEqual:
		weighted := make([]Portion, len(parts))
		for i, p := range parts {
			weighted[i] = Portion{Member: p.Member, Weight: 1}
		}
		return byWeight(total, weighted, payer), nil
	case MethodShares:
		if err := positiveWeights(parts); err != nil {
			return nil, err
		}
		return byWeight(total, parts, payer), nil
	case MethodPercent:
		if err := positiveWeights(parts); err != nil {
			return nil, err
		}
		if sumWeights(parts) != PercentBasis {
			return nil, ErrPercentTotal
		}
		return byWeight(total, parts, payer), nil
	case MethodExact:
		if err := positiveWeights(parts); err != nil {
			return nil, err
		}
		if sumWeights(parts) != total {
			return nil, ErrExactTotal
		}
		out := make([]Portion, len(parts))
		for i, p := range parts {
			out[i] = Portion{Member: p.Member, Weight: p.Weight, Amount: p.Weight}
		}
		return out, nil
	default:
		return nil, ErrUnknownMethod
	}
}

// byWeight gives each member floor(total * weight / sum) and hands out the leftover paise.
// total <= 1e8 and weights are bounded by the callers, so the products fit in int64.
func byWeight(total int64, parts []Portion, payer string) []Portion {
	sum := sumWeights(parts)
	out := make([]Portion, len(parts))
	var given int64
	for i, p := range parts {
		amount := total * p.Weight / sum
		out[i] = Portion{Member: p.Member, Weight: p.Weight, Amount: amount}
		given += amount
	}
	for _, i := range remainderOrder(out, payer) {
		if given == total {
			break
		}
		out[i].Amount++
		given++
	}
	return out
}

// remainderOrder is the payer's index first (if they are in the split), then the rest in order.
func remainderOrder(parts []Portion, payer string) []int {
	order := make([]int, 0, len(parts))
	for i, p := range parts {
		if p.Member == payer {
			order = append(order, i)
		}
	}
	for i, p := range parts {
		if p.Member != payer {
			order = append(order, i)
		}
	}
	return order
}

func positiveWeights(parts []Portion) error {
	for _, p := range parts {
		if p.Weight < 1 || p.Weight > MaxAmountPaise {
			return ErrBadWeight
		}
	}
	return nil
}

func sumWeights(parts []Portion) int64 {
	var sum int64
	for _, p := range parts {
		sum += p.Weight
	}
	return sum
}

// CheckPayers confirms who paid adds up to the total, with no member twice.
func CheckPayers(total int64, payers []Portion) error {
	if len(payers) == 0 {
		return ErrNoMembers
	}
	seen := make(map[string]bool, len(payers))
	var sum int64
	for _, p := range payers {
		if seen[p.Member] {
			return ErrDuplicate
		}
		seen[p.Member] = true
		if p.Amount < 1 || p.Amount > MaxAmountPaise {
			return ErrAmountRange
		}
		sum += p.Amount
	}
	if sum != total {
		return ErrPayersTotal
	}
	return nil
}

// Expense is what balances need from a shared expense. Personal expenses never reach here.
type Expense struct {
	Payers []Portion `json:"payers"`
	Shares []Portion `json:"shares"`
}

// Settlement is money one member sent another outside the app.
type Settlement struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Amount int64  `json:"amount"`
}

// Net is one member's balance from their totals: positive = gets money back, negative = owes.
func Net(paid, share, sent, received int64) int64 {
	return paid - share + sent - received
}

// Balances returns each member's Net position in paise. Every member listed appears in the
// result (0 when untouched); the values sum to 0.
func Balances(members []string, expenses []Expense, settlements []Settlement) map[string]int64 {
	type totals struct{ paid, share, sent, received int64 }
	sums := make(map[string]*totals, len(members))
	at := func(m string) *totals {
		if sums[m] == nil {
			sums[m] = &totals{}
		}
		return sums[m]
	}
	for _, m := range members {
		at(m)
	}
	for _, e := range expenses {
		for _, p := range e.Payers {
			at(p.Member).paid += p.Amount
		}
		for _, s := range e.Shares {
			at(s.Member).share += s.Amount
		}
	}
	for _, s := range settlements {
		at(s.From).sent += s.Amount
		at(s.To).received += s.Amount
	}
	out := make(map[string]int64, len(sums))
	for m, t := range sums {
		out[m] = Net(t.paid, t.share, t.sent, t.received)
	}
	return out
}

// Transfer is one payment in the settle-up plan.
type Transfer struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Amount int64  `json:"amount"`
}

// SettlePlan pairs the member who owes most with the one owed most, repeatedly, until all
// balances are 0. It needs at most members-1 transfers (usually the fewest possible, not
// always). Ties break by member id, so the same balances always give the same plan.
func SettlePlan(balances map[string]int64) []Transfer {
	type entry struct {
		member string
		amount int64
	}
	var debtors, creditors []entry
	for m, b := range balances {
		switch {
		case b < 0:
			debtors = append(debtors, entry{m, -b})
		case b > 0:
			creditors = append(creditors, entry{m, b})
		}
	}
	byLargest := func(list []entry) func(i, j int) bool {
		return func(i, j int) bool {
			if list[i].amount != list[j].amount {
				return list[i].amount > list[j].amount
			}
			return list[i].member < list[j].member
		}
	}
	var plan []Transfer
	for len(debtors) > 0 && len(creditors) > 0 {
		sort.Slice(debtors, byLargest(debtors))
		sort.Slice(creditors, byLargest(creditors))
		d, c := &debtors[0], &creditors[0]
		amount := min(d.amount, c.amount)
		plan = append(plan, Transfer{From: d.member, To: c.member, Amount: amount})
		d.amount -= amount
		c.amount -= amount
		if d.amount == 0 {
			debtors = debtors[1:]
		}
		if c.amount == 0 {
			creditors = creditors[1:]
		}
	}
	return plan
}

// CoverRule is some of a covered person's bills and who pays for them.
type CoverRule struct {
	Categories []string `json:"categories"`
	ExpenseIDs []string `json:"expenseIds"`
	// Payers split these bills equally. Empty: the covered person pays them themselves.
	Payers []string `json:"payers"`
}

// Cover says who pays for a member who isn't paying: "Nitin pays Chhoti's drinks, Vaibhav and
// Nitin halve the rest". Payers take every bill that no exception does.
type Cover struct {
	Member     string      `json:"member"`
	Payers     []string    `json:"payers"`
	Exceptions []CoverRule `json:"exceptions"`
}

// CoverBill is what covering needs from a shared expense.
type CoverBill struct {
	ID       string
	Category string
	Shares   []Portion
}

// CoverTransfers returns what covering moves, from the covered person to each payer. It changes
// balances exactly like a settlement does. A bill picked by hand beats its category. Each rule's
// bills are added up first and split once, so odd paise never pile up.
func CoverTransfers(covers []Cover, bills []CoverBill) []Transfer {
	var out []Transfer
	for _, c := range covers {
		totals := make([]int64, len(c.Exceptions)+1) // the last one is "everything else"
		for _, b := range bills {
			for _, s := range b.Shares {
				if s.Member == c.Member {
					totals[coverRuleIndex(c, b)] += s.Amount
				}
			}
		}
		for i, total := range totals {
			payers := c.Payers
			if i < len(c.Exceptions) {
				payers = c.Exceptions[i].Payers
			}
			for _, p := range splitEqually(total, payers) {
				if p.Amount > 0 {
					out = append(out, Transfer{From: c.Member, To: p.Member, Amount: p.Amount})
				}
			}
		}
	}
	return out
}

func coverRuleIndex(c Cover, b CoverBill) int {
	for i, r := range c.Exceptions {
		if slices.Contains(r.ExpenseIDs, b.ID) {
			return i
		}
	}
	for i, r := range c.Exceptions {
		if slices.Contains(r.Categories, b.Category) {
			return i
		}
	}
	return len(c.Exceptions)
}

// splitEqually divides a total that is not one bill (so no amount limit) between members.
func splitEqually(total int64, members []string) []Portion {
	parts := make([]Portion, len(members))
	for i, m := range members {
		parts[i] = Portion{Member: m, Weight: 1}
	}
	return byWeight(total, parts, "")
}

// CheckSettlement validates a recorded payment between two members of the group.
func CheckSettlement(s Settlement, members map[string]bool) error {
	if s.Amount < 1 || s.Amount > MaxAmountPaise {
		return ErrAmountRange
	}
	if s.From == s.To {
		return ErrSettleSelf
	}
	if !members[s.From] || !members[s.To] {
		return ErrSettleNotFound
	}
	return nil
}
