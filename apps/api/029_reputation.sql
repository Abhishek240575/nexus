-- Reputation: a snapshot of five scores (0-100) per user, recomputed from real activity. Never typed in by hand.
CREATE TABLE IF NOT EXISTS user_reputation (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  creator     SMALLINT NOT NULL DEFAULT 0,
  community   SMALLINT NOT NULL DEFAULT 0,
  helpful     SMALLINT NOT NULL DEFAULT 0,
  debate      SMALLINT NOT NULL DEFAULT 0,
  trust       SMALLINT NOT NULL DEFAULT 45,
  details     JSONB NOT NULL DEFAULT '{}',
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_reputation_time ON user_reputation (computed_at);
