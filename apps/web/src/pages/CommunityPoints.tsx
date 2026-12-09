import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Star, Trophy } from 'lucide-react';
import { economyService, type Reward } from '@/services/economy.service';
import { useAuthStore } from '@/stores/auth.store';

const errMsg = (e: any) => e?.response?.data?.error || 'Something went wrong. Please try again.';
const STATUS: Record<string, string> = { pending: 'Waiting for the owner', fulfilled: 'Delivered', refunded: 'Refunded' };

export default function CommunityPoints() {
  const { slug = '' } = useParams<{ slug: string }>(); const { user } = useAuthStore(); const qc = useQueryClient();
  const [period, setPeriod] = useState<'all' | '30d'>('all'); const [msg, setMsg] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['economy', slug] }); };
  const { data: ov, isLoading, isError } = useQuery({ queryKey: ['economy', slug, 'overview'], queryFn: () => economyService.overview(slug) });
  const { data: board } = useQuery({ queryKey: ['economy', slug, 'board', period], queryFn: () => economyService.leaderboard(slug, period) });
  const { data: queue } = useQuery({ queryKey: ['economy', slug, 'queue'], queryFn: () => economyService.redemptions(slug), enabled: !!ov?.is_mod });
  const redeem = useMutation({ mutationFn: (id: string) => economyService.redeem(slug, id), onSuccess: (r) => { setMsg(`Redeemed. You have ${r.balance} points left. The owner will be in touch.`); refresh(); }, onError: (e) => setMsg(errMsg(e)) });
  const resolve = useMutation({ mutationFn: (v: { id: string; action: 'fulfill' | 'refund' }) => economyService.resolve(slug, v.id, v.action), onSuccess: refresh, onError: (e) => setMsg(errMsg(e)) });
  const retire = useMutation({ mutationFn: (id: string) => economyService.retire(slug, id), onSuccess: refresh, onError: (e) => setMsg(errMsg(e)) });
  const [f, setF] = useState({ title: '', description: '', cost: '', stock: '' });
  const add = useMutation({ mutationFn: () => economyService.createReward(slug, { title: f.title, description: f.description, cost: Number(f.cost), stock: f.stock ? Number(f.stock) : null }),
    onSuccess: () => { setF({ title: '', description: '', cost: '', stock: '' }); setMsg('Reward added.'); refresh(); }, onError: (e) => setMsg(errMsg(e)) });

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-sky-500" /></div>;
  if (isError || !ov) return <p className="p-4 text-sm text-gray-500">This community was not found, or you do not have access to it.</p>;
  const inp = 'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent p-2 text-sm';
  const canAfford = (r: Reward) => !!ov.me && ov.me.balance >= r.cost && r.active && (r.stock === null || r.stock > 0);

  return (
    <div className="p-4 space-y-5">
      <Link to={`/communities/${slug}`} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:underline"><ArrowLeft size={14} /> {ov.community.name}</Link>
      <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2"><Star className="text-amber-500" size={20} /> Community points</h1>

      {ov.me ? (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-4">
          <p className="text-3xl font-bold text-gray-900 dark:text-white">{ov.me.balance} <span className="text-base font-medium text-gray-500">points to spend</span></p>
          <p className="mt-1 text-xs text-gray-500">Earned {ov.me.earned} · spent {ov.me.spent}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-sm text-gray-700 dark:text-gray-300">
            <li>Posts and replies: {ov.me.breakdown.posts}</li><li>Likes received: {ov.me.breakdown.likes}</li>
            <li>Events hosted: {ov.me.breakdown.events}</li><li>Helpful notes: {ov.me.breakdown.notes}</li>
          </ul>
        </div>
      ) : <p className="text-sm text-gray-500">{user ? 'Join this community to earn points.' : 'Sign in and join this community to earn points.'}</p>}

      <details className="text-sm text-gray-600 dark:text-gray-400">
        <summary className="cursor-pointer font-medium text-gray-800 dark:text-gray-200">How points are earned</summary>
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>{ov.rules.POST} points per post or reply here, up to {ov.rules.POST_DAILY_MAX} a day.</li>
          <li>{ov.rules.LIKE} point per like from someone else, up to {ov.rules.LIKE_DAILY_MAX} a day.</li>
          <li>{ov.rules.EVENT} points for each event you hosted here that took place.</li>
          <li>{ov.rules.NOTE} points when a note you wrote on a post here is approved by readers.</li>
          <li>Points come from real activity. Removing a post removes its points.</li>
        </ul>
      </details>

      {msg && <p role="status" className="text-sm text-gray-700 dark:text-gray-300 rounded-lg bg-gray-50 dark:bg-gray-900 p-2">{msg}</p>}

      <section>
        <h2 className="font-semibold text-gray-900 dark:text-white mb-2">Rewards</h2>
        {ov.rewards.length === 0 && <p className="text-sm text-gray-500">The owner has not added any rewards yet.</p>}
        <div className="space-y-2">
          {ov.rewards.map((r) => (
            <div key={r.id} className={`rounded-xl border border-gray-200 dark:border-gray-800 p-3 flex items-start justify-between gap-3 ${r.active ? '' : 'opacity-60'}`}>
              <div className="min-w-0">
                <p className="font-medium text-gray-900 dark:text-white">{r.title} {!r.active && <span className="text-xs text-gray-500">(retired)</span>}</p>
                {r.description && <p className="text-sm text-gray-600 dark:text-gray-400">{r.description}</p>}
                <p className="text-xs text-gray-500 mt-1">{r.cost} points{r.stock !== null ? ` · ${r.stock} left` : ''}</p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {ov.is_member && r.active && <button disabled={!canAfford(r) || redeem.isPending} onClick={() => redeem.mutate(r.id)} className="px-3 py-1.5 rounded-full bg-sky-500 text-white text-sm disabled:opacity-40">{r.stock === 0 ? 'Out of stock' : 'Redeem'}</button>}
                {ov.is_owner && r.active && <button onClick={() => { if (window.confirm('Retire this reward? Pending redemptions stay.')) retire.mutate(r.id); }} className="text-xs text-red-600 underline">Retire</button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      {ov.my_redemptions.length > 0 && (
        <section>
          <h2 className="font-semibold text-gray-900 dark:text-white mb-2">Your redemptions</h2>
          <ul className="text-sm space-y-1 text-gray-700 dark:text-gray-300">{ov.my_redemptions.map((m) => <li key={m.id}>{m.title}: {m.points_spent} points · {STATUS[m.status]}</li>)}</ul>
        </section>
      )}

      {ov.is_mod && (
        <section className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
          <h2 className="font-semibold text-gray-900 dark:text-white">Manage rewards</h2>
          {queue && queue.filter((q) => q.status === 'pending').length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Waiting for you</p>
              {queue.filter((q) => q.status === 'pending').map((q) => (
                <div key={q.id} className="flex items-center justify-between gap-2 text-sm rounded-lg bg-amber-50 dark:bg-amber-900/10 p-2">
                  <span>@{q.handle} redeemed <b>{q.title}</b> ({q.points_spent})</span>
                  <span className="flex gap-2 shrink-0">
                    <button className="text-emerald-700 underline" onClick={() => resolve.mutate({ id: q.id, action: 'fulfill' })}>Delivered</button>
                    <button className="text-red-600 underline" onClick={() => resolve.mutate({ id: q.id, action: 'refund' })}>Refund</button>
                  </span>
                </div>))}
            </div>)}
          {ov.is_owner ? (<>
          <p className="text-xs text-gray-500">You deliver each reward yourself (a shoutout, a role, a perk) and mark it delivered.</p>
          <input className={inp} placeholder="Reward title" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <input className={inp} placeholder="What the member gets (optional)" maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input className={inp} type="number" min={1} placeholder="Cost in points" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />
            <input className={inp} type="number" min={0} placeholder="Stock (optional)" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />
          </div>
          <button disabled={add.isPending || f.title.trim().length < 3 || !f.cost} onClick={() => add.mutate()} className="px-3 py-1.5 rounded-full bg-sky-500 text-white text-sm disabled:opacity-40">Add reward</button>
          </>) : <p className="text-xs text-gray-500">Only the community owner can add or retire rewards. You can deliver or refund redemptions.</p>}
        </section>
      )}

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-1.5"><Trophy size={16} className="text-amber-500" /> Leaderboard</h2>
          <div className="flex gap-1 text-xs" role="tablist">
            {(['all', '30d'] as const).map((p) => <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 rounded-full ${period === p ? 'bg-sky-500 text-white' : 'text-gray-600 dark:text-gray-300'}`}>{p === 'all' ? 'All time' : 'Last 30 days'}</button>)}
          </div>
        </div>
        {board && board.length === 0 && <p className="text-sm text-gray-500">No points earned yet. Post, reply or host an event to get on the board.</p>}
        <ol className="space-y-1">
          {board?.map((r) => (
            <li key={r.handle} className="flex items-center justify-between text-sm rounded-lg px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-900/50">
              <span className="flex items-center gap-2"><span className="w-6 text-gray-500">{r.rank}</span><Link to={`/${r.handle}`} className="font-medium text-gray-900 dark:text-white hover:underline">{r.display_name || r.handle}</Link><span className="text-gray-500">@{r.handle}</span></span>
              <span className="font-semibold">{r.points}</span>
            </li>))}
        </ol>
      </section>
    </div>
  );
}
