import { db } from '../config/db';
import { ACTIVE_KINDS, INTERACTION_KINDS, ACTIVATION_FOLLOWS, ACTIVATION_WINDOW_HOURS, TZ } from './definitions';

// Kinds are fixed constants (not user input), but are still passed as parameters.
const U = `u.is_bot = FALSE AND u.is_deleted = FALSE`;
const IST_DAY = (col: string) => `(${col} AT TIME ZONE '${TZ}')::date`;
const TODAY = IST_DAY('NOW()');
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const n = (v: unknown): number => Number(v ?? 0);

/** Distinct (user, IST day) pairs of activity from `fromDate` on; m = the day included a real interaction. */
const ACT_CTE = (fromParam: string) => `
  act AS (
    SELECT a.user_id, ${IST_DAY('a.ts')} AS d, BOOL_OR(a.kind <> 'engaged_session') AS m
      FROM growth_activity a JOIN users u ON u.id = a.user_id
     WHERE ${U} AND a.kind = ANY($1::text[]) AND ${IST_DAY('a.ts')} >= ${fromParam}::date
     GROUP BY 1, 2
  )`;

export async function overview(days: number) {
  const prev = days * 2;
  const [totals, kpis, series] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*) AS total_users,
         COUNT(*) FILTER (WHERE ${IST_DAY('u.created_at')} > ${TODAY} - $1::int)               AS new_users,
         COUNT(*) FILTER (WHERE ${IST_DAY('u.created_at')} > ${TODAY} - $2::int
                            AND ${IST_DAY('u.created_at')} <= ${TODAY} - $1::int)              AS new_users_prev
       FROM users u WHERE ${U}`,
      [days, prev],
    ),
    db.query(
      `WITH ${ACT_CTE(`(${TODAY} - 29)`)}
       SELECT
         COUNT(DISTINCT user_id) FILTER (WHERE d = ${TODAY})                 AS dau_today,
         COUNT(DISTINCT user_id) FILTER (WHERE d = ${TODAY} - 1)             AS dau_yesterday,
         COUNT(DISTINCT user_id) FILTER (WHERE d > ${TODAY} - 7)             AS wau,
         COUNT(DISTINCT user_id)                                             AS mau,
         (SELECT COUNT(*) FROM act WHERE d >= ${TODAY} - 7 AND d < ${TODAY}) / 7.0 AS avg_dau_7,
         COUNT(DISTINCT user_id) FILTER (WHERE m AND d = ${TODAY} - 1)       AS m_dau_yesterday,
         COUNT(DISTINCT user_id) FILTER (WHERE m AND d > ${TODAY} - 7)       AS m_wau,
         COUNT(DISTINCT user_id) FILTER (WHERE m)                            AS m_mau
       FROM act`,
      [ACTIVE_KINDS],
    ),
    db.query(
      `WITH ${ACT_CTE(`(${TODAY} - ($2::int - 1))`)},
       days AS (SELECT generate_series(${TODAY} - ($2::int - 1), ${TODAY}, '1 day')::date AS d),
       nu AS (SELECT ${IST_DAY('u.created_at')} AS d, COUNT(*) AS c FROM users u WHERE ${U} GROUP BY 1),
       au AS (SELECT d, COUNT(*) AS c, COUNT(*) FILTER (WHERE m) AS cm FROM act GROUP BY d),
       pc AS (SELECT ${IST_DAY('p.created_at')} AS d, COUNT(*) AS c
                FROM posts p JOIN users u ON u.id = p.user_id
               WHERE ${U} AND p.reply_to_id IS NULL GROUP BY 1)
       SELECT to_char(days.d, 'YYYY-MM-DD') AS day,
              COALESCE(nu.c, 0) AS new_users, COALESCE(au.c, 0) AS active_users, COALESCE(au.cm, 0) AS meaningful_users, COALESCE(pc.c, 0) AS posts
         FROM days LEFT JOIN nu ON nu.d = days.d LEFT JOIN au ON au.d = days.d LEFT JOIN pc ON pc.d = days.d
        ORDER BY days.d`,
      [ACTIVE_KINDS, days],
    ),
  ]);
  const t = totals.rows[0]; const k = kpis.rows[0];
  const mau = n(k.mau);
  return {
    totals: { total_users: n(t.total_users), new_users: n(t.new_users), new_users_prev: n(t.new_users_prev) },
    active: {
      dau_today_so_far: n(k.dau_today), dau_yesterday: n(k.dau_yesterday), wau: n(k.wau), mau,
      stickiness_pct: mau > 0 ? Math.round((n(k.avg_dau_7) / mau) * 1000) / 10 : null,
      meaningful: { dau_yesterday: n(k.m_dau_yesterday), wau: n(k.m_wau), mau: n(k.m_mau) },
      session_only: { dau_yesterday: n(k.dau_yesterday) - n(k.m_dau_yesterday), wau: n(k.wau) - n(k.m_wau), mau: mau - n(k.m_mau) },
    },
    series: series.rows.map((r) => ({ day: r.day, new_users: n(r.new_users), active_users: n(r.active_users), meaningful_users: n(r.meaningful_users), posts: n(r.posts) })),
  };
}

export async function funnel(days: number) {
  // Cohort = signed up within the last `days` days AND at least 24h ago (so the 24h window is closed).
  const { rows } = await db.query(
    `WITH cohort AS (
       SELECT u.id, u.created_at, u.is_onboarded
         FROM users u
        WHERE ${U} AND u.created_at >= NOW() - ($1::int || ' days')::interval
          AND u.created_at <= NOW() - ($4::int || ' hours')::interval
     ),
     f AS (
       SELECT c.id,
              (SELECT COUNT(*) FROM growth_activity a
                WHERE a.user_id = c.id AND a.kind IN ('follow','community_join')
                  AND a.ts <= c.created_at + ($4::int || ' hours')::interval) AS follows_24h,
              EXISTS (SELECT 1 FROM growth_activity a
                WHERE a.user_id = c.id AND a.kind = ANY($2::text[])
                  AND a.ts <= c.created_at + ($4::int || ' hours')::interval) AS interacted_24h,
              c.is_onboarded
         FROM cohort c
     )
     SELECT
       (SELECT COUNT(*) FROM cohort)                                                      AS registered,
       COUNT(*) FILTER (WHERE is_onboarded)                                               AS onboarded,
       COUNT(*) FILTER (WHERE follows_24h >= $3::int)                                     AS followed_enough,
       COUNT(*) FILTER (WHERE interacted_24h)                                             AS interacted,
       COUNT(*) FILTER (WHERE is_onboarded AND follows_24h >= $3::int AND interacted_24h) AS activated,
       (SELECT COUNT(*) FROM users u WHERE ${U} AND u.created_at > NOW() - ($4::int || ' hours')::interval) AS still_in_window
     FROM f`,
    [days, INTERACTION_KINDS, ACTIVATION_FOLLOWS, ACTIVATION_WINDOW_HOURS],
  );
  const r = rows[0]; const reg = n(r.registered);
  const step = (key: string, label: string, count: number) => ({ key, label, count, pct_of_registered: pct(count, reg) });
  return {
    steps: [
      step('registered', 'Registered', reg),
      step('onboarded', 'Finished onboarding', n(r.onboarded)),
      step('followed_enough', `Followed ${ACTIVATION_FOLLOWS}+ accounts or communities in 24h`, n(r.followed_enough)),
      step('interacted', 'Made a first interaction in 24h', n(r.interacted)),
      step('activated', 'Activated (all three)', n(r.activated)),
    ],
    still_in_window: n(r.still_in_window),
  };
}

export async function retention(weeks: number) {
  const { rows } = await db.query(
    `WITH ${ACT_CTE(`(${TODAY} - ($2::int * 7 + 31))`)},
     users_c AS (
       SELECT u.id, ${IST_DAY('u.created_at')} AS sd
         FROM users u WHERE ${U} AND ${IST_DAY('u.created_at')} >= ${TODAY} - ($2::int * 7)
     ),
     r AS (
       SELECT c.id, c.sd,
              date_trunc('week', c.sd::timestamp)::date AS wk,
              (c.sd + 1  < ${TODAY}) AS e1,  EXISTS (SELECT 1 FROM act a WHERE a.user_id = c.id AND a.d = c.sd + 1)  AS r1,
              (c.sd + 7  < ${TODAY}) AS e7,  EXISTS (SELECT 1 FROM act a WHERE a.user_id = c.id AND a.d = c.sd + 7)  AS r7,
              (c.sd + 30 < ${TODAY}) AS e30, EXISTS (SELECT 1 FROM act a WHERE a.user_id = c.id AND a.d = c.sd + 30) AS r30
         FROM users_c c
     )
     SELECT to_char(wk, 'YYYY-MM-DD') AS week_start, COUNT(*) AS size,
            COUNT(*) FILTER (WHERE e1)  AS e1,  COUNT(*) FILTER (WHERE e1  AND r1)  AS r1,
            COUNT(*) FILTER (WHERE e7)  AS e7,  COUNT(*) FILTER (WHERE e7  AND r7)  AS r7,
            COUNT(*) FILTER (WHERE e30) AS e30, COUNT(*) FILTER (WHERE e30 AND r30) AS r30
       FROM r GROUP BY wk ORDER BY wk DESC`,
    [ACTIVE_KINDS, weeks],
  );
  const shape = (e: number, r: number) => ({ eligible: e, retained: r, pct: pct(r, e) });
  const cohorts = rows.map((x) => ({
    week_start: x.week_start, size: n(x.size),
    d1: shape(n(x.e1), n(x.r1)), d7: shape(n(x.e7), n(x.r7)), d30: shape(n(x.e30), n(x.r30)),
  }));
  const sum = (f: (c: (typeof cohorts)[number]) => { eligible: number; retained: number }) =>
    cohorts.reduce((a, c) => ({ eligible: a.eligible + f(c).eligible, retained: a.retained + f(c).retained }), { eligible: 0, retained: 0 });
  const o = (f: (c: (typeof cohorts)[number]) => { eligible: number; retained: number }) => { const s = sum(f); return { ...s, pct: pct(s.retained, s.eligible) }; };
  return { cohorts, overall: { d1: o((c) => c.d1), d7: o((c) => c.d7), d30: o((c) => c.d30) } };
}
