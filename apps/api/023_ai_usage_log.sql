-- One row per AI call across every Nexus feature, for the AI expenditure dashboard.
CREATE TABLE IF NOT EXISTS ai_usage_log (
  id                  BIGSERIAL PRIMARY KEY,
  feature             VARCHAR(40)  NOT NULL,          -- nexus_ai, nexus_ai_web, moderation, language_detection, translation, writing_assist, search_expansion, feed_ranking, growth_recommendations
  provider            VARCHAR(30)  NOT NULL DEFAULT 'anthropic',
  model               VARCHAR(60)  NOT NULL,
  input_tokens        INTEGER      NOT NULL DEFAULT 0,
  output_tokens       INTEGER      NOT NULL DEFAULT 0,
  cache_read_tokens   INTEGER      NOT NULL DEFAULT 0,
  cache_write_tokens  INTEGER      NOT NULL DEFAULT 0,
  web_searches        INTEGER      NOT NULL DEFAULT 0,
  cost_usd            NUMERIC(14,8) NOT NULL DEFAULT 0, -- estimate from list prices, not the provider's invoice
  user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
  status              VARCHAR(12)  NOT NULL DEFAULT 'ok', -- ok | error | stopped
  latency_ms          INTEGER,
  backfilled          BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_log_time    ON ai_usage_log (created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_log_feature ON ai_usage_log (feature, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_log_user    ON ai_usage_log (user_id, created_at) WHERE user_id IS NOT NULL;

-- Bring in Nexus AI history (the only AI feature that logged before this). Re-priced from tokens at the
-- model's list price, because older rows were costed with outdated prices. Searches per web answer were
-- not recorded, so each web answer counts as 1 search. Runs once.
INSERT INTO ai_usage_log (feature, provider, model, input_tokens, output_tokens, web_searches, cost_usd, user_id, status, backfilled, created_at)
SELECT CASE WHEN u.task_type = 'chat_web' THEN 'nexus_ai_web' ELSE 'nexus_ai' END,
       u.provider, u.model, u.input_tokens, u.output_tokens,
       CASE WHEN u.task_type = 'chat_web' THEN 1 ELSE 0 END,
       CASE WHEN u.model LIKE 'claude-haiku-5-5%'
            THEN (u.input_tokens * 0.10 + u.output_tokens * 0.50) / 1e6 + CASE WHEN u.task_type = 'chat_web' THEN 0.01 ELSE 0 END
            ELSE u.estimated_cost END,
       u.user_id, u.request_status, TRUE, u.created_at
  FROM nexus_ai_usage u
 WHERE NOT EXISTS (SELECT 1 FROM ai_usage_log WHERE backfilled);
