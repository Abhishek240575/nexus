import { getReputation, MIN_TRUST_TO_CREATE_COMMUNITY } from '../services/reputation.service';
import { Request, Response } from 'express';
import { db }  from '../config/db';
import * as R  from '../utils/response';
import { AuthenticatedRequest } from '../types';
import crypto from 'crypto';
import { createNotification } from './notifications.controller';

/** Who the viewer is in a community. Private content is only for members. */
const accessFor = async (slug: string, userId: string | null) => {
  const { rows } = await db.query(
    `SELECT c.id, c.is_private, c.owner_id, m.role,
            EXISTS (SELECT 1 FROM community_bans b WHERE b.community_id = c.id AND b.user_id = $2::uuid
                     AND (b.expires_at IS NULL OR b.expires_at > NOW())) AS banned
       FROM communities c LEFT JOIN community_members m ON m.community_id = c.id AND m.user_id = $2::uuid
      WHERE c.handle = $1`, [String(slug).toLowerCase(), userId]);
  const r = rows[0];
  if (!r) return null;
  const isMember = !!r.role;
  return { id: r.id as string, isPrivate: !!r.is_private, isMember, isMod: ['owner', 'moderator'].includes(r.role), banned: !!r.banned,
           canRead: !r.is_private || isMember };
};

/** An invite is usable if it is for this community, isn't revoked/expired/used up, and (if personal) is for this user. */
const usableInvite = async (communityId: string, code: string, userId: string) => {
  const { rows } = await db.query(
    `SELECT * FROM community_invites WHERE code = $1 AND community_id = $2 AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > NOW()) AND (max_uses IS NULL OR uses < max_uses)
        AND (invited_user_id IS NULL OR invited_user_id = $3::uuid)`, [String(code).slice(0, 32), communityId, userId]);
  return rows[0] ?? null;
};


// ─── Get all communities (discovery) ─────────────────────────────────────────
export const getCommunities = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user?.id || null;
  const limit  = Math.min(Number(req.query.limit) || 20, 50);
  const q      = (req.query.q as string) || null;

  const { rows } = await db.query(
    `SELECT c.*, c.handle AS slug, c.member_count AS members_count,
            u.handle AS owner_handle, u.display_name AS owner_name,
            EXISTS(SELECT 1 FROM community_members WHERE community_id = c.id AND user_id = $1::uuid) AS is_member
     FROM communities c
     JOIN users u ON u.id = c.owner_id
     WHERE ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%' OR c.description ILIKE '%' || $2 || '%')
       AND (c.is_private = FALSE OR EXISTS(SELECT 1 FROM community_members WHERE community_id = c.id AND user_id = $1::uuid))
     ORDER BY c.member_count DESC
     LIMIT $3`,
    [userId, q, limit]
  );
  R.ok(res, rows);
};

// ─── Get single community ─────────────────────────────────────────────────────
export const getCommunity = async (req: Request, res: Response): Promise<void> => {
  const { slug } = req.params;
  const userId   = (req as any).user?.id || null;

  const { rows } = await db.query(
    `SELECT c.*, c.handle AS slug, c.member_count AS members_count,
            u.handle AS owner_handle, u.display_name AS owner_name, u.avatar_url AS owner_avatar,
            EXISTS(SELECT 1 FROM community_members WHERE community_id = c.id AND user_id = $2::uuid) AS is_member,
            (SELECT role FROM community_members WHERE community_id = c.id AND user_id = $2::uuid) AS my_role
     FROM communities c JOIN users u ON u.id = c.owner_id
     WHERE c.handle = $1`,
    [slug, userId]
  );
  if (!rows[0]) { R.notFound(res, 'Community not found'); return; }
  const c = rows[0];
  if (c.is_private && !c.is_member) {
    // Outsiders see only the cover of a private community, plus where their request or invite stands.
    const reqRow = userId ? (await db.query(
      `SELECT status FROM community_join_requests WHERE community_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1`, [c.id, userId])).rows[0] : null;
    const code = typeof req.query.invite === 'string' ? req.query.invite : '';
    const invite = userId && code ? await usableInvite(c.id, code, userId) : null;
    R.ok(res, {
      id: c.id, slug: c.slug, handle: c.handle, name: c.name, description: c.description, is_private: true,
      members_count: c.members_count, member_count: c.member_count, is_member: false, my_role: null,
      my_request_status: reqRow?.status ?? null, invite_valid: code ? !!invite : undefined, limited: true,
    });
    return;
  }
  R.ok(res, c);
};


// ─── Create community ─────────────────────────────────────────────────────────
export const createCommunity = async (req: Request, res: Response): Promise<void> => {
  const { id: userId } = (req as AuthenticatedRequest).user;
  const { name, slug, description, is_private = false } = req.body;

  const rep = await getReputation(userId).catch(() => null);
  if (rep && rep.trust < MIN_TRUST_TO_CREATE_COMMUNITY) {
    R.forbidden(res, 'Creating communities is paused on your account because of recent moderation actions. Your Trust score recovers over time; see Reputation for details.'); return;
  }
  const existing = await db.query('SELECT id FROM communities WHERE handle = $1', [slug]);
  if (existing.rows[0]) { R.conflict(res, 'Slug already taken'); return; }

  const { rows } = await db.query(
    `INSERT INTO communities (owner_id, name, handle, description, is_private)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [userId, name, slug.toLowerCase(), description || null, is_private]
  );

  // Auto-join as owner
  await db.query(
    `INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'owner')`,
    [rows[0].id, userId]
  );

  R.created(res, rows[0]);
};

// ─── Update community (branding requires Enterprise tier) ───────────────────
export const updateCommunity = async (req: Request, res: Response): Promise<void> => {
  const { id: userId } = (req as AuthenticatedRequest).user;
  const { slug }        = req.params;
  const { name, description, brand_color, brand_logo_url } = req.body;

  const { rows: communityRows } = await db.query(
    `SELECT c.id, c.owner_id FROM communities c WHERE c.handle = $1`, [slug]
  );
  if (!communityRows[0]) { R.notFound(res, 'Community not found'); return; }
  if (communityRows[0].owner_id !== userId) { R.forbidden(res, 'Only the community owner can edit this'); return; }

  // ─── Branding fields require Enterprise tier on the owner's account ────────
  const wantsBranding = brand_color !== undefined || brand_logo_url !== undefined;
  if (wantsBranding) {
    const { rows: tierRow } = await db.query('SELECT premium_tier FROM users WHERE id = $1', [userId]);
    if (tierRow[0]?.premium_tier !== 'enterprise') {
      R.forbidden(res, 'Custom community branding requires an Enterprise subscription. Upgrade at /premium.');
      return;
    }
  }

  if (brand_color && !/^#[0-9a-fA-F]{6}$/.test(brand_color)) { R.badRequest(res, 'Brand colour must look like #1d9bf0'); return; }
  if (brand_logo_url && !/^https:\/\/\S{1,500}$/.test(brand_logo_url)) { R.badRequest(res, 'Logo must be an https:// link'); return; }
  const { rows } = await db.query(
    `UPDATE communities SET
       name             = COALESCE($1, name),
       description      = COALESCE($2, description),
       brand_color      = COALESCE($3, brand_color),
       brand_logo_url   = COALESCE($4, brand_logo_url),
       is_premium_community = (brand_color IS NOT NULL OR $3 IS NOT NULL OR brand_logo_url IS NOT NULL OR $4 IS NOT NULL)
     WHERE id = $5 RETURNING *`,
    [name || null, description || null, brand_color || null, brand_logo_url || null, communityRows[0].id]
  );

  R.ok(res, { ...rows[0], slug: rows[0].handle, members_count: rows[0].member_count });
};

// ─── Join / leave community ───────────────────────────────────────────────────
const syncMemberCount = (communityId: string) => db.query(
  'UPDATE communities SET member_count = (SELECT count(*) FROM community_members WHERE community_id = $1) WHERE id = $1',
  [communityId]
);

/**
 * POST /:slug/join — toggles membership.
 * Member → leaves (owner can't). Public → joins. Private → joins only with a valid invite code
 * (body.invite); otherwise files a join request for moderators, or cancels a pending one.
 */
export const joinCommunity = async (req: Request, res: Response): Promise<void> => {
  const { id: userId } = (req as AuthenticatedRequest).user;
  const a = await accessFor(req.params.slug, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }

  if (a.isMember) {
    const { rows } = await db.query('SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2', [a.id, userId]);
    if (rows[0]?.role === 'owner') { R.badRequest(res, 'Owner cannot leave'); return; }
    await db.query('DELETE FROM community_members WHERE community_id = $1 AND user_id = $2', [a.id, userId]);
    await syncMemberCount(a.id);
    R.ok(res, { member: false });
    return;
  }
  if (a.banned) { R.forbidden(res, 'You are banned from this community'); return; }

  const join = async () => {
    await db.query(`INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`, [a.id, userId]);
    await db.query(`UPDATE community_join_requests SET status = 'approved', reviewed_at = NOW() WHERE community_id = $1 AND user_id = $2 AND status = 'pending'`, [a.id, userId]);
    await syncMemberCount(a.id);
  };
  if (!a.isPrivate) { await join(); R.ok(res, { member: true }); return; }

  const code = typeof req.body?.invite === 'string' ? req.body.invite.trim() : '';
  if (code) {
    // Claim one use atomically so a limited invite can't be over-used by parallel requests.
    const { rows } = await db.query(
      `UPDATE community_invites SET uses = uses + 1
        WHERE code = $1 AND community_id = $2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())
          AND (max_uses IS NULL OR uses < max_uses) AND (invited_user_id IS NULL OR invited_user_id = $3::uuid)
        RETURNING id`, [code.slice(0, 32), a.id, userId]);
    if (!rows[0]) { R.badRequest(res, 'This invite link is invalid, expired or already used.'); return; }
    await join();
    R.ok(res, { member: true });
    return;
  }

  const pending = await db.query(`SELECT id FROM community_join_requests WHERE community_id = $1 AND user_id = $2 AND status = 'pending'`, [a.id, userId]);
  if (pending.rows[0]) {
    await db.query(`UPDATE community_join_requests SET status = 'cancelled' WHERE id = $1`, [pending.rows[0].id]);
    R.ok(res, { member: false, requested: false });
    return;
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 300) : null;
  await db.query(`INSERT INTO community_join_requests (community_id, user_id, message) VALUES ($1, $2, $3)`, [a.id, userId, message || null]);
  R.ok(res, { member: false, requested: true });
};


// ─── Get community posts ──────────────────────────────────────────────────────
export const getCommunityPosts = async (req: Request, res: Response): Promise<void> => {
  const { slug } = req.params;
  const userId   = (req as any).user?.id || null;
  const limit    = Math.min(Number(req.query.limit) || 20, 50);
  const cursor   = (req.query.cursor as string) || null;

  const a = await accessFor(slug, userId);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.canRead) { R.forbidden(res, 'This community is private. Join to see its posts.'); return; }
  const comm = [{ id: a.id }];

  const { rows } = await db.query(
    `SELECT p.*,
            u.handle AS author_handle, u.display_name AS author_name,
            u.avatar_url AS author_avatar, u.verified AS author_verified,
            EXISTS(SELECT 1 FROM likes   WHERE user_id = $3::uuid AND post_id = p.id) AS is_liked,
            EXISTS(SELECT 1 FROM reposts WHERE user_id = $3::uuid AND post_id = p.id) AS is_reposted
     FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.community_id = $1 AND p.is_published = TRUE AND p.reply_to_id IS NULL
       AND (p.scheduled_at IS NULL OR p.scheduled_at <= NOW()) AND u.suspended = FALSE AND u.is_deleted = FALSE
       AND ($4::timestamptz IS NULL OR p.created_at < $4::timestamptz)
     ORDER BY p.created_at DESC
     LIMIT $2`,
    [comm[0].id, limit, userId, cursor]
  );

  R.ok(res, {
    data:        rows,
    next_cursor: rows.length === limit ? rows[rows.length - 1].created_at : null,
    has_more:    rows.length === limit,
  });
};

// ─── Get community members ────────────────────────────────────────────────────
export const getCommunityMembers = async (req: Request, res: Response): Promise<void> => {
  const { slug } = req.params;
  const limit    = Math.min(Number(req.query.limit) || 20, 50);

  const a = await accessFor(slug, (req as any).user?.id || null);
  if (!a) { R.notFound(res, 'Community not found'); return; }
  if (!a.canRead) { R.forbidden(res, 'This community is private.'); return; }
  const comm = [{ id: a.id }];

  const { rows } = await db.query(
    `SELECT u.id, u.handle, u.display_name, u.avatar_url, u.verified,
            cm.role, cm.joined_at
     FROM community_members cm JOIN users u ON u.id = cm.user_id
     WHERE cm.community_id = $1
     ORDER BY CASE cm.role WHEN 'owner' THEN 1 WHEN 'moderator' THEN 2 ELSE 3 END, cm.joined_at
     LIMIT $2`,
    [comm[0].id, limit]
  );
  R.ok(res, rows);
};

// ─── Join requests and invites (moderators) ─────────────────────────────────
const modGate = async (req: Request, res: Response) => {
  const userId = (req as AuthenticatedRequest).user.id;
  const a = await accessFor(req.params.slug, userId);
  if (!a) { R.notFound(res, 'Community not found'); return null; }
  if (!a.isMod) { R.forbidden(res, 'Moderators only'); return null; }
  return { ...a, userId };
};

export const listJoinRequests = async (req: Request, res: Response): Promise<void> => {
  const a = await modGate(req, res); if (!a) return;
  const { rows } = await db.query(
    `SELECT r.id, r.message, r.created_at, u.id AS user_id, u.handle, u.display_name, u.avatar_url, u.verified, u.bio
       FROM community_join_requests r JOIN users u ON u.id = r.user_id
      WHERE r.community_id = $1 AND r.status = 'pending' ORDER BY r.created_at LIMIT 100`, [a.id]);
  R.ok(res, rows);
};

export const reviewJoinRequest = async (req: Request, res: Response): Promise<void> => {
  const a = await modGate(req, res); if (!a) return;
  const action = req.body?.action;
  if (action !== 'approve' && action !== 'reject') { R.badRequest(res, 'action must be approve or reject'); return; }
  const { rows } = await db.query(
    `UPDATE community_join_requests SET status = $1, reviewed_by = $2, reviewed_at = NOW()
      WHERE id = $3 AND community_id = $4 AND status = 'pending' RETURNING user_id`,
    [action === 'approve' ? 'approved' : 'rejected', a.userId, req.params.requestId, a.id]);
  if (!rows[0]) { R.notFound(res, 'Request not found or already handled'); return; }
  if (action === 'approve') {
    await db.query(`INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`, [a.id, rows[0].user_id]);
    await syncMemberCount(a.id);
  }
  await createNotification({ user_id: rows[0].user_id, type: action === 'approve' ? 'community_invite' : 'system', actor_id: a.userId }).catch(() => undefined);
  R.ok(res, { status: action === 'approve' ? 'approved' : 'rejected' });
};

export const createInvite = async (req: Request, res: Response): Promise<void> => {
  const a = await modGate(req, res); if (!a) return;
  const { handle, max_uses, expires_in_days } = req.body ?? {};
  let invitedUserId: string | null = null;
  if (handle) {
    const { rows } = await db.query('SELECT id FROM users WHERE LOWER(handle) = LOWER($1) AND is_deleted = FALSE', [String(handle).replace(/^@/, '')]);
    if (!rows[0]) { R.notFound(res, 'No user with that handle'); return; }
    invitedUserId = rows[0].id;
  }
  const uses = max_uses == null || max_uses === '' ? null : Math.max(1, Math.min(1000, parseInt(String(max_uses), 10) || 1));
  const days = expires_in_days == null || expires_in_days === '' ? 7 : Math.max(1, Math.min(90, parseInt(String(expires_in_days), 10) || 7));
  const code = crypto.randomBytes(12).toString('base64url');
  const { rows } = await db.query(
    `INSERT INTO community_invites (community_id, code, created_by, invited_user_id, max_uses, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + make_interval(days => $6)) RETURNING id, code, max_uses, uses, expires_at, created_at`,
    [a.id, code, a.userId, invitedUserId, invitedUserId ? 1 : uses, days]);
  if (invitedUserId) await createNotification({ user_id: invitedUserId, type: 'community_invite', actor_id: a.userId }).catch(() => undefined);
  R.created(res, { ...rows[0], for_handle: handle ? String(handle).replace(/^@/, '') : null });
};

export const listInvites = async (req: Request, res: Response): Promise<void> => {
  const a = await modGate(req, res); if (!a) return;
  const { rows } = await db.query(
    `SELECT i.id, i.code, i.max_uses, i.uses, i.expires_at, i.revoked_at, i.created_at, u.handle AS for_handle, c.handle AS created_by_handle,
            (i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > NOW()) AND (i.max_uses IS NULL OR i.uses < i.max_uses)) AS active
       FROM community_invites i LEFT JOIN users u ON u.id = i.invited_user_id LEFT JOIN users c ON c.id = i.created_by
      WHERE i.community_id = $1 ORDER BY i.created_at DESC LIMIT 100`, [a.id]);
  R.ok(res, rows);
};

export const revokeInvite = async (req: Request, res: Response): Promise<void> => {
  const a = await modGate(req, res); if (!a) return;
  const { rowCount } = await db.query(`UPDATE community_invites SET revoked_at = NOW() WHERE id = $1 AND community_id = $2 AND revoked_at IS NULL`, [req.params.inviteId, a.id]);
  if (!rowCount) { R.notFound(res, 'Invite not found'); return; }
  R.ok(res, { revoked: true });
};
