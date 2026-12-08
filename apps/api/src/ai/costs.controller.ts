import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { aiConfig } from '../nexus-ai/config';
import { monthSpend } from '../nexus-ai/quota.service';
import { canViewGrowth } from '../growth/controller';
import { AI_FEATURES } from './usage';

const TZ = 'Asia/Kolkata';
const DAY = (c: string) => `(${c} AT TIME ZONE '${TZ}')::date`;
const TODAY = `(NOW() AT TIME ZONE '${TZ}')::date`;
const n = (v: unknown) => Number(v ?? 0);
const usd = (v: unknown) => Math.round(Number(v ?? 0) * 1e6) / 1e6;

/** GET /api/ai-costs/summary?days=7|30|90 — every AI call in Nexus, priced. Growth admins only. */
export const summary = async (req: Request, res: Response): Promise<void> => {
  const user = (req as any).user;
  if (!user || !(await canViewGrowth(user))) { R.forbidden(res, 'Not allowed'); return; }
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const inRange = `${DAY('l.created_at')} > ${TODAY} - $1::int`;

  const [byFeature, prev, daily, byModel, month, posts, topUsers, since] = await Promise.all([
    db.query(`SELECT feature, COUNT(*) calls, COUNT(*) FILTER (WHERE status = 'error') errors,
                     SUM(input_tokens + cache_read_tokens + cache_write_tokens) tokens_in, SUM(output_tokens) tokens_out,
                     SUM(web_searches) web_searches, SUM(cost_usd) cost, AVG(latency_ms) latency_ms
                FROM ai_usage_log l WHERE ${inRange} GROUP BY feature ORDER BY SUM(cost_usd) DESC`, [days]),
    db.query(`SELECT COALESCE(SUM(cost_usd), 0) cost FROM ai_usage_log l
               WHERE ${DAY('l.created_at')} > ${TODAY} - 2 * $1::int AND ${DAY('l.created_at')} <= ${TODAY} - $1::int`, [days]),
    db.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, f.feature, COALESCE(SUM(l.cost_usd), 0) cost, COUNT(l.id) calls
                FROM generate_series(${TODAY} - ($1::int - 1), ${TODAY}, INTERVAL '1 day') AS d
                CROSS JOIN (SELECT DISTINCT feature FROM ai_usage_log WHERE ${DAY('created_at')} > ${TODAY} - $1::int) f
                LEFT JOIN ai_usage_log l ON ${DAY('l.created_at')} = d::date AND l.feature = f.feature
               GROUP BY d, f.feature ORDER BY d, f.feature`, [days]),
    db.query(`SELECT model, COUNT(*) calls, SUM(cost_usd) cost, SUM(input_tokens + cache_read_tokens + cache_write_tokens) tokens_in, SUM(output_tokens) tokens_out
                FROM ai_usage_log l WHERE ${inRange} GROUP BY model ORDER BY SUM(cost_usd) DESC`, [days]),
    db.query(`SELECT COALESCE(SUM(cost_usd), 0) cost,
                     COALESCE(SUM(cost_usd) FILTER (WHERE feature IN ('nexus_ai','nexus_ai_web','growth_recommendations')), 0) budgeted,
                     EXTRACT(DAY FROM ${TODAY})::int AS day_of_month,
                     EXTRACT(DAY FROM (date_trunc('month', ${TODAY}) + INTERVAL '1 month - 1 day'))::int AS days_in_month
                FROM ai_usage_log l WHERE ${DAY('l.created_at')} >= date_trunc('month', ${TODAY})::date`),
    db.query(`SELECT COUNT(*) c FROM posts p WHERE ${DAY('p.created_at')} > ${TODAY} - $1::int`, [days]),
    db.query(`SELECT u.handle, COUNT(*) calls, SUM(l.cost_usd) cost
                FROM ai_usage_log l JOIN users u ON u.id = l.user_id
               WHERE ${inRange} GROUP BY u.handle ORDER BY SUM(l.cost_usd) DESC LIMIT 10`, [days]),
    db.query(`SELECT feature, MIN(created_at) first_seen, BOOL_OR(backfilled) backfilled FROM ai_usage_log GROUP BY feature`),
  ]);

  const features = byFeature.rows.map((r) => ({
    feature: r.feature, calls: n(r.calls), errors: n(r.errors), tokens_in: n(r.tokens_in), tokens_out: n(r.tokens_out),
    web_searches: n(r.web_searches), cost_usd: usd(r.cost), cost_per_call_usd: n(r.calls) ? usd(n(r.cost) / n(r.calls)) : null,
    avg_latency_ms: r.latency_ms == null ? null : Math.round(n(r.latency_ms)),
  }));
  const total = features.reduce((s, f) => s + f.cost_usd, 0);
  const calls = features.reduce((s, f) => s + f.calls, 0);
  const m = month.rows[0];
  const mtd = n(m.cost);
  const projected = n(m.day_of_month) ? (mtd / n(m.day_of_month)) * n(m.days_in_month) : mtd;
  const feat = (k: string) => features.find((f) => f.feature === k);
  const postCount = n(posts.rows[0].c);
  const perPost = ['moderation', 'language_detection'].reduce((s, k) => s + (feat(k)?.cost_usd ?? 0), 0);
  const answers = (feat('nexus_ai')?.calls ?? 0) + (feat('nexus_ai_web')?.calls ?? 0);
  const answerCost = (feat('nexus_ai')?.cost_usd ?? 0) + (feat('nexus_ai_web')?.cost_usd ?? 0);

  R.ok(res, {
    days, currency: 'USD', inr_per_usd: Number(process.env.AI_COST_INR_PER_USD) || 85,
    totals: {
      cost_usd: usd(total), calls, previous_cost_usd: usd(prev.rows[0].cost),
      errors: features.reduce((s, f) => s + f.errors, 0),
      tokens_in: features.reduce((s, f) => s + f.tokens_in, 0), tokens_out: features.reduce((s, f) => s + f.tokens_out, 0),
      web_searches: features.reduce((s, f) => s + f.web_searches, 0),
    },
    month: {
      cost_usd: usd(mtd), projected_usd: usd(projected), day_of_month: n(m.day_of_month), days_in_month: n(m.days_in_month),
      nexus_budget_usd: aiConfig().monthlyBudgetUsd, nexus_budget_spent_usd: usd(await monthSpend().catch(() => n(m.budgeted))),
      unbudgeted_usd: usd(mtd - n(m.budgeted)),
    },
    unit_costs: {
      per_post_checked_usd: postCount ? usd(perPost / postCount) : null, posts: postCount,
      per_ai_answer_usd: answers ? usd(answerCost / answers) : null, ai_answers: answers,
      per_translation_usd: feat('translation')?.cost_per_call_usd ?? null,
    },
    features, models: byModel.rows.map((r) => ({ model: r.model, calls: n(r.calls), cost_usd: usd(r.cost), tokens_in: n(r.tokens_in), tokens_out: n(r.tokens_out) })),
    daily: daily.rows.map((r) => ({ day: r.day, feature: r.feature, cost_usd: usd(r.cost), calls: n(r.calls) })),
    top_users: topUsers.rows.map((r) => ({ handle: r.handle, calls: n(r.calls), cost_usd: usd(r.cost) })),
    tracking: since.rows.map((r) => ({ feature: r.feature, since: r.first_seen, backfilled: r.backfilled })),
    known_features: AI_FEATURES,
    note: 'Costs are estimates from list prices and recorded token counts; the Anthropic invoice is final. Tracking for features other than Nexus AI starts when this version was deployed.',
  });
};
