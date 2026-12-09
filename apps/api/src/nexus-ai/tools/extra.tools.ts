import { db } from '../deps';
import { ToolDef, ToolSource } from './types';
import { POST_PUBLIC, USER_PUBLIC, int, isUuid, likePattern, str } from './visibility';

// Extra Nexus AI tools. Same rules as the original five: public data only, sources built from
// database rows, never from model text. Personal data comes ONLY from ctx.userId (the asker).

const clip = (s: unknown, n: number): string => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d ?? ''));
const POST_COLS = `p.id, p.content, p.created_at, p.language, p.likes_count, p.reposts_count, p.replies_count,
  p.views_count, p.has_warning, p.edited_at, u.handle, u.display_name, u.verified`;
const post = (r: any, ref: number) => ({
  ref, id: r.id, author: '@' + r.handle, verified: !!r.verified, posted: iso(r.created_at), language: r.language ?? null,
  text: clip(r.content, 380), likes: Number(r.likes_count), reposts: Number(r.reposts_count), replies: Number(r.replies_count),
  ...(r.edited_at ? { edited: true } : {}), ...(r.has_warning ? { has_content_warning: true } : {}),
});
const postSrc = (r: any, ref: number): ToolSource => ({ ref, type: 'post', title: `@${r.handle}: ${clip(r.content, 70)}`, url: `/${r.handle}/post/${r.id}` });
const handleArg = (v: unknown) => str(v, 40).replace(/^@/, '').toLowerCase();

// 1 ───────────────────────────────────────────────────────────────────────────
const getPostDetails: ToolDef = {
  name: 'get_post_details',
  status: 'Reading the post…',
  description: 'Full details of ONE public post by id: text, author, date, engagement (likes, reposts, replies, views), hashtags, '
    + 'whether it was edited, and its public community if any. Use an id returned by another tool, never a guessed one.',
  input_schema: { type: 'object', properties: { post_id: { type: 'string', description: 'Post id (UUID).' } }, required: ['post_id'] },
  async run(args, nextRef) {
    if (!isUuid(args.post_id)) return { results: [], sources: [] };
    const { rows } = await db.query(
      `SELECT ${POST_COLS}, c.handle AS community, c.name AS community_name
         FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN communities c ON c.id = p.community_id
        WHERE p.id = $1 AND ${POST_PUBLIC}`, [args.post_id]);
    if (!rows[0]) return { results: [], sources: [] };
    const r = rows[0]; const ref = nextRef();
    const tags = Array.from(new Set((String(r.content).match(/#[\p{L}\p{N}_]{2,40}/gu) ?? []).map((t) => t.toLowerCase())));
    return {
      results: [{ ...post(r, ref), views: Number(r.views_count), hashtags: tags, community: r.community ? `c/${r.community}` : null }],
      sources: [postSrc(r, ref)],
    };
  },
};

// 2 ───────────────────────────────────────────────────────────────────────────
const getCommunityActivity: ToolDef = {
  name: 'get_community_activity',
  status: 'Checking community activity…',
  description: 'Activity of ONE public community over recent days: members, new members, posts, distinct posters and its '
    + 'most-engaged recent posts. Takes the community handle (from search_communities). Private communities are never returned.',
  input_schema: { type: 'object', properties: {
    handle: { type: 'string', description: 'Community handle, e.g. "startups".' },
    days: { type: 'integer', description: 'Look back this many days (1-30). Default 7.' } }, required: ['handle'] },
  async run(args, nextRef) {
    const h = handleArg(args.handle); const days = int(args.days, 1, 30, 7);
    const { rows: c } = await db.query(`SELECT id, handle, name, description, member_count, created_at FROM communities WHERE handle = $1 AND is_private = FALSE`, [h]);
    if (!c[0]) return { results: [], sources: [] };
    const [stats, top] = await Promise.all([
      db.query(`SELECT (SELECT COUNT(*) FROM community_members WHERE community_id = $1 AND joined_at > NOW() - make_interval(days => $2::int))::int AS new_members,
                       COUNT(p.id)::int AS posts, COUNT(DISTINCT p.user_id)::int AS posters
                  FROM posts p JOIN users u ON u.id = p.user_id
                 WHERE p.community_id = $1 AND ${POST_PUBLIC} AND p.created_at > NOW() - make_interval(days => $2::int)`, [c[0].id, days]),
      db.query(`SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
                 WHERE p.community_id = $1 AND ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.created_at > NOW() - make_interval(days => $2::int)
                 ORDER BY (p.likes_count + 2 * p.reposts_count + 2 * p.replies_count) DESC, p.created_at DESC LIMIT 3`, [c[0].id, days]),
    ]);
    const ref = nextRef(); const sources: ToolSource[] = [{ ref, type: 'community', title: `c/${c[0].handle} · ${clip(c[0].name, 60)}`, url: `/communities/${c[0].handle}` }];
    const topPosts = top.rows.map((r: any) => { const pr = nextRef(); sources.push(postSrc(r, pr)); return post(r, pr); });
    return { results: [{ ref, refs: topPosts.map((p) => p.ref), community: `c/${c[0].handle}`, name: c[0].name, description: clip(c[0].description, 200),
      members: Number(c[0].member_count), period_days: days, new_members: stats.rows[0].new_members, posts: stats.rows[0].posts,
      distinct_posters: stats.rows[0].posters, top_posts: topPosts }], sources };
  },
};

// 3 ───────────────────────────────────────────────────────────────────────────
const getDebateDetails: ToolDef = {
  name: 'get_debate_details',
  status: 'Reading the debate…',
  description: 'Everything about ONE debate by id: question, status, vote split with percentages, number of arguments and the '
    + 'five most-liked arguments on each side. Use an id from search_debates. Report numbers exactly; never declare a winner.',
  input_schema: { type: 'object', properties: { debate_id: { type: 'string', description: 'Debate id (UUID).' } }, required: ['debate_id'] },
  async run(args, nextRef) {
    if (!isUuid(args.debate_id)) return { results: [], sources: [] };
    const { rows } = await db.query(
      `SELECT d.* FROM debates d JOIN users u ON u.id = d.creator_id WHERE d.id = $1 AND d.status IN ('open','closed') AND ${USER_PUBLIC}`, [args.debate_id]);
    if (!rows[0]) return { results: [], sources: [] };
    const d = rows[0];
    const a = await db.query(
      `SELECT side, content, likes_count, created_at FROM (
         SELECT da.*, ROW_NUMBER() OVER (PARTITION BY da.side ORDER BY da.likes_count DESC, da.created_at) rn
           FROM debate_arguments da JOIN users u ON u.id = da.user_id WHERE da.debate_id = $1 AND ${USER_PUBLIC}) t
        WHERE rn <= 5 ORDER BY side, rn`, [d.id]);
    const total = Number(d.for_votes) + Number(d.against_votes);
    const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : null);
    const side = (s: string) => a.rows.filter((x: any) => x.side === s).map((x: any) => ({ text: clip(x.content, 300), likes: Number(x.likes_count) }));
    const ref = nextRef();
    return {
      results: [{ ref, id: d.id, question: clip(d.title, 280), description: clip(d.description, 400), category: d.category, status: d.status,
        created: iso(d.created_at), for_label: d.for_label, against_label: d.against_label,
        votes_for: Number(d.for_votes), votes_against: Number(d.against_votes), total_votes: total,
        percent_for: pct(Number(d.for_votes)), percent_against: pct(Number(d.against_votes)),
        total_arguments: Number(d.total_arguments), top_arguments_for: side('for'), top_arguments_against: side('against') }],
      sources: [{ ref, type: 'debate', title: clip(d.title, 100), url: `/debates/${d.id}` }],
    };
  },
};

// 4 ───────────────────────────────────────────────────────────────────────────
const getCreatorProfile: ToolDef = {
  name: 'get_public_creator_profile',
  status: 'Looking up the profile…',
  description: 'Public profile of a Nexus account by @handle: name, bio, verified/journalist badges, followers, following, '
    + 'join date, posting activity in the last 30 days and three recent public posts. Only public information.',
  input_schema: { type: 'object', properties: { handle: { type: 'string', description: 'Account handle, with or without @.' } }, required: ['handle'] },
  async run(args, nextRef) {
    const h = handleArg(args.handle);
    const { rows } = await db.query(
      `SELECT u.id, u.handle, u.display_name, u.bio, u.verified, u.is_journalist, u.followers_count, u.following_count, u.created_at,
              (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.created_at > NOW() - INTERVAL '30 days')::int AS posts_30d
         FROM users u WHERE LOWER(u.handle) = $1 AND ${USER_PUBLIC} AND u.is_bot = FALSE`, [h]);
    if (!rows[0]) return { results: [], sources: [] };
    const u = rows[0];
    const recent = await db.query(
      `SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.user_id = $1 AND ${POST_PUBLIC} AND p.reply_to_id IS NULL ORDER BY p.created_at DESC LIMIT 3`, [u.id]);
    const ref = nextRef(); const sources: ToolSource[] = [{ ref, type: 'user', title: `@${u.handle}${u.display_name ? ' · ' + clip(u.display_name, 50) : ''}`, url: `/${u.handle}` }];
    const posts = recent.rows.map((r: any) => { const pr = nextRef(); sources.push(postSrc(r, pr)); return post(r, pr); });
    return { results: [{ ref, refs: posts.map((p) => p.ref), handle: '@' + u.handle, name: u.display_name, bio: clip(u.bio, 300),
      verified: !!u.verified, journalist: !!u.is_journalist, followers: Number(u.followers_count), following: Number(u.following_count),
      joined: iso(u.created_at), posts_last_30_days: u.posts_30d, recent_posts: posts }], sources };
  },
};

// 5 ───────────────────────────────────────────────────────────────────────────
const getCreatorAnalytics: ToolDef = {
  name: 'get_creator_analytics',
  status: 'Reading your analytics…',
  description: "The SIGNED-IN user's own analytics (never anyone else's): posts, likes/reposts/replies received, new followers, "
    + 'average engagement per post, best day and hour to post (IST) and their top posts, over recent days.',
  input_schema: { type: 'object', properties: { days: { type: 'integer', description: 'Period in days (7-90). Default 30.' } } },
  async run(args, nextRef, ctx) {
    const days = int(args.days, 7, 90, 30);
    const [sum, foll, best, top] = await Promise.all([
      db.query(`SELECT COUNT(*)::int posts, COALESCE(SUM(likes_count),0)::int likes, COALESCE(SUM(reposts_count),0)::int reposts,
                       COALESCE(SUM(replies_count),0)::int replies, COALESCE(SUM(views_count),0)::int views
                  FROM posts WHERE user_id = $1 AND is_published AND reply_to_id IS NULL AND created_at > NOW() - make_interval(days => $2::int)`, [ctx.userId, days]),
      db.query(`SELECT COUNT(*)::int n FROM follows WHERE following_id = $1 AND created_at > NOW() - make_interval(days => $2::int)`, [ctx.userId, days]),
      db.query(`SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'Dy') AS dow, EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Kolkata')::int AS hour,
                       AVG(likes_count + 2 * reposts_count + 2 * replies_count) AS eng, COUNT(*) n
                  FROM posts WHERE user_id = $1 AND is_published AND reply_to_id IS NULL AND created_at > NOW() - INTERVAL '90 days'
                 GROUP BY 1, 2 HAVING COUNT(*) >= 2 ORDER BY eng DESC LIMIT 1`, [ctx.userId]),
      db.query(`SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
                 WHERE p.user_id = $1 AND p.is_published AND p.reply_to_id IS NULL AND p.created_at > NOW() - make_interval(days => $2::int)
                 ORDER BY (p.likes_count + 2 * p.reposts_count + 2 * p.replies_count) DESC LIMIT 3`, [ctx.userId, days]),
    ]);
    const s = sum.rows[0]; const sources: ToolSource[] = [];
    const topPosts = top.rows.map((r: any) => { const pr = nextRef(); sources.push(postSrc(r, pr)); return post(r, pr); });
    return { results: [{ refs: topPosts.map((p) => p.ref), period_days: days, posts: s.posts, likes_received: s.likes, reposts_received: s.reposts,
      replies_received: s.replies, views: s.views, new_followers: foll.rows[0].n,
      avg_engagement_per_post: s.posts ? Math.round(((s.likes + 2 * s.reposts + 2 * s.replies) / s.posts) * 10) / 10 : 0,
      best_time_ist: best.rows[0] ? `${best.rows[0].dow} ${String(best.rows[0].hour).padStart(2, '0')}:00` : 'not enough posts yet',
      top_posts: topPosts }], sources };
  },
};

// 6 ───────────────────────────────────────────────────────────────────────────
const getTrendingHistory: ToolDef = {
  name: 'get_trending_history',
  status: 'Tracing the hashtag over time…',
  description: 'Day-by-day history (IST) of ONE hashtag in public posts: posts and distinct authors per day, the peak day, and the '
    + 'first and latest use. Use to say whether a topic is rising, steady or fading.',
  input_schema: { type: 'object', properties: {
    tag: { type: 'string', description: 'Hashtag without or with #.' },
    days: { type: 'integer', description: 'Look back this many days (3-30). Default 14.' } }, required: ['tag'] },
  async run(args, nextRef) {
    const tag = str(args.tag, 40).replace(/^#/, '').toLowerCase();
    if (!/^[\p{L}\p{N}_]{2,40}$/u.test(tag)) return { results: [], sources: [] };
    const days = int(args.days, 3, 30, 14);
    const { rows } = await db.query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, COUNT(p.id)::int AS posts, COUNT(DISTINCT p.user_id)::int AS authors
         FROM generate_series((NOW() AT TIME ZONE 'Asia/Kolkata')::date - ($2::int - 1), (NOW() AT TIME ZONE 'Asia/Kolkata')::date, INTERVAL '1 day') d
         LEFT JOIN (SELECT p.* FROM posts p JOIN users u ON u.id = p.user_id
                     WHERE ${POST_PUBLIC} AND p.content ~* ('(^|[^[:alnum:]_])#' || $1 || '([^[:alnum:]_]|$)')) p
           ON (p.created_at AT TIME ZONE 'Asia/Kolkata')::date = d::date
        GROUP BY d ORDER BY d`, [tag, days]);
    const total = rows.reduce((s: number, r: any) => s + r.posts, 0);
    if (!total) return { results: [], sources: [] };
    const peak = rows.reduce((a: any, r: any) => (r.posts > a.posts ? r : a), rows[0]);
    const half = Math.floor(rows.length / 2);
    const first = rows.slice(0, half).reduce((s: number, r: any) => s + r.posts, 0), second = rows.slice(half).reduce((s: number, r: any) => s + r.posts, 0);
    const ref = nextRef();
    return { results: [{ ref, tag: '#' + tag, period_days: days, total_posts: total, peak_day: peak.day, peak_posts: peak.posts,
      direction: second > first * 1.25 ? 'rising' : second < first * 0.75 ? 'fading' : 'steady', daily: rows }],
      sources: [{ ref, type: 'topic', title: `#${tag}`, url: `/hashtag/${tag}` }] };
  },
};

// 7 ───────────────────────────────────────────────────────────────────────────
const findUnanswered: ToolDef = {
  name: 'find_unanswered_questions',
  status: 'Looking for open questions…',
  description: 'Recent public posts that ask a question and have no replies yet, optionally on a topic. Good for "what can I '
    + 'help with" or finding people to reply to. Excludes the asker\'s own posts.',
  input_schema: { type: 'object', properties: {
    topic: { type: 'string', description: 'Optional keywords.' },
    days: { type: 'integer', description: 'Look back this many days (1-14). Default 7.' },
    limit: { type: 'integer', description: 'Number of posts (1-8). Default 5.' } } },
  async run(args, nextRef, ctx) {
    const q = str(args.topic, 100); const days = int(args.days, 1, 14, 7); const limit = int(args.limit, 1, 8, 5);
    const { rows } = await db.query(
      `SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.replies_count = 0 AND p.user_id <> $4::uuid
          AND p.content ~ '[?？]' AND p.created_at > NOW() - make_interval(days => $1::int)
          AND ($2::text IS NULL OR p.content ILIKE $2 ESCAPE '\\')
        ORDER BY p.created_at DESC LIMIT $3`, [days, q.length >= 2 ? likePattern(q) : null, limit, ctx.userId]);
    const sources: ToolSource[] = [];
    const results = rows.map((r: any) => { const ref = nextRef(); sources.push(postSrc(r, ref)); return post(r, ref); });
    return { results, sources };
  },
};

// 8 ───────────────────────────────────────────────────────────────────────────
const getRecommendations: ToolDef = {
  name: 'get_personalized_recommendations',
  status: 'Finding things for you…',
  description: "Suggestions for the SIGNED-IN user based on their own interests, languages, follows and communities: people to "
    + 'follow, public communities to join, or recent posts to read. Each item says why it was suggested.',
  input_schema: { type: 'object', properties: {
    kind: { type: 'string', enum: ['people', 'communities', 'posts'], description: 'What to recommend. Default people.' },
    limit: { type: 'integer', description: 'How many (1-6). Default 5.' } } },
  async run(args, nextRef, ctx) {
    const kind = args.kind === 'communities' || args.kind === 'posts' ? args.kind : 'people';
    const limit = int(args.limit, 1, 6, 5);
    const { rows: me } = await db.query(`SELECT COALESCE(interests, '{}')::text[] AS interests FROM users WHERE id = $1`, [ctx.userId]);
    const interests: string[] = (me[0]?.interests ?? []).filter((i: string) => i && i.length > 1).slice(0, 10);
    const sources: ToolSource[] = [];
    if (kind === 'people') {
      const { rows } = await db.query(
        `SELECT u.handle, u.display_name, u.bio, u.verified, u.followers_count,
                (SELECT array_agg(i) FROM unnest($2::text[]) i WHERE strpos(lower(COALESCE(u.bio,'')), lower(i)) > 0) AS matched,
                (SELECT COUNT(*) FROM follows f2 JOIN follows f1 ON f1.following_id = f2.follower_id
                  WHERE f1.follower_id = $1 AND f2.following_id = u.id)::int AS mutuals
           FROM users u
          WHERE ${USER_PUBLIC} AND u.is_bot = FALSE AND u.id <> $1
            AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id)
            AND EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.is_published AND p.created_at > NOW() - INTERVAL '30 days')
          ORDER BY (SELECT COUNT(*) FROM unnest($2::text[]) i WHERE strpos(lower(COALESCE(u.bio,'')), lower(i)) > 0) * 3
                   + LEAST(5, (SELECT COUNT(*) FROM follows f2 JOIN follows f1 ON f1.following_id = f2.follower_id WHERE f1.follower_id = $1 AND f2.following_id = u.id)) * 2
                   + LN(1 + u.followers_count) DESC
          LIMIT $3`, [ctx.userId, interests, limit]);
      return { results: rows.map((u: any) => { const ref = nextRef();
        sources.push({ ref, type: 'user', title: `@${u.handle}${u.display_name ? ' · ' + clip(u.display_name, 50) : ''}`, url: `/${u.handle}` });
        const why = [u.matched?.length ? `shares your interest in ${u.matched.slice(0, 2).join(', ')}` : '', u.mutuals ? `followed by ${u.mutuals} people you follow` : ''].filter(Boolean);
        return { ref, handle: '@' + u.handle, name: u.display_name, bio: clip(u.bio, 160), verified: !!u.verified, followers: Number(u.followers_count), why: why.join('; ') || 'active recently' };
      }), sources };
    }
    if (kind === 'communities') {
      const { rows } = await db.query(
        `SELECT c.handle, c.name, c.description, c.member_count,
                (SELECT array_agg(i) FROM unnest($2::text[]) i WHERE strpos(lower(c.name || ' ' || COALESCE(c.description,'')), lower(i)) > 0) AS matched
           FROM communities c
          WHERE c.is_private = FALSE
            AND NOT EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = $1)
          ORDER BY (SELECT COUNT(*) FROM unnest($2::text[]) i WHERE strpos(lower(c.name || ' ' || COALESCE(c.description,'')), lower(i)) > 0) DESC, c.member_count DESC
          LIMIT $3`, [ctx.userId, interests, limit]);
      return { results: rows.map((c: any) => { const ref = nextRef();
        sources.push({ ref, type: 'community', title: `c/${c.handle} · ${clip(c.name, 60)}`, url: `/communities/${c.handle}` });
        return { ref, community: `c/${c.handle}`, name: c.name, description: clip(c.description, 160), members: Number(c.member_count),
          why: c.matched?.length ? `matches your interest in ${c.matched.slice(0, 2).join(', ')}` : 'popular public community' };
      }), sources };
    }
    const { rows } = await db.query(
      `SELECT ${POST_COLS},
              (SELECT array_agg(i) FROM unnest($2::text[]) i WHERE strpos(lower(p.content), lower(i)) > 0) AS matched,
              EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) AS followed
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC} AND p.reply_to_id IS NULL AND p.user_id <> $1 AND p.created_at > NOW() - INTERVAL '7 days'
          AND NOT EXISTS (SELECT 1 FROM likes l WHERE l.user_id = $1 AND l.post_id = p.id)
        ORDER BY (SELECT COUNT(*) FROM unnest($2::text[]) i WHERE strpos(lower(p.content), lower(i)) > 0) * 2
                 + CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) THEN 2 ELSE 0 END
                 + LEAST(1.2, 0.6 * LN(1 + p.likes_count + 2 * p.reposts_count + 2 * p.replies_count)) DESC, p.created_at DESC
        LIMIT $3`, [ctx.userId, interests, limit]);
    return { results: rows.map((r: any) => { const ref = nextRef(); sources.push(postSrc(r, ref));
      return { ...post(r, ref), why: [r.matched?.length ? `about ${r.matched.slice(0, 2).join(', ')}` : '', r.followed ? 'from someone you follow' : ''].filter(Boolean).join('; ') || 'recent and well-received' };
    }), sources };
  },
};

export const EXTRA_TOOLS: ToolDef[] = [getPostDetails, getCommunityActivity, getDebateDetails, getCreatorProfile,
  getCreatorAnalytics, getTrendingHistory, findUnanswered, getRecommendations];
