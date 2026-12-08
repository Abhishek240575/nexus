-- Nexus Growth Analytics (admin-only dashboard).
-- 1) growth_events: only things no existing table records (a "real visit": the app open and visible for 30s+).
--    Minimal on purpose: user id + event name + time. No IP, device, or content. Deleted with the user.
-- 2) growth_activity view: one row per meaningful action, read from the tables Nexus already has.
--    The dashboard counts a user as "active" on a day only if they did one of these. A bare app open does not count.
CREATE TABLE IF NOT EXISTS growth_events (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event      VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_growth_events_user_time ON growth_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_growth_events_event_time ON growth_events (event, created_at);

CREATE OR REPLACE VIEW growth_activity AS
  SELECT user_id, created_at AS ts, CASE WHEN reply_to_id IS NULL THEN 'post' ELSE 'comment' END AS kind FROM posts
  UNION ALL SELECT user_id,     created_at, 'like'            FROM likes
  UNION ALL SELECT user_id,     created_at, 'repost'          FROM reposts
  UNION ALL SELECT user_id,     created_at, 'bookmark'        FROM bookmarks
  UNION ALL SELECT follower_id, created_at, 'follow'          FROM follows
  UNION ALL SELECT user_id,     joined_at,  'community_join'  FROM community_members
  UNION ALL SELECT user_id,     joined_at,  'space_join'      FROM space_participants
  UNION ALL SELECT user_id,     created_at, 'debate_vote'     FROM debate_votes
  UNION ALL SELECT user_id,     created_at, 'debate_argument' FROM debate_arguments
  UNION ALL SELECT user_id,     created_at, 'engaged_session' FROM growth_events WHERE event = 'engaged_session';
