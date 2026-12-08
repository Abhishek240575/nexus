import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { POST_PUBLIC } from '../nexus-ai/tools/visibility';

// Ranked "For You" feed. Candidates: public, published, top-level posts from the last 30 days
// (not your own). Score = relationship + interest + language + engagement + recency.
// Weights are deliberately simple and explained here so they can be tuned in one place.
//   follow author        +3      joined community   +2      each matching interest  +1.5 (max 3)
//   language match       +1      other language    -1.5     engagement              ln(1 + likes + 2*reposts + 1.5*replies + boost)
//   recency              3 * exp(-age_hours / 36)
// Pagination is by offset (cursor = next offset) because a score has no stable "before" marker.
const WINDOW_DAYS = 30;
const MAX_OFFSET = 200;

export const getForYouFeed = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  const offset = Math.min(Math.max(parseInt(String(req.query.cursor ?? '0'), 10) || 0, 0), MAX_OFFSET);

  const { rows } = await db.query(
    `WITH me AS (
       SELECT COALESCE(interests, '{}')::text[] AS interests, COALESCE(preferred_langs, '{}')::text[] AS langs FROM users WHERE id = $1::uuid
     )
     SELECT * FROM (
       SELECT p.id, p.content, p.media_urls, p.reply_to_id, p.quote_of_id, p.community_id, p.likes_count, p.reposts_count,
              p.replies_count, p.views_count, p.created_at, p.language, p.is_exclusive, p.priority_boost, p.has_warning,
              p.warning_reason, p.edited_at, p.scheduled_at, p.is_published, p.user_id,
              u.handle AS author_handle, u.display_name AS author_name, u.avatar_url AS author_avatar,
              u.verified AS author_verified, u.premium_tier AS author_tier, u.is_journalist AS author_is_journalist,
              EXISTS(SELECT 1 FROM likes     WHERE user_id = $1::uuid AND post_id = p.id) AS is_liked,
              EXISTS(SELECT 1 FROM reposts   WHERE user_id = $1::uuid AND post_id = p.id) AS is_reposted,
              EXISTS(SELECT 1 FROM bookmarks WHERE user_id = $1::uuid AND post_id = p.id) AS is_bookmarked,
              (  CASE WHEN EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1::uuid AND f.following_id = p.user_id) THEN 3 ELSE 0 END
               + CASE WHEN p.community_id IS NOT NULL AND EXISTS(SELECT 1 FROM community_members cm WHERE cm.community_id = p.community_id AND cm.user_id = $1::uuid) THEN 2 ELSE 0 END
               + CASE WHEN p.language IS NULL THEN 0 WHEN p.language::text = ANY(me.langs) THEN 1 ELSE -1.5 END
               + LEAST(3, 1.5 * (SELECT COUNT(*) FROM unnest(me.interests) i
                                 WHERE i <> '' AND strpos(lower(p.content), lower(i)) > 0))
               + LN(1 + p.likes_count + 2 * p.reposts_count + 1.5 * p.replies_count + GREATEST(p.priority_boost, 0))
               + 3 * EXP(-EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600.0 / 36.0)
              ) AS score
       FROM posts p JOIN users u ON u.id = p.user_id CROSS JOIN me
       WHERE p.reply_to_id IS NULL
         AND ( (${POST_PUBLIC} AND p.created_at >= NOW() - make_interval(days => ${WINDOW_DAYS}))
               OR (p.user_id = $1::uuid AND p.is_published = TRUE) )
     ) s
     ORDER BY score DESC, created_at DESC, id
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );

  const more = rows.length === limit && offset + limit < MAX_OFFSET + limit;
  R.ok(res, {
    data: rows.map(({ score, ...r }: any) => r),
    next_cursor: more ? String(offset + limit) : null,
    has_more: more,
  });
};
