import { Request, Response } from 'express';
import { db } from '../config/db';
import { redis } from '../config/redis';
import * as R from '../utils/response';
import { POST_PUBLIC, likePattern, str, int } from '../nexus-ai/tools/visibility';

const viewer = (req: Request): string | null => (req as any).user?.id ?? null;

const POST_COLS = `p.id, p.content, p.media_urls, p.reply_to_id, p.quote_of_id, p.community_id, p.likes_count, p.reposts_count,
  p.replies_count, p.views_count, p.created_at, p.language, p.is_exclusive, p.priority_boost, p.has_warning, p.warning_reason, p.edited_at, p.has_poll, p.has_note, p.thread_root_id, p.thread_pos, p.thread_len,
  p.scheduled_at, p.is_published, p.user_id,
  u.handle AS author_handle, u.display_name AS author_name, u.avatar_url AS author_avatar, u.verified AS author_verified,
  u.premium_tier AS author_tier, u.is_journalist AS author_is_journalist,
  EXISTS(SELECT 1 FROM likes   WHERE user_id = $1::uuid AND post_id = p.id) AS is_liked,
  EXISTS(SELECT 1 FROM reposts WHERE user_id = $1::uuid AND post_id = p.id) AS is_reposted`;

/** Explore feed: latest or popular, public posts only. */
export const exploreFeed = async (req: Request, res: Response): Promise<void> => {
  const limit = int(req.query.limit, 1, 50, 20);
  const popular = req.query.sort === 'popular';
  const uid = viewer(req);
  if (popular) {
    const offset = int(req.query.cursor, 0, 200, 0);
    const { rows } = await db.query(
      `SELECT ${POST_COLS}
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.created_at >= NOW() - INTERVAL '3 days'
        ORDER BY (LN(1 + p.likes_count + 2*p.reposts_count + 1.5*p.replies_count + p.priority_boost)
                  * EXP(-EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600.0 / 24.0)) DESC, p.id DESC
        LIMIT $2 OFFSET $3`,
      [uid, limit, offset]);
    const more = rows.length === limit && offset + limit < 200;
    R.ok(res, { data: rows, next_cursor: more ? String(offset + limit) : null, has_more: more });
    return;
  }
  const cursor = (req.query.cursor as string) || null;
  const { rows } = await db.query(
    `SELECT ${POST_COLS}
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL
        AND ($2::timestamptz IS NULL OR p.created_at < $2::timestamptz)
      ORDER BY p.created_at DESC
      LIMIT $3`,
    [uid, cursor, limit]);
  R.ok(res, { data: rows, next_cursor: rows.length === limit ? rows[rows.length - 1].created_at : null, has_more: rows.length === limit });
};

/** Same trending tags, in the shape the right-hand panel already expects. */
export const trendingTags = async (_req: Request, res: Response): Promise<void> => {
  const cached = await redis.get('discover:tags').catch(() => null);
  let tags: any[];
  if (cached) tags = JSON.parse(cached);
  else {
    tags = await loadTags();
    await redis.setex('discover:tags', 300, JSON.stringify(tags)).catch(() => undefined);
  }
  R.ok(res, tags.map((t) => ({ id: t.tag, name: t.tag, recent_posts: t.posts })));
};

const loadTags = async (): Promise<any[]> => (await db.query(
  `SELECT LOWER(m[1]) AS tag, COUNT(*)::int AS posts, COUNT(DISTINCT p.user_id)::int AS authors
     FROM posts p JOIN users u ON u.id = p.user_id,
          LATERAL regexp_matches(p.content, '#([[:alnum:]_]{2,40})', 'g') AS m
    WHERE ${POST_PUBLIC} AND p.created_at >= NOW() - INTERVAL '48 hours'
    GROUP BY LOWER(m[1])
    HAVING COUNT(DISTINCT p.user_id) >= 2
    ORDER BY COUNT(DISTINCT p.user_id) DESC, COUNT(*) DESC
    LIMIT 10`)).rows;

/** Landing data for Explore: trending tags, people, communities, organizations. */
export const overview = async (req: Request, res: Response): Promise<void> => {
  const uid = viewer(req);
  const tagsKey = 'discover:tags';
  let tags: any[];
  const cached = await redis.get(tagsKey).catch(() => null);
  if (cached) tags = JSON.parse(cached);
  else {
    tags = await loadTags();
    await redis.setex(tagsKey, 300, JSON.stringify(tags)).catch(() => undefined);
  }

  const people = await db.query(
    `SELECT u.id, u.handle, u.display_name, u.avatar_url, u.verified, u.bio, u.followers_count
       FROM users u
      WHERE u.suspended = FALSE AND u.is_deleted = FALSE AND u.is_bot = FALSE
        AND ($1::uuid IS NULL OR (u.id <> $1::uuid AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1::uuid AND f.following_id = u.id)))
        AND EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.is_published = TRUE AND p.created_at >= NOW() - INTERVAL '30 days')
      ORDER BY u.verified DESC, u.followers_count DESC LIMIT 6`, [uid]);

  const communities = await db.query(
    `SELECT c.id, c.handle AS slug, c.name, c.description, c.member_count AS members_count
       FROM communities c
      WHERE c.is_private = FALSE
        AND ($1::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = $1::uuid))
      ORDER BY c.member_count DESC, c.created_at DESC LIMIT 5`, [uid]);

  const orgs = await db.query(
    `SELECT o.id, o.handle, o.name, o.description, o.avatar_url, o.org_type, o.verified, o.follower_count
       FROM organizations o
      WHERE ($1::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM org_follows f WHERE f.org_id = o.id AND f.user_id = $1::uuid))
      ORDER BY o.verified DESC, o.follower_count DESC LIMIT 5`, [uid]);

  R.ok(res, { tags, people: people.rows, communities: communities.rows, orgs: orgs.rows });
};

/** Search everything public: people, posts, communities, organizations, tags. */
export const searchAll = async (req: Request, res: Response): Promise<void> => {
  const q = str(req.query.q, 80);
  if (q.length < 2) { R.badRequest(res, 'Query too short'); return; }
  const type = String(req.query.type || 'all');
  const limit = int(req.query.limit, 1, 30, type === 'all' ? 5 : 20);
  const like = likePattern(q.replace(/^[#@]/, ''));
  const want = (t: string) => type === 'all' || type === t;
  const out: any = {};

  if (want('users')) {
    out.users = (await db.query(
      `SELECT u.id, u.handle, u.display_name, u.avatar_url, u.verified, u.bio, u.followers_count
         FROM users u
        WHERE u.suspended = FALSE AND u.is_deleted = FALSE
          AND (u.handle ILIKE $1 ESCAPE '\\' OR u.display_name ILIKE $1 ESCAPE '\\' OR u.bio ILIKE $1 ESCAPE '\\')
        ORDER BY (LOWER(u.handle) = LOWER($2)) DESC, u.verified DESC, u.followers_count DESC LIMIT $3`,
      [like, q, limit])).rows;
  }
  if (want('posts')) {
    out.posts = (await db.query(
      `SELECT p.id, p.content, p.created_at, p.likes_count, p.replies_count, u.handle AS author_handle, u.display_name AS author_name, u.verified AS author_verified
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC} AND (p.search_vector @@ plainto_tsquery('english', $1) OR p.content ILIKE $2 ESCAPE '\\')
        ORDER BY p.created_at DESC LIMIT $3`,
      [q, like, limit])).rows;
  }
  if (want('communities')) {
    out.communities = (await db.query(
      `SELECT c.id, c.handle AS slug, c.name, c.description, c.member_count AS members_count
         FROM communities c
        WHERE c.is_private = FALSE AND (c.handle ILIKE $1 ESCAPE '\\' OR c.name ILIKE $1 ESCAPE '\\' OR c.description ILIKE $1 ESCAPE '\\')
        ORDER BY c.member_count DESC LIMIT $2`, [like, limit])).rows;
  }
  if (want('orgs')) {
    out.orgs = (await db.query(
      `SELECT o.id, o.handle, o.name, o.description, o.avatar_url, o.org_type, o.verified, o.follower_count
         FROM organizations o
        WHERE o.handle ILIKE $1 ESCAPE '\\' OR o.name ILIKE $1 ESCAPE '\\'
        ORDER BY o.verified DESC, o.follower_count DESC LIMIT $2`, [like, limit])).rows;
  }
  if (want('tags')) {
    const tag = q.replace(/^#/, '').toLowerCase();
    out.tags = (await db.query(
      `SELECT LOWER(m[1]) AS tag, COUNT(*)::int AS posts
         FROM posts p JOIN users u ON u.id = p.user_id,
              LATERAL regexp_matches(p.content, '#([[:alnum:]_]{2,40})', 'g') AS m
        WHERE ${POST_PUBLIC} AND p.created_at >= NOW() - INTERVAL '30 days' AND LOWER(m[1]) LIKE $1 ESCAPE '\\'
        GROUP BY LOWER(m[1]) ORDER BY COUNT(*) DESC LIMIT $2`,
      [likePattern(tag).slice(1), limit])).rows;
  }
  R.ok(res, out);
};

/** Public posts containing #tag (matched in the text, so it works without any tag tables). */
export const tagFeed = async (req: Request, res: Response): Promise<void> => {
  const tag = String(req.params.tag ?? '').replace(/^#/, '').toLowerCase();
  if (!/^[a-z0-9_À-￿]{1,40}$/.test(tag)) { R.badRequest(res, 'Invalid tag'); return; }
  const limit = int(req.query.limit, 1, 50, 20);
  const cursor = (req.query.cursor as string) || null;
  const { rows } = await db.query(
    `SELECT ${POST_COLS}
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${POST_PUBLIC} AND p.content ~* ('(^|[^[:alnum:]_])#' || $2 || '([^[:alnum:]_]|$)')
        AND ($3::timestamptz IS NULL OR p.created_at < $3::timestamptz)
      ORDER BY p.created_at DESC LIMIT $4`,
    [viewer(req), tag, cursor, limit]);
  R.ok(res, { data: rows, next_cursor: rows.length === limit ? rows[rows.length - 1].created_at : null, has_more: rows.length === limit });
};
