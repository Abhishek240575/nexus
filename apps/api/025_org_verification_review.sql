-- Organization verification review: who decided, when and why (with an audit trail in audit_logs).
ALTER TABLE org_verification_requests ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE org_verification_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE org_verification_requests ADD COLUMN IF NOT EXISTS review_note TEXT;
CREATE INDEX IF NOT EXISTS idx_org_verif_status ON org_verification_requests (status, created_at);
