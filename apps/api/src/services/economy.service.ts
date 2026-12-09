import { db } from '../config/db';

// Community points. Earned from real activity and recomputed on read, so deleting a spam post or hiding a post removes its points and nothing can be double-counted.
//   Posts and replies in the community: 2 points each, at most 5 per person per day
//   Likes received on those posts (not from yourself): 1 point each, at most 20 per person per day
//   Events you hosted in the community that have ended and were not cancelled: 10 points each
//   Notes you wrote on a post in the community that readers approved: 15 points each
export const POINT_RULES = { POST: 2, POST_DAILY_MAX: 5, LIKE: 1, LIKE_DAILY_MAX: 20, EVENT: 10, NOTE: 15 };

export type Q = (sql: string, params: any[]) => Promise<{ rows: any[] }>;
export interface Earned { user_id: string; handle: string; display_name: string | null; avatar_url: string | null; posts_pts: number; likes_pts: number; events_pts: number; notes_pts: number; earned: number }

/** Earned points per current member. Pass a userId to restrict to one person, and `since` to count only recent activity. */
export async function earned(communityId: string, opts: { userId?: string | null; since?: Date | null; q?: Q } = {}): Promise<Earned[]> {
  const q: Q = opts.q ?? ((s, p) => db.query(s, p));
  const { rows } = await q(
    `WITH pd AS (
       SELECT p.user_id, p.created_at::date AS d, COUNT(*)::int AS n,
              SUM((SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.user_id <> p.user_id))::int AS lk
         FROM posts p
        WHERE p.community_id = $1 AND p.is_published = TRUE AND p.hidden_at IS NULL
          AND ($3::timestamptz IS NULL OR p.created_at >= $3) AND ($2::uuid IS NULL OR p.user_id = $2)
        GROUP BY p.user_id, p.created_at::date),
     pp AS (SELECT user_id, SUM(LEAST(n, ${POINT_RULES.POST_DAILY_MAX}) * ${POINT_RULES.POST})::int AS posts_pts, SUM(LEAST(lk, ${POINT_RULES.LIKE_DAILY_MAX}) * ${POINT_RULES.LIKE})::int AS likes_pts FROM pd GROUP BY user_id),
     ep AS (SELECT host_id AS user_id, COUNT(*)::int * ${POINT_RULES.EVENT} AS events_pts FROM events
             WHERE community_id = $1 AND status = 'scheduled' AND ends_at < NOW() AND ($3::timestamptz IS NULL OR ends_at >= $3) AND ($2::uuid IS NULL OR host_id = $2) GROUP BY host_id),
     np AS (SELECT n.author_id AS user_id, COUNT(*)::int * ${POINT_RULES.NOTE} AS notes_pts FROM post_notes n JOIN posts p ON p.id = n.post_id
             WHERE p.community_id = $1 AND n.status = 'shown' AND ($3::timestamptz IS NULL OR n.shown_at >= $3) AND ($2::uuid IS NULL OR n.author_id = $2) GROUP BY n.author_id)
     SELECT u.id AS user_id, u.handle, u.display_name, u.avatar_url,
            COALESCE(pp.posts_pts, 0) AS posts_pts, COALESCE(pp.likes_pts, 0) AS likes_pts, COALESCE(ep.events_pts, 0) AS events_pts, COALESCE(np.notes_pts, 0) AS notes_pts,
            COALESCE(pp.posts_pts, 0) + COALESCE(pp.likes_pts, 0) + COALESCE(ep.events_pts, 0) + COALESCE(np.notes_pts, 0) AS earned
       FROM community_members m JOIN users u ON u.id = m.user_id
       LEFT JOIN pp ON pp.user_id = u.id LEFT JOIN ep ON ep.user_id = u.id LEFT JOIN np ON np.user_id = u.id
      WHERE m.community_id = $1 AND ($2::uuid IS NULL OR u.id = $2) AND u.is_deleted = FALSE AND u.suspended = FALSE AND u.is_bot = FALSE
      ORDER BY earned DESC, u.handle ASC`, [communityId, opts.userId ?? null, opts.since ?? null]);
  return rows.map((r) => ({ ...r, posts_pts: +r.posts_pts, likes_pts: +r.likes_pts, events_pts: +r.events_pts, notes_pts: +r.notes_pts, earned: +r.earned }));
}

/** Points already spent (pending or fulfilled; refunded ones come back). */
export async function spent(communityId: string, userId: string, q?: Q): Promise<number> {
  const run: Q = q ?? ((s, p) => db.query(s, p));
  const { rows } = await run(`SELECT COALESCE(SUM(points_spent), 0)::int AS s FROM community_redemptions WHERE community_id = $1 AND user_id = $2 AND status IN ('pending','fulfilled')`, [communityId, userId]);
  return +rows[0].s;
}
