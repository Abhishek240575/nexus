-- Private communities: join requests reviewed by moderators, and invite links.
CREATE TABLE IF NOT EXISTS community_join_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id  UUID NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message       VARCHAR(300),
  status        VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  reviewed_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_join_pending ON community_join_requests (community_id, user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_community_join_requests ON community_join_requests (community_id, status, created_at);

CREATE TABLE IF NOT EXISTS community_invites (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id     UUID NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  code             VARCHAR(32) NOT NULL UNIQUE,
  created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_user_id  UUID REFERENCES users(id) ON DELETE CASCADE, -- set = only this person can use it
  max_uses         INTEGER,                                      -- NULL = unlimited
  uses             INTEGER NOT NULL DEFAULT 0,
  expires_at       TIMESTAMPTZ,
  revoked_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_community_invites_comm ON community_invites (community_id, created_at);

-- Community branding (Enterprise): the columns the edit screen writes.
ALTER TABLE communities ADD COLUMN IF NOT EXISTS brand_color          VARCHAR(9);
ALTER TABLE communities ADD COLUMN IF NOT EXISTS brand_logo_url       TEXT;
ALTER TABLE communities ADD COLUMN IF NOT EXISTS is_premium_community BOOLEAN NOT NULL DEFAULT FALSE;
