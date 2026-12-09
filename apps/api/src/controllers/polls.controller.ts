import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { createPost } from './posts.controller';

type AuthedReq = Request & { user: { id: string } };
const uid = (req: Request) => ((req as AuthedReq).user?.id as string | undefined) ?? null;
const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const MIN_SEGMENT = 3;   // groups smaller than this are folded into "Other" so a creator cannot single out a voter

/** The post is published, not hidden, and (if in a private community) the viewer is a member or the author. */
const VISIBLE = `p.is_published = TRUE AND p.hidden_at IS NULL AND (p.community_id IS NULL OR p.user_id = $2::uuid OR EXISTS (
    SELECT 1 FROM communities c WHERE c.id = p.community_id AND (c.is_private = FALSE OR EXISTS (
      SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = $2::uuid))))`;

function runCreatePost(base: Request, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
  return new Promise((resolve) => {
    const out = { status: 200 };
    const fake: any = { status(c: number) { out.status = c; return fake; }, json(b: unknown) { resolve({ status: out.status, body: b }); return fake; }, send() { resolve({ status: out.status, body: null }); return fake; } };
    const req: any = Object.assign(Object.create(Object.getPrototypeOf(base)), base, { body });
    createPost(req as Request, fake as Response).catch((e) => resolve({ status: 500, body: { error: (e as Error).message } }));
  });
}

/** POST /api/polls { content, options: [2-4], hours: 1-168, language?, community_id? }  Creates the post and its poll together. */
export const createPollPost = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!;
  const labels = Array.isArray(req.body?.options) ? req.body.options.map((o: unknown) => String(o ?? '').trim()) : [];
  if (labels.length < 2 || labels.length > 4) { R.badRequest(res, 'A poll needs 2 to 4 options.'); return; }
  if (labels.some((l: string) => !l || l.length > 80)) { R.badRequest(res, 'Each option needs 1 to 80 characters.'); return; }
  if (new Set(labels.map((l: string) => l.toLowerCase())).size !== labels.length) { R.badRequest(res, 'Options must be different from each other.'); return; }
  const hours = Math.min(168, Math.max(1, parseInt(String(req.body?.hours ?? 24), 10) || 24));
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content) { R.badRequest(res, 'Ask a question for your poll.'); return; }

  const r = await runCreatePost(req, { content, language: req.body.language, community_id: req.body.community_id, org_handle: req.body.org_handle });
  const post = r.body?.data;
  if (!(r.status >= 200 && r.status < 300 && post?.id)) {
    res.status(r.status >= 400 && r.status < 600 ? r.status : 500).json({ success: false, error: r.body?.error || 'Could not post.' }); return;
  }
  try {
    const { rows } = await db.query(`INSERT INTO polls (post_id, ends_at) VALUES ($1, NOW() + ($2::int || ' hours')::interval) RETURNING id, ends_at`, [post.id, hours]);
    for (let i = 0; i < labels.length; i++) await db.query('INSERT INTO poll_options (poll_id, label, position) VALUES ($1,$2,$3)', [rows[0].id, labels[i], i + 1]);
    await db.query('UPDATE posts SET has_poll = TRUE WHERE id = $1', [post.id]);
    R.created(res, { ...post, has_poll: true, poll_id: rows[0].id, ends_at: rows[0].ends_at });
  } catch (e) {
    await db.query('DELETE FROM posts WHERE id = $1', [post.id]).catch(() => undefined);
    await db.query('UPDATE users SET posts_count = GREATEST(posts_count - 1, 0) WHERE id = $1', [userId]).catch(() => undefined);
    R.serverError(res, 'Could not create the poll.');
  }
};

async function loadPoll(postId: string, viewerId: string | null) {
  const { rows } = await db.query(
    `SELECT pl.id, pl.post_id, pl.ends_at, pl.total_votes, p.user_id AS author_id
       FROM polls pl JOIN posts p ON p.id = pl.post_id WHERE pl.post_id = $1 AND ${VISIBLE}`, [postId, viewerId]);
  return rows[0] ?? null;
}

/** GET /api/polls/post/:postId */
export const getPoll = async (req: Request, res: Response): Promise<void> => {
  const postId = req.params.postId; const viewer = uid(req);
  if (!isUuid(postId)) { R.notFound(res, 'No poll for this post'); return; }
  const poll = await loadPoll(postId, viewer);
  if (!poll) { R.notFound(res, 'No poll for this post'); return; }
  const [{ rows: options }, { rows: mine }] = await Promise.all([
    db.query('SELECT id, label, position, votes_count FROM poll_options WHERE poll_id = $1 ORDER BY position', [poll.id]),
    viewer ? db.query('SELECT option_id FROM poll_votes WHERE poll_id = $1 AND user_id = $2', [poll.id, viewer]) : Promise.resolve({ rows: [] as any[] }),
  ]);
  const total = options.reduce((s: number, o: any) => s + Number(o.votes_count), 0);
  const expired = new Date(poll.ends_at).getTime() <= Date.now();
  const voted = !!mine[0];
  const showResults = voted || expired || viewer === poll.author_id;   // no peeking before you vote
  R.ok(res, {
    id: poll.id, post_id: poll.post_id, ends_at: poll.ends_at, expired, total_votes: total, user_vote: mine[0]?.option_id ?? null, results_visible: showResults,
    options: options.map((o: any) => ({ id: o.id, label: o.label, ...(showResults ? { votes: Number(o.votes_count), percentage: total ? Math.round((Number(o.votes_count) / total) * 100) : 0 } : {}) })),
  });
};

/** POST /api/polls/post/:postId/vote { option_id } */
export const votePoll = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const postId = req.params.postId;
  if (!isUuid(postId) || !isUuid(req.body?.option_id)) { R.badRequest(res, 'Invalid vote.'); return; }
  const poll = await loadPoll(postId, userId);
  if (!poll) { R.notFound(res, 'Poll not found'); return; }
  if (new Date(poll.ends_at).getTime() <= Date.now()) { R.badRequest(res, 'This poll has ended.'); return; }
  const opt = await db.query('SELECT id, position FROM poll_options WHERE id = $1 AND poll_id = $2', [req.body.option_id, poll.id]);
  if (!opt.rows[0]) { R.badRequest(res, 'Invalid option'); return; }
  const ins = await db.query(
    `INSERT INTO poll_votes (poll_id, user_id, option_id, option_idx) VALUES ($1,$2,$3,$4) ON CONFLICT (poll_id, user_id) DO NOTHING RETURNING user_id`,
    [poll.id, userId, opt.rows[0].id, opt.rows[0].position - 1]);
  if (!ins.rows[0]) { R.conflict(res, 'You have already voted.'); return; }
  await db.query('UPDATE poll_options SET votes_count = votes_count + 1 WHERE id = $1', [opt.rows[0].id]);
  await db.query('UPDATE polls SET total_votes = total_votes + 1 WHERE id = $1', [poll.id]);
  await getPoll(req, res);
};

const fold = (rows: { key: string; votes: number }[]) => {
  const big = rows.filter((r) => r.votes >= MIN_SEGMENT), small = rows.filter((r) => r.votes < MIN_SEGMENT);
  const other = small.reduce((s, r) => s + r.votes, 0);
  return [...big.sort((a, b) => b.votes - a.votes), ...(other ? [{ key: 'Other (small groups)', votes: other }] : [])];
};

/** GET /api/polls/post/:postId/analytics  Author only. Aggregates only; groups under 3 voters are folded together. */
export const pollAnalytics = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const postId = req.params.postId;
  if (!isUuid(postId)) { R.notFound(res, 'Poll not found'); return; }
  const poll = await loadPoll(postId, userId);
  if (!poll) { R.notFound(res, 'Poll not found'); return; }
  if (poll.author_id !== userId) { R.forbidden(res, 'Only the poll creator can see poll analytics.'); return; }

  const base = `FROM poll_votes v JOIN users u ON u.id = v.user_id WHERE v.poll_id = $1`;
  const [opts, lang, rel, age, loc, hours, views] = await Promise.all([
    db.query('SELECT id, label, votes_count FROM poll_options WHERE poll_id = $1 ORDER BY position', [poll.id]),
    db.query(`SELECT COALESCE(u.preferred_langs[1], 'unknown') AS k, COUNT(*)::int AS votes ${base} GROUP BY 1`, [poll.id]),
    db.query(`SELECT CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = v.user_id AND f.following_id = $2) THEN 'Follow you' ELSE 'Do not follow you' END AS k, COUNT(*)::int AS votes
                FROM poll_votes v WHERE v.poll_id = $1 GROUP BY 1`, [poll.id, userId]),
    db.query(`SELECT CASE WHEN u.created_at > NOW() - INTERVAL '30 days' THEN 'New accounts (under 30 days)' ELSE 'Established accounts' END AS k, COUNT(*)::int AS votes ${base} GROUP BY 1`, [poll.id]),
    db.query(`SELECT INITCAP(TRIM(u.location)) AS k, COUNT(*)::int AS votes ${base} AND u.location IS NOT NULL AND TRIM(u.location) <> '' GROUP BY 1`, [poll.id]),
    db.query(`SELECT to_char(date_trunc('hour', v.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD HH24:00') AS t, COUNT(*)::int AS votes FROM poll_votes v WHERE v.poll_id = $1 GROUP BY 1 ORDER BY 1`, [poll.id]),
    db.query('SELECT views_count FROM posts WHERE id = $1', [postId]),
  ]);
  const total = opts.rows.reduce((s: number, o: any) => s + Number(o.votes_count), 0);
  // How each language group voted is not shown by option: only the share of voters, to keep groups from being identified.
  const segs = (rows: any[]) => fold(rows.map((r) => ({ key: r.k, votes: r.votes }))).map((s) => ({ segment: s.key, votes: s.votes, percent: total ? Math.round((s.votes / total) * 1000) / 10 : null }));
  const v = Number(views.rows[0]?.views_count ?? 0);
  R.ok(res, {
    post_id: postId, ends_at: poll.ends_at, expired: new Date(poll.ends_at).getTime() <= Date.now(), total_votes: total, views: v,
    participation_pct: v > 0 ? Math.round((total / v) * 1000) / 10 : null,
    options: opts.rows.map((o: any) => ({ id: o.id, label: o.label, votes: Number(o.votes_count), percent: total ? Math.round((Number(o.votes_count) / total) * 1000) / 10 : null })),
    by_language: segs(lang.rows), by_relationship: segs(rel.rows), by_account_age: segs(age.rows),
    by_location: segs(loc.rows).filter((s) => s.segment !== 'Other (small groups)' || total >= 10).slice(0, 6),
    votes_over_time: hours.rows.map((h: any) => ({ hour: h.t, votes: h.votes })),
    note: 'Groups with fewer than 3 voters are combined so no individual can be identified. Location is what people wrote on their profile.',
  });
};

/** GET /api/polls/mine  Poll history for the signed-in creator: every poll they ran, newest first, with totals. */
export const myPolls = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!;
  const { rows } = await db.query(
    `SELECT pl.post_id, LEFT(p.content, 140) AS question, pl.created_at, pl.ends_at, pl.total_votes, p.views_count,
            (SELECT label FROM poll_options o WHERE o.poll_id = pl.id ORDER BY votes_count DESC, position LIMIT 1) AS leading_option
       FROM polls pl JOIN posts p ON p.id = pl.post_id WHERE p.user_id = $1 ORDER BY pl.created_at DESC LIMIT 50`, [userId]);
  const polls = rows.map((r: any) => ({ post_id: r.post_id, question: r.question, created_at: r.created_at, ends_at: r.ends_at, ended: new Date(r.ends_at).getTime() <= Date.now(),
    votes: Number(r.total_votes), views: Number(r.views_count), participation_pct: Number(r.views_count) > 0 ? Math.round((Number(r.total_votes) / Number(r.views_count)) * 1000) / 10 : null,
    leading_option: Number(r.total_votes) > 0 ? r.leading_option : null }));
  const totalVotes = polls.reduce((s: number, p: any) => s + p.votes, 0);
  R.ok(res, { polls, summary: { polls: polls.length, total_votes: totalVotes, avg_votes_per_poll: polls.length ? Math.round((totalVotes / polls.length) * 10) / 10 : 0,
    best: polls.slice().sort((a: any, b: any) => b.votes - a.votes)[0] ?? null } });
};
