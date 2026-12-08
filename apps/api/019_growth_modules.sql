-- Growth modules: where a user came from. One row per user, written once, shortly after signup.
-- Holds only normalised campaign labels and (for referrals) the referring user. No IP, device or content.
-- Deleted with the user; if the referrer deletes their account, referrer_id is cleared.
CREATE TABLE IF NOT EXISTS user_acquisition (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  source      VARCHAR(40) NOT NULL DEFAULT 'direct',
  medium      VARCHAR(40),
  campaign    VARCHAR(60),
  referrer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_acquisition_source   ON user_acquisition (source);
CREATE INDEX IF NOT EXISTS idx_user_acquisition_referrer ON user_acquisition (referrer_id) WHERE referrer_id IS NOT NULL;
