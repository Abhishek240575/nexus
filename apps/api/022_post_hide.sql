-- Lets an author hide one of their own posts (kept, but removed from every public list) and bring it back later.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;
