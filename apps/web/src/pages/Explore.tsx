import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Loader2, Hash, Users, Building2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import Feed from '@/components/feed/Feed';
import VerifiedBadge from '@/components/common/VerifiedBadge';
import OrgAvatar from '@/components/org/OrgAvatar';
import { discoverService, SearchType, DiscoverPerson, DiscoverOrg, DiscoverCommunity } from '@/services/discover.service';

const TABS: { id: SearchType; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'users', label: 'People' }, { id: 'posts', label: 'Posts' },
  { id: 'communities', label: 'Communities' }, { id: 'orgs', label: 'Organizations' }, { id: 'tags', label: 'Tags' },
];

const Section = ({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) => (
  <section className="px-4 py-3">
    <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">{icon}{title}</h2>
    {children}
  </section>
);

const Person = ({ u }: { u: DiscoverPerson }) => (
  <Link to={`/${u.handle}`} className="flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 py-1.5 rounded-xl transition-colors">
    <img src={u.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.handle)}&background=1d9bf0&color=fff&size=40`} className="w-10 h-10 rounded-full object-cover" alt="" />
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-1">
        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{u.display_name || u.handle}</p>
        {u.verified && <VerifiedBadge size={14} />}
      </div>
      <p className="text-xs text-gray-500 truncate">@{u.handle}{u.bio ? ` · ${u.bio}` : ''}</p>
    </div>
    <span className="text-xs text-gray-400 shrink-0">{u.followers_count} followers</span>
  </Link>
);

const Org = ({ o }: { o: DiscoverOrg }) => (
  <Link to={`/org/${o.handle}`} className="flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 py-1.5 rounded-xl transition-colors">
    <OrgAvatar name={o.name} url={o.avatar_url} size={40} />
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-1"><p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{o.name}</p>{o.verified && <VerifiedBadge size={14} />}</div>
      <p className="text-xs text-gray-500 truncate">@{o.handle} · {o.org_type}</p>
    </div>
    <span className="text-xs text-gray-400 shrink-0">{o.follower_count} followers</span>
  </Link>
);

const Community = ({ c }: { c: DiscoverCommunity }) => (
  <Link to={`/communities/${c.slug}`} className="block hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 py-1.5 rounded-xl transition-colors">
    <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{c.name} <span className="text-xs font-normal text-gray-400">· {c.members_count} {c.members_count === 1 ? 'member' : 'members'}</span></p>
    {c.description && <p className="text-xs text-gray-500 line-clamp-1">{c.description}</p>}
  </Link>
);

const Tag = ({ tag, n }: { tag: string; n: number }) => (
  <Link to={`/hashtag/${tag}`} className="flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 py-1.5 rounded-xl transition-colors">
    <span className="text-sm font-semibold text-gray-900 dark:text-white">#{tag}</span>
    <span className="text-xs text-gray-400">{n} {n === 1 ? 'post' : 'posts'}</span>
  </Link>
);

export default function Explore() {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [tab, setTab] = useState<SearchType>('all');
  const [sort, setSort] = useState<'latest' | 'popular'>('popular');
  const isSearch = dq.length >= 2;

  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  const search = useQuery({ queryKey: ['discover-search', dq, tab], queryFn: () => discoverService.search(dq, tab), enabled: isSearch, staleTime: 30_000 });
  const overview = useQuery({ queryKey: ['discover-overview'], queryFn: discoverService.overview, enabled: !isSearch, staleTime: 60_000 });
  const r = search.data; const o = overview.data;
  const empty = r && !(r.users?.length || r.posts?.length || r.communities?.length || r.orgs?.length || r.tags?.length);

  return (
    <div>
      <div className="sticky top-0 bg-white/90 dark:bg-black/90 backdrop-blur-sm z-10 px-4 pt-3 border-b border-gray-100 dark:border-gray-800">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, posts, communities, #tags" aria-label="Search"
            className="w-full bg-gray-100 dark:bg-gray-900 rounded-full pl-9 pr-9 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand/30 text-gray-900 dark:text-white placeholder-gray-400" />
          {q && <button onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">&times;</button>}
        </div>
        <div role="tablist" className="flex gap-1 overflow-x-auto py-2 -mx-1 px-1">
          {isSearch
            ? TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`px-3 py-1 rounded-full text-sm whitespace-nowrap ${tab === t.id ? 'bg-brand text-white' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-900'}`}>{t.label}</button>))
            : (['popular', 'latest'] as const).map((s) => (
                <button key={s} role="tab" aria-selected={sort === s} onClick={() => setSort(s)}
                  className={`px-3 py-1 rounded-full text-sm whitespace-nowrap ${sort === s ? 'bg-brand text-white' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-900'}`}>{s === 'popular' ? 'Popular now' : 'Latest'}</button>))}
        </div>
      </div>

      {isSearch && search.isFetching && !r && <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-brand" /></div>}
      {isSearch && search.isError && <p className="text-center py-12 text-gray-400">Search failed. Try again.</p>}
      {isSearch && r && (
        <div className="divide-y divide-gray-50 dark:divide-gray-900">
          {!!r.tags?.length && <Section title="Tags" icon={<Hash size={12} />}>{r.tags.map((t) => <Tag key={t.tag} tag={t.tag} n={t.posts} />)}</Section>}
          {!!r.users?.length && <Section title="People" icon={<Users size={12} />}>{r.users.map((u) => <Person key={u.id} u={u} />)}</Section>}
          {!!r.orgs?.length && <Section title="Organizations" icon={<Building2 size={12} />}>{r.orgs.map((x) => <Org key={x.id} o={x} />)}</Section>}
          {!!r.communities?.length && <Section title="Communities">{r.communities.map((c) => <Community key={c.id} c={c} />)}</Section>}
          {!!r.posts?.length && (
            <Section title="Posts">
              {r.posts.map((p) => (
                <Link key={p.id} to={`/${p.author_handle}/post/${p.id}`} className="block py-2 border-b border-gray-50 dark:border-gray-900 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 rounded-xl">
                  <p className="text-xs text-gray-500 mb-1">@{p.author_handle}</p>
                  <p className="text-sm text-gray-900 dark:text-white line-clamp-2">{p.content}</p>
                </Link>))}
            </Section>)}
          {empty && <div className="text-center py-12 text-gray-400">No results for &ldquo;{dq}&rdquo;</div>}
        </div>
      )}

      {!isSearch && (
        <>
          {o && (
            <div className="divide-y divide-gray-50 dark:divide-gray-900 border-b border-gray-100 dark:border-gray-800">
              {o.tags.length > 0 && (
                <Section title="Trending now" icon={<Hash size={12} />}>
                  <div className="flex flex-wrap gap-2">
                    {o.tags.map((t) => <Link key={t.tag} to={`/hashtag/${t.tag}`} className="px-3 py-1 rounded-full bg-gray-100 dark:bg-gray-900 text-sm text-gray-800 dark:text-gray-200 hover:bg-brand/10">#{t.tag}</Link>)}
                  </div>
                </Section>)}
              {o.people.length > 0 && <Section title="People to follow" icon={<Users size={12} />}>{o.people.map((u) => <Person key={u.id} u={u} />)}</Section>}
              {o.communities.length > 0 && <Section title="Communities to join">{o.communities.map((c) => <Community key={c.id} c={c} />)}</Section>}
              {o.orgs.length > 0 && <Section title="Organizations" icon={<Building2 size={12} />}>{o.orgs.map((x) => <Org key={x.id} o={x} />)}</Section>}
            </div>)}
          <Feed type="explore" sort={sort === 'popular' ? 'popular' : undefined} />
        </>
      )}
    </div>
  );
}
