import { Request, Response } from 'express';
import { db } from './deps';
import { AiError } from './errors';
import { runChat } from './orchestrator';
import { usageToday } from './quota.service';

const uid = (req: Request): string => {
  const u = (req as any).user;
  const id = u?.id ?? u?.userId ?? u?.sub;
  if (!id) throw new AiError(401, 'Please log in again.', 'auth');
  return String(id);
};

const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const fail = (res: Response, e: unknown) => {
  if (e instanceof AiError) {
    return res.status(e.status).json({ success: false, error: e.message, message: e.message, code: e.code });
  }
  console.error('[NexusAI]', e);
  return res.status(500).json({ success: false, error: 'Something went wrong.', message: 'Something went wrong.' });
};

export const chat = async (req: Request, res: Response) => {
  try {
    const { message, conversationId, web } = req.body ?? {};
    if (conversationId !== undefined && conversationId !== null && !isUuid(conversationId)) {
      throw new AiError(400, 'Invalid conversation.', 'validation');
    }
    const r = await runChat({ userId: uid(req), message: String(message ?? ''), conversationId: conversationId || undefined, web: web === true });
    res.json({ success: true, data: r });
  } catch (e) { fail(res, e); }
};

/** Server-Sent Events: meta -> token* -> done | error */
export const chatStream = async (req: Request, res: Response) => {
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const ac = new AbortController();
  let finished = false;
  res.on('close', () => { if (!finished) ac.abort(); }); // user pressed Stop or closed the tab
  try {
    const userId = uid(req);
    const { message, conversationId, web } = req.body ?? {};
    if (conversationId !== undefined && conversationId !== null && !isUuid(conversationId)) {
      throw new AiError(400, 'Invalid conversation.', 'validation');
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const r = await runChat({
      userId,
      message: String(message ?? ''),
      conversationId: conversationId || undefined,
      web: web === true,
      signal: ac.signal,
      onStart: (id) => send('meta', { conversationId: id }),
      onStatus: (t) => send('status', { text: t }),
      onToken: (t) => send('token', { t }),
    });
    finished = true;
    send('done', { messageId: r.messageId, conversationId: r.conversationId, stopped: r.stopped, sources: r.sources, ...(r.webNote ? { webNote: r.webNote } : {}), ...(r.cleanedText !== undefined ? { text: r.cleanedText } : {}) });
    res.end();
  } catch (e) {
    finished = true;
    if (!res.headersSent) return fail(res, e);
    const m = e instanceof AiError ? e.message : 'Something went wrong.';
    send('error', { error: m, code: e instanceof AiError ? e.code : 'internal' });
    res.end();
  }
};

export const listConversations = async (req: Request, res: Response) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
    const offset = Math.max(0, parseInt(String(req.query.offset ?? '0'), 10) || 0);
    const r = await db.query(
      `SELECT id, title, created_at, updated_at FROM nexus_ai_conversations
        WHERE user_id = $1 AND archived_at IS NULL ORDER BY updated_at DESC LIMIT $2 OFFSET $3`,
      [uid(req), limit, offset],
    );
    res.json({ success: true, data: r.rows });
  } catch (e) { fail(res, e); }
};

export const getConversation = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!isUuid(id)) throw new AiError(404, 'Conversation not found.', 'not_found');
    const c = await db.query(
      'SELECT id, title, created_at, updated_at FROM nexus_ai_conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL',
      [id, uid(req)],
    );
    if (!c.rows.length) throw new AiError(404, 'Conversation not found.', 'not_found');
    const m = await db.query(
      `SELECT m.id, m.role, m.content, m.status, m.sources, m.created_at, f.feedback_type
         FROM nexus_ai_messages m
         LEFT JOIN nexus_ai_feedback f ON f.message_id = m.id AND f.user_id = $2
        WHERE m.conversation_id = $1 ORDER BY m.created_at ASC LIMIT 500`,
      [id, uid(req)],
    );
    res.json({ success: true, data: { ...c.rows[0], messages: m.rows } });
  } catch (e) { fail(res, e); }
};

export const renameConversation = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const title = String(req.body?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!isUuid(id)) throw new AiError(404, 'Conversation not found.', 'not_found');
    if (!title) throw new AiError(400, 'Title cannot be empty.', 'validation');
    const r = await db.query(
      'UPDATE nexus_ai_conversations SET title=$1 WHERE id=$2 AND user_id=$3 RETURNING id, title',
      [title, id, uid(req)],
    );
    if (!r.rows.length) throw new AiError(404, 'Conversation not found.', 'not_found');
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { fail(res, e); }
};

/** Hard delete: messages and feedback are removed with the conversation (ON DELETE CASCADE). */
export const deleteConversation = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!isUuid(id)) throw new AiError(404, 'Conversation not found.', 'not_found');
    const r = await db.query('DELETE FROM nexus_ai_conversations WHERE id=$1 AND user_id=$2', [id, uid(req)]);
    if (!r.rowCount) throw new AiError(404, 'Conversation not found.', 'not_found');
    res.json({ success: true, data: { deleted: true } });
  } catch (e) { fail(res, e); }
};

export const usage = async (req: Request, res: Response) => {
  try { res.json({ success: true, data: await usageToday(uid(req)) }); } catch (e) { fail(res, e); }
};

export const feedback = async (req: Request, res: Response) => {
  try {
    const { messageId, type, text } = req.body ?? {};
    if (!isUuid(messageId)) throw new AiError(400, 'Invalid message.', 'validation');
    if (type !== 'up' && type !== 'down') throw new AiError(400, 'Invalid feedback.', 'validation');
    const own = await db.query(
      `SELECT m.id FROM nexus_ai_messages m JOIN nexus_ai_conversations c ON c.id = m.conversation_id
        WHERE m.id=$1 AND c.user_id=$2 AND m.role='assistant'`,
      [messageId, uid(req)],
    );
    if (!own.rows.length) throw new AiError(404, 'Message not found.', 'not_found');
    await db.query(
      `INSERT INTO nexus_ai_feedback (user_id, message_id, feedback_type, feedback_text)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, message_id) DO UPDATE SET feedback_type=EXCLUDED.feedback_type, feedback_text=EXCLUDED.feedback_text`,
      [uid(req), messageId, type, text ? String(text).slice(0, 500) : null],
    );
    res.json({ success: true, data: { saved: true } });
  } catch (e) { fail(res, e); }
};
