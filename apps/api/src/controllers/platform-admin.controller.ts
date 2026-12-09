import { Request, Response } from 'express';
import { isTier } from '../config/verification';
import { db } from '../config/db';
import * as R from '../utils/response';
import { createNotification } from './notifications.controller';

/**
 * Platform admins are named explicitly (PLATFORM_ADMIN_HANDLES, else GROWTH_ADMIN_HANDLES).
 * A verified badge is NOT enough: verification itself is granted here.
 */
export const isPlatformAdmin = async (userId: string | undefined): Promise<boolean> => {
  if (!userId) return false;
  const list = (process.env.PLATFORM_ADMIN_HANDLES || process.env.GROWTH_ADMIN_HANDLES || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return false;
  const { rows } = await db.query('SELECT handle FROM users WHERE id = $1 AND is_deleted = FALSE AND suspended = FALSE', [userId]);
  return !!rows[0] && list.includes(String(rows[0].handle).toLowerCase());
};

/** Platform moderators: admins plus anyone in PLATFORM_MODERATOR_HANDLES. */
export const isPlatformModerator = async (userId: string | undefined): Promise<boolean> => {
  if (!userId) return false;
  if (await isPlatformAdmin(userId)) return true;
  const list = (process.env.PLATFORM_MODERATOR_HANDLES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return false;
  const { rows } = await db.query('SELECT handle FROM users WHERE id = $1 AND is_deleted = FALSE AND suspended = FALSE', [userId]);
  return !!rows[0] && list.includes(String(rows[0].handle).toLowerCase());
};

/** Express guards for routes that must never be open to ordinary users. */
export const requirePlatformAdmin = async (req: Request, res: Response, next: () => void): Promise<void> => {
  if (await isPlatformAdmin((req as any).user?.id)) { next(); return; }
  R.forbidden(res, 'Platform admins only');
};
export const requirePlatformModerator = async (req: Request, res: Response, next: () => void): Promise<void> => {
  if (await isPlatformModerator((req as any).user?.id)) { next(); return; }
  R.forbidden(res, 'Platform moderators only');
};

const gate = async (req: Request, res: Response): Promise<string | null> => {
  const uid = (req as any).user?.id as string | undefined;
  if (!(await isPlatformAdmin(uid))) { R.forbidden(res, 'Platform admins only'); return null; }
  return uid!;
};

const audit = (actorId: string, subjectUserId: string | null, action: string, details: unknown, ip?: string) =>
  db.query(`INSERT INTO audit_logs (user_id, actor_id, action, details, ip_address) VALUES ($1,$2,$3,$4,$5)`,
    [subjectUserId, actorId, action, JSON.stringify(details), (ip || '').slice(0, 45) || null]);

/** GET /api/admin/org-verification?status=pending|reviewed */
export const listOrgVerification = async (req: Request, res: Response): Promise<void> => {
  if (!(await gate(req, res))) return;
  const reviewed = req.query.status === 'reviewed';
  const { rows } = await db.query(
    `SELECT r.id, r.note, r.status, r.created_at, r.reviewed_at, r.review_note,
            o.id AS org_id, o.handle, o.name, o.org_type, r.requested_tier, o.verification_tier, o.website, o.description, o.avatar_url, o.verified,
            o.follower_count, o.post_count, o.created_at AS org_created_at,
            u.handle AS requested_by_handle, split_part(u.email, '@', 2) AS requester_email_domain,
            rv.handle AS reviewed_by_handle
       FROM org_verification_requests r
       JOIN organizations o ON o.id = r.org_id
       JOIN users u ON u.id = r.requested_by
       LEFT JOIN users rv ON rv.id = r.reviewed_by
      WHERE ${reviewed ? "r.status <> 'pending'" : "r.status = 'pending'"}
      ORDER BY ${reviewed ? 'r.reviewed_at DESC NULLS LAST' : 'r.created_at ASC'} LIMIT 100`);
  R.ok(res, rows);
};

/** POST /api/admin/org-verification/:id  { action: 'approve' | 'reject', note } */
export const reviewOrgVerification = async (req: Request, res: Response): Promise<void> => {
  const adminId = await gate(req, res); if (!adminId) return;
  const action = req.body?.action;
  if (action !== 'approve' && action !== 'reject') { R.badRequest(res, 'action must be approve or reject'); return; }
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
  if (action === 'reject' && !note) { R.badRequest(res, 'Give a reason so the organization knows what to fix.'); return; }
  if (action === 'approve' && req.body?.tier != null && !isTier(req.body.tier)) { R.badRequest(res, 'Unknown verification type.'); return; }
  const { rows } = await db.query(
    `UPDATE org_verification_requests SET status = $1, reviewed_by = $2, reviewed_at = NOW(), review_note = $3
      WHERE id = $4 AND status = 'pending' RETURNING org_id, requested_by, requested_tier`,
    [action === 'approve' ? 'approved' : 'rejected', adminId, note || null, req.params.id]);
  if (!rows[0]) { R.notFound(res, 'Request not found or already reviewed'); return; }
  const { org_id, requested_by } = rows[0];
  const grantedTier = action === 'approve' ? (isTier(req.body?.tier) ? req.body.tier : isTier(rows[0].requested_tier) ? rows[0].requested_tier : 'business') : null;
  if (action === 'approve') await db.query('UPDATE organizations SET verified = TRUE, verification_tier = $2 WHERE id = $1', [org_id, grantedTier]);
  const { rows: org } = await db.query('SELECT handle, name FROM organizations WHERE id = $1', [org_id]);
  await audit(adminId, requested_by, action === 'approve' ? 'org_verification_approved' : 'org_verification_rejected',
    { org_id, handle: org[0]?.handle, name: org[0]?.name, request_id: req.params.id, tier: grantedTier, note: note || null }, req.ip);
  await createNotification({ user_id: requested_by, type: 'system', actor_id: adminId }).catch(() => undefined);
  R.ok(res, { status: action === 'approve' ? 'approved' : 'rejected' });
};

/** POST /api/admin/orgs/:handle/unverify  { note } — removes a badge, e.g. after misuse. */
export const unverifyOrg = async (req: Request, res: Response): Promise<void> => {
  const adminId = await gate(req, res); if (!adminId) return;
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
  if (!note) { R.badRequest(res, 'Give a reason for removing verification.'); return; }
  const { rows } = await db.query(
    `UPDATE organizations SET verified = FALSE, verification_tier = NULL WHERE LOWER(handle) = LOWER($1) AND verified = TRUE RETURNING id, handle, name, owner_id`, [req.params.handle]);
  if (!rows[0]) { R.notFound(res, 'No verified organization with that handle'); return; }
  await audit(adminId, rows[0].owner_id, 'org_verification_removed', { org_id: rows[0].id, handle: rows[0].handle, name: rows[0].name, note }, req.ip);
  await createNotification({ user_id: rows[0].owner_id, type: 'system', actor_id: adminId }).catch(() => undefined);
  R.ok(res, { verified: false });
};

/** GET /api/admin/audit?action=org_verification — recent audit entries for the admin screen. */
export const auditTrail = async (req: Request, res: Response): Promise<void> => {
  if (!(await gate(req, res))) return;
  const prefix = typeof req.query.action === 'string' ? req.query.action.replace(/[^a-z_]/g, '') : 'org_verification';
  const { rows } = await db.query(
    `SELECT a.id, a.action, a.details, a.created_at, actor.handle AS actor_handle
       FROM audit_logs a LEFT JOIN users actor ON actor.id = a.actor_id
      WHERE a.action LIKE $1 || '%' ORDER BY a.created_at DESC LIMIT 100`, [prefix]);
  R.ok(res, rows);
};

/** GET /api/admin/me — lets the app show admin links only to admins. */
export const adminMe = async (req: Request, res: Response): Promise<void> => {
  const uid = (req as any).user?.id;
  R.ok(res, { platform_admin: await isPlatformAdmin(uid), platform_moderator: await isPlatformModerator(uid) });
};
