package expenses

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitouting-server/internal/ledger"
)

// PGStore stores expenses and settlements in PostgreSQL.
type PGStore struct{ pool *pgxpool.Pool }

// NewPGStore builds the Postgres store.
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

const (
	expenseColumns = `id, group_id, kind, title, category, amount_paise, split_method, spent_at,
		note, created_by_member, version, server_seq, created_at, updated_at, deleted_at IS NOT NULL`
	settlementColumns = `id, group_id, from_member, to_member, amount_paise, paid_at, note,
		created_by_member, version, server_seq, created_at, updated_at, deleted_at IS NOT NULL`
)

func scanExpense(row pgx.Row) (Expense, error) {
	var e Expense
	err := row.Scan(&e.ID, &e.GroupID, &e.Kind, &e.Title, &e.Category, &e.AmountPaise, &e.SplitMethod,
		&e.SpentAt, &e.Note, &e.CreatedByMember, &e.Version, &e.ServerSeq, &e.CreatedAt, &e.UpdatedAt, &e.Deleted)
	if errors.Is(err, pgx.ErrNoRows) {
		return Expense{}, ErrNotFound
	}
	if err != nil {
		return Expense{}, fmt.Errorf("scan expense: %w", err)
	}
	return e, nil
}

func scanSettlement(row pgx.Row) (Settlement, error) {
	var s Settlement
	err := row.Scan(&s.ID, &s.GroupID, &s.FromMember, &s.ToMember, &s.AmountPaise, &s.PaidAt, &s.Note,
		&s.CreatedByMember, &s.Version, &s.ServerSeq, &s.CreatedAt, &s.UpdatedAt, &s.Deleted)
	if errors.Is(err, pgx.ErrNoRows) {
		return Settlement{}, ErrNotFound
	}
	if err != nil {
		return Settlement{}, fmt.Errorf("scan settlement: %w", err)
	}
	return s, nil
}

// GetExpense reads one expense with its payers and shares.
func (s *PGStore) GetExpense(ctx context.Context, id string) (Expense, error) {
	e, err := scanExpense(s.pool.QueryRow(ctx, "SELECT "+expenseColumns+" FROM expenses WHERE id = $1", id))
	if err != nil {
		return Expense{}, err
	}
	list := []Expense{e}
	if err := s.loadPortions(ctx, s.pool, list); err != nil {
		return Expense{}, err
	}
	return list[0], nil
}

// InsertExpense stores a new expense with its payers and shares in one transaction.
func (s *PGStore) InsertExpense(ctx context.Context, e Expense) (Expense, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `INSERT INTO expenses (id, group_id, kind, title, category, amount_paise,
			split_method, spent_at, note, created_by_member, version, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING server_seq`,
			e.ID, e.GroupID, e.Kind, e.Title, e.Category, e.AmountPaise, e.SplitMethod, e.SpentAt,
			e.Note, e.CreatedByMember, e.Version, e.CreatedAt, e.UpdatedAt).Scan(&e.ServerSeq)
		if err != nil {
			return fmt.Errorf("insert expense: %w", err)
		}
		return writePortions(ctx, tx, e)
	})
	return e, err
}

// UpdateExpense replaces an expense if nobody changed it since version e.Version-1.
func (s *PGStore) UpdateExpense(ctx context.Context, e Expense) (Expense, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `UPDATE expenses SET kind = $2, title = $3, category = $4,
			amount_paise = $5, split_method = $6, spent_at = $7, note = $8, version = $9,
			server_seq = nextval('change_seq'), updated_at = $10
			WHERE id = $1 AND version = $9 - 1 AND deleted_at IS NULL
			RETURNING server_seq`,
			e.ID, e.Kind, e.Title, e.Category, e.AmountPaise, e.SplitMethod, e.SpentAt, e.Note,
			e.Version, e.UpdatedAt).Scan(&e.ServerSeq)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionChanged
		}
		if err != nil {
			return fmt.Errorf("update expense: %w", err)
		}
		if _, err := tx.Exec(ctx, "DELETE FROM expense_payers WHERE expense_id = $1", e.ID); err != nil {
			return fmt.Errorf("clear payers: %w", err)
		}
		if _, err := tx.Exec(ctx, "DELETE FROM expense_shares WHERE expense_id = $1", e.ID); err != nil {
			return fmt.Errorf("clear shares: %w", err)
		}
		return writePortions(ctx, tx, e)
	})
	return e, err
}

// DeleteExpense soft-deletes an expense at the given version.
func (s *PGStore) DeleteExpense(ctx context.Context, id string, version int64, at time.Time) (Expense, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE expenses SET deleted_at = $3, updated_at = $3,
		version = version + 1, server_seq = nextval('change_seq')
		WHERE id = $1 AND version = $2 AND deleted_at IS NULL`, id, version, at)
	if err != nil {
		return Expense{}, fmt.Errorf("delete expense: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Expense{}, ErrVersionChanged
	}
	return s.GetExpense(ctx, id)
}

func writePortions(ctx context.Context, tx pgx.Tx, e Expense) error {
	batch := &pgx.Batch{}
	for _, p := range e.Payers {
		batch.Queue("INSERT INTO expense_payers (expense_id, member_id, amount_paise) VALUES ($1,$2,$3)",
			e.ID, p.Member, p.Amount)
	}
	for i, p := range e.Shares {
		batch.Queue(`INSERT INTO expense_shares (expense_id, member_id, amount_paise, weight, position)
			VALUES ($1,$2,$3,$4,$5)`, e.ID, p.Member, p.Amount, max(p.Weight, 1), i)
	}
	if err := tx.SendBatch(ctx, batch).Close(); err != nil {
		return fmt.Errorf("write payers and shares: %w", err)
	}
	return nil
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// loadPortions fills payers and shares for all expenses with two queries in total.
func (s *PGStore) loadPortions(ctx context.Context, q querier, list []Expense) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]string, len(list))
	index := make(map[string]int, len(list))
	for i, e := range list {
		ids[i] = e.ID
		index[e.ID] = i
		list[i].Payers = []ledger.Portion{}
		list[i].Shares = []ledger.Portion{}
	}
	rows, err := q.Query(ctx, `SELECT expense_id, member_id, amount_paise FROM expense_payers
		WHERE expense_id = ANY($1) ORDER BY expense_id, member_id`, ids)
	if err != nil {
		return fmt.Errorf("load payers: %w", err)
	}
	for rows.Next() {
		var id string
		var p ledger.Portion
		if err := rows.Scan(&id, &p.Member, &p.Amount); err != nil {
			rows.Close()
			return fmt.Errorf("scan payer: %w", err)
		}
		list[index[id]].Payers = append(list[index[id]].Payers, p)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("load payers: %w", err)
	}
	rows, err = q.Query(ctx, `SELECT expense_id, member_id, amount_paise, weight FROM expense_shares
		WHERE expense_id = ANY($1) ORDER BY expense_id, position`, ids)
	if err != nil {
		return fmt.Errorf("load shares: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var p ledger.Portion
		if err := rows.Scan(&id, &p.Member, &p.Amount, &p.Weight); err != nil {
			return fmt.Errorf("scan share: %w", err)
		}
		list[index[id]].Shares = append(list[index[id]].Shares, p)
	}
	return rows.Err()
}

// GetSettlement reads one settlement.
func (s *PGStore) GetSettlement(ctx context.Context, id string) (Settlement, error) {
	return scanSettlement(s.pool.QueryRow(ctx, "SELECT "+settlementColumns+" FROM settlements WHERE id = $1", id))
}

// InsertSettlement stores a new settlement.
func (s *PGStore) InsertSettlement(ctx context.Context, st Settlement) (Settlement, error) {
	err := s.pool.QueryRow(ctx, `INSERT INTO settlements (id, group_id, from_member, to_member,
		amount_paise, paid_at, note, created_by_member, version, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING server_seq`,
		st.ID, st.GroupID, st.FromMember, st.ToMember, st.AmountPaise, st.PaidAt, st.Note,
		st.CreatedByMember, st.Version, st.CreatedAt, st.UpdatedAt).Scan(&st.ServerSeq)
	if err != nil {
		return Settlement{}, fmt.Errorf("insert settlement: %w", err)
	}
	return st, nil
}

// UpdateSettlement replaces a settlement if nobody changed it since version st.Version-1.
func (s *PGStore) UpdateSettlement(ctx context.Context, st Settlement) (Settlement, error) {
	err := s.pool.QueryRow(ctx, `UPDATE settlements SET from_member = $2, to_member = $3,
		amount_paise = $4, paid_at = $5, note = $6, version = $7,
		server_seq = nextval('change_seq'), updated_at = $8
		WHERE id = $1 AND version = $7 - 1 AND deleted_at IS NULL RETURNING server_seq`,
		st.ID, st.FromMember, st.ToMember, st.AmountPaise, st.PaidAt, st.Note, st.Version,
		st.UpdatedAt).Scan(&st.ServerSeq)
	if errors.Is(err, pgx.ErrNoRows) {
		return Settlement{}, ErrVersionChanged
	}
	if err != nil {
		return Settlement{}, fmt.Errorf("update settlement: %w", err)
	}
	return st, nil
}

// DeleteSettlement soft-deletes a settlement at the given version.
func (s *PGStore) DeleteSettlement(ctx context.Context, id string, version int64, at time.Time) (Settlement, error) {
	st, err := scanSettlement(s.pool.QueryRow(ctx, `UPDATE settlements SET deleted_at = $3, updated_at = $3,
		version = version + 1, server_seq = nextval('change_seq')
		WHERE id = $1 AND version = $2 AND deleted_at IS NULL RETURNING `+settlementColumns, id, version, at))
	if errors.Is(err, ErrNotFound) {
		return Settlement{}, ErrVersionChanged
	}
	return st, err
}

// Changes returns the group's rows changed after `after`, oldest first, at most limit of
// each. Other members' personal expenses are left out.
func (s *PGStore) Changes(ctx context.Context, groupID, viewerMember string, after int64, limit int) ([]Expense, []Settlement, error) {
	rows, err := s.pool.Query(ctx, "SELECT "+expenseColumns+` FROM expenses
		WHERE group_id = $1 AND server_seq > $2 AND (kind = 'shared' OR created_by_member = $3)
		ORDER BY server_seq LIMIT $4`, groupID, after, viewerMember, limit)
	if err != nil {
		return nil, nil, fmt.Errorf("expense changes: %w", err)
	}
	exps := []Expense{}
	for rows.Next() {
		e, err := scanExpense(rows)
		if err != nil {
			rows.Close()
			return nil, nil, err
		}
		exps = append(exps, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("expense changes: %w", err)
	}
	if err := s.loadPortions(ctx, s.pool, exps); err != nil {
		return nil, nil, err
	}
	rows, err = s.pool.Query(ctx, "SELECT "+settlementColumns+` FROM settlements
		WHERE group_id = $1 AND server_seq > $2 ORDER BY server_seq LIMIT $3`, groupID, after, limit)
	if err != nil {
		return nil, nil, fmt.Errorf("settlement changes: %w", err)
	}
	defer rows.Close()
	sets := []Settlement{}
	for rows.Next() {
		st, err := scanSettlement(rows)
		if err != nil {
			return nil, nil, err
		}
		sets = append(sets, st)
	}
	return exps, sets, rows.Err()
}

// Totals sums every member's paid, share, sent and received paise in one query.
func (s *PGStore) Totals(ctx context.Context, groupID string) ([]Totals, error) {
	rows, err := s.pool.Query(ctx, `
		WITH live AS (
			SELECT id FROM expenses WHERE group_id = $1 AND kind = 'shared' AND deleted_at IS NULL
		),
		paid AS (SELECT member_id, SUM(amount_paise) AS v FROM expense_payers
			WHERE expense_id IN (SELECT id FROM live) GROUP BY member_id),
		owed AS (SELECT member_id, SUM(amount_paise) AS v FROM expense_shares
			WHERE expense_id IN (SELECT id FROM live) GROUP BY member_id),
		sent AS (SELECT from_member AS member_id, SUM(amount_paise) AS v FROM settlements
			WHERE group_id = $1 AND deleted_at IS NULL GROUP BY from_member),
		received AS (SELECT to_member AS member_id, SUM(amount_paise) AS v FROM settlements
			WHERE group_id = $1 AND deleted_at IS NULL GROUP BY to_member)
		SELECT m.id, COALESCE(paid.v, 0)::BIGINT, COALESCE(owed.v, 0)::BIGINT,
			COALESCE(sent.v, 0)::BIGINT, COALESCE(received.v, 0)::BIGINT
		FROM members m
		LEFT JOIN paid ON paid.member_id = m.id
		LEFT JOIN owed ON owed.member_id = m.id
		LEFT JOIN sent ON sent.member_id = m.id
		LEFT JOIN received ON received.member_id = m.id
		WHERE m.group_id = $1`, groupID)
	if err != nil {
		return nil, fmt.Errorf("totals: %w", err)
	}
	defer rows.Close()
	var out []Totals
	for rows.Next() {
		var t Totals
		if err := rows.Scan(&t.MemberID, &t.PaidPaise, &t.SharePaise, &t.SentPaise, &t.ReceivedPaise); err != nil {
			return nil, fmt.Errorf("scan totals: %w", err)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// SharedBillsOf reads the live shared expenses these members have a part in.
func (s *PGStore) SharedBillsOf(ctx context.Context, groupID string, memberIDs []string) ([]ledger.CoverBill, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT e.id, e.category, s.member_id, s.amount_paise
		FROM expenses e JOIN expense_shares s ON s.expense_id = e.id
		WHERE e.group_id = $1 AND e.kind = 'shared' AND e.deleted_at IS NULL
			AND s.member_id = ANY($2)
		ORDER BY e.id`, groupID, memberIDs)
	if err != nil {
		return nil, fmt.Errorf("shared bills: %w", err)
	}
	defer rows.Close()
	var out []ledger.CoverBill
	for rows.Next() {
		var id, category string
		var share ledger.Portion
		if err := rows.Scan(&id, &category, &share.Member, &share.Amount); err != nil {
			return nil, fmt.Errorf("scan shared bill: %w", err)
		}
		if n := len(out); n == 0 || out[n-1].ID != id {
			out = append(out, ledger.CoverBill{ID: id, Category: category})
		}
		last := &out[len(out)-1]
		last.Shares = append(last.Shares, share)
	}
	return out, rows.Err()
}

// LastSeqs gives each group's latest change number as its viewer member sees it: the same
// rows Changes returns (shared expenses, their own personal ones, settlements; deletes
// included), so a client whose feed cursor equals it is up to date. Keyed by group id;
// groups with no changes are left out. Each lookup walks the (group_id, server_seq) index.
func (s *PGStore) LastSeqs(ctx context.Context, viewerOf map[string]string) (map[string]int64, error) {
	groupIDs := make([]string, 0, len(viewerOf))
	members := make([]string, 0, len(viewerOf))
	for groupID, member := range viewerOf {
		groupIDs = append(groupIDs, groupID)
		members = append(members, member)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT g.id, GREATEST(
			(SELECT MAX(server_seq) FROM expenses
				WHERE group_id = g.id AND (kind = 'shared' OR created_by_member = g.member)),
			(SELECT MAX(server_seq) FROM settlements WHERE group_id = g.id))
		FROM unnest($1::text[], $2::text[]) AS g(id, member)`, groupIDs, members)
	if err != nil {
		return nil, fmt.Errorf("last seqs: %w", err)
	}
	defer rows.Close()
	out := make(map[string]int64, len(viewerOf))
	for rows.Next() {
		var id string
		var seq *int64
		if err := rows.Scan(&id, &seq); err != nil {
			return nil, fmt.Errorf("scan last seq: %w", err)
		}
		if seq != nil {
			out[id] = *seq
		}
	}
	return out, rows.Err()
}

// DeletePersonalOf erases the personal expenses of these members (payers and shares cascade).
func (s *PGStore) DeletePersonalOf(ctx context.Context, memberIDs []string) error {
	_, err := s.pool.Exec(ctx, "DELETE FROM expenses WHERE kind = 'personal' AND created_by_member = ANY($1)", memberIDs)
	if err != nil {
		return fmt.Errorf("delete personal expenses: %w", err)
	}
	return nil
}
