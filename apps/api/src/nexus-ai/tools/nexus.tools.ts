import { db } from '../deps';
import { ToolDef, ToolSource } from './types';
import { EXTRA_TOOLS } from './extra.tools';
import { POST_PUBLIC, USER_PUBLIC, int, isUuid, likePattern, str } from './visibility';

const clip = (s: unknown, n: number): string => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

const postUrl = (handle: string, id: string) => `/${handle}/post/${id}`;

const postRow = (r: any, ref: number) => ({
  ref,
  id: r.id,
  author: '@' + r.handle,
  verified: !!r.verified,
  posted: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  language: r.language ?? null,
  text: clip(r.content, 380),
  likes: Number(r.likes_count),
  reposts: Number(r.reposts_count),
  replies: Number(r.replies_count),
  ...(r.has_warning ? { has_content_warning: true } : {}),
});

const postSource = (r: any, ref: number): ToolSource => ({
  ref,
  type: 'post',
  title: `@${r.handle}: ${clip(r.content, 70)}`,
  url: postUrl(r.handle, r.id),
});

const POST_COLS = `p.id, p.content, p.created_at, p.language, p.likes_count, p.reposts_count,
  p.replies_count, p.has_warning, u.handle, u.verified`;

// ───────────────────────────────────────────────────────────────────────────────
const searchPosts: ToolDef = {
  name: 'search_nexus_posts',
  status: 'Searching Nexus posts…',
  description:
    'Search PUBLIC top-level posts on Deemona Nexus. With a keyword it finds matching posts; with NO query ' +
    'it returns the most engaging recent posts, which is the right call for broad questions like what ' +
    'people are saying or posting lately. Returns up to 8 posts with author, date, text, engagement and a ref number.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Optional keywords (2-100 characters). Leave empty for recent posts in general.' },
      days: { type: 'integer', description: 'Look back this many days (1-30). Default 7.' },
      language: { type: 'string', description: 'Optional language code of the post, e.g. "en" or "hi".' },
      limit: { type: 'integer', description: 'Number of posts (1-8). Default 5.' },
    },
    required: [],
  },
  async run(args, nextRef) {
    const q = str(args.query, 100);
    const hasQuery = q.length >= 2;
    const days = int(args.days, 1, 30, 7);
    const limit = int(args.limit, 1, 8, 5);
    const lang = str(args.language, 10) || null;
    const { rows } = await db.query(
      `SELECT ${POST_COLS}
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${POST_PUBLIC}
          AND p.reply_to_id IS NULL
          AND p.created_at >= NOW() - make_interval(days => $2::int)
          AND ($3::text IS NULL OR p.language = $3)
          AND ($6::boolean = FALSE OR p.search_vector @@ websearch_to_tsquery('english', $1) OR p.content ILIKE $4 ESCAPE '\\')
          AND COALESCE(p.content, '') <> ''
        ORDER BY (p.likes_count * 2 + p.reposts_count * 3 + p.replies_count * 2) DESC, p.created_at DESC
        LIMIT $5`,
      [hasQuery ? q : '', days, lang, likePattern(q), limit, hasQuery],
    );
    const results: unknown[] = [];
    const sources: ToolSource[] = [];
    for (const r of rows) {
      const ref = nextRef();
      results.push(postRow(r, ref));
      sources.push(postSource(r, ref));
    }
    return { results, sources };
  },
};

// ───────────────────────────────────────────────────────────────────────────────
const getPostThread: ToolDef = {
  name: 'get_post_thread',
  status: 'Reading the discussion…',
  description:
    'Get one public post and its most-liked public replies, to summarise a discussion. Needs a post id ' +
    'returned earlier by search_nexus_posts (the id field), never a guessed one.',
  input_schema: {
    type: 'object',
    properties: { post_id: { type: 'string', description: 'The post id (UUID).' } },
    required: ['post_id'],
  },
  async run(args, nextRef) {
    const id = args.post_id;
    if (!isUuid(id)) return { results: [], sources: [] };
    const main = await db.query(
      `SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.id = $1 AND ${POST_PUBLIC}`,
      [id],
    );
    if (!main.rows.length) return { results: [], sources: [] };
    const replies = await db.query(
      `SELECT ${POST_COLS} FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.reply_to_id = $1 AND ${POST_PUBLIC}
        ORDER BY p.likes_count DESC, p.created_at ASC LIMIT 8`,
      [id],
    );
    const results: unknown[] = [];
    const sources: ToolSource[] = [];
    const m = main.rows[0];
    const mref = nextRef();
    results.push({ kind: 'post', ...postRow(m, mref) });
    sources.push(postSource(m, mref));
    for (const r of replies.rows) {
      const ref = nextRef();
      results.push({ kind: 'reply', ...postRow(r, ref) });
      sources.push(postSource(r, ref));
    }
    return { results, sources };
  },
};

// ───────────────────────────────────────────────────────────────────────────────
const trending: ToolDef = {
  name: 'get_trending_topics',
  status: 'Checking trending topics…',
  description:
    'List the most-used hashtags in PUBLIC posts over a recent period, with post counts. Use for what is ' +
    'trending or popular on Nexus.',
  input_schema: {
    type: 'object',
    properties: {
      days: { type: 'integer', description: 'Look back this many days (1-7). Default 1.' },
      limit: { type: 'integer', description: 'Number of hashtags (1-10). Default 8.' },
    },
  },
  async run(args, nextRef) {
    const days = int(args.days, 1, 7, 1);
    const limit = int(args.limit, 1, 10, 8);
    // Hashtags are read from public post text (works for Hindi and other scripts).
    const { rows } = await db.query(
      `SELECT lower(t.tag) AS tag, COUNT(DISTINCT t.post_id) AS posts, SUM(t.eng) AS engagement
         FROM (
           SELECT p.id AS post_id,
                  (p.likes_count + p.reposts_count + p.replies_count) AS eng,
                  (regexp_matches(p.content, '#([^\\s!-/:-@\\[-\\^\`{-~…।]+)', 'g'))[1] AS tag
             FROM posts p JOIN users u ON u.id = p.user_id
            WHERE ${POST_PUBLIC}
              AND p.created_at >= NOW() - make_interval(days => $1::int)
         ) t
        GROUP BY lower(t.tag)
        ORDER BY posts DESC, engagement DESC
        LIMIT $2`,
      [days, limit],
    );
    const results: unknown[] = [];
    const sources: ToolSource[] = [];
    if (rows.length) {
      const ref = nextRef();
      sources.push({ ref, type: 'topic', title: `Trending on Nexus (last ${days} day${days > 1 ? 's' : ''})`, url: '/trending' });
      rows.forEach((r: any) =>
        results.push({ ref, hashtag: '#' + r.tag, posts: Number(r.posts), engagement: Number(r.engagement) }),
      );
    }
    return { results, sources };
  },
};

// ───────────────────────────────────────────────────────────────────────────────
const searchCommunities: ToolDef = {
  name: 'search_communities',
  status: 'Looking up communities…',
  description: 'Search PUBLIC communities on Nexus by keyword. Private communities are never returned.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Keywords (2-100 characters).' },
      limit: { type: 'integer', description: 'Number of communities (1-6). Default 5.' },
    },
    required: ['query'],
  },
  async run(args, nextRef) {
    const q = str(args.query, 100);
    if (q.length < 2) return { results: [], sources: [] };
    const limit = int(args.limit, 1, 6, 5);
    const { rows } = await db.query(
      `SELECT c.handle, c.name, c.description, c.member_count, c.post_count
         FROM communities c
        WHERE c.is_private = FALSE
          AND (c.name ILIKE $1 ESCAPE '\\' OR c.handle ILIKE $1 ESCAPE '\\' OR c.description ILIKE $1 ESCAPE '\\')
        ORDER BY c.member_count DESC LIMIT $2`,
      [likePattern(q), limit],
    );
    const results: unknown[] = [];
    const sources: ToolSource[] = [];
    for (const r of rows) {
      const ref = nextRef();
      results.push({
        ref, name: clip(r.name, 80), handle: r.handle, description: clip(r.description, 240),
        members: Number(r.member_count), posts: Number(r.post_count),
      });
      sources.push({ ref, type: 'community', title: clip(r.name, 80), url: `/communities/${r.handle}` });
    }
    return { results, sources };
  },
};

// ───────────────────────────────────────────────────────────────────────────────
const searchDebates: ToolDef = {
  name: 'search_debates',
  status: 'Reading debates…',
  description:
    'Find Nexus debates by keyword and get the vote counts plus the most-liked arguments on each side. ' +
    'Report the numbers exactly as given and do not declare a winner.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Optional keywords. Leave empty for recent debates.' },
      status: { type: 'string', enum: ['open', 'closed'], description: 'Optional status filter.' },
      limit: { type: 'integer', description: 'Number of debates (1-3). Default 3.' },
    },
  },
  async run(args, nextRef) {
    const q = str(args.query, 100);
    const status = args.status === 'open' || args.status === 'closed' ? args.status : null;
    const limit = int(args.limit, 1, 3, 3);
    const { rows } = await db.query(
      `SELECT d.id, d.title, d.description, d.category, d.status, d.for_label, d.against_label,
              d.for_votes, d.against_votes, d.total_arguments, d.created_at
         FROM debates d JOIN users u ON u.id = d.creator_id
        WHERE ${USER_PUBLIC}
          AND d.status IN ('open','closed')
          AND ($2::text IS NULL OR d.status = $2)
          AND ($1::text IS NULL OR d.title ILIKE $1 ESCAPE '\\' OR d.description ILIKE $1 ESCAPE '\\')
        ORDER BY d.created_at DESC LIMIT $3`,
      [q.length >= 2 ? likePattern(q) : null, status, limit],
    );
    const results: unknown[] = [];
    const sources: ToolSource[] = [];
    for (const d of rows) {
      const args2 = await db.query(
        `SELECT side, content, likes_count FROM (
            SELECT da.side, da.content, da.likes_count,
                   ROW_NUMBER() OVER (PARTITION BY da.side ORDER BY da.likes_count DESC, da.created_at ASC) AS rn
              FROM debate_arguments da JOIN users u ON u.id = da.user_id
             WHERE da.debate_id = $1 AND ${USER_PUBLIC}) t
          WHERE rn <= 3 ORDER BY side, rn`,
        [d.id],
      );
      const ref = nextRef();
      const mk = (side: string) =>
        args2.rows.filter((a: any) => a.side === side).map((a: any) => ({ text: clip(a.content, 280), likes: Number(a.likes_count) }));
      results.push({
        ref, title: clip(d.title, 160), description: clip(d.description, 240), category: d.category, status: d.status,
        for_label: d.for_label, against_label: d.against_label,
        votes_for: Number(d.for_votes), votes_against: Number(d.against_votes), total_arguments: Number(d.total_arguments),
        top_arguments_for: mk('for'), top_arguments_against: mk('against'),
      });
      sources.push({ ref, type: 'debate', title: clip(d.title, 100), url: `/debates/${d.id}` });
    }
    return { results, sources };
  },
};


export const NEXUS_TOOLS: ToolDef[] = [searchPosts, getPostThread, trending, searchCommunities, searchDebates, ...EXTRA_TOOLS];
