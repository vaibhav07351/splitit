package groups

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitouting-server/internal/ledger"
)

// PGStore stores groups, members and invites in PostgreSQL.
type PGStore struct{ pool *pgxpool.Pool }

// NewPGStore builds the Postgres store.
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

const (
	groupColumns = `id, name, to_char(starts_on, 'YYYY-MM-DD'), to_char(ends_on, 'YYYY-MM-DD'),
		currency, covers, version, created_at, updated_at, COALESCE(created_by, '')`
	memberColumns = "id, group_id, user_id, display_name, joined_at, removed_at"
	inviteColumns = "id, group_id, token_hash, COALESCE(created_by, ''), created_at, expires_at, revoked_at"
	// The same columns for queries that join groups (g) and members (m).
	groupColumnsG = `g.id, g.name, to_char(g.starts_on, 'YYYY-MM-DD'), to_char(g.ends_on, 'YYYY-MM-DD'),
		g.currency, g.covers, g.version, g.created_at, g.updated_at, COALESCE(g.created_by, '')`
	memberColumnsM = "m.id, m.group_id, m.user_id, m.display_name, m.joined_at, m.removed_at"
)

func scanGroup(row pgx.Row) (Group, error) {
	var g Group
	err := row.Scan(&g.ID, &g.Name, &g.StartsOn, &g.EndsOn, &g.Currency, &g.Covers, &g.Version,
		&g.CreatedAt, &g.UpdatedAt, &g.CreatedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return Group{}, ErrNotFound
	}
	if err != nil {
		return Group{}, fmt.Errorf("scan group: %w", err)
	}
	return g, nil
}

func scanMember(row pgx.Row) (Member, error) {
	var m Member
	err := row.Scan(&m.ID, &m.GroupID, &m.UserID, &m.DisplayName, &m.JoinedAt, &m.RemovedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Member{}, ErrNotFound
	}
	if err != nil {
		return Member{}, fmt.Errorf("scan member: %w", err)
	}
	m.Joined = m.UserID != nil
	return m, nil
}

// CreateGroup inserts the group and its first members in one transaction.
func (s *PGStore) CreateGroup(ctx context.Context, g Group, members []Member) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer rollback(ctx, tx)
	_, err = tx.Exec(ctx, `INSERT INTO groups (id, name, starts_on, ends_on, currency, created_by,
		version, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		g.ID, g.Name, g.StartsOn, g.EndsOn, g.Currency, g.CreatedBy, g.Version, g.CreatedAt, g.UpdatedAt)
	if err != nil {
		return fmt.Errorf("insert group: %w", err)
	}
	batch := &pgx.Batch{}
	for _, m := range members {
		batch.Queue(`INSERT INTO members (id, group_id, user_id, display_name, joined_at)
			VALUES ($1,$2,$3,$4,$5)`, m.ID, m.GroupID, m.UserID, m.DisplayName, m.JoinedAt)
	}
	if err := tx.SendBatch(ctx, batch).Close(); err != nil {
		return fmt.Errorf("insert members: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// ListForUser pages the user's groups, newest first, keyset-paginated on (created_at, id).
func (s *PGStore) ListForUser(ctx context.Context, userID string, after *ListCursor, limit int) ([]ListedGroup, error) {
	query := `SELECT ` + groupColumnsG + `, m.id
		FROM groups g JOIN members m ON m.group_id = g.id
		WHERE m.user_id = $1 AND m.removed_at IS NULL AND g.deleted_at IS NULL`
	args := []any{userID}
	if after != nil {
		query += ` AND (g.created_at, g.id) < ($2, $3)`
		args = append(args, after.CreatedAt, after.ID)
	}
	args = append(args, limit)
	query += fmt.Sprintf(` ORDER BY g.created_at DESC, g.id DESC LIMIT $%d`, len(args))
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list groups: %w", err)
	}
	defer rows.Close()
	out := []ListedGroup{}
	for rows.Next() {
		var l ListedGroup
		g := &l.Group
		if err := rows.Scan(&g.ID, &g.Name, &g.StartsOn, &g.EndsOn, &g.Currency, &g.Covers, &g.Version,
			&g.CreatedAt, &g.UpdatedAt, &g.CreatedBy, &l.MyMemberID); err != nil {
			return nil, fmt.Errorf("scan listed group: %w", err)
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// UpdateGroup saves name and dates only if the version still matches (optimistic lock).
func (s *PGStore) UpdateGroup(ctx context.Context, g Group, expectedVersion int64) (Group, error) {
	updated, err := scanGroup(s.pool.QueryRow(ctx, `UPDATE groups
		SET name = $3, starts_on = $4::date, ends_on = $5::date, version = version + 1, updated_at = $6
		WHERE id = $1 AND version = $2 AND deleted_at IS NULL
		RETURNING `+groupColumns, g.ID, expectedVersion, g.Name, g.StartsOn, g.EndsOn, g.UpdatedAt))
	return s.goneOrConflict(ctx, g.ID, updated, err)
}

// UpdateCovers replaces the cover rules only if the version still matches (optimistic lock).
func (s *PGStore) UpdateCovers(ctx context.Context, groupID string, covers []ledger.Cover,
	expectedVersion int64, at time.Time) (Group, error) {
	updated, err := scanGroup(s.pool.QueryRow(ctx, `UPDATE groups
		SET covers = $3, version = version + 1, updated_at = $4
		WHERE id = $1 AND version = $2 AND deleted_at IS NULL
		RETURNING `+groupColumns, groupID, expectedVersion, covers, at))
	return s.goneOrConflict(ctx, groupID, updated, err)
}

// goneOrConflict explains an update that matched no row: the group is gone, or someone saved first.
func (s *PGStore) goneOrConflict(ctx context.Context, groupID string, updated Group, err error) (Group, error) {
	if !errors.Is(err, ErrNotFound) {
		return updated, err
	}
	if _, err := s.GetGroup(ctx, groupID); err != nil {
		return Group{}, err
	}
	return Group{}, ErrVersionConflict
}

// GetGroup reads a group that is not deleted.
func (s *PGStore) GetGroup(ctx context.Context, groupID string) (Group, error) {
	return scanGroup(s.pool.QueryRow(ctx,
		"SELECT "+groupColumns+" FROM groups WHERE id = $1 AND deleted_at IS NULL", groupID))
}

// DeleteGroup marks the group deleted; every group query already leaves deleted ones out.
func (s *PGStore) DeleteGroup(ctx context.Context, groupID string, at time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE groups SET deleted_at = $2, updated_at = $2, version = version + 1
		WHERE id = $1 AND deleted_at IS NULL`, groupID, at)
	if err != nil {
		return fmt.Errorf("delete group: %w", err)
	}
	return nil
}

// ListMembers returns every member of the group in the order they joined.
func (s *PGStore) ListMembers(ctx context.Context, groupID string) ([]Member, error) {
	rows, err := s.pool.Query(ctx,
		"SELECT "+memberColumns+" FROM members WHERE group_id = $1 ORDER BY joined_at, id", groupID)
	if err != nil {
		return nil, fmt.Errorf("list members: %w", err)
	}
	defer rows.Close()
	out := []Member{}
	for rows.Next() {
		m, err := scanMember(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// FindActiveMember finds the user's active member row in a group that is not deleted.
func (s *PGStore) FindActiveMember(ctx context.Context, groupID, userID string) (Member, error) {
	return scanMember(s.pool.QueryRow(ctx, `SELECT `+memberColumnsM+`
		FROM members m JOIN groups g ON g.id = m.group_id
		WHERE m.group_id = $1 AND m.user_id = $2 AND m.removed_at IS NULL AND g.deleted_at IS NULL`,
		groupID, userID))
}

// CountActiveMembers counts members not removed.
func (s *PGStore) CountActiveMembers(ctx context.Context, groupID string) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx,
		"SELECT count(*) FROM members WHERE group_id = $1 AND removed_at IS NULL", groupID).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count members: %w", err)
	}
	return n, nil
}

// AddMember inserts a member; a user who already has a row in the group gets it back, active.
func (s *PGStore) AddMember(ctx context.Context, m Member) (Member, error) {
	if m.UserID == nil {
		_, err := s.pool.Exec(ctx, `INSERT INTO members (id, group_id, user_id, display_name, joined_at)
			VALUES ($1,$2,NULL,$3,$4)`, m.ID, m.GroupID, m.DisplayName, m.JoinedAt)
		if err != nil {
			return Member{}, fmt.Errorf("insert member: %w", err)
		}
		return m, nil
	}
	return scanMember(s.pool.QueryRow(ctx, `INSERT INTO members (id, group_id, user_id, display_name, joined_at)
		VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT (group_id, user_id) WHERE user_id IS NOT NULL
		DO UPDATE SET removed_at = NULL
		RETURNING `+memberColumns, m.ID, m.GroupID, m.UserID, m.DisplayName, m.JoinedAt))
}

// RemoveMember marks an active member of the group as removed.
func (s *PGStore) RemoveMember(ctx context.Context, groupID, memberID string, at time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE members SET removed_at = $3
		WHERE id = $2 AND group_id = $1 AND removed_at IS NULL`, groupID, memberID, at)
	if err != nil {
		return fmt.Errorf("remove member: %w", err)
	}
	return nil
}

// RevokeInvites turns off every live invite of the group.
func (s *PGStore) RevokeInvites(ctx context.Context, groupID string, at time.Time) error {
	_, err := s.pool.Exec(ctx,
		"UPDATE invites SET revoked_at = $2 WHERE group_id = $1 AND revoked_at IS NULL", groupID, at)
	if err != nil {
		return fmt.Errorf("revoke invites: %w", err)
	}
	return nil
}

// CreateInvite stores an invite (its token hash only).
func (s *PGStore) CreateInvite(ctx context.Context, inv Invite) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO invites (id, group_id, token_hash, created_by, created_at, expires_at)
		VALUES ($1,$2,$3,$4,$5,$6)`, inv.ID, inv.GroupID, inv.TokenHash, inv.CreatedBy, inv.CreatedAt, inv.ExpiresAt)
	if err != nil {
		return fmt.Errorf("insert invite: %w", err)
	}
	return nil
}

// FindInviteByHash looks an invite up by the hash of its token.
func (s *PGStore) FindInviteByHash(ctx context.Context, tokenHash string) (Invite, error) {
	var inv Invite
	err := s.pool.QueryRow(ctx, "SELECT "+inviteColumns+" FROM invites WHERE token_hash = $1", tokenHash).
		Scan(&inv.ID, &inv.GroupID, &inv.TokenHash, &inv.CreatedBy, &inv.CreatedAt, &inv.ExpiresAt, &inv.RevokedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Invite{}, ErrNotFound
	}
	if err != nil {
		return Invite{}, fmt.Errorf("find invite: %w", err)
	}
	return inv, nil
}

// ClaimMember fills an unclaimed, active placeholder with the user.
func (s *PGStore) ClaimMember(ctx context.Context, groupID, memberID, userID string) (Member, error) {
	m, err := scanMember(s.pool.QueryRow(ctx, `UPDATE members SET user_id = $3, joined_at = $4
		WHERE id = $2 AND group_id = $1 AND user_id IS NULL AND removed_at IS NULL
		RETURNING `+memberColumns, groupID, memberID, userID, time.Now().UTC()))
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		// The user already has a (removed) row in this group: treat as taken.
		return Member{}, ErrAlreadyClaimed
	}
	if !errors.Is(err, ErrNotFound) {
		return m, err
	}
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM members
		WHERE id = $2 AND group_id = $1 AND removed_at IS NULL)`, groupID, memberID).Scan(&exists); err != nil {
		return Member{}, fmt.Errorf("check member: %w", err)
	}
	if exists {
		return Member{}, ErrAlreadyClaimed
	}
	return Member{}, ErrNotFound
}

// MemberIDsOfUser lists every member row the user holds.
func (s *PGStore) MemberIDsOfUser(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.pool.Query(ctx, "SELECT id FROM members WHERE user_id = $1", userID)
	if err != nil {
		return nil, fmt.Errorf("member ids of user: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// AnonymiseUser detaches and renames the user's member rows.
func (s *PGStore) AnonymiseUser(ctx context.Context, userID, newName string) error {
	_, err := s.pool.Exec(ctx, "UPDATE members SET user_id = NULL, display_name = $2 WHERE user_id = $1",
		userID, newName)
	if err != nil {
		return fmt.Errorf("anonymise user: %w", err)
	}
	return nil
}

func rollback(ctx context.Context, tx pgx.Tx) {
	_ = tx.Rollback(ctx) // after Commit this is a no-op; errors here are not actionable
}
