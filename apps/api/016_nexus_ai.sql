-- Nexus AI Phase 1: conversations, messages, usage, feedback
CREATE TABLE IF NOT EXISTS nexus_ai_conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(120) NOT NULL DEFAULT 'New conversation',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_nxai_conv_user ON nexus_ai_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS nexus_ai_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES nexus_ai_conversations(id) ON DELETE CASCADE,
  role            VARCHAR(10) NOT NULL CHECK (role IN ('user','assistant')),
  content         TEXT NOT NULL,
  model_name      VARCHAR(60),
  input_tokens    INTEGER NOT NULL DEFAULT 0,
  output_tokens   INTEGER NOT NULL DEFAULT 0,
  status          VARCHAR(12) NOT NULL DEFAULT 'complete',  -- complete | stopped
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_nxai_msg_conv ON nexus_ai_messages (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS nexus_ai_usage (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider       VARCHAR(30) NOT NULL,
  model          VARCHAR(60) NOT NULL,
  task_type      VARCHAR(30) NOT NULL DEFAULT 'chat',
  input_tokens   INTEGER NOT NULL DEFAULT 0,
  output_tokens  INTEGER NOT NULL DEFAULT 0,
  estimated_cost NUMERIC(12,6) NOT NULL DEFAULT 0,   -- estimate only, not provider billing
  request_status VARCHAR(12) NOT NULL DEFAULT 'ok',  -- ok | stopped | error
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_nxai_usage_user ON nexus_ai_usage (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nxai_usage_day  ON nexus_ai_usage (created_at);

CREATE TABLE IF NOT EXISTS nexus_ai_feedback (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id    UUID NOT NULL REFERENCES nexus_ai_messages(id) ON DELETE CASCADE,
  feedback_type VARCHAR(8) NOT NULL CHECK (feedback_type IN ('up','down')),
  feedback_text VARCHAR(500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, message_id)
);
