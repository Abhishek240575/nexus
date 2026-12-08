import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { DEFINITIONS } from './definitions';
import * as Q from './queries';

type AuthedReq = Request & { user: { id: string; handle?: string } };

/** Same rule as the existing admin panel (verified creator), plus an explicit allow-list in GROWTH_ADMIN_HANDLES. */
async function canViewGrowth(user: { id: string; handle?: string }): Promise<boolean> {
  const allow = (process.env.GROWTH_ADMIN_HANDLES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const { rows } = await db.query('SELECT handle, verified, premium_tier FROM users WHERE id = $1', [user.id]);
  const u = rows[0];
  if (!u) return false;
  if (allow.includes(String(u.handle).toLowerCase())) return true;
  return u.verified === true && u.premium_tier === 'creator';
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
