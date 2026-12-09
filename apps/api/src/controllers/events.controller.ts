import { Request, Response } from 'express';
import { db } from '../config/db';
import * as R from '../utils/response';
import { getReputation, MIN_TRUST_TO_CREATE_COMMUNITY } from '../services/reputation.service';
import { isPlatformAdmin } from './platform-admin.controller';

type AuthedReq = Request & { user: { id: string } };
export const EVENT_RULES = { MAX_UPCOMING_PER_HOST: 5, MAX_DURATION_HOURS: 24 * 14, MAX_ADVANCE_DAYS: 365, REMINDER_HOURS: 24 };

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const uid = (req: Request): string | null => (req as Partial<AuthedReq>).user?.id ?? null;

// One visibility rule for every read: public events, or events of a private community the reader belongs to.
const VISIBLE = `(e.community_id IS NULL OR c.is_private = FALSE OR EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = e.community_id AND m.user_id = $1::uuid))`;
const SELECT = `SELECT e.id, e.title, e.description, e.starts_at, e.ends_at, e.location_text, e.online_url, e.capacity, e.status, e.created_at,
    u.handle AS host_handle, u.display_name AS host_name, u.avatar_url AS host_avatar, c.handle AS community_handle, c.name AS community_name,
    (SELECT COUNT(*)::int FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'going') AS going_count,
    (SELECT COUNT(*)::int FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'interested') AS interested_count,
    (SELECT COUNT(*)::int FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'waitlist') AS waitlist_count,
    (SELECT r.status FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = $1::uuid) AS my_rsvp,
    (e.host_id = $1::uuid) AS is_host
  FROM events e JOIN users u ON u.id = e.host_id LEFT JOIN communities c ON c.id = e.community_id`;

async function notify(userIds: string[], eventId: string, actorId: string | null, message: string): Promise<void> {
  for (const id of userIds) await db.query(`INSERT INTO notifications (user_id, type, actor_id, event_id, message) VALUES ($1,'system',$2,$3,$4)`, [id, actorId, eventId, message]);
}

/** POST /api/events */
export const createEvent = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const b = req.body ?? {};
  const title = String(b.title ?? '').trim(); const description = String(b.description ?? '').trim();
  const location = String(b.location_text ?? '').trim(); const online = String(b.online_url ?? '').trim();
  const starts = new Date(b.starts_at); const ends = new Date(b.ends_at);
  const capacity = b.capacity === undefined || b.capacity === null || b.capacity === '' ? null : Number(b.capacity);
  if (title.length < 3 || title.length > 120) { R.badRequest(res, 'Give the event a title of 3-120 characters.'); return; }
  if (description.length > 2000) { R.badRequest(res, 'The description can be up to 2000 characters.'); return; }
  if (isNaN(+starts) || isNaN(+ends)) { R.badRequest(res, 'Choose a start and end time.'); return; }
  if (+starts < Date.now() + 5 * 60_000) { R.badRequest(res, 'The event must start at least 5 minutes from now.'); return; }
  if (+starts > Date.now() + EVENT_RULES.MAX_ADVANCE_DAYS * 86_400_000) { R.badRequest(res, 'Events can be created up to a year ahead.'); return; }
  if (+ends <= +starts) { R.badRequest(res, 'The end time must be after the start time.'); return; }
  if (+ends - +starts > EVENT_RULES.MAX_DURATION_HOURS * 3_600_000) { R.badRequest(res, 'An event can last up to 14 days.'); return; }
  if (!location && !online) { R.badRequest(res, 'Add a place, or an online link, or both.'); return; }
  if (online && !/^https:\/\/[^\s]+$/i.test(online)) { R.badRequest(res, 'The online link must start with https://'); return; }
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000)) { R.badRequest(res, 'Capacity must be a whole number from 1 to 100000, or empty for no limit.'); return; }
  const rep = await getReputation(userId);
  if (rep && rep.trust < MIN_TRUST_TO_CREATE_COMMUNITY) { R.forbidden(res, 'Creating events is paused on your account because of recent moderation actions.'); return; }
  let communityId: string | null = null;
  if (b.community) {
    const c = (await db.query(`SELECT c.id, m.role FROM communities c LEFT JOIN community_members m ON m.community_id = c.id AND m.user_id = $2 WHERE LOWER(c.handle) = LOWER($1)`, [String(b.community), userId])).rows[0];
    if (!c) { R.notFound(res, 'Community not found'); return; }
    if (!['owner', 'moderator'].includes(c.role)) { R.forbidden(res, 'Only a community owner or moderator can create events for it.'); return; }
    communityId = c.id;
  }
  const open = Number((await db.query(`SELECT COUNT(*)::int AS c FROM events WHERE host_id = $1 AND status = 'scheduled' AND ends_at > NOW()`, [userId])).rows[0].c);
  if (open >= EVENT_RULES.MAX_UPCOMING_PER_HOST) { R.conflict(res, `You can have ${EVENT_RULES.MAX_UPCOMING_PER_HOST} upcoming events at a time. Cancel or finish one first.`); return; }
  const { rows } = await db.query(
    `INSERT INTO events (host_id, community_id, title, description, starts_at, ends_at, location_text, online_url, capacity) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [userId, communityId, title, description, starts.toISOString(), ends.toISOString(), location || null, online || null, capacity]);
  await db.query(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES ($1,$2,'going')`, [rows[0].id, userId]);
  R.created(res, { id: rows[0].id });
};

/** GET /api/events?scope=upcoming|mine|going&community=handle */
export const listEvents = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req); const scope = String(req.query.scope ?? 'upcoming'); const community = req.query.community ? String(req.query.community) : null;
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  if ((scope === 'mine' || scope === 'going') && !userId) { R.unauthorized(res, 'Sign in to see your events'); return; }
  const where = [`e.status = 'scheduled'`, `e.ends_at > NOW()`, VISIBLE];
  const params: any[] = [userId];
  if (community) { params.push(community); where.push(`LOWER(c.handle) = LOWER($${params.length})`); }
  if (scope === 'mine') where.push('e.host_id = $1::uuid');
  if (scope === 'going') where.push(`EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = $1::uuid AND r.status IN ('going','waitlist'))`);
  params.push(limit);
  const { rows } = await db.query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY e.starts_at ASC LIMIT $${params.length}`, params);
  R.ok(res, rows);
};

/** GET /api/events/:id */
export const getEvent = async (req: Request, res: Response): Promise<void> => {
  if (!isUuid(req.params.id)) { R.notFound(res, 'Event not found'); return; }
  const { rows } = await db.query(`${SELECT} WHERE e.id = $2 AND ${VISIBLE}`, [uid(req), req.params.id]);
  if (!rows[0]) { R.notFound(res, 'Event not found'); return; }
  R.ok(res, rows[0]);
};

/** POST /api/events/:id/rsvp  { status: 'going' | 'interested' | 'none' } */
export const rsvp = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const { id } = req.params; const want = String(req.body?.status ?? '');
  if (!['going', 'interested', 'none'].includes(want)) { R.badRequest(res, "Choose 'going', 'interested' or 'none'."); return; }
  if (!isUuid(id)) { R.notFound(res, 'Event not found'); return; }
  const ev = (await db.query(`SELECT e.id, e.host_id, e.capacity, e.status, e.ends_at, e.title FROM events e LEFT JOIN communities c ON c.id = e.community_id WHERE e.id = $2 AND ${VISIBLE}`, [userId, id])).rows[0];
  if (!ev) { R.notFound(res, 'Event not found'); return; }
  if (ev.status === 'cancelled') { R.conflict(res, 'This event was cancelled.'); return; }
  if (new Date(ev.ends_at) < new Date()) { R.conflict(res, 'This event has ended.'); return; }
  if (ev.host_id === userId && want !== 'going') { R.badRequest(res, 'You are hosting this event, so you are going. Cancel the event instead.'); return; }
  const cur = (await db.query('SELECT status FROM event_rsvps WHERE event_id = $1 AND user_id = $2', [id, userId])).rows[0]?.status as string | undefined;
  let result: string | null = want === 'none' ? null : want;
  if (want === 'going' && cur !== 'going') {
    const going = Number((await db.query(`SELECT COUNT(*)::int AS c FROM event_rsvps WHERE event_id = $1 AND status = 'going'`, [id])).rows[0].c);
    if (ev.capacity !== null && going >= ev.capacity) result = 'waitlist';
  }
  if (want === 'going' && cur === 'waitlist') result = 'waitlist';
  if (result === null) await db.query('DELETE FROM event_rsvps WHERE event_id = $1 AND user_id = $2', [id, userId]);
  else await db.query(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES ($1,$2,$3) ON CONFLICT (event_id, user_id) DO UPDATE SET status = EXCLUDED.status`, [id, userId, result]);
  // A seat opened: promote the longest-waiting person.
  if (cur === 'going' && result !== 'going' && ev.capacity !== null) {
    const next = (await db.query(`SELECT user_id FROM event_rsvps WHERE event_id = $1 AND status = 'waitlist' ORDER BY created_at LIMIT 1`, [id])).rows[0];
    if (next) { await db.query(`UPDATE event_rsvps SET status = 'going' WHERE event_id = $1 AND user_id = $2`, [id, next.user_id]); await notify([next.user_id], id, ev.host_id, `A spot opened up. You are now going to "${ev.title}".`); }
  }
  R.ok(res, { status: result ?? 'none', waitlisted: result === 'waitlist' });
};

/** DELETE /api/events/:id  Host (or platform admin) cancels; everyone who responded is told. */
export const cancelEvent = async (req: Request, res: Response): Promise<void> => {
  const userId = uid(req)!; const { id } = req.params;
  if (!isUuid(id)) { R.notFound(res, 'Event not found'); return; }
  const ev = (await db.query('SELECT id, host_id, title, status FROM events WHERE id = $1', [id])).rows[0];
  if (!ev) { R.notFound(res, 'Event not found'); return; }
  if (ev.host_id !== userId && !(await isPlatformAdmin(userId))) { R.forbidden(res, 'Only the host can cancel this event.'); return; }
  if (ev.status === 'cancelled') { R.ok(res, { status: 'cancelled' }); return; }
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  const who = (await db.query('SELECT user_id FROM event_rsvps WHERE event_id = $1 AND user_id <> $2', [id, ev.host_id])).rows.map((r: any) => r.user_id);
  await notify(who, id, ev.host_id, `"${ev.title}" was cancelled by the host.`);
  R.ok(res, { status: 'cancelled', notified: who.length });
};

const icsEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** GET /api/events/:id/ics  Add to any calendar app. */
export const eventIcs = async (req: Request, res: Response): Promise<void> => {
  if (!isUuid(req.params.id)) { R.notFound(res, 'Event not found'); return; }
  const ev = (await db.query(`SELECT e.* FROM events e LEFT JOIN communities c ON c.id = e.community_id WHERE e.id = $2 AND e.status = 'scheduled' AND ${VISIBLE}`, [uid(req), req.params.id])).rows[0];
  if (!ev) { R.notFound(res, 'Event not found'); return; }
  const where = [ev.location_text, ev.online_url].filter(Boolean).join(' | ');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deemona Nexus//Events//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${ev.id}@nexus.deemona.com`,
    `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(new Date(ev.starts_at))}`, `DTEND:${icsDate(new Date(ev.ends_at))}`, `SUMMARY:${icsEsc(ev.title)}`,
    `DESCRIPTION:${icsEsc(ev.description || '')}`, `LOCATION:${icsEsc(where)}`, `URL:https://nexus.deemona.com/events/${ev.id}`, 'END:VEVENT', 'END:VCALENDAR'];
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="event.ics"');
  res.status(200).send(lines.join('\r\n') + '\r\n');
};

/** Background: remind people who are going to events starting within the next 24 hours (once per event). */
export async function sendEventReminders(): Promise<number> {
  const due = (await db.query(`SELECT id, title, host_id, starts_at FROM events WHERE status = 'scheduled' AND reminded_at IS NULL AND starts_at > NOW() AND starts_at <= NOW() + ($1::int || ' hours')::interval`, [EVENT_RULES.REMINDER_HOURS])).rows;
  let n = 0;
  for (const e of due) {
    const claimed = await db.query(`UPDATE events SET reminded_at = NOW() WHERE id = $1 AND reminded_at IS NULL RETURNING id`, [e.id]);   // claim first so a second server cannot double-send
    if (!claimed.rows[0]) continue;
    const who = (await db.query(`SELECT user_id FROM event_rsvps WHERE event_id = $1 AND status = 'going' AND user_id <> $2`, [e.id, e.host_id])).rows.map((r: any) => r.user_id);
    await notify(who, e.id, e.host_id, `Reminder: "${e.title}" starts within 24 hours.`); n += who.length;
  }
  return n;
}
