-- +goose Up
-- A group is one trip (or flat, or outing). Soft-deleted so offline phones learn about it.
CREATE TABLE groups (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    starts_on  DATE,
    ends_on    DATE,
    currency   TEXT NOT NULL DEFAULT 'INR',
    created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
    version    BIGINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT groups_dates_ck CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);

-- A member of a group. user_id is NULL for a placeholder ("Ansh" added before he joins);
-- joining through an invite can claim a placeholder by filling in user_id.
CREATE TABLE members (
    id           TEXT PRIMARY KEY,
    group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    user_id      TEXT REFERENCES users (id) ON DELETE SET NULL,
    display_name TEXT NOT NULL,
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    removed_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX members_group_user_uq ON members (group_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX members_user_idx ON members (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX members_group_idx ON members (group_id);

-- Invite links. Only the SHA-256 of the 256-bit token is stored.
CREATE TABLE invites (
    id         TEXT PRIMARY KEY,
    group_id   TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ
);
CREATE INDEX invites_group_idx ON invites (group_id);

-- +goose Down
DROP TABLE invites;
DROP TABLE members;
DROP TABLE groups;
