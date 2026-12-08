# Nexus AI, Phase 1 (chat, history, streaming, quotas, spend cap)

Adds a modular assistant beside the existing `/api/ai/assist` writing helper (which is unchanged).

## What was added
- API: `apps/api/src/nexus-ai/` (provider adapter, orchestrator, quota, controller, routes), mounted at `/api/nexus-ai` in `app.ts`
- Database: `apps/api/016_nexus_ai.sql` (4 tables: conversations, messages, usage, feedback)
- Web: `apps/web/src/pages/NexusAI.tsx`, `services/nexusAi.service.ts`, route `/ai`, links in Sidebar and the mobile menu

## Deploy
1. Run the migration: `psql "$DATABASE_URL" -f apps/api/016_nexus_ai.sql`
2. Add to the API environment (`~/api/.env` on MilesWeb). Use a NEW key, separate from the moderation key:

       NEXUS_AI_ENABLED=true
       NEXUS_AI_API_KEY=<new key>
       NEXUS_AI_MODEL=claude-haiku-5-5
       NEXUS_AI_MONTHLY_BUDGET_USD=5
       NEXUS_AI_DAILY_FREE=15
       NEXUS_AI_DAILY_PLUS=60
       NEXUS_AI_DAILY_PRO=150
       NEXUS_AI_DAILY_ENTERPRISE=400
       NEXUS_AI_PRICE_IN_PER_MTOK=<input $/million tokens for the model>
       NEXUS_AI_PRICE_OUT_PER_MTOK=<output $/million tokens>

   Kill switch: `NEXUS_AI_ENABLED=false` and restart.
3. Build and upload both apps, `chmod 755` the web `assets` folder, restart the Node app.
4. Check: `POST /api/nexus-ai/chat` without login must return 401. Then use `/ai` while logged in.

## Behaviour
- Daily quota by `users.premium_tier`; monthly cap from ESTIMATED cost (check real spend in the Console).
- 12 chat requests/minute; messages max 4000 characters; replies max 800 tokens; last 12 messages (12k chars) are sent as context.
- Conversations are private to their owner; deleting removes messages and feedback.
- The assistant is told it has no web or Nexus data access and must not invent citations.

## Not in Phase 1
Regenerate, export, history search, summarisation, markdown rendering, web research, Nexus post search,
fact-check, daily brief, voice/image/documents, admin cost dashboard. User messages are not yet passed
through post moderation.
