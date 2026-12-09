import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { growthService, GrowthSummary } from '@/services/growth.service';
import StatTile from '@/components/growth/StatTile';
import Sparkline from '@/components/growth/Sparkline';
import AreaChart from '@/components/growth/AreaChart';
import Funnel from '@/components/growth/Funnel';
import Retention from '@/components/growth/Retention';
import { buildInsights } from '@/components/growth/insights';
import { Sources, Content, Health } from '@/components/growth/Modules';
import Weekly from '@/components/growth/Weekly';

const RANGES = [7, 30, 90];
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'activation', label: 'Activation' },
  { id: 'retention', label: 'Retention' },
  { id: 'sources', label: 'Sources' },
  { id: 'content', label: 'Content' },
  { id: 'health', label: 'Health' },
  { id: 'definitions', label: 'Definitions' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));
const pct = (p: number | null | undefined) => (p == null ? '—' : `${p}%`);

const card = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 shadow-sm';
const TONE: Record<string, string> = {
  good: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  info: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100',
};

function RangePicker({ days, setDays, className = '' }: { days: number; setDays: (n: number) => void; className?: string }) {
  return (
    <div className={`${className} rounded-full border border-gray-300 dark:border-gray-700 overflow-hidden text-sm shrink-0`} role="group" aria-label="Date range">
      {RANGES.map((r) => (
        <button key={r} onClick={() => setDays(r)} aria-pressed={days === r} aria-label={`Last ${r} days`}
          className={`flex-1 sm:flex-none px-3 py-1.5 min-w-[2.75rem] ${days === r ? 'bg-brand text-white font-semibold' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}><span className="sm:hidden">Last {r} days</span><span className="hidden sm:inline">{r}d</span></button>
      ))}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading analytics">
      <div className="h-24 rounded-2xl bg-gray-200 dark:bg-gray-800" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-28 rounded-2xl bg-gray-200 dark:bg-gray-800" />)}
      </div>
      <div className="h-72 rounded-2xl bg-gray-200 dark:bg-gray-800" />
    </div>
  );
}

function Overview({ d }: { d: GrowthSummary }) {
  const o = d.overview;
  const s = o.series;
  const last = s.length >= 2 ? s[s.length - 2].active_users : 0;       // yesterday
  const before = s.length >= 3 ? s[s.length - 3].active_users : 0;     // the day before
  const dauDelta = before > 0 ? Math.round(((last - before) / before) * 100) : null;
  const newDelta = o.totals.new_users_prev > 0
    ? Math.round(((o.totals.new_users - o.totals.new_users_prev) / o.totals.new_users_prev) * 100) : null;
  const insights = buildInsights(d);
  return (
    <div className="space-y-4">
      <section aria-label="What this means" className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-4 -mx-4 px-4 pb-1 md:mx-0 md:px-0 md:grid md:grid-cols-2 md:overflow-visible">
        {insights.map((i) => (
          <div key={i.title} className={`rounded-2xl border p-4 snap-start shrink-0 w-[85%] md:w-auto ${TONE[i.tone]}`}>
            <p className="font-bold">{i.title}</p>
            <p className="text-sm mt-1 leading-relaxed">{i.body}</p>
          </div>
        ))}
      </section>

      <section aria-label="Key numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Total users" value={fmt(o.totals.total_users)} />
        <StatTile label={`New users (${d.days}d)`} value={fmt(o.totals.new_users)} delta={newDelta}
                  sub={newDelta == null ? 'No earlier period to compare' : `vs previous ${d.days}d`}
                  spark={<Sparkline values={s.map((x) => x.new_users)} color="#a855f7" />} />
        <StatTile label="Active yesterday (DAU)" value={fmt(o.active.dau_yesterday)} delta={dauDelta}
                  sub={`${fmt(o.active.dau_today_so_far)} so far today`}
                  spark={<Sparkline values={s.map((x) => x.active_users)} />} />
        <StatTile label="Active, 7 days (WAU)" value={fmt(o.active.wau)}
                  sub={o.active.meaningful ? `${fmt(o.active.meaningful.wau)} meaningful · ${fmt(o.active.session_only?.wau)} session-only` : undefined} />
        <StatTile label="Active, 30 days (MAU)" value={fmt(o.active.mau)}
                  sub={o.active.meaningful ? `${fmt(o.active.meaningful.mau)} meaningful · ${fmt(o.active.session_only?.mau)} session-only` : undefined} />
        <StatTile label="Stickiness" value={pct(o.active.stickiness_pct)} sub="Average daily active ÷ MAU" />
        <StatTile label="Next-day return (D1)" value={pct(d.retention.overall.d1.pct)}
                  sub={`${d.retention.overall.d1.retained} of ${d.retention.overall.d1.eligible} users`} />
        <StatTile label="7-day return (D7)" value={pct(d.retention.overall.d7.pct)}
                  sub={`${d.retention.overall.d7.retained} of ${d.retention.overall.d7.eligible} users`} />
      </section>

      <section className={card} aria-label="Daily activity">
        <h2 className="font-bold text-lg text-gray-900 dark:text-white">Daily activity</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
          Active means the person interacted that day or kept the app open for 30+ seconds; the Weekly tab splits the two. Touch or hover the chart for a day.
        </p>
        <AreaChart data={s} />
      </section>
    </div>
  );
}

export default function GrowthDashboard() {
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState<TabId>('overview');
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['growth-summary', days],
    queryFn: () => growthService.summary(days, 8),
    staleTime: 60_000,
    retry: false,
  });
  const status = (error as any)?.response?.status;
  const modsTab = tab === 'sources' || tab === 'content' || tab === 'health';
  const { data: mods, isLoading: modLoading, error: modError, refetch: refetchMods } = useQuery({
    queryKey: ['growth-modules', days],
    queryFn: () => growthService.modules(days),
    enabled: modsTab && !!data,
    staleTime: 60_000,
    retry: false,
  });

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

  const updated = data ? new Date(data.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black text-gray-900 dark:text-white">
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-black/90 backdrop-blur border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-5xl mx-auto px-4 pt-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="text-brand shrink-0 text-lg sm:text-sm leading-none" aria-label="Back to Nexus"><span aria-hidden="true">←</span><span className="hidden sm:inline"> Nexus</span></Link>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold leading-tight truncate">Growth Intelligence</h1>
              {updated && <p className="text-xs text-gray-500 dark:text-gray-400">Updated {updated} IST</p>}
            </div>
            <Link to="/admin/ai-costs" className="shrink-0 text-sm rounded-full border border-gray-300 dark:border-gray-700 px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800">AI spending</Link>
            <Link to="/admin/verification" className="hidden sm:inline shrink-0 text-sm rounded-full border border-gray-300 dark:border-gray-700 px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800">Verification</Link>
            <RangePicker days={days} setDays={setDays} className="hidden sm:flex" />
            <button onClick={() => refetch()} disabled={isFetching} aria-label="Refresh"
              className="shrink-0 w-9 h-9 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800">
              <span className={isFetching ? 'animate-spin inline-block' : ''}>↻</span>
            </button>
          </div>
          <RangePicker days={days} setDays={setDays} className="sm:hidden mt-2 w-full" />
          <nav className="flex gap-0 sm:gap-1 overflow-x-auto mt-2 -mb-px" role="tablist" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`whitespace-nowrap flex-1 sm:flex-none px-2 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  tab === t.id ? 'border-brand text-brand' : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'}`}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 pb-16">
        {isLoading && <Skeleton />}
        {error && status !== 403 && (
          <div className={`${card} text-center`}>
            <p className="text-red-600 dark:text-red-400 font-medium">Could not load analytics.</p>
            <button onClick={() => refetch()} className="mt-3 px-4 py-2 rounded-full bg-brand text-white text-sm font-semibold">Try again</button>
          </div>
        )}

        {data && tab === 'overview' && <Overview d={data} />}
        {data && tab === 'weekly' && <Weekly />}

        {data && tab === 'activation' && (
          <section className={card}>
            <h2 className="font-bold text-lg">Activation funnel</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              People who signed up in the last {data.days} days and have had at least 24 hours.
              {data.funnel.still_in_window > 0 && ` ${data.funnel.still_in_window} newer user(s) are not counted yet.`}
            </p>
            <Funnel funnel={data.funnel} />
          </section>
        )}

        {data && tab === 'retention' && <Retention data={data.retention} />}

        {data && (tab === 'sources' || tab === 'content' || tab === 'health') && (
          modLoading ? <Skeleton /> : modError || !mods ? (
            <div className={`${card} text-center`}>
              <p className="text-red-600 dark:text-red-400 font-medium">Could not load this section.</p>
              <button onClick={() => refetchMods()} className="mt-3 px-4 py-2 rounded-full bg-brand text-white text-sm font-semibold">Try again</button>
            </div>
          ) : tab === 'sources' ? <Sources m={mods} /> : tab === 'content' ? <Content m={mods} /> : <Health m={mods} days={days} />
        )}

        {data && tab === 'definitions' && (
          <section className={`${card} space-y-4`}>
            <h2 className="font-bold text-lg">How these numbers are defined</h2>
            {([['Active', data.definitions.active_user_day], ['Meaningful vs session-only', data.definitions.meaningful_active ?? ''],
               ['Weekly report', data.definitions.weekly_report ?? ''], ['Activation', data.definitions.activation],
               ['Retention', data.definitions.retention], ['Excluded', data.definitions.excluded]] as const).map(([k, v]) => (
              <div key={k}>
                <h3 className="font-semibold">{k}</h3>
                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{v}</p>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
