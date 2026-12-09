import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart2 } from 'lucide-react';
import { pollsService, Seg } from '@/services/polls.service';

const stop = (e: React.SyntheticEvent) => { e.preventDefault(); e.stopPropagation(); };
const left = (iso: string) => {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Final results';
  const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 1 ? `${h}h ${m}m left` : `${m} min left`;
};

const LANG: Record<string, string> = { en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', bn: 'Bengali', mr: 'Marathi', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi', ur: 'Urdu', or: 'Odia', unknown: 'Not set' };

function Segments({ title, rows }: { title: string; rows: Seg[] }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.votes), 1);
  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 mb-1">{title}</p>
      {rows.map((r) => (
        <div key={r.segment} className="flex items-center gap-2 text-xs mb-1">
          <span className="w-28 shrink-0 truncate text-gray-700 dark:text-gray-300" title={r.segment}>{r.segment}</span>
          <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden"><div className="h-full bg-brand rounded-full" style={{ width: `${(r.votes / max) * 100}%` }} /></div>
          <span className="w-16 text-right tabular-nums text-gray-500">{r.votes} · {r.percent ?? 0}%</span>
        </div>
      ))}
    </div>
  );
}

function Analytics({ postId }: { postId: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['poll-analytics', postId], queryFn: () => pollsService.analytics(postId), retry: false });
  if (isLoading) return <p className="text-xs text-gray-400 mt-2">Loading analytics…</p>;
  if (error || !data) return <p className="text-xs text-red-500 mt-2">Could not load analytics.</p>;
  const peak = data.votes_over_time.reduce((a, b) => (b.votes > a.votes ? b : a), data.votes_over_time[0] ?? { hour: '', votes: 0 });
  return (
    <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
      <p className="text-xs text-gray-600 dark:text-gray-400">
        {data.total_votes} votes from {data.views} views{data.participation_pct != null ? ` · ${data.participation_pct}% voted` : ''}
        {peak.votes ? ` · busiest hour ${peak.hour.slice(5)} IST (${peak.votes})` : ''}
      </p>
      <Segments title="Language" rows={data.by_language.map((s) => ({ ...s, segment: LANG[s.segment] ?? s.segment }))} />
      <Segments title="Who voted" rows={data.by_relationship} />
      <Segments title="Account age" rows={data.by_account_age} />
      <Segments title="Location (from profiles)" rows={data.by_location} />
      <p className="text-[11px] text-gray-400">{data.note}</p>
    </div>
  );
}

export default function PollCard({ postId, isAuthor, signedIn }: { postId: string; isAuthor: boolean; signedIn: boolean }) {
  const qc = useQueryClient();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [showStats, setShowStats] = useState(false);
  const { data: poll } = useQuery({ queryKey: ['poll', postId], queryFn: () => pollsService.get(postId), retry: false, staleTime: 15_000 });
  if (!poll) return null;
  const canVote = signedIn && !poll.expired && !poll.user_vote;
  const vote = async (optionId: string) => {
    setBusy(true); setErr('');
    try { qc.setQueryData(['poll', postId], await pollsService.vote(postId, optionId)); }
    catch (e: any) { setErr(e?.response?.data?.error || 'Could not record your vote.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="my-2 rounded-2xl border border-gray-200 dark:border-gray-700 p-3" onClick={stop}>
      <div className="space-y-2">
        {poll.options.map((o) => {
          const mine = poll.user_vote === o.id;
          if (canVote) return (
            <button key={o.id} disabled={busy} onClick={(e) => { stop(e); vote(o.id); }}
              className="w-full text-left px-3 py-2 rounded-full border border-brand text-brand text-sm font-medium hover:bg-brand/10 disabled:opacity-60">{o.label}</button>
          );
          return (
            <div key={o.id} className="relative rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
              {poll.results_visible && <div className={`absolute inset-y-0 left-0 ${mine ? 'bg-brand/40' : 'bg-brand/20'}`} style={{ width: `${o.percentage ?? 0}%` }} />}
              <div className="relative flex justify-between px-3 py-2 text-sm text-gray-900 dark:text-white">
                <span className={mine ? 'font-semibold' : ''}>{o.label}{mine ? ' ✓' : ''}</span>
                {poll.results_visible && <span className="tabular-nums">{o.percentage}%</span>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-gray-500 mt-2">
        {poll.results_visible ? `${poll.total_votes} vote${poll.total_votes === 1 ? '' : 's'} · ` : ''}{left(poll.ends_at)}
        {!signedIn && ' · sign in to vote'}
        {isAuthor && (
          <button onClick={(e) => { stop(e); setShowStats((s) => !s); }} className="ml-2 inline-flex items-center gap-1 text-brand hover:underline"><BarChart2 size={12} /> {showStats ? 'Hide analytics' : 'Analytics'}</button>
        )}
      </p>
      {err && <p role="alert" className="text-xs text-red-500 mt-1">{err}</p>}
      {isAuthor && showStats && <Analytics postId={postId} />}
    </div>
  );
}
