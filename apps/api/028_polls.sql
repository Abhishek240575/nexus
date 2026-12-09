-- Working polls and poll analytics. Safe to run whether or not an older `polls` table exists.
CREATE TABLE IF NOT EXISTS polls (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  options     JSONB NOT NULL DEFAULT '[]',
  votes       JSONB NOT NULL DEFAULT '{}',
  total_votes INTEGER NOT NULL DEFAULT 0,
  ends_at     TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_polls_post ON polls (post_id);

CREATE TABLE IF NOT EXISTS poll_options (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id     UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  label       VARCHAR(80) NOT NULL,
  position    SMALLINT NOT NULL,
  votes_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_poll_options_poll ON poll_options (poll_id, position);

CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id    UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_idx INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (poll_id, user_id)
);
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS option_id UUID REFERENCES poll_options(id) ON DELETE CASCADE;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
DO $$ BEGIN ALTER TABLE poll_votes ALTER COLUMN option_idx DROP NOT NULL; EXCEPTION WHEN undefined_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_poll_votes_time ON poll_votes (poll_id, created_at);

ALTER TABLE posts ADD COLUMN IF NOT EXISTS has_poll BOOLEAN NOT NULL DEFAULT FALSE;
