import { api } from './api.client';

export interface AiFeatureRow { feature: string; calls: number; errors: number; tokens_in: number; tokens_out: number; web_searches: number; cost_usd: number; cost_per_call_usd: number | null; avg_latency_ms: number | null }
export interface AiCostSummary {
  days: number; currency: 'USD'; inr_per_usd: number;
  totals: { cost_usd: number; calls: number; previous_cost_usd: number; errors: number; tokens_in: number; tokens_out: number; web_searches: number };
  month: { cost_usd: number; projected_usd: number; day_of_month: number; days_in_month: number; nexus_budget_usd: number; nexus_budget_spent_usd: number; unbudgeted_usd: number };
  unit_costs: { per_post_checked_usd: number | null; posts: number; per_ai_answer_usd: number | null; ai_answers: number; per_translation_usd: number | null };
  features: AiFeatureRow[];
  models: { model: string; calls: number; cost_usd: number; tokens_in: number; tokens_out: number }[];
  daily: { day: string; feature: string; cost_usd: number; calls: number }[];
  top_users: { handle: string; calls: number; cost_usd: number }[];
  tracking: { feature: string; since: string; backfilled: boolean }[];
  note: string;
}

export const aiCostsService = {
  summary: async (days: number): Promise<AiCostSummary> => (await api.get('/api/ai-costs/summary', { params: { days } })).data.data,
};
