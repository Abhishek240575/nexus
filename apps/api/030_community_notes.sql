-- Community notes: readers add context to a post; other readers rate whether it helps. Nothing is decided by one person.
CREATE TABLE IF NOT EXISTS post_notes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        VARCHAR(500) NOT NULL,
  source_url  VARCHAR(500),
  status      VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','shown','rejected')),
  helpful     INTEGER NOT NULL DEFAULT 0,
  not_helpful INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  shown_at    TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_post_notes_author ON post_notes (post_id, author_id);
CREATE INDEX IF NOT EXISTS idx_post_notes_post ON post_notes (post_id, status);

CREATE TABLE IF NOT EXISTS post_note_ratings (
  note_id    UUID NOT NULL REFERENCES post_notes(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  helpful    BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (note_id, user_id)
);

ALTER TABLE posts ADD COLUMN IF NOT EXISTS has_note BOOLEAN NOT NULL DEFAULT FALSE;
