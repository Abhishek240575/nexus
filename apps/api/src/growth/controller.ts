import { logAiUsage } from '../ai/usage';
import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { DEFINITIONS } from './definitions';
import * as Q from './queries';
import * as M from './modules';
import { weekly as weeklyReport } from './weekly';
import { aiConfig } from '../nexus-ai/config';
import { AnthropicProvider } from '../nexus-ai/providers/anthropic';
import { chargeSpend } from '../nexus-ai/quota.service';

type AuthedReq = Request & { user: { id: string; handle?: string } };

/** Same rule as the existing admin panel (verified creator), plus an explicit allow-list in GROWTH_ADMIN_HANDLES. */
export async function canViewGrowth(user: { id: string; handle?: string }): Promise<boolean> {
  const allow = (process.env.GROWTH_ADMIN_HANDLES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const { rows } = await db.query('SELECT handle, verified, premium_tier FROM users WHERE id = $1', [user.id]);
  const u = rows[0];
  if (!u) return false;
  if (allow.includes(String(u.handle).toLowerCase())) return true;
  return false; // explicit allow-list only (a verified email is not a reason to see platform data)
}

const clamp = (v: unknown, min: number, max: number, d: number) => {
  const x = parseInt(String(v ?? ''), 10);
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d;
};

export const summary = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  if (!(await canViewGrowth(user))) { R.forbidden(res, 'Admin only'); return; }
  const days = clamp(req.query.days, 7, 180, 30);
  const weeks = clamp(req.query.weeks, 2, 26, 8);
  try {
    const [overview, funnel, retention] = await Promise.all([Q.overview(days), Q.funnel(days), Q.retention(weeks)]);
    R.ok(res, { generated_at: new Date().toISOString(), days, weeks, definitions: DEFINITIONS, overview, funnel, retention });
  } catch (err) {
    console.error('[Growth] summary failed:', (err as Error).message);
    R.serverError(res, 'Could not load growth analytics');
  }
};

export const weekly = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  if (!(await canViewGrowth(user))) { R.forbidden(res, 'Admin only'); return; }
  const weeks = clamp(req.query.weeks, 2, 26, 8);
  try {
    R.ok(res, { generated_at: new Date().toISOString(), weeks: await weeklyReport(weeks), definitions: DEFINITIONS });
  } catch (err) {
    console.error('[Growth] weekly failed:', (err as Error).message);
    R.serverError(res, 'Could not load the weekly report');
  }
};

const EVENTS = new Set(['engaged_session']);

/** Authenticated clients report that a real visit happened. Whitelisted; at most one per 30 minutes per user. */
export const track = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  const event = String(req.body?.event ?? '');
  if (!EVENTS.has(event)) { R.badRequest(res, 'Unknown event'); return; }
  try {
    await db.query(
      `INSERT INTO growth_events (user_id, event)
       SELECT $1::uuid, $2::varchar WHERE NOT EXISTS (
         SELECT 1 FROM growth_events WHERE user_id = $1::uuid AND event = $2::varchar AND created_at > NOW() - INTERVAL '30 minutes')`,
      [user.id, event],
    );
  } catch (err) {
    console.error('[Growth] track failed:', (err as Error).message);
  }
  R.noContent(res);
};

export const modules = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  if (!(await canViewGrowth(user))) { R.forbidden(res, 'Admin only'); return; }
  const days = clamp(req.query.days, 7, 180, 30);
  try {
    const [acquisition, referrals, content, communities, creators, churn] = await Promise.all([
      M.acquisition(days), M.referrals(days), M.content(days), M.communities(days), M.creators(days), M.churn(),
    ]);
    R.ok(res, { generated_at: new Date().toISOString(), days, acquisition, referrals, content, communities, creators, churn });
  } catch (err) {
    console.error('[Growth] modules failed:', (err as Error).message);
    R.serverError(res, 'Could not load growth modules');
  }
};

// ---- Attribution: where did this user come from? Written once, within 7 days of signup. ----
const label = (v: unknown, max: number): string | null => {
  const t = String(v ?? '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, max);
  return t || null;
};

export const attribution = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  const source = label(req.body?.source, 40) || 'direct';
  const medium = label(req.body?.medium, 40);
  const campaign = label(req.body?.campaign, 60);
  const ref = label(req.body?.ref, 30);
  try {
    await db.query(
      `WITH me AS (
         SELECT u.id, (SELECT r.id FROM users r WHERE r.handle = $5 AND r.id <> u.id AND r.is_deleted = FALSE LIMIT 1) AS referrer
           FROM users u WHERE u.id = $1::uuid AND u.created_at > NOW() - INTERVAL '7 days')
       INSERT INTO user_acquisition (user_id, source, medium, campaign, referrer_id)
       SELECT id, CASE WHEN referrer IS NOT NULL THEN 'referral' ELSE $2::varchar END, $3::varchar, $4::varchar, referrer FROM me
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id, source, medium, campaign, ref],
    );
  } catch (err) {
    console.error('[Growth] attribution failed:', (err as Error).message);
  }
  R.noContent(res);
};

// ---- AI recommendations: aggregate numbers only (no handles, no post text) go to the model. ----
let recCache: { at: number; days: number; text: string } | null = null;

export const recommendations = async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthedReq).user;
  if (!(await canViewGrowth(user))) { R.forbidden(res, 'Admin only'); return; }
  const cfg = aiConfig();
  if (!cfg.enabled || !cfg.apiKey) { R.badRequest(res, 'Nexus AI is not enabled on this server.'); return; }
  const days = clamp(req.body?.days ?? req.query.days, 7, 180, 30);
  if (recCache && recCache.days === days && Date.now() - recCache.at < 3600_000) { R.ok(res, { text: recCache.text, cached: true }); return; }
  try {
    const [overview, funnel, retention, acq, ref, content, churn] = await Promise.all([
      Q.overview(days), Q.funnel(days), Q.retention(8), M.acquisition(days), M.referrals(days), M.content(days), M.churn(),
    ]);
    const facts = {
      window_days: days, users: overview.totals, active: overview.active,
      funnel: funnel.steps.map((s) => ({ step: s.label, count: s.count, pct: s.pct_of_registered })),
      retention: retention.overall,
      sources: acq.sources, referrals: { signups: ref.referred_signups, activation_pct: ref.activation_pct },
      creators: { posters: content.posters, share_of_active_pct: content.creator_share_pct },
      churn: { churned: churn.churned, churn_pct: churn.churn_pct, at_risk: churn.at_risk, at_risk_creators: churn.at_risk_creators.length },
    };
    const provider = new AnthropicProvider(cfg.apiKey);
    const r = await provider.streamTurn({
      model: cfg.model, maxTokens: 700,
      system: 'You advise the founder of Nexus, a small Indian microblogging platform. Use ONLY the numbers given. Samples are small, so say when a number is too small to trust. ' +
              'Give 3 to 5 concrete recommendations, most valuable first. Each: one bold title line, then one or two sentences naming the number it is based on and one specific action. No preamble, no closing.',
      messages: [{ role: 'user', content: 'Growth data:\n' + JSON.stringify(facts) }],
    }, () => {});
    await chargeSpend((r.inputTokens * cfg.priceInPerMTok + r.outputTokens * cfg.priceOutPerMTok) / 1e6).catch(() => {});
    void logAiUsage({ feature: 'growth_recommendations', model: cfg.model, userId: (req as AuthedReq).user?.id, input: r.inputTokens, output: r.outputTokens });
    recCache = { at: Date.now(), days, text: r.text.trim() };
    R.ok(res, { text: recCache.text, cached: false });
  } catch (err) {
    console.error('[Growth] recommendations failed:', (err as Error).message);
    R.serverError(res, 'Could not generate recommendations');
  }
};
