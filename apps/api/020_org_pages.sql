-- Organization / brand pages. Safe to run whether or not migration 015 was applied.
CREATE TABLE IF NOT EXISTS organizations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  handle          VARCHAR(50) UNIQUE NOT NULL,
  name            VARCHAR(200) NOT NULL,
  description     TEXT,
  avatar_url      TEXT,
  cover_url       TEXT,
  website         TEXT,
  org_type        VARCHAR(30) NOT NULL DEFAULT 'brand',
  verified        BOOLEAN NOT NULL DEFAULT FALSE,
  owner_id        UUID NOT NULL REFERENCES users(id),
  follower_count  INTEGER NOT NULL DEFAULT 0,
  post_count      INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS org_members (
  org_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       VARCHAR(20) NOT NULL DEFAULT 'member',
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, user_id)
);
CREATE TABLE IF NOT EXISTS org_follows (
  org_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_org_follows_time ON org_follows (org_id, created_at);

-- A post made "as" an organization. Only owners/admins can set this (enforced in the API).
ALTER TABLE posts ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_posts_org ON posts (org_id, created_at DESC) WHERE org_id IS NOT NULL;

-- Verification is reviewed by the Deemona team: UPDATE organizations SET verified = TRUE WHERE handle = '...';
CREATE TABLE IF NOT EXISTS org_verification_requests (
  id          BIGSERIAL PRIMARY KEY,
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT,
  status      VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_org_verif_one_pending ON org_verification_requests (org_id) WHERE status = 'pending';
