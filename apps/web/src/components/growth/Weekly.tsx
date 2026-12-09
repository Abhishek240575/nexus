import { useQuery } from '@tanstack/react-query';
import { growthService, WeekRow } from '@/services/growth.service';
import StatTile from './StatTile';

const card = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 shadow-sm';
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));
const pct = (p: number | null | undefined) => (p == null ? '—' : `${p}%`);
const delta = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null || b === 0 ? null : Math.round(((a - b) / b) * 100);
const weekLabel = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  const e = new Date(d.getTime() + 6 * 86400e3);
  const f = (x: Date) => x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${f(d)} – ${f(e)}`;
};

export default function Weekly() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['growth-weekly'], queryFn: () => growthService.weekly(8), staleTime: 60_000, retry: false,
  });
  if (isLoading) return <div className="h-72 rounded-2xl bg-gray-200 dark:bg-gray-800 animate-pulse" aria-busy="true" />;
  if (error || !data) {
    return (
      <div className={`${card} text-center`}>
        <p className="text-red-600 dark:text-red-400 font-medium">Could not load the weekly report.</p>
        <button onClick={() => refetch()} className="mt-3 px-4 py-2 rounded-full bg-brand text-white text-sm font-semibold">Try again</button>
      </div>
    );
  }
  const rows = data.weeks;
  const i = rows.findIndex((r) => !r.partial);
  const w: WeekRow | undefined = rows[i];
  const p: WeekRow | undefined = rows[i + 1];
  if (!w) return <div className={card}>No complete week yet.</div>;
  const small = w.active.meaningful_wau < 30;

  return (
    <div className="space-y-4">
      <section className={card}>
        <h2 className="font-bold text-lg">Week of {weekLabel(w.week_start)}</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Last complete week (Monday to Sunday, IST), compared with the week before.
          {small && ' Numbers are small, so one or two people can move a percentage a lot.'}
        </p>
      </section>

      <section aria-label="Weekly numbers" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="1 · Registrations" value={fmt(w.registrations)} delta={delta(w.registrations, p?.registrations)} sub={p ? `${fmt(p.registrations)} the week before` : undefined} />
        <StatTile label="2 · Activation" value={pct(w.activation.pct)} sub={`${w.activation.activated} of ${w.activation.eligible} new users`} />
        <StatTile label="3 · Weekly actives (meaningful)" value={fmt(w.active.meaningful_wau)} delta={delta(w.active.meaningful_wau, p?.active.meaningful_wau)}
                  sub={`+${fmt(w.active.session_only_wau)} session-only · ${fmt(w.active.wau)} total`} />
        <StatTile label="3 · Daily actives (avg, meaningful)" value={String(w.active.avg_meaningful_dau)} delta={delta(w.active.avg_meaningful_dau, p?.active.avg_meaningful_dau)}
                  sub={`${w.active.avg_dau} including session-only`} />
        <StatTile label="4 · Next-day return (D1)" value={pct(w.retention.d1.pct)} sub={`${w.retention.d1.retained} of ${w.retention.d1.eligible} new users`} />
        <StatTile label="4 · 7-day return (D7)" value={pct(w.retention.d7.pct)}
                  sub={w.retention.d7.eligible ? `${w.retention.d7.retained} of ${w.retention.d7.eligible} new users` : 'Not enough time has passed yet'} />
        <StatTile label="5 · Posts per active user" value={w.posts_per_active == null ? '—' : String(w.posts_per_active)} delta={delta(w.posts_per_active, p?.posts_per_active)}
                  sub={`${fmt(w.posts)} posts`} />
        <StatTile label="6 · Replies per active user" value={w.replies_per_active == null ? '—' : String(w.replies_per_active)} delta={delta(w.replies_per_active, p?.replies_per_active)}
                  sub={`${fmt(w.replies)} replies`} />
        <StatTile label="7 · Community participation" value={pct(w.community.pct_of_meaningful)} sub={`${w.community.participants} people posted in or joined a community`} />
        <StatTile label="8 · Nexus AI users" value={fmt(w.ai.users)} delta={delta(w.ai.users, p?.ai.users)} sub={`${pct(w.ai.pct_of_active)} of actives · ${fmt(w.ai.messages)} questions`} />
        <StatTile label="9 · Came back to Nexus AI" value={pct(w.ai.returning_pct)} sub={p ? `${w.ai.returning} of ${p.ai.users} users from the week before` : 'No earlier week'} />
      </section>

      <section className={card} aria-label="Source performance">
        <h2 className="font-bold text-lg">10 · Source performance</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Where that week’s new users came from, and how many activated.</p>
        {w.sources.length === 0 ? <p className="text-sm text-gray-500">No signups that week.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500 dark:text-gray-400">
              <th className="font-medium py-1.5">Source</th><th className="font-medium text-right">Signups</th><th className="font-medium text-right">Activated</th><th className="font-medium text-right">Rate</th>
            </tr></thead>
            <tbody>{w.sources.map((s) => (
              <tr key={s.source} className="border-t border-gray-100 dark:border-gray-800">
                <td className="py-1.5">{s.source}</td><td className="text-right tabular-nums">{s.signups}</td>
                <td className="text-right tabular-nums">{s.activated} of {s.matured}</td><td className="text-right tabular-nums">{pct(s.activation_pct)}</td>
              </tr>))}
            </tbody>
          </table>
        )}
      </section>

      <section className={card} aria-label="Week by week">
        <h2 className="font-bold text-lg">Week by week</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Actives are meaningful weekly actives; “+ session” are people who only opened the app.</p>
        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <table className="w-full text-[13px] whitespace-nowrap">
            <thead><tr className="text-left text-gray-500 dark:text-gray-400">
              {['Week of', 'Signups', 'Activated', 'Actives', '+ session', 'D1', 'D7', 'Posts/user', 'Replies/user', 'Community', 'AI users', 'AI return']
                .map((h, k) => <th key={h} className={`font-medium py-1.5 ${k ? 'text-right pl-2' : ''}`}>{h}</th>)}
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.week_start} className="border-t border-gray-100 dark:border-gray-800 tabular-nums">
                <td className="py-1.5">{new Date(r.week_start + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{r.partial && <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">so far</span>}</td>
                {[fmt(r.registrations), pct(r.activation.pct), fmt(r.active.meaningful_wau), fmt(r.active.session_only_wau), pct(r.retention.d1.pct), pct(r.retention.d7.pct),
                  r.posts_per_active ?? '—', r.replies_per_active ?? '—', pct(r.community.pct_of_meaningful), fmt(r.ai.users), pct(r.ai.returning_pct)]
                  .map((v, k) => <td key={k} className="text-right pl-2">{v}</td>)}
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
