import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { POST_PUBLIC } from '../nexus-ai/tools/visibility';

// "For You": every public, published, top-level post from everyone, NEWEST FIRST, however old.
// Your own posts are always included (including ones in private communities / subscriber-only).
// Pagination is by created_at (cursor = the last post's timestamp), so it never skips or repeats
// posts when new ones arrive and there is no depth limit.
export const getForYouFeed = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  const cursorRaw = typeof req.query.cursor === 'string' ? req.query.cursor : '';
  const cursor = cursorRaw && !Number.isNaN(Date.parse(cursorRaw)) ? cursorRaw : null;

  const { rows } = await db.query(
    `SELECT p.id, p.content, p.media_urls, p.reply_to_id, p.quote_of_id, p.community_id, p.likes_count, p.reposts_count,
            p.replies_count, p.views_count, p.created_at,
            to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_ts, p.language, p.is_exclusive, p.priority_boost, p.has_warning,
            p.warning_reason, p.edited_at, p.has_poll, p.has_note, p.thread_root_id, p.thread_pos, p.thread_len, p.scheduled_at, p.is_published, p.user_id,
            u.handle AS author_handle, u.display_name AS author_name, u.avatar_url AS author_avatar,
            u.verified AS author_verified, u.premium_tier AS author_tier, u.is_journalist AS author_is_journalist,
            EXISTS(SELECT 1 FROM likes     WHERE user_id = $1::uuid AND post_id = p.id) AS is_liked,
            EXISTS(SELECT 1 FROM reposts   WHERE user_id = $1::uuid AND post_id = p.id) AS is_reposted,
            EXISTS(SELECT 1 FROM bookmarks WHERE user_id = $1::uuid AND post_id = p.id) AS is_bookmarked
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.reply_to_id IS NULL
        AND ( ${POST_PUBLIC} OR (p.user_id = $1::uuid AND p.is_published = TRUE) )
        AND ($2::timestamptz IS NULL OR p.created_at < $2::timestamptz)
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT $3`,
    [userId, cursor, limit],
  );

  const more = rows.length === limit;
  // The cursor keeps microsecond precision (a JS Date would round it and repeat the last post on the next page).
  const next = more ? rows[rows.length - 1].cursor_ts : null;
  R.ok(res, {
    data: rows.map(({ cursor_ts, ...r }: any) => r),
    next_cursor: next,
    has_more: more,
  });
};
