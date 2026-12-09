import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { POST_PUBLIC } from '../nexus-ai/tools/visibility';
import { SUPPORTED_LANGUAGES } from '../services/translation.service';

/**
 * "Top" feed: relevance-ranked, deliberately NOT engagement-led.
 * Candidates: public, published, top-level posts from the last 14 days by other people.
 *
 *   followed author         +3        member of the post's community   +2
 *   your interests          +2 each (max 4)       hashtags you engage with   +1 each (max 2)
 *   your language           +1        another known language           -0.5
 *   engagement quality      ≤ +1.2   (0.6 × ln(1 + likes + 2·reposts + 2·replies), capped) — replies and reposts
 *                                     count more than likes, and the cap stops viral or sensational posts dominating
 *   freshness               +3 × e^(−age_hours / 36)
 *   content warning         −2        same author again on the page   −1.5 per extra post (keeps the feed varied)
 *
 * Each post carries plain-language `reasons` so people can see why it was shown.
 * Paged by offset (a score has no stable "before" marker); capped at 300.
 */
const WINDOW_DAYS = 14;
const MAX_OFFSET = 300;
const LANG_MAP = SUPPORTED_LANGUAGES.map((l: any) => [String(l.code).toLowerCase(), String(l.name).toLowerCase()]);

export const getTopFeed = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  const offset = Math.min(Math.max(parseInt(String(req.query.cursor ?? '0'), 10) || 0, 0), MAX_OFFSET);

  const { rows } = await db.query(
    `WITH me AS (
       SELECT COALESCE(interests, '{}')::text[] AS interests,
              ARRAY(SELECT lower(x) FROM unnest(COALESCE(preferred_langs, '{}')::text[]) x) AS langs
         FROM users WHERE id = $1::uuid
     ),
     langmap AS (SELECT * FROM jsonb_to_recordset($4::jsonb) AS t(code text, name text)),
     mylangs AS (   -- the reader's languages as both codes and names
       SELECT l FROM me, unnest(me.langs) l
       UNION SELECT m.name FROM langmap m, me WHERE m.code = ANY(me.langs)
       UNION SELECT m.code FROM langmap m, me WHERE m.name = ANY(me.langs)
     ),
     mytags AS (    -- hashtags in posts the reader wrote, liked or bookmarked in the last 30 days
       SELECT DISTINCT lower(t[1]) AS tag FROM (
         SELECT p.content FROM posts p WHERE p.user_id = $1::uuid AND p.created_at > NOW() - INTERVAL '30 days'
         UNION ALL SELECT p.content FROM likes l JOIN posts p ON p.id = l.post_id WHERE l.user_id = $1::uuid AND l.created_at > NOW() - INTERVAL '30 days'
         UNION ALL SELECT p.content FROM bookmarks b JOIN posts p ON p.id = b.post_id WHERE b.user_id = $1::uuid
       ) s, regexp_matches(s.content, '#([[:alnum:]_]{2,40})', 'g') AS t
     ),
     cand AS (
       SELECT p.*, u.handle AS author_handle, u.display_name AS author_name, u.avatar_url AS author_avatar,
              u.verified AS author_verified, u.premium_tier AS author_tier, u.is_journalist AS author_is_journalist,
              EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1::uuid AND f.following_id = p.user_id) AS r_follow,
              COALESCE((SELECT rp.trust FROM user_reputation rp WHERE rp.user_id = p.user_id), 45) AS r_trust,
              COALESCE((SELECT rp.creator FROM user_reputation rp WHERE rp.user_id = p.user_id), 0) AS r_creator,
              (SELECT c.handle FROM communities c JOIN community_members cm ON cm.community_id = c.id
                WHERE c.id = p.community_id AND cm.user_id = $1::uuid) AS r_community,
              (SELECT array_agg(i) FROM me, unnest(me.interests) i WHERE length(i) > 1 AND strpos(lower(p.content), lower(i)) > 0) AS r_interests,
              (SELECT array_agg(DISTINCT lower(t[1])) FROM regexp_matches(p.content, '#([[:alnum:]_]{2,40})', 'g') t
                WHERE lower(t[1]) IN (SELECT tag FROM mytags)) AS r_tags,
              CASE WHEN p.language IS NULL OR lower(p.language) IN ('unknown', '') OR NOT EXISTS (SELECT 1 FROM mylangs) THEN NULL
                   WHEN lower(p.language) IN (SELECT l FROM mylangs) THEN TRUE ELSE FALSE END AS r_lang
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.user_id <> $1::uuid
          AND p.created_at >= NOW() - make_interval(days => ${WINDOW_DAYS})
     ),
     scored AS (
       SELECT c.*,
              ( CASE WHEN r_follow THEN 3 ELSE 0 END
              + CASE WHEN r_community IS NOT NULL THEN 2 ELSE 0 END
              + LEAST(4, 2 * COALESCE(cardinality(r_interests), 0))
              + LEAST(2, COALESCE(cardinality(r_tags), 0))
              + CASE WHEN r_lang IS TRUE THEN 1 WHEN r_lang IS FALSE THEN -0.5 ELSE 0 END
              + LEAST(1.2, 0.6 * LN(1 + c.likes_count + 2 * c.reposts_count + 2 * c.replies_count))
              + 3 * EXP(-EXTRACT(EPOCH FROM (NOW() - c.created_at)) / 3600.0 / 36.0)
              - CASE WHEN c.has_warning THEN 2 ELSE 0 END
              + (c.r_trust - 45) / 55.0 * 1.2 + c.r_creator / 100.0 * 0.5 ) AS base
         FROM cand c
     ),
     ranked AS (
       SELECT s.*, base - 1.5 * (ROW_NUMBER() OVER (PARTITION BY s.user_id ORDER BY base DESC) - 1) AS score
         FROM scored s
     )
     SELECT r.*,
            EXISTS(SELECT 1 FROM likes     WHERE user_id = $1::uuid AND post_id = r.id) AS is_liked,
            EXISTS(SELECT 1 FROM reposts   WHERE user_id = $1::uuid AND post_id = r.id) AS is_reposted,
            EXISTS(SELECT 1 FROM bookmarks WHERE user_id = $1::uuid AND post_id = r.id) AS is_bookmarked
       FROM ranked r
      ORDER BY score DESC, created_at DESC, id
      LIMIT $2 OFFSET $3`,
    [userId, limit, offset, JSON.stringify(LANG_MAP.map(([code, name]) => ({ code, name })))],
  );

  const data = rows.map(({ base, score, r_trust, r_creator, r_follow, r_community, r_interests, r_tags, r_lang, ...p }: any) => {
    const reasons: string[] = [];
    if (r_follow) reasons.push('You follow this account');
    if (r_community) reasons.push(`In c/${r_community}`);
    if (r_interests?.length) reasons.push(`Matches your interest: ${r_interests.slice(0, 2).join(', ')}`);
    if (r_tags?.length) reasons.push(`Topic you engage with: #${r_tags.slice(0, 2).join(', #')}`);
    if (!reasons.length) reasons.push('Popular and recent');
    return { ...p, reasons };
  });
  const more = rows.length === limit && offset + limit <= MAX_OFFSET;
  R.ok(res, { data, next_cursor: more ? String(offset + limit) : null, has_more: more });
};
