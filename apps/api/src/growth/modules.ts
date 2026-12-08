import { db } from '../config/db';
import { ACTIVE_KINDS, INTERACTION_KINDS, ACTIVATION_FOLLOWS, ACTIVATION_WINDOW_HOURS, TZ } from './definitions';
import { POST_PUBLIC } from '../nexus-ai/tools/visibility';

const U = `u.is_bot = FALSE AND u.is_deleted = FALSE AND u.suspended = FALSE`;
const IST_DAY = (col: string) => `(${col} AT TIME ZONE '${TZ}')::date`;
const n = (v: unknown): number => Number(v ?? 0);
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

// Signup cohort with each user's source and whether they are "activated" (same definition as the funnel).
// Params: $1 days, $2 interaction kinds, $3 window hours, $4 follows needed.
const COHORT = `
  cohort AS (
    SELECT u.id, u.is_onboarded, COALESCE(ua.source, 'direct') AS source, ua.referrer_id,
           (u.created_at <= NOW() - ($3::int || ' hours')::interval) AS matured,
           (SELECT COUNT(*) FROM growth_activity a WHERE a.user_id = u.id AND a.kind IN ('follow','community_join')
              AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS f24,
           EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = u.id AND a.kind = ANY($2::text[])
              AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS i24
      FROM users u LEFT JOIN user_acquisition ua ON ua.user_id = u.id
     WHERE ${U} AND u.created_at >= NOW() - ($1::int || ' days')::interval
  ),
  c AS (SELECT *, (matured AND is_onboarded AND f24 >= $4::int AND i24) AS activated FROM cohort)`;
const COHORT_ARGS = (days: number) => [days, INTERACTION_KINDS, ACTIVATION_WINDOW_HOURS, ACTIVATION_FOLLOWS];

export async function acquisition(days: number) {
  const { rows } = await db.query(
    `WITH ${COHORT}
     SELECT source, COUNT(*) AS signups, COUNT(*) FILTER (WHERE matured) AS matured,
            COUNT(*) FILTER (WHERE activated) AS activated
       FROM c GROUP BY source ORDER BY COUNT(*) DESC, source LIMIT 20`,
    COHORT_ARGS(days),
  );
  const tracked = await db.query(`SELECT COUNT(*) AS c FROM user_acquisition ua JOIN users u ON u.id = ua.user_id WHERE ${U} AND u.created_at >= NOW() - ($1::int || ' days')::interval`, [days]);
  return {
    sources: rows.map((r) => ({ source: r.source, signups: n(r.signups), matured: n(r.matured), activated: n(r.activated), activation_pct: pct(n(r.activated), n(r.matured)) })),
    tracked_signups: n(tracked.rows[0].c),
    note: 'Signups with no recorded source (older accounts, or sign-ups that arrived without a tracked link) appear as "direct".',
  };
}

export async function referrals(days: number) {
  const [sum, top] = await Promise.all([
    db.query(`WITH ${COHORT}
      SELECT COUNT(*) FILTER (WHERE referrer_id IS NOT NULL) AS referred, COUNT(*) FILTER (WHERE referrer_id IS NOT NULL AND matured) AS referred_matured,
             COUNT(*) FILTER (WHERE referrer_id IS NOT NULL AND activated) AS referred_activated,
             COUNT(*) AS all_signups FROM c`, COHORT_ARGS(days)),
    db.query(`WITH ${COHORT}
      SELECT r.handle, COUNT(*) AS signups, COUNT(*) FILTER (WHERE c.activated) AS activated
        FROM c JOIN users r ON r.id = c.referrer_id
       WHERE c.referrer_id IS NOT NULL GROUP BY r.handle ORDER BY COUNT(*) DESC, r.handle LIMIT 10`, COHORT_ARGS(days)),
  ]);
  const s = sum.rows[0];
  return {
    referred_signups: n(s.referred), share_of_signups_pct: pct(n(s.referred), n(s.all_signups)),
    referred_activated: n(s.referred_activated), activation_pct: pct(n(s.referred_activated), n(s.referred_matured)),
    top_referrers: top.rows.map((r) => ({ handle: r.handle, signups: n(r.signups), activated: n(r.activated) })),
  };
}

export async function content(days: number) {
  const [posters, top, langs] = await Promise.all([
    db.query(`SELECT COUNT(DISTINCT p.user_id) AS posters FROM posts p JOIN users u ON u.id = p.user_id
               WHERE ${U} AND p.reply_to_id IS NULL AND p.created_at >= NOW() - ($1::int || ' days')::interval`, [days]),
    db.query(`SELECT p.id, u.handle, LEFT(REGEXP_REPLACE(p.content, '\\s+', ' ', 'g'), 120) AS snippet, p.likes_count, p.reposts_count, p.replies_count, p.views_count,
                     (p.likes_count + 2 * p.reposts_count + 2 * p.replies_count) AS engagement, p.created_at
                FROM posts p JOIN users u ON u.id = p.user_id
               WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.created_at >= NOW() - ($1::int || ' days')::interval
               ORDER BY engagement DESC, p.created_at DESC LIMIT 8`, [days]),
    db.query(`SELECT COALESCE(p.language::text, 'unknown') AS language, COUNT(*) AS posts FROM posts p JOIN users u ON u.id = p.user_id
               WHERE ${U} AND p.reply_to_id IS NULL AND p.created_at >= NOW() - ($1::int || ' days')::interval GROUP BY 1 ORDER BY 2 DESC LIMIT 6`, [days]),
  ]);
  const mau = await db.query(`SELECT COUNT(DISTINCT a.user_id) AS c FROM growth_activity a JOIN users u ON u.id = a.user_id
                               WHERE ${U} AND a.kind = ANY($1::text[]) AND a.ts >= NOW() - INTERVAL '30 days'`, [ACTIVE_KINDS]);
  const p = n(posters.rows[0].posters);
  return {
    posters: p, creator_share_pct: pct(p, n(mau.rows[0].c)),
    top_posts: top.rows.map((r) => ({ id: r.id, handle: r.handle, snippet: r.snippet, likes: n(r.likes_count), reposts: n(r.reposts_count), replies: n(r.replies_count), views: n(r.views_count), engagement: n(r.engagement), created_at: r.created_at })),
    languages: langs.rows.map((r) => ({ language: r.language, posts: n(r.posts) })),
  };
}

export async function communities(days: number) {
  const { rows } = await db.query(
    `SELECT c.handle, c.name, c.member_count,
            (SELECT COUNT(*) FROM community_members m WHERE m.community_id = c.id AND m.joined_at >= NOW() - ($1::int || ' days')::interval) AS new_members,
            (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id AND p.created_at >= NOW() - ($1::int || ' days')::interval) AS posts,
            (SELECT COUNT(DISTINCT p.user_id) FROM posts p WHERE p.community_id = c.id AND p.created_at >= NOW() - ($1::int || ' days')::interval) AS posters
       FROM communities c WHERE c.is_private = FALSE
      ORDER BY posts DESC, new_members DESC, c.member_count DESC LIMIT 10`, [days]);
  return rows.map((r) => ({ handle: r.handle, name: r.name, members: n(r.member_count), new_members: n(r.new_members), posts: n(r.posts), posters: n(r.posters),
    participation_pct: pct(n(r.posters), n(r.member_count)) }));
}

export async function creators(days: number) {
  const { rows } = await db.query(
    `SELECT u.handle, u.display_name, COUNT(p.id) AS posts,
            COALESCE(SUM(p.likes_count + 2 * p.reposts_count + 2 * p.replies_count), 0) AS engagement,
            (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id AND f.created_at >= NOW() - ($1::int || ' days')::interval) AS new_followers
       FROM users u JOIN posts p ON p.user_id = u.id
      WHERE ${U} AND p.reply_to_id IS NULL AND p.is_published = TRUE AND p.created_at >= NOW() - ($1::int || ' days')::interval
      GROUP BY u.id ORDER BY engagement DESC, posts DESC LIMIT 10`, [days]);
  return rows.map((r) => ({ handle: r.handle, name: r.display_name, posts: n(r.posts), engagement: n(r.engagement), new_followers: n(r.new_followers) }));
}

/** Churned = active 31-60 days ago but not in the last 30. At risk = active in the last 30 but not the last 14. */
export async function churn() {
  const { rows } = await db.query(
    `WITH act AS (
       SELECT a.user_id, MAX(a.ts) AS last_ts,
              BOOL_OR(a.ts >= NOW() - INTERVAL '14 days') AS in14,
              BOOL_OR(a.ts >= NOW() - INTERVAL '30 days') AS in30,
              BOOL_OR(a.ts < NOW() - INTERVAL '30 days' AND a.ts >= NOW() - INTERVAL '60 days') AS prev30
         FROM growth_activity a JOIN users u ON u.id = a.user_id
        WHERE ${U} AND a.kind = ANY($1::text[]) AND a.ts >= NOW() - INTERVAL '60 days' GROUP BY a.user_id)
     SELECT COUNT(*) FILTER (WHERE prev30) AS prev_active,
            COUNT(*) FILTER (WHERE prev30 AND NOT in30) AS churned,
            COUNT(*) FILTER (WHERE in30 AND NOT in14) AS at_risk,
            COUNT(*) FILTER (WHERE in30) AS active_30 FROM act`, [ACTIVE_KINDS]);
  const risky = await db.query(
    `SELECT u.handle, COUNT(p.id) AS posts_60d, MAX(a.last_ts) AS last_active
       FROM (SELECT a.user_id, MAX(a.ts) AS last_ts FROM growth_activity a WHERE a.kind = ANY($1::text[]) AND a.ts >= NOW() - INTERVAL '60 days' GROUP BY a.user_id
              HAVING MAX(a.ts) < NOW() - INTERVAL '14 days' AND MAX(a.ts) >= NOW() - INTERVAL '30 days') a
       JOIN users u ON u.id = a.user_id JOIN posts p ON p.user_id = u.id AND p.reply_to_id IS NULL AND p.created_at >= NOW() - INTERVAL '60 days'
      WHERE ${U} GROUP BY u.handle HAVING COUNT(p.id) >= 2 ORDER BY posts_60d DESC LIMIT 8`, [ACTIVE_KINDS]);
  const r = rows[0];
  return {
    previously_active: n(r.prev_active), churned: n(r.churned), churn_pct: pct(n(r.churned), n(r.prev_active)),
    active_30d: n(r.active_30), at_risk: n(r.at_risk),
    at_risk_creators: risky.rows.map((x) => ({ handle: x.handle, posts_60d: n(x.posts_60d), last_active: x.last_active })),
  };
}
