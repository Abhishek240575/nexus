// Visibility rules for anything the assistant may read. Every post tool must use POST_PUBLIC.
// The model never supplies a user id or any SQL; it only supplies search terms.
//
// Excluded: unpublished/scheduled-in-future posts, subscriber-only (exclusive) posts,
// posts in private communities, suspended/deleted/bot-flagged authors. Private messages,
// private communities and analytics are never reachable from here.
export const POST_PUBLIC = `
  p.is_published = TRUE
  AND (p.scheduled_at IS NULL OR p.scheduled_at <= NOW())
  AND p.is_exclusive = FALSE
  AND u.suspended = FALSE AND u.is_deleted = FALSE AND u.is_bot = FALSE
  AND (p.community_id IS NULL OR EXISTS (
        SELECT 1 FROM communities c WHERE c.id = p.community_id AND c.is_private = FALSE))`;

export const USER_PUBLIC = `u.suspended = FALSE AND u.is_deleted = FALSE`;

/** Make a user-supplied term safe for ILIKE ... ESCAPE '\\'. */
export const likePattern = (s: string): string => '%' + s.replace(/[\\%_]/g, (m) => '\\' + m) + '%';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

export const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';

export const int = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : dflt;
};
