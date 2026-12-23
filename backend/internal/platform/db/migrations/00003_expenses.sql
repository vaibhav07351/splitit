-- +goose Up
-- One counter for every change to expenses and settlements: phones ask for "changes after
-- N" and get both, in order, deletes included.
CREATE SEQUENCE change_seq;

-- Expenses. The id is made on the phone, so a retried upload finds the row it already made.
CREATE TABLE expenses (
    id                TEXT PRIMARY KEY,
    group_id          TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    kind              TEXT NOT NULL CHECK (kind IN ('shared', 'personal')),
    title             TEXT NOT NULL,
    category          TEXT NOT NULL,
    amount_paise      BIGINT NOT NULL CHECK (amount_paise > 0 AND amount_paise <= 100000000),
    split_method      TEXT NOT NULL CHECK (split_method IN ('equal', 'exact', 'percent', 'shares')),
    spent_at          TIMESTAMPTZ NOT NULL,
    note              TEXT NOT NULL DEFAULT '',
    created_by_member TEXT NOT NULL REFERENCES members (id),
    version           BIGINT NOT NULL DEFAULT 1,
    server_seq        BIGINT NOT NULL DEFAULT nextval('change_seq'),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ
);
CREATE INDEX expenses_group_seq_idx ON expenses (group_id, server_seq);

-- Who paid. v1 shows one payer; several are allowed by the model.
CREATE TABLE expense_payers (
    expense_id   TEXT NOT NULL REFERENCES expenses (id) ON DELETE CASCADE,
    member_id    TEXT NOT NULL REFERENCES members (id),
    amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
    PRIMARY KEY (expense_id, member_id)
);

-- Each member's share. weight keeps the input (1, basis points, share count or paise) so an
-- edit shows what was typed.
CREATE TABLE expense_shares (
    expense_id   TEXT NOT NULL REFERENCES expenses (id) ON DELETE CASCADE,
    member_id    TEXT NOT NULL REFERENCES members (id),
    amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
    weight       BIGINT NOT NULL CHECK (weight > 0),
    position     INT NOT NULL,
    PRIMARY KEY (expense_id, member_id)
);
CREATE INDEX expense_shares_member_idx ON expense_shares (member_id);

-- Money one member sent another outside the app. Never counted as spending.
CREATE TABLE settlements (
    id                TEXT PRIMARY KEY,
    group_id          TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    from_member       TEXT NOT NULL REFERENCES members (id),
    to_member         TEXT NOT NULL REFERENCES members (id),
    amount_paise      BIGINT NOT NULL CHECK (amount_paise > 0 AND amount_paise <= 100000000),
    paid_at           TIMESTAMPTZ NOT NULL,
    note              TEXT NOT NULL DEFAULT '',
    created_by_member TEXT NOT NULL REFERENCES members (id),
    version           BIGINT NOT NULL DEFAULT 1,
    server_seq        BIGINT NOT NULL DEFAULT nextval('change_seq'),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ,
    CONSTRAINT settlements_two_people_ck CHECK (from_member <> to_member)
);
CREATE INDEX settlements_group_seq_idx ON settlements (group_id, server_seq);

-- +goose Down
DROP TABLE settlements;
DROP TABLE expense_shares;
DROP TABLE expense_payers;
DROP TABLE expenses;
DROP SEQUENCE change_seq;
