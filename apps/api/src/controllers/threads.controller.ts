import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { createPost } from './posts.controller';

type AuthedReq = Request & { user: { id: string } };
const MAX_POSTS = 25;

/** Runs the normal createPost handler and captures what it would have sent, so every thread post gets the same
 *  limits, moderation, hashtags and notifications as a single post. */
function callCreate(base: Request, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
  return new Promise((resolve) => {
    const out = { status: 200 };
    const fake: any = {
      status(c: number) { out.status = c; return fake; },
      json(b: unknown) { resolve({ status: out.status, body: b }); return fake; },
      send() { resolve({ status: out.status, body: null }); return fake; },
    };
    const req: any = Object.assign(Object.create(Object.getPrototypeOf(base)), base, { body });
    createPost(req as Request, fake as Response).catch((e) => resolve({ status: 500, body: { error: (e as Error).message } }));
  });
}

/** POST /api/posts/thread  { posts: [{content, media_urls?}, ...], language?, community_id?, org_handle? }
 *  Creates the posts as a chain (each replies to the one before). All or nothing: if post N fails, posts 1..N-1 are removed. */
export const createThread = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthedReq).user.id;
  const items = Array.isArray(req.body?.posts) ? req.body.posts : null;
  if (!items || items.length < 2) { R.badRequest(res, 'A thread needs at least 2 posts.'); return; }
  if (items.length > MAX_POSTS) { R.badRequest(res, `A thread can have at most ${MAX_POSTS} posts.`); return; }
  for (let i = 0; i < items.length; i++) {
    const c = typeof items[i]?.content === 'string' ? items[i].content.trim() : '';
    const m = Array.isArray(items[i]?.media_urls) ? items[i].media_urls : [];
    if (!c && m.length === 0) { R.badRequest(res, `Post ${i + 1} is empty.`); return; }
  }
  const shared = { language: req.body.language, community_id: req.body.community_id, org_handle: req.body.org_handle, is_exclusive: req.body.is_exclusive };
  const made: any[] = [];
  const rollback = async () => {
    if (!made.length) return;
    await db.query('DELETE FROM posts WHERE id = ANY($1::uuid[])', [made.map((p) => p.id)]).catch(() => undefined);
    await db.query('UPDATE users SET posts_count = GREATEST(posts_count - $2::int, 0) WHERE id = $1', [userId, made.length]).catch(() => undefined);
  };
  let held = false;
  for (let i = 0; i < items.length; i++) {
    const r = await callCreate(req, {
      content: items[i].content?.trim() || null, media_urls: items[i].media_urls ?? [],
      reply_to_id: i === 0 ? undefined : made[i - 1].id,
      ...(i === 0 ? shared : { language: shared.language, org_handle: shared.org_handle }),
    });
    const ok = r.status >= 200 && r.status < 300 && r.body?.data?.id;
    if (!ok) {
      await rollback();
      const why = r.body?.error || 'Could not post.';
      res.status(r.status >= 400 && r.status < 500 ? r.status : 500).json({ success: false, error: `Post ${i + 1} of ${items.length}: ${why}`, failed_index: i });
      return;
    }
    if (r.body.data.moderation_status === 'under_review') held = true;
    made.push(r.body.data);
  }
  const rootId = made[0].id;
  await db.query(
    `UPDATE posts SET thread_root_id = $1, thread_len = $2,
            thread_pos = array_position($3::uuid[], id)
      WHERE id = ANY($3::uuid[])`, [rootId, made.length, made.map((p) => p.id)]);
  R.created(res, { root_id: rootId, count: made.length, ids: made.map((p) => p.id), moderation_status: held ? 'under_review' : 'published',
    message: held ? 'Part of your thread is under review and will appear once approved.' : undefined });
};
