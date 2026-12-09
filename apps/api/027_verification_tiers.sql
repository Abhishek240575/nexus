-- Multi-tier verification: what kind of verified organization this is.
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verification_tier VARCHAR(20)
  CHECK (verification_tier IS NULL OR verification_tier IN ('government','business','media','educational','ngo'));
ALTER TABLE org_verification_requests ADD COLUMN IF NOT EXISTS requested_tier VARCHAR(20)
  CHECK (requested_tier IS NULL OR requested_tier IN ('government','business','media','educational','ngo'));
-- Organizations verified before tiers existed keep their badge; map them from their type.
UPDATE organizations SET verification_tier = CASE org_type
    WHEN 'government' THEN 'government' WHEN 'media' THEN 'media' WHEN 'ngo' THEN 'ngo' WHEN 'education' THEN 'educational' ELSE 'business' END
  WHERE verified = TRUE AND verification_tier IS NULL;
