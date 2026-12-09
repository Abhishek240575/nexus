import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Clock, TrendingUp, Flame, Users, Lightbulb, Lock } from 'lucide-react';
import { api } from '@/services/api.client';

const card = 'rounded-2xl border border-gray-200 dark:border-gray-800 p-4';
const H = ({ icon: I, title }: { icon: any; title: string }) => <h3 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white mb-2"><I size={16} className="text-brand" />{title}</h3>;
const Locked = ({ what }: { what: string }) => (
  <p className="text-sm text-gray-500 flex items-center gap-2"><Lock size={14} /> {what} is included with Plus and above. <Link to="/premium" className="text-brand underline">See plans</Link></p>
);
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));

export default function InsightsPanel() {
  const [compare, setCompare] = useState(''); const [applied, setApplied] = useState('');
  const { data: d, isLoading, error } = useQuery({
    queryKey: ['creator-insights', applied], retry: false, staleTime: 60_000,
    queryFn: async () => (await api.get('/api/analytics/creator-insights', { params: applied ? { compare: applied } : {} })).data.data,
  });
  if (isLoading) return <p className="p-4 text-sm text-gray-400">Loading your insights…</p>;
  if (error || !d) return <p className="p-4 text-sm text-red-500">Could not load insights.</p>;
  const t = d.best_times, f = d.follower_forecast, o = d.opportunities, p = d.peers, s = d.content_suggestions;
  return (
    <div className="p-4 space-y-4">
      <section className={card}>
        <H icon={Clock} title="Best time to post" />
        {t.enough_data ? (
          <>
            <p className="text-sm text-gray-700 dark:text-gray-300">Your posts do best around <b>{t.best_hours_ist.map((h: any) => h.label).join(', ')}</b> IST{t.best_days.length ? <> and on <b>{t.best_days.map((x: any) => x.day).join(' and ')}</b></> : null}.</p>
            <ul className="text-xs text-gray-500 mt-2 space-y-0.5">
              {t.best_hours_ist.map((h: any) => <li key={h.hour}>{h.label} IST · {h.posts} posts · average engagement {h.avg_engagement}</li>)}
            </ul>
          </>
        ) : <p className="text-sm text-gray-500">Post a few more times at different hours and we will show your best slot.</p>}
        {t.note && <p className="text-xs text-amber-600 mt-2">{t.note}</p>}
      </section>

      <section className={card}>
        <H icon={TrendingUp} title="Follower forecast" />
        {f.locked ? <Locked what="The follower forecast" /> : !f.available ? <p className="text-sm text-gray-500">{f.reason}</p> : (
          <>
            <p className="text-sm text-gray-700 dark:text-gray-300">About <b>{fmt(f.in_30_days.expected)}</b> followers in 30 days (range {fmt(f.in_30_days.low)} to {fmt(f.in_30_days.high)}). Growth is <b>{f.trend}</b>: {f.per_day_recent} a day lately, {f.per_day_before} a day before that.</p>
            <p className="text-[11px] text-gray-400 mt-1">{f.note}</p>
          </>
        )}
      </section>

      <section className={card}>
        <H icon={Flame} title="Trending opportunities" />
        {o.rising_topics.length === 0 ? <p className="text-sm text-gray-500">No clearly rising topics right now.</p> : (
          <ul className="space-y-1.5">
            {o.rising_topics.map((x: any) => (
              <li key={x.tag} className="text-sm flex flex-wrap items-center gap-x-2">
                <Link to={`/hashtag/${x.tag.slice(1)}`} className="text-brand font-medium">{x.tag}</Link>
                <span className="text-xs text-gray-500">{x.posts_last_3_days} posts from {x.authors} people in 3 days</span>
                {x.matches_your_interests && <span className="text-[11px] bg-brand/10 text-brand px-1.5 rounded-full">your interest</span>}
                <span className="text-[11px] text-gray-400">{x.you_posted_about_it ? 'you have posted on this' : 'new for you'}</span>
              </li>
            ))}
          </ul>
        )}
        {o.unanswered_questions > 0 && <p className="text-xs text-gray-500 mt-2">{o.unanswered_questions} recent questions have no replies yet. Ask Nexus AI to find the ones you can answer.</p>}
      </section>

      <section className={card}>
        <H icon={Users} title="How you compare" />
        {p.locked ? <Locked what="Peer comparison" /> : !p.available ? <p className="text-sm text-gray-500">{p.reason}</p> : (
          <>
            <p className="text-sm text-gray-700 dark:text-gray-300">Against {p.peers} similar creators: you post <b>{p.you.posts_30d}</b> times a month (typical {p.peer_median.posts_30d}) and average <b>{p.you.avg_engagement}</b> engagement a post (typical {p.peer_median.avg_engagement}). You are ahead of {p.you_rank.engagement_percentile}% of them on engagement.</p>
            <p className="text-[11px] text-gray-400 mt-1">{p.definition}</p>
          </>
        )}
        {!p.locked && (
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(compare.trim()); }}>
            <input value={compare} onChange={(e) => setCompare(e.target.value)} placeholder="Compare with @handle (up to 3, comma separated)" aria-label="Handles to compare"
              className="flex-1 text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 bg-white dark:bg-black text-gray-900 dark:text-white" />
            <button className="text-sm px-3 py-1.5 rounded-full bg-brand text-white">Compare</button>
          </form>
        )}
        {d.compare.length > 0 && (
          <table className="w-full text-sm mt-3">
            <thead><tr className="text-left text-xs text-gray-500"><th className="font-medium">Account</th><th className="font-medium text-right">Followers</th><th className="font-medium text-right">Posts (30d)</th><th className="font-medium text-right">Avg engagement</th></tr></thead>
            <tbody>{d.compare.map((c: any) => <tr key={c.handle} className="border-t border-gray-100 dark:border-gray-800"><td className="py-1">{c.handle}</td><td className="text-right">{fmt(c.followers)}</td><td className="text-right">{c.posts_30d}</td><td className="text-right">{c.avg_engagement}</td></tr>)}</tbody>
          </table>
        )}
        {applied && d.compare.length === 0 && !p.locked && <p className="text-xs text-gray-500 mt-2">No public account matched. Only public posts are compared.</p>}
      </section>

      <section className={card}>
        <H icon={Lightbulb} title="What to post" />
        {!s.available ? <p className="text-sm text-gray-500">{s.reason}</p> : s.items.length === 0 ? <p className="text-sm text-gray-500">{s.note}</p> : (
          <>
            <ul className="space-y-2">
              {s.items.map((x: any) => (
                <li key={x.key} className="text-sm"><b className="text-gray-900 dark:text-white">{x.title}</b> get {x.lift}x the engagement of your other posts ({x.posts} posts). <span className="text-gray-500">{x.tip}</span></li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-400 mt-2">{s.note}</p>
          </>
        )}
      </section>
    </div>
  );
}
