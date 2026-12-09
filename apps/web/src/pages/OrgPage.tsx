import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { BadgeCheck, Globe } from 'lucide-react';
import TierBadge, { TIERS } from '@/components/org/TierBadge';
import { orgsService, apiMessage, ORG_TYPES, Org } from '@/services/orgs.service';
import OrgAvatar from '@/components/org/OrgAvatar';
import PostCard from '@/components/post/PostCard';
import Sparkline from '@/components/growth/Sparkline';

const field = 'w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-transparent px-3 py-2 text-gray-900 dark:text-white outline-none focus:border-brand';
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));

function Posts({ handle, canPost }: { handle: string; canPost: boolean }) {
  const q = useInfiniteQuery({
    queryKey: ['org-feed', handle], initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => orgsService.feed(handle, pageParam), getNextPageParam: (l) => l.next_cursor ?? undefined,
  });
  const posts = q.data?.pages.flatMap((p) => p.data) ?? [];
  if (q.isLoading) return <p className="text-center text-gray-500 py-8">Loading…</p>;
  if (posts.length === 0) return (
    <p className="text-center text-gray-600 dark:text-gray-400 py-10 px-6">
      No posts yet.{canPost && ' Use "Post as" in the composer on Home to publish as this organization.'}
    </p>
  );
  return (
    <div>
      {posts.map((p) => <PostCard key={p.id} post={p} />)}
      {q.hasNextPage && <button onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage} className="w-full py-3 text-brand text-sm font-semibold">{q.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
    </div>
  );
}

function Team({ org }: { org: Org }) {
  const qc = useQueryClient();
  const isOwner = org.my_role === 'owner'; const isMgr = isOwner || org.my_role === 'admin';
  const members = useQuery({ queryKey: ['org-members', org.handle], queryFn: () => orgsService.members(org.handle) });
  const [h, setH] = useState(''); const [role, setRole] = useState<'member' | 'admin'>('member'); const [err, setErr] = useState('');
  const add = useMutation({
    mutationFn: () => orgsService.addMember(org.handle, { handle: h.trim(), role }),
    onSuccess: () => { setH(''); setErr(''); qc.invalidateQueries({ queryKey: ['org-members', org.handle] }); },
    onError: (e) => setErr(apiMessage(e, 'Could not add that person.')),
  });
  const remove = useMutation({
    mutationFn: (u: string) => orgsService.removeMember(org.handle, u),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org-members', org.handle] }),
    onError: (e) => setErr(apiMessage(e, 'Could not remove that person.')),
  });
  return (
    <div className="p-4 space-y-4">
      <ul className="space-y-2">
        {members.data?.map((m) => (
          <li key={m.handle} className="flex items-center gap-3">
            <img src={m.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(m.handle)}&background=1d9bf0&color=fff&size=40`} alt="" className="w-10 h-10 rounded-full object-cover" />
            <div className="flex-1 min-w-0">
              <Link to={`/${m.handle}`} className="font-medium text-gray-900 dark:text-white hover:underline truncate block">{m.display_name || m.handle}</Link>
              <p className="text-xs text-gray-500">@{m.handle} · {m.role}</p>
            </div>
            {isMgr && m.role !== 'owner' && (isOwner || m.role === 'member') && (
              <button onClick={() => remove.mutate(m.handle)} className="text-xs text-red-600 dark:text-red-400 hover:underline">Remove</button>
            )}
          </li>
        ))}
      </ul>
      {isMgr && (
        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Add a team member</p>
          <p className="text-xs text-gray-500">They must already have a Nexus account. Admins can post as the organization and see analytics.</p>
          <div className="flex gap-2">
            <input className={field} value={h} onChange={(e) => setH(e.target.value)} placeholder="@handle" aria-label="Handle" />
            {isOwner && <select className={`${field} w-auto`} value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')} aria-label="Role"><option value="member">Member</option><option value="admin">Admin</option></select>}
          </div>
          {err && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{err}</p>}
          <button onClick={() => add.mutate()} disabled={!h.trim() || add.isPending} className="bg-brand text-white rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-40">{add.isPending ? 'Adding…' : 'Add'}</button>
        </div>
      )}
    </div>
  );
}

function Analytics({ handle }: { handle: string }) {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['org-analytics', handle, days], queryFn: () => orgsService.analytics(handle, days), retry: false });
  const a = q.data;
  const tile = (k: string, v: string, sub?: string) => (
    <div className="rounded-xl bg-gray-50 dark:bg-gray-900 p-3"><p className="text-xs text-gray-600 dark:text-gray-400">{k}</p><p className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">{v}</p>{sub && <p className="text-xs text-gray-500">{sub}</p>}</div>
  );
  return (
    <div className="p-4 space-y-4">
      <div className="inline-flex rounded-full border border-gray-300 dark:border-gray-700 overflow-hidden text-sm" role="group" aria-label="Date range">
        {[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`px-3 py-1.5 ${days === d ? 'bg-brand text-white font-semibold' : 'text-gray-800 dark:text-gray-200'}`}>{d}d</button>)}
      </div>
      {q.isLoading && <p className="text-gray-500">Loading…</p>}
      {q.isError && <p className="text-red-600 dark:text-red-400">Could not load analytics.</p>}
      {a && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {tile('Followers', fmt(a.followers), `${a.new_followers >= 0 ? '+' : ''}${fmt(a.new_followers)} in ${days} days (before: ${fmt(a.prev_new_followers)})`)}
            {tile('Posts', fmt(a.posts))}
            {tile('Views', fmt(a.views))}
            {tile('Engagement', fmt(a.engagement), a.engagement_rate_pct == null ? undefined : `${a.engagement_rate_pct}% of views`)}
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3">
            <p className="text-sm font-semibold text-gray-900 dark:text-white mb-1">New followers per day</p>
            <Sparkline values={a.series.map((s) => s.new_followers)} />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">Top posts</p>
            {a.top_posts.length === 0 ? <p className="text-sm text-gray-500">No posts in this period.</p> : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {a.top_posts.map((p) => (
                  <li key={p.id} className="py-2"><p className="text-sm text-gray-900 dark:text-white break-words">{p.snippet}</p>
                    <p className="text-xs text-gray-500">{fmt(p.views)} views · {fmt(p.likes)} likes · {fmt(p.reposts)} reposts · {fmt(p.replies)} replies</p></li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Manage({ org }: { org: Org }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: org.name, description: org.description ?? '', website: org.website ?? '', avatar_url: org.avatar_url ?? '', cover_url: org.cover_url ?? '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [note, setNote] = useState('');
  const [tier, setTier] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => orgsService.update(org.handle, f),
    onSuccess: () => { setMsg('Saved.'); setErr(''); qc.invalidateQueries({ queryKey: ['org', org.handle] }); qc.invalidateQueries({ queryKey: ['my-orgs'] }); },
    onError: (e) => { setErr(apiMessage(e, 'Could not save.')); setMsg(''); },
  });
  const verify = useMutation({
    mutationFn: () => orgsService.requestVerification(org.handle, note, tier || undefined),
    onSuccess: () => { setMsg('Verification request sent. We will review it.'); setErr(''); qc.invalidateQueries({ queryKey: ['org', org.handle] }); },
    onError: (e) => { setErr(apiMessage(e, 'Could not send the request.')); setMsg(''); },
  });
  const label = 'block text-sm text-gray-700 dark:text-gray-300';
  return (
    <div className="p-4 space-y-3">
      <label className={label}>Name<input className={`${field} mt-1`} value={f.name} onChange={set('name')} maxLength={100} /></label>
      <label className={label}>About<textarea className={`${field} mt-1`} rows={3} maxLength={600} value={f.description} onChange={set('description')} /></label>
      <label className={label}>Website<input className={`${field} mt-1`} value={f.website} onChange={set('website')} placeholder="https://" inputMode="url" /></label>
      <label className={label}>Logo image URL<input className={`${field} mt-1`} value={f.avatar_url} onChange={set('avatar_url')} placeholder="https://" inputMode="url" /></label>
      <label className={label}>Cover image URL<input className={`${field} mt-1`} value={f.cover_url} onChange={set('cover_url')} placeholder="https://" inputMode="url" /></label>
      <button onClick={() => save.mutate()} disabled={save.isPending || !f.name.trim()} className="bg-brand text-white rounded-full px-5 py-2 font-semibold disabled:opacity-40">{save.isPending ? 'Saving…' : 'Save'}</button>
      {org.my_role === 'owner' && !org.verified && (
        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-3 mt-4 space-y-2">
          <p className="font-semibold text-gray-900 dark:text-white flex items-center gap-1"><BadgeCheck size={16} className="text-brand" /> Get verified</p>
          {org.verification_status === 'pending' ? <p className="text-sm text-gray-600 dark:text-gray-400">Your request is waiting for review.</p> : (
            <>
              {org.verification_status === 'rejected' && (
                <p className="text-sm text-red-600 dark:text-red-400">Your last request was declined{org.verification_note ? `: ${org.verification_note}` : '.'} You can send a new one.</p>
              )}
              <p className="text-xs text-gray-500">Tell us how to confirm this organization: official website, a work email on your domain, registration number.</p>
              <label className="text-xs text-gray-500 block mb-1" htmlFor="vtier">What kind of verification are you asking for?</label>
              <select id="vtier" className={field + ' mb-2'} value={tier} onChange={(e) => setTier(e.target.value)}>
                <option value="">Match my organization type</option>
                {TIERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <textarea className={field} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Verification details" />
              <button onClick={() => verify.mutate()} disabled={!note.trim() || verify.isPending} className="border border-gray-300 dark:border-gray-700 rounded-full px-4 py-1.5 text-sm font-semibold text-gray-900 dark:text-white disabled:opacity-40">Request verification</button>
            </>
          )}
        </div>
      )}
      {msg && <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">{msg}</p>}
      {err && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{err}</p>}
    </div>
  );
}

export default function OrgPage() {
  const { handle = '' } = useParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'posts' | 'about' | 'team' | 'analytics' | 'manage'>('posts');
  const { data: org, isLoading, isError } = useQuery({ queryKey: ['org', handle], queryFn: () => orgsService.get(handle), retry: false });
  const follow = useMutation({
    mutationFn: () => orgsService.follow(handle),
    onSuccess: (r) => qc.setQueryData<Org>(['org', handle], (o) => (o ? { ...o, is_following: r.following, follower_count: r.follower_count } : o)),
  });

  if (isLoading) return <p className="text-center text-gray-500 py-16">Loading…</p>;
  if (isError || !org) return <div className="text-center py-16"><p className="font-semibold text-gray-900 dark:text-white">Organization not found</p><Link to="/orgs" className="text-brand text-sm">Browse organizations</Link></div>;

  const mgr = org.my_role === 'owner' || org.my_role === 'admin';
  const tabs = [{ id: 'posts', label: 'Posts' }, { id: 'about', label: 'About' }, { id: 'team', label: 'Team' },
    ...(mgr ? [{ id: 'analytics', label: 'Analytics' }, { id: 'manage', label: 'Manage' }] : [])] as { id: typeof tab; label: string }[];
  const type = ORG_TYPES.find((t) => t.value === org.org_type)?.label ?? org.org_type;

  return (
    <div>
      <div className="h-32 sm:h-40 bg-gradient-to-br from-brand/30 to-brand/5 overflow-hidden">
        {org.cover_url && <img src={org.cover_url} alt="" className="w-full h-full object-cover" />}
      </div>
      <div className="px-4 pb-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-end justify-between -mt-8">
          <div className="rounded-xl border-4 border-white dark:border-black bg-white dark:bg-black"><OrgAvatar name={org.name} url={org.avatar_url} size={72} /></div>
          {mgr ? <button onClick={() => setTab('manage')} className="border border-gray-300 dark:border-gray-700 rounded-full px-4 py-1.5 text-sm font-semibold text-gray-900 dark:text-white">Edit page</button> : (
            <button onClick={() => follow.mutate()} disabled={follow.isPending}
              className={`rounded-full px-5 py-1.5 text-sm font-semibold ${org.is_following ? 'border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white' : 'bg-gray-900 text-white dark:bg-white dark:text-black'}`}>
              {org.is_following ? 'Following' : 'Follow'}
            </button>
          )}
        </div>
        <h1 className="mt-2 text-xl font-bold text-gray-900 dark:text-white flex items-center gap-1.5">{org.name}{org.verified && <TierBadge tier={org.verification_tier} size={20} label />}</h1>
        <p className="text-sm text-gray-500">@{org.handle} · {type}</p>
        {org.description && <p className="mt-2 text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">{org.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600 dark:text-gray-400">
          {org.website && <a href={org.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-brand hover:underline"><Globe size={14} />{org.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>}
          <span><b className="text-gray-900 dark:text-white">{fmt(org.follower_count)}</b> follower{org.follower_count === 1 ? '' : 's'}</span>
          <span><b className="text-gray-900 dark:text-white">{fmt(org.member_count)}</b> on the team</span>
        </div>
      </div>
      <nav className="flex border-b border-gray-100 dark:border-gray-800 overflow-x-auto" role="tablist" aria-label="Organization sections">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex-1 whitespace-nowrap px-3 py-3 text-sm font-medium border-b-2 ${tab === t.id ? 'border-brand text-brand' : 'border-transparent text-gray-600 dark:text-gray-400'}`}>{t.label}</button>
        ))}
      </nav>
      {tab === 'posts' && <Posts handle={org.handle} canPost={mgr} />}
      {tab === 'about' && (
        <div className="p-4 space-y-2 text-sm text-gray-800 dark:text-gray-200">
          <p>{org.description || 'This organization has not added a description yet.'}</p>
          <p className="text-gray-500">Created {new Date(org.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} by <Link className="text-brand" to={`/${org.owner_handle}`}>@{org.owner_handle}</Link>.</p>
          {!org.verified && <p className="text-gray-500">This organization has not been verified by Deemona.</p>}
        </div>
      )}
      {tab === 'team' && <Team org={org} />}
      {tab === 'analytics' && mgr && <Analytics handle={org.handle} />}
      {tab === 'manage' && mgr && <Manage org={org} />}
    </div>
  );
}
