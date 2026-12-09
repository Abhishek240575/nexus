-- Community economy: members earn points from real contributions (computed from posts, likes, events and notes, never typed in);
-- owners define rewards; members spend points to redeem them; owners fulfil or refund.
CREATE TABLE IF NOT EXISTS community_rewards (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id UUID NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  title        VARCHAR(80) NOT NULL,
  description  VARCHAR(300) NOT NULL DEFAULT '',
  cost         INTEGER NOT NULL CHECK (cost BETWEEN 1 AND 100000),
  stock        INTEGER CHECK (stock IS NULL OR stock >= 0),
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_community_rewards_comm ON community_rewards (community_id, active);

CREATE TABLE IF NOT EXISTS community_redemptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id    UUID NOT NULL REFERENCES community_rewards(id) ON DELETE CASCADE,
  community_id UUID NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points_spent INTEGER NOT NULL CHECK (points_spent > 0),
  status       VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','fulfilled','refunded')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_redemptions_comm ON community_redemptions (community_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_redemptions_user ON community_redemptions (user_id, community_id);
