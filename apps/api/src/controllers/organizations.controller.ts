import { Request, Response } from 'express';
import { db } from '../config/db';
import { isTier, tierForType } from '../config/verification';
import * as R from '../utils/response';
import { POST_PUBLIC, likePattern } from '../nexus-ai/tools/visibility';

interface AuthReq extends Request { user: { id: string; handle: string } }
const uid = (req: Request) => (req as AuthReq).user.id;

export const ORG_TYPES = ['brand', 'ngo', 'education', 'government', 'media', 'startup'] as const;
const HANDLE_RE = /^[a-z0-9_]{3,30}$/;
const RESERVED = new Set(['admin', 'nexus', 'deemona', 'support', 'help', 'official', 'new', 'mine', 'search', 'api']);
const MAX_ORGS_PER_USER = 3;
const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  return t || null;
};
const cleanUrl = (v: unknown): string | null => {
  const t = clean(v, 300);
  if (!t) return null;
  try { const u = new URL(t); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null; } catch { return null; }
};

/** The caller's role in an org: 'owner' | 'admin' | 'member' | null. */
const roleOf = async (orgId: string, userId: string): Promise<string | null> => {
  const { rows } = await db.query('SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2', [orgId, userId]);
  return rows[0]?.role ?? null;
};
const isManager = (role: string | null) => role === 'owner' || role === 'admin';
const findOrg = async (handle: string) => (await db.query('SELECT * FROM organizations WHERE handle = $1', [String(handle).toLowerCase()])).rows[0];

export const createOrg = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req);
  const handle = String(req.body?.handle ?? '').toLowerCase().trim();
  const name = clean(req.body?.name, 100);
  const orgType = String(req.body?.org_type ?? 'brand');

  if (!HANDLE_RE.test(handle)) { R.badRequest(res, 'Handle must be 3 to 30 characters: lowercase letters, numbers and underscores.'); return; }
  if (RESERVED.has(handle)) { R.badRequest(res, 'That handle is reserved.'); return; }
  if (!name) { R.badRequest(res, 'Please give the organization a name.'); return; }
  if (!(ORG_TYPES as readonly string[]).includes(orgType)) { R.badRequest(res, 'Unknown organization type.'); return; }

  const owned = await db.query('SELECT COUNT(*)::int AS c FROM organizations WHERE owner_id = $1', [userId]);
  if (owned.rows[0].c >= MAX_ORGS_PER_USER) { R.badRequest(res, `You can own up to ${MAX_ORGS_PER_USER} organizations.`); return; }

  // Org handles may not collide with people's handles (prevents impersonating a person's name).
  const taken = await db.query('SELECT 1 FROM organizations WHERE handle = $1 UNION ALL SELECT 1 FROM users WHERE handle = $1', [handle]);
  if (taken.rows[0]) { R.conflict(res, 'Handle already taken'); return; }

  const { rows } = await db.query(
    `INSERT INTO organizations (handle, name, description, org_type, website, owner_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [handle, name, clean(req.body?.description, 600), orgType, cleanUrl(req.body?.website), userId],
  );
  await db.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,'owner')`, [rows[0].id, userId]);
  R.created(res, rows[0]);
};

export const getOrg = async (req: Request, res: Response): Promise<void> => {
  const viewerId = (req as any).user?.id || null;
  const { rows } = await db.query(
    `SELECT o.*, u.handle AS owner_handle, u.display_name AS owner_name,
            EXISTS(SELECT 1 FROM org_follows WHERE org_id = o.id AND user_id = $2::uuid) AS is_following,
            (SELECT role FROM org_members WHERE org_id = o.id AND user_id = $2::uuid) AS my_role,
            (SELECT COUNT(*)::int FROM org_members WHERE org_id = o.id) AS member_count,
            (SELECT status FROM org_verification_requests r WHERE r.org_id = o.id ORDER BY r.id DESC LIMIT 1) AS verification_status,
            (SELECT review_note FROM org_verification_requests r WHERE r.org_id = o.id ORDER BY r.id DESC LIMIT 1) AS verification_note
       FROM organizations o JOIN users u ON u.id = o.owner_id WHERE o.handle = $1`,
    [String(req.params.handle).toLowerCase(), viewerId],
  );
  if (!rows[0]) { R.notFound(res, 'Organization not found'); return; }
  const o = rows[0];
  if (!isManager(o.my_role)) { delete o.verification_status; delete o.verification_note; } // only managers see review status
  R.ok(res, o);
};

export const myOrgs = async (req: Request, res: Response): Promise<void> => {
  const { rows } = await db.query(
    `SELECT o.id, o.handle, o.name, o.avatar_url, o.verified, o.verification_tier, o.org_type, m.role
       FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE m.user_id = $1 ORDER BY o.name`, [uid(req)]);
  R.ok(res, rows);
};

export const updateOrg = async (req: Request, res: Response): Promise<void> => {
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  if (!isManager(await roleOf(org.id, uid(req)))) { R.forbidden(res, 'Not authorized'); return; }
  const b = req.body ?? {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
  const name = has('name') ? clean(b.name, 100) : org.name;
  if (!name) { R.badRequest(res, 'Name cannot be empty.'); return; }
  const { rows } = await db.query(
    `UPDATE organizations SET name=$1, description=$2, website=$3, avatar_url=$4, cover_url=$5 WHERE id=$6 RETURNING *`,
    [name,
     has('description') ? clean(b.description, 600) : org.description,
     has('website') ? cleanUrl(b.website) : org.website,
     has('avatar_url') ? cleanUrl(b.avatar_url) : org.avatar_url,
     has('cover_url') ? cleanUrl(b.cover_url) : org.cover_url, org.id],
  );
  R.ok(res, rows[0]);
};

export const followOrg = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req);
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  const del = await db.query('DELETE FROM org_follows WHERE org_id=$1 AND user_id=$2', [org.id, userId]);
  let following = false;
  if (!(del.rowCount && del.rowCount > 0)) {
    await db.query('INSERT INTO org_follows (org_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [org.id, userId]);
    following = true;
  }
  // Recount instead of +1/-1 so the number can never drift.
  const c = await db.query(
    'UPDATE organizations SET follower_count = (SELECT COUNT(*) FROM org_follows WHERE org_id = $1) WHERE id = $1 RETURNING follower_count', [org.id]);
  R.ok(res, { following, follower_count: c.rows[0].follower_count });
};

export const searchOrgs = async (req: Request, res: Response): Promise<void> => {
  const q = clean(req.query.q, 60) ?? '';
  const { rows } = await db.query(
    `SELECT id, handle, name, description, avatar_url, org_type, verified, verification_tier, follower_count FROM organizations
      WHERE ($1 = '' OR handle ILIKE $2 ESCAPE '\\' OR name ILIKE $2 ESCAPE '\\')
      ORDER BY verified DESC, follower_count DESC, created_at DESC LIMIT 30`,
    [q, likePattern(q)],
  );
  R.ok(res, rows);
};

/** Posts made AS the organization, visible to everyone under the same rules as the public feed. */
export const getOrgFeed = async (req: Request, res: Response): Promise<void> => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  const cursor = (req.query.cursor as string) || null;
  const viewerId = (req as any).user?.id || null;
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  const { rows } = await db.query(
    `SELECT p.id, p.content, p.media_urls, p.reply_to_id, p.quote_of_id, p.community_id, p.likes_count, p.reposts_count, p.replies_count,
            p.views_count, p.created_at, p.language, p.is_exclusive, p.has_warning, p.warning_reason, p.edited_at, p.has_poll, p.has_note, p.thread_root_id, p.thread_pos, p.thread_len, p.is_published, p.user_id,
            u.handle AS author_handle, u.display_name AS author_name, u.avatar_url AS author_avatar, u.verified AS author_verified,
            u.premium_tier AS author_tier, u.is_journalist AS author_is_journalist,
            EXISTS(SELECT 1 FROM likes     WHERE user_id = $4::uuid AND post_id = p.id) AS is_liked,
            EXISTS(SELECT 1 FROM reposts   WHERE user_id = $4::uuid AND post_id = p.id) AS is_reposted,
            EXISTS(SELECT 1 FROM bookmarks WHERE user_id = $4::uuid AND post_id = p.id) AS is_bookmarked
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.org_id = $1 AND ${POST_PUBLIC} AND p.reply_to_id IS NULL
        AND ($3::timestamptz IS NULL OR p.created_at < $3::timestamptz)
      ORDER BY p.created_at DESC LIMIT $2`,
    [org.id, limit, cursor, viewerId],
  );
  R.ok(res, { data: rows, next_cursor: rows.length === limit ? rows[rows.length - 1].created_at : null, has_more: rows.length === limit });
};

export const listMembers = async (req: Request, res: Response): Promise<void> => {
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  const { rows } = await db.query(
    `SELECT u.handle, u.display_name, u.avatar_url, u.verified, m.role FROM org_members m JOIN users u ON u.id = m.user_id
      WHERE m.org_id = $1 AND u.is_deleted = FALSE ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at`, [org.id]);
  R.ok(res, rows);
};

export const addMember = async (req: Request, res: Response): Promise<void> => {
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  const myRole = await roleOf(org.id, uid(req));
  if (!isManager(myRole)) { R.forbidden(res, 'Not authorized'); return; }
  const role = String(req.body?.role ?? 'member');
  if (!['admin', 'member'].includes(role)) { R.badRequest(res, 'Role must be admin or member.'); return; }
  if (role === 'admin' && myRole !== 'owner') { R.forbidden(res, 'Only the owner can add admins.'); return; }
  const u = await db.query('SELECT id FROM users WHERE handle = $1 AND is_deleted = FALSE AND suspended = FALSE', [String(req.body?.handle ?? '').toLowerCase().replace(/^@/, '')]);
  if (!u.rows[0]) { R.notFound(res, 'No user with that handle.'); return; }
  const existing = await roleOf(org.id, u.rows[0].id);
  if (existing === 'owner') { R.badRequest(res, 'That person is the owner.'); return; }
  if (existing === 'admin' && myRole !== 'owner') { R.forbidden(res, 'Only the owner can change an admin.'); return; }
  await db.query(
    `INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
    [org.id, u.rows[0].id, role]);
  R.ok(res, { added: true });
};

export const removeMember = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req);
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  const target = await db.query('SELECT id FROM users WHERE handle = $1', [String(req.params.userHandle).toLowerCase()]);
  if (!target.rows[0]) { R.notFound(res, 'User not found'); return; }
  const targetRole = await roleOf(org.id, target.rows[0].id);
  if (!targetRole) { R.notFound(res, 'Not a member'); return; }
  if (targetRole === 'owner') { R.badRequest(res, 'The owner cannot be removed.'); return; }
  const myRole = await roleOf(org.id, userId);
  const self = target.rows[0].id === userId;
  const allowed = self || myRole === 'owner' || (myRole === 'admin' && targetRole === 'member');
  if (!allowed) { R.forbidden(res, 'Not authorized'); return; }
  await db.query('DELETE FROM org_members WHERE org_id = $1 AND user_id = $2', [org.id, target.rows[0].id]);
  R.noContent(res);
};

export const analytics = async (req: Request, res: Response): Promise<void> => {
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  if (!isManager(await roleOf(org.id, uid(req)))) { R.forbidden(res, 'Only organization admins can see analytics.'); return; }
  const days = Math.min(Math.max(parseInt(String(req.query.days ?? ''), 10) || 30, 7), 180);
  const IST = (c: string) => `(${c} AT TIME ZONE 'Asia/Kolkata')::date`;
  const [tot, series, posts, top] = await Promise.all([
    db.query(
      `SELECT (SELECT COUNT(*)::int FROM org_follows WHERE org_id = $1) AS followers,
              (SELECT COUNT(*)::int FROM org_follows WHERE org_id = $1 AND created_at >= NOW() - ($2::int || ' days')::interval) AS new_followers,
              (SELECT COUNT(*)::int FROM org_follows WHERE org_id = $1 AND created_at >= NOW() - ($2::int * 2 || ' days')::interval
                  AND created_at < NOW() - ($2::int || ' days')::interval) AS prev_new_followers`, [org.id, days]),
    db.query(
      `WITH d AS (SELECT generate_series(${IST('NOW()')} - ($2::int - 1), ${IST('NOW()')}, '1 day')::date AS day)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COUNT(f.user_id)::int AS new_followers
         FROM d LEFT JOIN org_follows f ON f.org_id = $1 AND ${IST('f.created_at')} = d.day GROUP BY d.day ORDER BY d.day`, [org.id, days]),
    db.query(
      `SELECT COUNT(*)::int AS posts, COALESCE(SUM(views_count),0)::int AS views, COALESCE(SUM(likes_count),0)::int AS likes,
              COALESCE(SUM(reposts_count),0)::int AS reposts, COALESCE(SUM(replies_count),0)::int AS replies
         FROM posts WHERE org_id = $1 AND is_published = TRUE AND reply_to_id IS NULL AND created_at >= NOW() - ($2::int || ' days')::interval`, [org.id, days]),
    db.query(
      `SELECT id, LEFT(REGEXP_REPLACE(content, '\\s+', ' ', 'g'), 140) AS snippet, views_count AS views, likes_count AS likes, reposts_count AS reposts, replies_count AS replies, created_at
         FROM posts WHERE org_id = $1 AND is_published = TRUE AND reply_to_id IS NULL AND created_at >= NOW() - ($2::int || ' days')::interval
        ORDER BY (likes_count + 2 * reposts_count + 2 * replies_count) DESC, created_at DESC LIMIT 5`, [org.id, days]),
  ]);
  const p = posts.rows[0]; const eng = p.likes + p.reposts + p.replies;
  R.ok(res, {
    days, followers: tot.rows[0].followers, new_followers: tot.rows[0].new_followers, prev_new_followers: tot.rows[0].prev_new_followers,
    posts: p.posts, views: p.views, engagement: eng, likes: p.likes, reposts: p.reposts, replies: p.replies,
    engagement_rate_pct: p.views > 0 ? Math.round((eng / p.views) * 1000) / 10 : null,
    series: series.rows, top_posts: top.rows,
  });
};

export const requestVerification = async (req: Request, res: Response): Promise<void> => {
  const org = await findOrg(req.params.handle);
  if (!org) { R.notFound(res, 'Organization not found'); return; }
  if ((await roleOf(org.id, uid(req))) !== 'owner') { R.forbidden(res, 'Only the owner can request verification.'); return; }
  if (org.verified) { R.badRequest(res, 'Already verified.'); return; }
  const note = clean(req.body?.note, 1000);
  if (!note) { R.badRequest(res, 'Tell us how we can confirm this organization (official website, email domain, registration).'); return; }
  const wanted = req.body?.tier;
  if (wanted != null && wanted !== '' && !isTier(wanted)) { R.badRequest(res, 'Unknown verification type.'); return; }
  const tier = wanted ? String(wanted) : tierForType(org.org_type);
  const r = await db.query(
    `INSERT INTO org_verification_requests (org_id, requested_by, note, requested_tier) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [org.id, uid(req), note, tier]);
  if (!r.rows[0]) { R.conflict(res, 'A request is already waiting for review.'); return; }
  R.created(res, { status: 'pending' });
};
