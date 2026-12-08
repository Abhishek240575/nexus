-- Nexus AI Phase 2: remember which real Nexus items an answer was based on
ALTER TABLE nexus_ai_messages ADD COLUMN IF NOT EXISTS sources JSONB;
