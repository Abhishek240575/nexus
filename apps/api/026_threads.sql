-- Thread builder: posts created together as a thread know their root, position and length.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS thread_root_id UUID REFERENCES posts(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS thread_pos     SMALLINT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS thread_len     SMALLINT;
CREATE INDEX IF NOT EXISTS idx_posts_thread ON posts (thread_root_id, thread_pos) WHERE thread_root_id IS NOT NULL;
