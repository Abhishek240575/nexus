import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { growthService, GrowthSummary, Ret } from '@/services/growth.service';

const RANGES = [7, 30, 90];
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));
const pctText = (p: number | null | undefined) => (p == null ? '—' : `${p}%`);

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </div>
  );
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4">
      <h2 className="font-bold text-lg text-gray-900 dark:text-white">{title}</h2>
      {note && <p className="text-xs text-gray-500 mb-3">{note}</p>}
      <div className={note ? '' : 'mt-3'}>{children}</div>
    </section>
  );
}

/** Simple two-line SVG chart: no chart library needed. */
function LineChart({ data }: { data: GrowthSummary['overview']['series'] }) {
  const W = 640, H = 200, P = { l: 34, r: 8, t: 10, b: 22 };
  const max = Math.max(1, ...data.map((d) => Math.max(d.active_users, d.new_users)));
  const x = (i: number) => P.l + (data.length <= 1 ? 0 : (i * (W - P.l - P.r)) / (data.length - 1));
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const path = (key: 'active_users' | 'new_users') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const ticks = [0, Math.ceil(max / 2), max];
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Daily active users and new users">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-gray-200 dark:text-gray-800" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" className="fill-gray-500">{t}</text>
          </g>
        ))}
        {data.map((d, i) => (i % labelEvery === 0 ? (
          <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" className="fill-gray-500">{d.day.slice(5)}</text>
        ) : null))}
        <path d={path('active_users')} fill="none" stroke="#1d9bf0" strokeWidth="2" />
        <path d={path('new_users')} fill="none" stroke="#a855f7" strokeWidth="2" strokeDasharray="4 3" />
      </svg>
      <div className="flex gap-4 text-xs text-gray-500 mt-1">
        <span><span className="inline-block w-3 h-0.5 bg-[#1d9bf0] align-middle mr-1" />Active users</span>
        <span><span className="inline-block w-3 h-0.5 bg-[#a855f7] align-middle mr-1" />New signups</span>
      </div>
    </div>
  );
}

function RetCell({ r }: { r: Ret }) {
  if (r.pct == null) return <td className="px-3 py-2 text-center text-gray-400">—</td>;
  const a = Math.min(0.85, 0.12 + r.pct / 100);
  return (
    <td className="px-3 py-2 text-center" style={{ background: `rgba(29,155,240,${a})` }}
        title={`${r.retained} of ${r.eligible} users`}>
      <span className="font-semibold text-gray-900 dark:text-white">{r.pct}%</span>
      <span className="block text-[10px] text-gray-700 dark:text-gray-200">{r.retained}/{r.eligible}</span>
    </td>
  );
}

export default function GrowthDashboard() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['growth-summary', days],
    queryFn: () => growthService.summary(days, 8),
    staleTime: 60_000,
    retry: false,
  });

  const status = (error as any)?.response?.status;
  if (status === 403) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center bg-white dark:bg-black">
        <div>
          <p className="text-lg font-semibold text-gray-900 dark:text-white">This page is for Nexus admins.</p>
          <Link to="/" className="text-brand text-sm mt-2 inline-block">Back to Nexus</Link>
        </div>
      </div>
    );
  }

  const o = data?.overview;
  const growth = o && o.totals.new_users_prev > 0
    ? Math.round(((o.totals.new_users - o.totals.new_users_prev) / o.totals.new_users_prev) * 100) : null;
  const small = !!o && o.active.mau < 30;

  return (
    <div className="min-h-screen bg-white dark:bg-black">
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-4 text-gray-900 dark:text-white">
      <header className="flex flex-wrap items-center gap-3">
        <Link to="/" className="text-sm text-brand">← Nexus</Link>
        <h1 className="text-2xl font-bold flex-1">Growth Intelligence</h1>
        <div className="flex rounded-full border border-gray-300 dark:border-gray-700 overflow-hidden text-sm">
          {RANGES.map((r) => (
            <button key={r} onClick={() => setDays(r)}
              className={`px-3 py-1.5 ${days === r ? 'bg-brand text-white' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}>{r}d</button>
          ))}
        </div>
        <button onClick={() => refetch()} disabled={isFetching}
          className="text-sm border border-gray-300 dark:border-gray-700 rounded-full px-3 py-1.5 disabled:opacity-50">
          {isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {isLoading && <p className="text-gray-500">Loading…</p>}
      {error && status !== 403 && <p className="text-red-500">Could not load analytics. Try Refresh.</p>}

      {data && o && (
        <>
          {small && (
            <p className="text-sm rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-4 py-3">
              Small numbers: with {o.active.mau} monthly active users, percentages swing a lot from one person.
              Read the counts under each percentage before drawing conclusions.
            </p>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Total users" value={fmt(o.totals.total_users)} />
            <Kpi label={`New users (${days}d)`} value={fmt(o.totals.new_users)}
                 sub={growth == null ? 'No earlier period to compare' : `${growth >= 0 ? '+' : ''}${growth}% vs previous ${days}d`} />
            <Kpi label="Active yesterday (DAU)" value={fmt(o.active.dau_yesterday)} sub={`${fmt(o.active.dau_today_so_far)} so far today`} />
            <Kpi label="Active, last 7 days (WAU)" value={fmt(o.active.wau)} />
            <Kpi label="Active, last 30 days (MAU)" value={fmt(o.active.mau)} />
            <Kpi label="Stickiness" value={pctText(o.active.stickiness_pct)} sub="Average daily active ÷ MAU" />
            <Kpi label="D1 retention" value={pctText(data.retention.overall.d1.pct)}
                 sub={`${data.retention.overall.d1.retained} of ${data.retention.overall.d1.eligible} eligible`} />
            <Kpi label="D7 retention" value={pctText(data.retention.overall.d7.pct)}
                 sub={`${data.retention.overall.d7.retained} of ${data.retention.overall.d7.eligible} eligible`} />
          </div>

          <Card title="Daily activity" note="Active = did something meaningful that day, not just opened the app.">
            <LineChart data={o.series} />
          </Card>

          <Card title="Activation funnel"
                note={`Users who signed up in the last ${days} days and have had at least 24 hours. ${data.funnel.still_in_window} newer user(s) are not counted yet.`}>
            <ul className="space-y-2">
              {data.funnel.steps.map((s) => (
                <li key={s.key}>
                  <div className="flex justify-between text-sm">
                    <span>{s.label}</span>
                    <span className="font-semibold">{fmt(s.count)} <span className="text-gray-500 font-normal">({pctText(s.pct_of_registered)})</span></span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden mt-1">
                    <div className="h-full bg-brand" style={{ width: `${Math.min(100, s.pct_of_registered ?? 0)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Retention by signup week" note="Share of each weekly signup group that was active on day 1, 7 and 30 after signing up. Blank = too early to measure.">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500">
                    <th className="px-3 py-2 text-left">Week of</th><th className="px-3 py-2">Users</th>
                    <th className="px-3 py-2">D1</th><th className="px-3 py-2">D7</th><th className="px-3 py-2">D30</th>
                  </tr>
                </thead>
                <tbody>
                  {data.retention.cohorts.length === 0 && (
                    <tr><td colSpan={5} className="px-3 py-4 text-gray-500">No signups in this period.</td></tr>
                  )}
                  {data.retention.cohorts.map((c) => (
                    <tr key={c.week_start} className="border-t border-gray-200 dark:border-gray-800">
                      <td className="px-3 py-2">{c.week_start}</td>
                      <td className="px-3 py-2 text-center">{c.size}</td>
                      <RetCell r={c.d1} /><RetCell r={c.d7} /><RetCell r={c.d30} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <details className="bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4 text-sm">
            <summary className="cursor-pointer font-semibold">How these numbers are defined</summary>
            <div className="mt-3 space-y-2 text-gray-600 dark:text-gray-300">
              <p><b>Active.</b> {data.definitions.active_user_day}</p>
              <p><b>Activation.</b> {data.definitions.activation}</p>
              <p><b>Retention.</b> {data.definitions.retention}</p>
              <p><b>Excluded.</b> {data.definitions.excluded}</p>
              <p className="text-xs text-gray-400">Generated {new Date(data.generated_at).toLocaleString()}</p>
            </div>
          </details>
        </>
      )}
    </div>
    </div>
  );
}
