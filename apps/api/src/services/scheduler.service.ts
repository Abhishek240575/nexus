import { db } from '../config/db';

export const SCHEDULE_MIN_MINUTES = 5;
export const SCHEDULE_MAX_DAYS = 60;

/** Validates a requested publish time. Returns an ISO string, or an error message. */
export const parseSchedule = (raw: unknown): { at: string | null; error?: string } => {
  if (raw === undefined || raw === null || raw === '') return { at: null };
  const t = Date.parse(String(raw));
  if (Number.isNaN(t)) return { at: null, error: 'Invalid schedule time.' };
  const now = Date.now();
  if (t < now + (SCHEDULE_MIN_MINUTES - 1) * 60_000) return { at: null, error: `Schedule at least ${SCHEDULE_MIN_MINUTES} minutes ahead.` };
  if (t > now + SCHEDULE_MAX_DAYS * 864e5) return { at: null, error: `Posts can be scheduled up to ${SCHEDULE_MAX_DAYS} days ahead.` };
  return { at: new Date(t).toISOString() };
};

/**
 * Publishes scheduled posts whose time has come. A post is skipped while it is held by moderation,
 * hidden by its author, or its author is suspended/deleted. created_at moves to the publish time so the
 * post appears at the top of newest-first feeds. Safe to run from several processes at once.
 */
export const publishDueScheduled = async (): Promise<number> => {
  const { rows } = await db.query(
    `UPDATE posts p SET is_published = TRUE, created_at = NOW()
      WHERE p.id IN (
        SELECT p2.id FROM posts p2 JOIN users u ON u.id = p2.user_id
         WHERE p2.is_published = FALSE AND p2.hidden_at IS NULL
           AND p2.scheduled_at IS NOT NULL AND p2.scheduled_at <= NOW()
           AND u.suspended = FALSE AND u.is_deleted = FALSE
           AND NOT EXISTS (SELECT 1 FROM moderation_queue q WHERE q.post_id = p2.id AND q.status = 'pending')
         ORDER BY p2.scheduled_at LIMIT 200
         FOR UPDATE OF p2 SKIP LOCKED)
      RETURNING p.id`);
  return rows.length;
};
