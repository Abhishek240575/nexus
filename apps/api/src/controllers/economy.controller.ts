import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { earned, spent, POINT_RULES, type Q } from '../services/economy.service';

type AuthedReq = Request & { user: { id: string } };
const uid = (req: Request): string | null => (req as Partial<AuthedReq>).user?.id ?? null;
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

async function access(handle: string, userId: string | null) {
  const r = (await db.query(
    `SELECT c.id, c.name, c.is_private, c.owner_id, m.role,
            EXISTS (SELECT 1 FROM community_bans b WHERE b.community_id = c.id AND b.user_id = $2::uuid AND (b.expires_at IS NULL OR b.expires_at > NOW())) AS banned
       FROM communities c LEFT JOIN community_members m ON m.community_id = c.id AND m.user_id = $2::uuid WHERE LOWER(c.handle) = LOWER($1)`, [handle, userId])).rows[0];
  if (!r) return null;
  return { id: r.id as string, name: r.name as string, isPrivate: !!r.is_private, isMember: !!r.role, isOwner: r.role === 'owner', isMod: ['owner', 'moderator'].includes(r.role), banned: !!r.banned };
}

/** GET /api/economy/:handle  Rewards, rules and (if signed in as a member) your points. */
export const overview = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req); const a = await access(req.params.handle, userId);
  if (!a || (a.isPrivate && !a.isMember)) { R.notFound(res, 'Community not found'); return; }
  const rewards = (await db.query(`SELECT id, title, description, cost, stock, active FROM community_rewards WHERE community_id = $1 ${a.isMod ? '' : 'AND active = TRUE'} ORDER BY cost, created_at`, [a.id])).rows;
  let me = null as any; let mine: any[] = [];
  if (userId && a.isMember) {
    const e = (await earned(a.id, { userId }))[0]; const s = await spent(a.id, userId);
    const total = e?.earned ?? 0;
    me = { earned: total, spent: s, balance: Math.max(0, total - s), breakdown: { posts: e?.posts_pts ?? 0, likes: e?.likes_pts ?? 0, events: e?.events_pts ?? 0, notes: e?.notes_pts ?? 0 } };
    mine = (await db.query(`SELECT r.id, w.title, r.points_spent, r.status, r.created_at FROM community_redemptions r JOIN community_rewards w ON w.id = r.reward_id WHERE r.community_id = $1 AND r.user_id = $2 ORDER BY r.created_at DESC LIMIT 20`, [a.id, userId])).rows;
  }
  R.ok(res, { community: { name: a.name }, rules: POINT_RULES, rewards, me, my_redemptions: mine, is_mod: a.isMod, is_owner: a.isOwner, is_member: a.isMember });
};

/** GET /api/economy/:handle/leaderboard?period=all|30d  Ranked by points earned (spending does not lower your rank). */
export const leaderboard = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req); const a = await access(req.params.handle, userId);
  if (!a || (a.isPrivate && !a.isMember)) { R.notFound(res, 'Community not found'); return; }
  const since = req.query.period === '30d' ? new Date(Date.now() - 30 * 86_400_000) : null;
  const rows = (await earned(a.id, { since })).filter((r) => r.earned > 0).slice(0, 20);
  R.ok(res, rows.map((r, i) => ({ rank: i + 1, handle: r.handle, display_name: r.display_name, avatar_url: r.avatar_url, points: r.earned })));
};

/** POST /api/economy/:handle/rewards  { title, description?, cost, stock? }  (owner) */
export const createReward = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const a = await access(req.params.handle, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.isOwner) { R.forbidden(res, 'Only the community owner can manage rewards.'); return; }
  const b = req.body ?? {}; const title = String(b.title ?? '').trim(); const description = String(b.description ?? '').trim();
  const cost = Number(b.cost); const stock = b.stock === undefined || b.stock === null || b.stock === '' ? null : Number(b.stock);
  if (title.length < 3 || title.length > 80) { R.badRequest(res, 'Give the reward a title of 3-80 characters.'); return; }
  if (description.length > 300) { R.badRequest(res, 'The description can be up to 300 characters.'); return; }
  if (!Number.isInteger(cost) || cost < 1 || cost > 100000) { R.badRequest(res, 'The cost must be a whole number of points from 1 to 100000.'); return; }
  if (stock !== null && (!Number.isInteger(stock) || stock < 0 || stock > 100000)) { R.badRequest(res, 'Stock must be a whole number, or empty for unlimited.'); return; }
  const n = Number((await db.query('SELECT COUNT(*)::int AS c FROM community_rewards WHERE community_id = $1 AND active = TRUE', [a.id])).rows[0].c);
  if (n >= 20) { R.conflict(res, 'A community can have up to 20 active rewards. Retire one first.'); return; }
  const { rows } = await db.query('INSERT INTO community_rewards (community_id, title, description, cost, stock) VALUES ($1,$2,$3,$4,$5) RETURNING id', [a.id, title, description, cost, stock]);
  R.created(res, { id: rows[0].id });
};

/** DELETE /api/economy/:handle/rewards/:rewardId  Retires a reward (pending redemptions stay). */
export const retireReward = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const a = await access(req.params.handle, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.isOwner) { R.forbidden(res, 'Only the community owner can manage rewards.'); return; }
  if (!isUuid(req.params.rewardId)) { R.notFound(res, 'Reward not found'); return; }
  const r = await db.query('UPDATE community_rewards SET active = FALSE WHERE id = $1 AND community_id = $2 RETURNING id', [req.params.rewardId, a.id]);
  if (!r.rows[0]) { R.notFound(res, 'Reward not found'); return; }
  R.ok(res, { active: false });
};

/** POST /api/economy/:handle/rewards/:rewardId/redeem */
export const redeem = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const a = await access(req.params.handle, userId);
  if (!a || (a.isPrivate && !a.isMember)) { R.notFound(res, 'Community not found'); return; }
  if (!a.isMember) { R.forbidden(res, 'Join the community to redeem rewards.'); return; }
  if (a.banned) { R.forbidden(res, 'You cannot redeem rewards while banned from this community.'); return; }
  if (!isUuid(req.params.rewardId)) { R.notFound(res, 'Reward not found'); return; }
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${a.id}:${userId}`]);          // one redemption at a time per person, so two taps cannot overspend
    const q: Q = (s, p) => client.query(s, p);
    const w = (await client.query('SELECT id, title, cost, stock, active FROM community_rewards WHERE id = $1 AND community_id = $2 FOR UPDATE', [req.params.rewardId, a.id])).rows[0];
    if (!w || !w.active) { await client.query('ROLLBACK'); R.notFound(res, 'This reward is no longer available.'); return; }
    if (w.stock !== null && w.stock <= 0) { await client.query('ROLLBACK'); R.conflict(res, 'This reward is out of stock.'); return; }
    const e = (await earned(a.id, { userId, q }))[0]; const balance = (e?.earned ?? 0) - (await spent(a.id, userId, q));
    if (balance < w.cost) { await client.query('ROLLBACK'); R.badRequest(res, `You need ${w.cost} points; you have ${Math.max(0, balance)}.`); return; }
    if (w.stock !== null) await client.query('UPDATE community_rewards SET stock = stock - 1 WHERE id = $1', [w.id]);
    const ins = await client.query(`INSERT INTO community_redemptions (reward_id, community_id, user_id, points_spent) VALUES ($1,$2,$3,$4) RETURNING id`, [w.id, a.id, userId, w.cost]);
    await client.query(`INSERT INTO notifications (user_id, type, actor_id, message) SELECT m.user_id, 'system', $2, $3 FROM community_members m WHERE m.community_id = $1 AND m.role = 'owner'`,
      [a.id, userId, `A member redeemed "${w.title}" in ${a.name}. Open Points to fulfil it.`]);
    await client.query('COMMIT');
    R.created(res, { id: ins.rows[0].id, balance: balance - w.cost, status: 'pending' });
  } catch (err) { try { await client.query('ROLLBACK'); } catch { /* connection already gone */ } throw err; }
  finally { client.release(); }
};

/** GET /api/economy/:handle/redemptions  (owner/moderator) pending first */
export const listRedemptions = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const a = await access(req.params.handle, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.isMod) { R.forbidden(res, 'Only owners and moderators can see redemptions.'); return; }
  const { rows } = await db.query(
    `SELECT r.id, r.points_spent, r.status, r.created_at, r.resolved_at, w.title, u.handle FROM community_redemptions r
       JOIN community_rewards w ON w.id = r.reward_id JOIN users u ON u.id = r.user_id WHERE r.community_id = $1
      ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 50`, [a.id]);
  R.ok(res, rows);
};

/** POST /api/economy/:handle/redemptions/:id/resolve  { action: 'fulfill' | 'refund' }  (owner/moderator) */
export const resolveRedemption = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const a = await access(req.params.handle, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.isMod) { R.forbidden(res, 'Only owners and moderators can resolve redemptions.'); return; }
  const action = String(req.body?.action ?? ''); if (!['fulfill', 'refund'].includes(action)) { R.badRequest(res, "Choose 'fulfill' or 'refund'."); return; }
  if (!isUuid(req.params.id)) { R.notFound(res, 'Redemption not found'); return; }
  const next = action === 'fulfill' ? 'fulfilled' : 'refunded';
  const r = (await db.query(`UPDATE community_redemptions SET status = $3, resolved_at = NOW() WHERE id = $1 AND community_id = $2 AND status = 'pending' RETURNING user_id, reward_id`, [req.params.id, a.id, next])).rows[0];
  if (!r) { R.conflict(res, 'That redemption was already resolved, or does not exist.'); return; }
  if (next === 'refunded') await db.query('UPDATE community_rewards SET stock = stock + 1 WHERE id = $1 AND stock IS NOT NULL', [r.reward_id]);
  const title = (await db.query('SELECT title FROM community_rewards WHERE id = $1', [r.reward_id])).rows[0]?.title ?? 'reward';
  await db.query(`INSERT INTO notifications (user_id, type, actor_id, message) VALUES ($1,'system',$2,$3)`, [r.user_id, userId, next === 'fulfilled' ? `Your reward "${title}" in ${a.name} is ready.` : `Your redemption of "${title}" in ${a.name} was refunded. Your points are back.`]);
  R.ok(res, { status: next });
};
