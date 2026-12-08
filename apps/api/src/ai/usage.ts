import Anthropic from '@anthropic-ai/sdk';
import { db } from '../config/db';
import { costUsd, Usage } from './pricing';

export const AI_FEATURES = [
  'nexus_ai', 'nexus_ai_web', 'moderation', 'language_detection', 'translation',
  'writing_assist', 'search_expansion', 'feed_ranking', 'growth_recommendations',
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export interface LogInput extends Usage {
  feature: AiFeature; model: string; provider?: string;
  userId?: string | null; status?: 'ok' | 'error' | 'stopped'; latencyMs?: number;
}

/** Records one AI call. Never throws: a logging failure must not break the feature. */
export const logAiUsage = async (x: LogInput): Promise<void> => {
  try {
    await db.query(
      `INSERT INTO ai_usage_log (feature, provider, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                                 web_searches, cost_usd, user_id, status, latency_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [x.feature, x.provider ?? 'anthropic', x.model, x.input | 0, x.output | 0, (x.cacheRead ?? 0) | 0, (x.cacheWrite ?? 0) | 0,
       (x.webSearches ?? 0) | 0, costUsd(x.model, x), x.userId ?? null, x.status ?? 'ok', x.latencyMs ?? null],
    );
  } catch (e) {
    console.error('[ai-usage] log failed:', (e as Error).message);
  }
};

let shared: Anthropic | null = null;
const client = () => (shared ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim() }));

/** messages.create with cost tracking. Same arguments and result as the SDK call. */
export const aiCreate = async (
  feature: AiFeature,
  params: Anthropic.MessageCreateParamsNonStreaming,
  opts: { userId?: string | null } = {},
): Promise<Anthropic.Message> => {
  const t0 = Date.now();
  try {
    const r = await client().messages.create(params);
    const u: any = r.usage ?? {};
    void logAiUsage({
      feature, model: params.model, userId: opts.userId, latencyMs: Date.now() - t0,
      input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
      webSearches: u.server_tool_use?.web_search_requests ?? 0,
    });
    return r;
  } catch (e) {
    void logAiUsage({ feature, model: params.model, userId: opts.userId, latencyMs: Date.now() - t0, input: 0, output: 0, status: 'error' });
    throw e;
  }
};
