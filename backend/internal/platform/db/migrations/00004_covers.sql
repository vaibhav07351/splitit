-- +goose Up
-- Who pays for a member who isn't paying (ledger.Cover, as JSON). It lives on the group, not on
-- each expense: bills added later follow it, and everyone's true shares stay visible.
ALTER TABLE groups ADD COLUMN covers JSONB NOT NULL DEFAULT '[]';

-- +goose Down
ALTER TABLE groups DROP COLUMN covers;
