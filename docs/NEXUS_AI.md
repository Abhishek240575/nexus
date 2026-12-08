# Nexus AI: Phase 1 (chat, history, streaming, quotas, spend cap) and Phase 2 (Nexus content tools)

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


## Phase 2: Nexus content tools
The assistant can now look things up on Nexus through five fixed, read-only tools:
`search_nexus_posts`, `get_post_thread`, `get_trending_topics`, `search_communities`, `search_debates`.

- Migration: `apps/api/017_nexus_ai_tools.sql` (adds `sources` to `nexus_ai_messages`). Run it after 016.
- New settings (both optional): `NEXUS_AI_TOOLS_ENABLED=true` (set `false` to turn the tools off) and
  `NEXUS_AI_MAX_TOOL_ROUNDS=3` (1-4).
- The tool loop calls the Messages API directly with `fetch` (Node 18), so no server `npm install` is needed.

### What the assistant can and cannot see
Never visible: private messages, private communities, subscriber-only (exclusive) posts, unpublished or
scheduled posts, suspended/deleted/bot-flagged authors, anyone's analytics. The model never supplies a user id
or SQL; it only supplies search words, which are passed as query parameters. All post queries share one
visibility rule (`tools/visibility.ts`); change it there only.

### Citations
Answers cite `[n]`. The source list under an answer is built from the database rows the tools actually
returned, and any `[n]` the model invents is removed. Links are in-app paths built by the server.

### Notes
- Results are a snapshot of public Nexus posts, not a poll of India; the assistant is told to say so.
- Tool results are wrapped as untrusted user content so instructions inside posts are ignored.
- A tool-assisted answer uses more tokens than plain chat (all rounds are summed in `nexus_ai_usage`,
  tagged `chat_tools`) but still counts as one message against the daily limit.
- Privacy policy: it should mention that public Nexus content may be processed by the AI provider to answer
  users' questions (the policy already lists Anthropic for moderation and translation).
- Hashtags are read from public post text because the repo has no migration for `hashtags` / `post_hashtags`.
