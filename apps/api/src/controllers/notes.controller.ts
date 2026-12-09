import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { getReputation } from '../services/reputation.service';
import { POST_PUBLIC } from '../nexus-ai/tools/visibility';

type AuthedReq = Request & { user: { id: string } };

// Rules (kept in one place so the UI and the tests can quote them).
export const NOTE_RULES = {
  MIN_TRUST_TO_WRITE: 50, MIN_TRUST_TO_RATE: 40, MIN_ACCOUNT_DAYS_TO_WRITE: 7, MIN_ACCOUNT_DAYS_TO_RATE: 14,
  MIN_RATINGS: 5, SHOW_RATIO: 0.7, HIDE_RATIO: 0.6, REJECT_RATIO: 0.3, MAX_PENDING_PER_POST: 5, MAX_NOTES_PER_DAY: 10,
  MIN_LEN: 20, MAX_LEN: 500,
};

const ageDays = async (userId: string) => Number((await db.query('SELECT EXTRACT(EPOCH FROM (NOW() - created_at)) / 86400 AS d FROM users WHERE id = $1', [userId])).rows[0]?.d ?? 0);

/** Recompute a note's status from counted ratings (only from accounts old enough, never the note's author or the post's author). */
export async function recomputeNote(noteId: string): Promise<void> {
  const { rows } = await db.query(
    `SELECT n.status, n.post_id,
        COUNT(*) FILTER (WHERE r.helpful)::int AS h, COUNT(*) FILTER (WHERE NOT r.helpful)::int AS nh
       FROM post_notes n
       JOIN posts p ON p.id = n.post_id
       LEFT JOIN post_note_ratings r ON r.note_id = n.id AND r.user_id <> n.author_id AND r.user_id <> p.user_id
        AND (SELECT created_at FROM users u WHERE u.id = r.user_id) < NOW() - ($2::int || ' days')::interval
      WHERE n.id = $1 GROUP BY n.status, n.post_id`, [noteId, NOTE_RULES.MIN_ACCOUNT_DAYS_TO_RATE]);
  if (!rows[0]) return;
  const { status, post_id, h, nh } = rows[0]; const total = h + nh; const ratio = total ? h / total : 0;
  let next = status;
  if (total >= NOTE_RULES.MIN_RATINGS) {
    if (status !== 'shown' && ratio >= NOTE_RULES.SHOW_RATIO) next = 'shown';
    else if (status === 'shown' && ratio < NOTE_RULES.HIDE_RATIO) next = 'pending';     // hysteresis: a shown note needs to slip clearly before it comes down
    else if (status === 'pending' && ratio < NOTE_RULES.REJECT_RATIO) next = 'rejected';
  }
  await db.query(`UPDATE post_notes SET helpful = $2, not_helpful = $3, status = $4::varchar, shown_at = CASE WHEN $4::varchar = 'shown' AND shown_at IS NULL THEN NOW() ELSE shown_at END WHERE id = $1`, [noteId, h, nh, next]);
  await db.query(`UPDATE posts SET has_note = EXISTS (SELECT 1 FROM post_notes WHERE post_id = $1 AND status = 'shown') WHERE id = $1`, [post_id]);
}

/** POST /api/notes/post/:postId  { body, source_url? } */
export const createNote = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthedReq).user.id; const { postId } = req.params;
  const body = String(req.body?.body ?? '').trim(); const source = String(req.body?.source_url ?? '').trim();
  if (body.length < NOTE_RULES.MIN_LEN || body.length > NOTE_RULES.MAX_LEN) { R.badRequest(res, `A note must be ${NOTE_RULES.MIN_LEN}-${NOTE_RULES.MAX_LEN} characters. Explain what is missing or wrong and why.`); return; }
  if (source && !/^https?:\/\/[^\s]+$/i.test(source)) { R.badRequest(res, 'The source must be a web link starting with http:// or https://'); return; }
  const post = (await db.query(`SELECT p.id, p.user_id FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND ${POST_PUBLIC} AND p.reply_to_id IS NULL`, [postId])).rows[0];
  if (!post) { R.notFound(res, 'Post not found'); return; }
  if (post.user_id === userId) { R.badRequest(res, 'You cannot add a note to your own post. Edit the post instead.'); return; }
  const rep = await getReputation(userId);
  if (!rep || rep.trust < NOTE_RULES.MIN_TRUST_TO_WRITE || (await ageDays(userId)) < NOTE_RULES.MIN_ACCOUNT_DAYS_TO_WRITE) {
    R.forbidden(res, `Adding notes opens once your account is ${NOTE_RULES.MIN_ACCOUNT_DAYS_TO_WRITE} days old with a Trust score of ${NOTE_RULES.MIN_TRUST_TO_WRITE} or more. See Reputation for how to build it.`); return;
  }
  const today = Number((await db.query(`SELECT COUNT(*)::int AS c FROM post_notes WHERE author_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`, [userId])).rows[0].c);
  if (today >= NOTE_RULES.MAX_NOTES_PER_DAY) { res.status(429).json({ success: false, error: 'You have reached today\'s limit for notes. Try again tomorrow.' }); return; }
  const pending = Number((await db.query(`SELECT COUNT(*)::int AS c FROM post_notes WHERE post_id = $1 AND status = 'pending'`, [postId])).rows[0].c);
  if (pending >= NOTE_RULES.MAX_PENDING_PER_POST) { R.conflict(res, 'This post already has several notes waiting for ratings. Rate those first.'); return; }
  try {
    const { rows } = await db.query('INSERT INTO post_notes (post_id, author_id, body, source_url) VALUES ($1,$2,$3,$4) RETURNING id, status, created_at', [postId, userId, body, source || null]);
    R.created(res, rows[0]);
  } catch (e: any) { if (e.code === '23505') { R.conflict(res, 'You already added a note to this post.'); return; } throw e; }
};

/** GET /api/notes/post/:postId  Shown notes for everyone; pending notes to rate for eligible readers. */
export const listNotes = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as Partial<AuthedReq>).user?.id ?? null; const { postId } = req.params;
  const shown = (await db.query(
    `SELECT n.id, n.body, n.source_url, n.helpful, n.not_helpful, n.shown_at FROM post_notes n JOIN posts p ON p.id = n.post_id JOIN users u ON u.id = p.user_id
      WHERE n.post_id = $1 AND n.status = 'shown' AND ${POST_PUBLIC} ORDER BY n.helpful DESC LIMIT 3`, [postId])).rows;
  let toRate: any[] = []; let canWrite = false; let canRate = false;
  if (userId) {
    const rep = await getReputation(userId); const age = await ageDays(userId);
    canRate = !!rep && rep.trust >= NOTE_RULES.MIN_TRUST_TO_RATE && age >= NOTE_RULES.MIN_ACCOUNT_DAYS_TO_RATE;
    canWrite = !!rep && rep.trust >= NOTE_RULES.MIN_TRUST_TO_WRITE && age >= NOTE_RULES.MIN_ACCOUNT_DAYS_TO_WRITE;
    if (canRate) {
      toRate = (await db.query(
        `SELECT n.id, n.body, n.source_url FROM post_notes n JOIN posts p ON p.id = n.post_id
          WHERE n.post_id = $1 AND n.status = 'pending' AND n.author_id <> $2 AND p.user_id <> $2
            AND NOT EXISTS (SELECT 1 FROM post_note_ratings r WHERE r.note_id = n.id AND r.user_id = $2) ORDER BY n.created_at LIMIT 5`, [postId, userId])).rows;
    }
  }
  R.ok(res, { shown, to_rate: toRate, can_write: canWrite, can_rate: canRate, rules: { min_ratings: NOTE_RULES.MIN_RATINGS, show_ratio: NOTE_RULES.SHOW_RATIO } });
};

/** POST /api/notes/:id/rate  { helpful: boolean } */
export const rateNote = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthedReq).user.id; const { id } = req.params;
  if (typeof req.body?.helpful !== 'boolean') { R.badRequest(res, 'Say whether the note is helpful (true or false).'); return; }
  const note = (await db.query('SELECT n.id, n.author_id, p.user_id AS post_author FROM post_notes n JOIN posts p ON p.id = n.post_id WHERE n.id = $1', [id])).rows[0];
  if (!note) { R.notFound(res, 'Note not found'); return; }
  if (note.author_id === userId || note.post_author === userId) { R.forbidden(res, 'You cannot rate a note you wrote or a note on your own post.'); return; }
  const rep = await getReputation(userId);
  if (!rep || rep.trust < NOTE_RULES.MIN_TRUST_TO_RATE || (await ageDays(userId)) < NOTE_RULES.MIN_ACCOUNT_DAYS_TO_RATE) {
    R.forbidden(res, `Rating notes opens once your account is ${NOTE_RULES.MIN_ACCOUNT_DAYS_TO_RATE} days old with a Trust score of ${NOTE_RULES.MIN_TRUST_TO_RATE} or more.`); return;
  }
  await db.query('INSERT INTO post_note_ratings (note_id, user_id, helpful) VALUES ($1,$2,$3) ON CONFLICT (note_id, user_id) DO UPDATE SET helpful = EXCLUDED.helpful', [id, userId, req.body.helpful]);
  await recomputeNote(id);
  const after = (await db.query('SELECT status, helpful, not_helpful FROM post_notes WHERE id = $1', [id])).rows[0];
  R.ok(res, after);
};
