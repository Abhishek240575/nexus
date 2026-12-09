import { db } from '../config/db';
import { ACTIVE_KINDS, INTERACTION_KINDS, ACTIVATION_FOLLOWS, ACTIVATION_WINDOW_HOURS, TZ } from './definitions';

// Weekly report: the ten numbers the founder reviews every Monday, one row per IST week (Monday start).
// The newest week is usually partial and is marked `partial`, so it is never compared as if it were complete.

const U = `u.is_bot = FALSE AND u.is_deleted = FALSE`;
const IST_DAY = (col: string) => `(${col} AT TIME ZONE '${TZ}')::date`;
const TODAY = IST_DAY('NOW()');
const WK = (dayExpr: string) => `date_trunc('week', ${dayExpr}::timestamp)::date`;
const START = `(${WK(TODAY)} - ($1::int - 1) * 7)`;
const n = (v: unknown): number => Number(v ?? 0);
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const per = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) / 100 : null);

export interface WeekRow {
  week_start: string; partial: boolean; days: number;
  registrations: number;
  activation: { eligible: number; activated: number; pct: number | null };
  active: { wau: number; meaningful_wau: number; session_only_wau: number; avg_dau: number; avg_meaningful_dau: number };
  retention: { d1: { eligible: number; retained: number; pct: number | null }; d7: { eligible: number; retained: number; pct: number | null } };
  posts: number; replies: number; posts_per_active: number | null; replies_per_active: number | null;
  community: { participants: number; pct_of_meaningful: number | null };
  ai: { users: number; messages: number; pct_of_active: number | null; returning: number; returning_pct: number | null };
  sources: { source: string; signups: number; matured: number; activated: number; activation_pct: number | null }[];
}

export async function weekly(weeks: number): Promise<WeekRow[]> {
  const [act, content, cohort, comm, ai, src] = await Promise.all([
    db.query(
      `WITH a AS (
         SELECT a.user_id, ${IST_DAY('a.ts')} AS d, BOOL_OR(a.kind <> 'engaged_session') AS m
           FROM growth_activity a JOIN users u ON u.id = a.user_id
          WHERE ${U} AND a.kind = ANY($2::text[]) AND ${IST_DAY('a.ts')} >= ${START}
          GROUP BY 1, 2)
       SELECT to_char(${WK('d')}, 'YYYY-MM-DD') AS wk,
              COUNT(DISTINCT user_id) AS wau, COUNT(DISTINCT user_id) FILTER (WHERE m) AS mwau,
              COUNT(*) AS user_days, COUNT(*) FILTER (WHERE m) AS m_user_days
         FROM a GROUP BY 1`, [weeks, ACTIVE_KINDS]),
    db.query(
      `SELECT to_char(${WK(IST_DAY('p.created_at'))}, 'YYYY-MM-DD') AS wk,
              COUNT(*) FILTER (WHERE p.reply_to_id IS NULL) AS posts, COUNT(*) FILTER (WHERE p.reply_to_id IS NOT NULL) AS replies
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE ${U} AND ${IST_DAY('p.created_at')} >= ${START} GROUP BY 1`, [weeks]),
    db.query(
      `WITH c AS (
         SELECT u.id, ${WK(IST_DAY('u.created_at'))} AS wk, ${IST_DAY('u.created_at')} AS sd, u.is_onboarded,
                (u.created_at <= NOW() - ($3::int || ' hours')::interval) AS matured,
                (SELECT COUNT(*) FROM growth_activity a WHERE a.user_id = u.id AND a.kind IN ('follow','community_join')
                   AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS f24,
                EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = u.id AND a.kind = ANY($2::text[])
                   AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS i24
           FROM users u WHERE ${U} AND ${IST_DAY('u.created_at')} >= ${START}),
       r AS (
         SELECT c.*, (c.matured AND c.is_onboarded AND c.f24 >= $4::int AND c.i24) AS activated,
                (c.sd + 1 < ${TODAY}) AS e1, EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = c.id AND a.kind = ANY($5::text[]) AND ${IST_DAY('a.ts')} = c.sd + 1) AS r1,
                (c.sd + 7 < ${TODAY}) AS e7, EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = c.id AND a.kind = ANY($5::text[]) AND ${IST_DAY('a.ts')} = c.sd + 7) AS r7
           FROM c)
       SELECT to_char(wk, 'YYYY-MM-DD') AS wk, COUNT(*) AS registrations,
              COUNT(*) FILTER (WHERE matured) AS matured, COUNT(*) FILTER (WHERE activated) AS activated,
              COUNT(*) FILTER (WHERE e1) AS e1, COUNT(*) FILTER (WHERE e1 AND r1) AS r1,
              COUNT(*) FILTER (WHERE e7) AS e7, COUNT(*) FILTER (WHERE e7 AND r7) AS r7
         FROM r GROUP BY wk`, [weeks, INTERACTION_KINDS, ACTIVATION_WINDOW_HOURS, ACTIVATION_FOLLOWS, ACTIVE_KINDS]),
    db.query(
      `WITH x AS (
         SELECT p.user_id, p.created_at AS ts FROM posts p WHERE p.community_id IS NOT NULL
         UNION ALL SELECT m.user_id, m.joined_at FROM community_members m)
       SELECT to_char(${WK(IST_DAY('x.ts'))}, 'YYYY-MM-DD') AS wk, COUNT(DISTINCT x.user_id) AS participants
         FROM x JOIN users u ON u.id = x.user_id
        WHERE ${U} AND ${IST_DAY('x.ts')} >= ${START} GROUP BY 1`, [weeks]),
    db.query(
      `WITH m AS (
         SELECT c.user_id, ${WK(IST_DAY('msg.created_at'))} AS wk, COUNT(*) AS msgs
           FROM nexus_ai_messages msg JOIN nexus_ai_conversations c ON c.id = msg.conversation_id JOIN users u ON u.id = c.user_id
          WHERE ${U} AND msg.role = 'user' AND ${IST_DAY('msg.created_at')} >= ${START} - 7
          GROUP BY 1, 2)
       SELECT to_char(cur.wk, 'YYYY-MM-DD') AS wk, COUNT(*) AS users, SUM(cur.msgs) AS messages,
              (SELECT COUNT(*) FROM m p WHERE p.wk = cur.wk - 7) AS prev_users,
              COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM m p WHERE p.wk = cur.wk - 7 AND p.user_id = cur.user_id)) AS returning
         FROM m cur WHERE cur.wk >= ${START} GROUP BY cur.wk`, [weeks]),
    db.query(
      `WITH c AS (
         SELECT ${WK(IST_DAY('u.created_at'))} AS wk, COALESCE(ua.source, 'direct') AS source, u.is_onboarded,
                (u.created_at <= NOW() - ($3::int || ' hours')::interval) AS matured,
                (SELECT COUNT(*) FROM growth_activity a WHERE a.user_id = u.id AND a.kind IN ('follow','community_join')
                   AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS f24,
                EXISTS (SELECT 1 FROM growth_activity a WHERE a.user_id = u.id AND a.kind = ANY($2::text[])
                   AND a.ts <= u.created_at + ($3::int || ' hours')::interval) AS i24
           FROM users u LEFT JOIN user_acquisition ua ON ua.user_id = u.id
          WHERE ${U} AND ${IST_DAY('u.created_at')} >= ${START})
       SELECT to_char(wk, 'YYYY-MM-DD') AS wk, source, COUNT(*) AS signups, COUNT(*) FILTER (WHERE matured) AS matured,
              COUNT(*) FILTER (WHERE matured AND is_onboarded AND f24 >= $4::int AND i24) AS activated
         FROM c GROUP BY 1, 2 ORDER BY 1, COUNT(*) DESC, 2`, [weeks, INTERACTION_KINDS, ACTIVATION_WINDOW_HOURS, ACTIVATION_FOLLOWS]),
  ]);

  const { rows: wk } = await db.query(
    `SELECT to_char(w, 'YYYY-MM-DD') AS wk, LEAST(7, ${TODAY} - w::date + 1)::int AS days
       FROM generate_series(${START}, ${WK(TODAY)}, INTERVAL '7 days') w ORDER BY w DESC`, [weeks]);
  const by = (rows: any[]) => new Map(rows.map((r) => [r.wk, r]));
  const A = by(act.rows), C = by(content.rows), H = by(cohort.rows), M = by(comm.rows), I = by(ai.rows);

  return wk.map(({ wk: w, days }: { wk: string; days: number }) => {
    const a = A.get(w) ?? {}, c = C.get(w) ?? {}, h = H.get(w) ?? {}, m = M.get(w) ?? {}, i = I.get(w) ?? {};
    const wau = n(a.wau), mwau = n(a.mwau), posts = n(c.posts), replies = n(c.replies);
    return {
      week_start: w, partial: days < 7, days,
      registrations: n(h.registrations),
      activation: { eligible: n(h.matured), activated: n(h.activated), pct: pct(n(h.activated), n(h.matured)) },
      active: { wau, meaningful_wau: mwau, session_only_wau: wau - mwau,
        avg_dau: Math.round((n(a.user_days) / days) * 10) / 10, avg_meaningful_dau: Math.round((n(a.m_user_days) / days) * 10) / 10 },
      retention: { d1: { eligible: n(h.e1), retained: n(h.r1), pct: pct(n(h.r1), n(h.e1)) },
                   d7: { eligible: n(h.e7), retained: n(h.r7), pct: pct(n(h.r7), n(h.e7)) } },
      posts, replies, posts_per_active: per(posts, mwau), replies_per_active: per(replies, mwau),
      community: { participants: n(m.participants), pct_of_meaningful: pct(n(m.participants), mwau) },
      ai: { users: n(i.users), messages: n(i.messages), pct_of_active: pct(n(i.users), wau),
            returning: n(i.returning), returning_pct: pct(n(i.returning), n(i.prev_users)) },
      sources: src.rows.filter((s: any) => s.wk === w).slice(0, 6).map((s: any) => ({
        source: s.source, signups: n(s.signups), matured: n(s.matured), activated: n(s.activated), activation_pct: pct(n(s.activated), n(s.matured)) })),
    };
  });
}
