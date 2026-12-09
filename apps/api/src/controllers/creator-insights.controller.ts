import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { POST_PUBLIC, USER_PUBLIC } from '../nexus-ai/tools/visibility';

type AuthedReq = Request & { user: { id: string } };
const TZ = 'Asia/Kolkata';
const ENG = '(p.likes_count + 2 * p.reposts_count + 2 * p.replies_count)';
const r1 = (x: number | null | undefined) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 10) / 10);
const n = (v: unknown) => Number(v ?? 0);
const MIN_POSTS_PER_SLOT = 2;

async function bestTimes(userId: string) {
  const base = `FROM posts p WHERE p.user_id = $1 AND p.is_published = TRUE AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '90 days'`;
  const [hrs, days, total] = await Promise.all([
    db.query(`SELECT EXTRACT(HOUR FROM p.created_at AT TIME ZONE '${TZ}')::int AS hour, COUNT(*)::int AS posts, AVG(${ENG}) AS eng ${base} GROUP BY 1 HAVING COUNT(*) >= ${MIN_POSTS_PER_SLOT} ORDER BY eng DESC, posts DESC LIMIT 3`, [userId]),
    db.query(`SELECT trim(to_char(p.created_at AT TIME ZONE '${TZ}', 'Day')) AS day, COUNT(*)::int AS posts, AVG(${ENG}) AS eng ${base} GROUP BY 1 HAVING COUNT(*) >= ${MIN_POSTS_PER_SLOT} ORDER BY eng DESC, posts DESC LIMIT 2`, [userId]),
    db.query(`SELECT COUNT(*)::int AS posts, AVG(${ENG}) AS eng ${base}`, [userId]),
  ]);
  const posts = n(total.rows[0].posts);
  return {
    posts_analysed: posts, period_days: 90, avg_engagement: r1(total.rows[0].eng),
    best_hours_ist: hrs.rows.map((h: any) => ({ hour: h.hour, label: `${String(h.hour).padStart(2, '0')}:00`, posts: h.posts, avg_engagement: r1(h.eng) })),
    best_days: days.rows.map((d: any) => ({ day: d.day, posts: d.posts, avg_engagement: r1(d.eng) })),
    enough_data: hrs.rows.length > 0,
    note: posts < 15 ? 'Based on few posts, so treat this as a hint, not a rule.' : null,
  };
}

async function forecast(userId: string) {
  const { rows: me } = await db.query('SELECT followers_count, created_at FROM users WHERE id = $1', [userId]);
  const followers = n(me[0]?.followers_count);
  const ageDays = Math.floor((Date.now() - new Date(me[0]?.created_at ?? Date.now()).getTime()) / 864e5);
  const { rows } = await db.query(
    `SELECT GREATEST(0, LEAST(3, ((NOW() AT TIME ZONE '${TZ}')::date - (f.created_at AT TIME ZONE '${TZ}')::date) / 7)) AS wk, COUNT(*)::int AS gained
       FROM follows f WHERE f.following_id = $1 AND f.created_at > NOW() - INTERVAL '28 days' GROUP BY 1`, [userId]);
  if (ageDays < 14) return { available: false, reason: 'Your account is under 2 weeks old. A forecast needs a little more history.', followers };
  const per = [0, 1, 2, 3].map((w) => n(rows.find((x: any) => n(x.wk) === w)?.gained));   // 0 = this week ... 3 = three weeks ago
  const recent = (per[0] + per[1]) / 14, prior = (per[2] + per[3]) / 14;
  const weekly = per.map((g) => g / 7);
  const expected = followers + Math.round(recent * 30);
  const low = followers + Math.round(Math.min(...weekly) * 30), high = followers + Math.round(Math.max(...weekly) * 30);
  return {
    available: true, followers, per_day_recent: r1(recent), per_day_before: r1(prior),
    trend: recent > prior * 1.2 ? 'speeding up' : recent < prior * 0.8 ? 'slowing down' : 'steady',
    in_30_days: { expected, low: Math.min(low, expected), high: Math.max(high, expected) },
    note: 'A simple projection from your last 4 weeks of new followers. It does not know about viral posts or news.',
  };
}

async function opportunities(userId: string) {
  const { rows } = await db.query(
    `WITH tags AS (
       SELECT lower(t[1]) AS tag, p.user_id, p.created_at
         FROM posts p JOIN users u ON u.id = p.user_id, regexp_matches(p.content, '#([[:alnum:]_]{2,40})', 'g') AS t
        WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '6 days'),
     agg AS (
       SELECT tag, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '3 days')::int AS recent,
              COUNT(*) FILTER (WHERE created_at <= NOW() - INTERVAL '3 days')::int AS before,
              COUNT(DISTINCT user_id) FILTER (WHERE created_at > NOW() - INTERVAL '3 days')::int AS authors,
              BOOL_OR(user_id = $1::uuid AND created_at > NOW() - INTERVAL '14 days') AS mine_recent
         FROM tags GROUP BY tag)
     SELECT a.tag, a.recent, a.before, a.authors,
            (EXISTS (SELECT 1 FROM posts p2 WHERE p2.user_id = $1::uuid AND p2.created_at > NOW() - INTERVAL '30 days' AND p2.content ILIKE '%#' || a.tag || '%')) AS you_posted,
            EXISTS (SELECT 1 FROM users me, unnest(me.interests) i WHERE me.id = $1::uuid AND strpos(a.tag, lower(i)) > 0) AS matches_interest
       FROM agg a WHERE a.recent >= 3 AND a.authors >= 2 AND a.recent > a.before
      ORDER BY matches_interest DESC, (a.recent - a.before) DESC, a.recent DESC LIMIT 8`, [userId]);
  const open = await db.query(
    `SELECT COUNT(*)::int AS c FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.replies_count = 0 AND p.user_id <> $1::uuid AND p.content ~ '[?？]' AND p.created_at > NOW() - INTERVAL '3 days'`, [userId]);
  return {
    rising_topics: rows.map((t: any) => ({ tag: '#' + t.tag, posts_last_3_days: t.recent, posts_before: t.before, authors: t.authors, you_posted_about_it: !!t.you_posted, matches_your_interests: !!t.matches_interest })),
    unanswered_questions: n(open.rows[0].c),
    note: 'Public posts only. A topic is "rising" when it has at least 3 posts from 2 or more people and is growing.',
  };
}

async function peerStats(userId: string, followers: number) {
  const lo = Math.max(0, Math.floor(followers / 3)), hi = Math.max(10, followers * 3);
  const { rows } = await db.query(
    `SELECT u.id, COUNT(p.id)::int AS posts, COALESCE(AVG(${ENG}), 0) AS eng
       FROM users u JOIN posts p ON p.user_id = u.id AND p.is_published = TRUE AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '30 days'
      WHERE ${USER_PUBLIC} AND u.is_bot = FALSE AND (u.followers_count BETWEEN $2 AND $3 OR u.id = $1::uuid)
      GROUP BY u.id HAVING COUNT(p.id) >= 3 OR u.id = $1::uuid`, [userId, lo, hi]);
  const mine = rows.find((r: any) => r.id === userId);
  const peers = rows.filter((r: any) => r.id !== userId);
  if (peers.length < 5) return { available: false, reason: 'Not enough similar creators yet to compare fairly (needs at least 5).' };
  const median = (xs: number[]) => { const s = xs.slice().sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const pct = (v: number, xs: number[]) => Math.round((xs.filter((x) => x <= v).length / xs.length) * 100);
  const pe = peers.map((p: any) => Number(p.eng)), pp = peers.map((p: any) => p.posts);
  return {
    available: true, peers: peers.length, definition: `Active creators with roughly ${lo.toLocaleString('en-IN')} to ${hi.toLocaleString('en-IN')} followers (30 days, anonymous).`,
    you: { posts_30d: mine?.posts ?? 0, avg_engagement: r1(mine?.eng ?? 0) },
    peer_median: { posts_30d: r1(median(pp)), avg_engagement: r1(median(pe)) },
    you_rank: { posting_percentile: pct(mine?.posts ?? 0, pp), engagement_percentile: pct(Number(mine?.eng ?? 0), pe) },
  };
}

async function compareHandles(handles: string[]) {
  const clean = Array.from(new Set(handles.map((h) => h.replace(/^@/, '').trim().toLowerCase()).filter((h) => /^[a-z0-9_]{1,50}$/.test(h)))).slice(0, 3);
  if (!clean.length) return [];
  const { rows } = await db.query(
    `SELECT u.handle, u.followers_count,
            (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.reply_to_id IS NULL AND p.hidden_at IS NULL AND p.community_id IS NULL AND p.is_exclusive = FALSE AND p.created_at > NOW() - INTERVAL '30 days') AS posts,
            (SELECT COALESCE(AVG(${ENG}), 0) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.reply_to_id IS NULL AND p.hidden_at IS NULL AND p.community_id IS NULL AND p.is_exclusive = FALSE AND p.created_at > NOW() - INTERVAL '30 days') AS eng
       FROM users u WHERE LOWER(u.handle) = ANY($1::text[]) AND ${USER_PUBLIC} AND u.is_bot = FALSE`, [clean]);
  return rows.map((r: any) => ({ handle: '@' + r.handle, followers: n(r.followers_count), posts_30d: r.posts, avg_engagement: r1(r.eng) }));
}

async function suggestions(userId: string) {
  const { rows } = await db.query(
    `SELECT ${ENG} AS eng, length(COALESCE(p.content, '')) AS len, COALESCE(array_length(p.media_urls, 1), 0) > 0 AS media, p.has_poll AS poll,
            COALESCE(p.thread_len, 0) > 1 AS thread, COALESCE(p.content, '') ~ '[?？]' AS question, COALESCE(p.content, '') ~ '#[[:alnum:]_]' AS tagged
       FROM posts p WHERE p.user_id = $1 AND p.is_published = TRUE AND p.reply_to_id IS NULL AND p.created_at > NOW() - INTERVAL '90 days'`, [userId]);
  if (rows.length < 10) return { available: false, posts: rows.length, reason: 'Post at least 10 times and we will show what works best for you.', items: [] };
  const avg = rows.reduce((s: number, r: any) => s + Number(r.eng), 0) / rows.length;
  const buckets: { key: string; title: string; test: (r: any) => boolean; tip: string }[] = [
    { key: 'media', title: 'Posts with a picture or video', test: (r) => r.media, tip: 'Add an image or short video to more of your posts.' },
    { key: 'question', title: 'Posts that ask a question', test: (r) => r.question, tip: 'End more posts with a question to invite replies.' },
    { key: 'poll', title: 'Polls', test: (r) => r.poll, tip: 'Run a poll about something your followers care about.' },
    { key: 'thread', title: 'Threads', test: (r) => r.thread, tip: 'Turn a bigger idea into a thread instead of one long post.' },
    { key: 'tagged', title: 'Posts with a hashtag', test: (r) => r.tagged, tip: 'Add one relevant hashtag so new people can find the post.' },
    { key: 'short', title: 'Short posts (under 100 characters)', test: (r) => r.len > 0 && r.len < 100, tip: 'Try punchy one-liners more often.' },
    { key: 'long', title: 'Longer posts (over 200 characters)', test: (r) => r.len > 200, tip: 'Go deeper: your longer posts do well.' },
  ];
  const items = buckets.map((b) => {
    const inB = rows.filter(b.test), out = rows.filter((r: any) => !b.test(r));
    if (inB.length < 3 || out.length < 3) return null;
    const a = inB.reduce((s: number, r: any) => s + Number(r.eng), 0) / inB.length;
    const o = out.reduce((s: number, r: any) => s + Number(r.eng), 0) / out.length;
    return { key: b.key, title: b.title, tip: b.tip, posts: inB.length, avg_engagement: r1(a), others_avg: r1(o), lift: o > 0 ? r1(a / o) : null, up: a > o };
  }).filter((x): x is NonNullable<typeof x> => !!x && x.up && (x.lift ?? 0) >= 1.25).sort((a, b) => (b.lift ?? 0) - (a.lift ?? 0)).slice(0, 4);
  return { available: true, posts: rows.length, overall_avg: r1(avg), items,
    note: items.length ? 'Based on your own posts in the last 90 days. A post type can do well because of the topic, so test it, do not assume.' : 'No post type is clearly beating the others yet. Keep experimenting.' };
}

/** GET /api/analytics/creator-insights?compare=handle1,handle2  Forecast and peer tools need a paid plan. */
export const creatorInsights = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthedReq).user.id;
  try {
    const { rows } = await db.query('SELECT premium_tier, followers_count FROM users WHERE id = $1', [userId]);
    const tier = rows[0]?.premium_tier || 'free'; const paid = tier !== 'free';
    const locked = { available: false, locked: true, reason: 'Included with Plus and above.' };
    const compare = typeof req.query.compare === 'string' ? req.query.compare.split(',') : [];
    const [times, trend, opp, peers, cmp, tips] = await Promise.all([
      bestTimes(userId),
      paid ? forecast(userId) : Promise.resolve(locked),
      opportunities(userId),
      paid ? peerStats(userId, n(rows[0]?.followers_count)) : Promise.resolve(locked),
      paid ? compareHandles(compare) : Promise.resolve([]),
      suggestions(userId),
    ]);
    R.ok(res, { generated_at: new Date().toISOString(), tier, best_times: times, follower_forecast: trend, opportunities: opp, peers, compare: cmp, content_suggestions: tips });
  } catch (e) {
    console.error('[creator-insights]', (e as Error).message);
    R.serverError(res, 'Could not load insights');
  }
};
