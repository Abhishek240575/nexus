import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck } from 'lucide-react';
import { orgsService, ORG_TYPES, apiMessage } from '@/services/orgs.service';
import { useDebounce } from '@/hooks/useDebounce';
import OrgAvatar from '@/components/org/OrgAvatar';

const field = 'w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-transparent px-3 py-2 text-gray-900 dark:text-white outline-none focus:border-brand';

function CreateOrg({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ handle: '', name: '', org_type: 'brand', description: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: k === 'handle' ? e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') : e.target.value }));

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const o = await orgsService.create({ ...f, description: f.description || undefined, website: f.website || undefined });
      onDone(); navigate(`/org/${o.handle}`);
    } catch (e) { setErr(apiMessage(e, 'Could not create the organization.')); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4 space-y-3 mb-4">
      <h2 className="font-bold text-gray-900 dark:text-white">Create an organization page</h2>
      <label className="block text-sm text-gray-700 dark:text-gray-300">Name
        <input className={`${field} mt-1`} value={f.name} onChange={set('name')} maxLength={100} placeholder="Acme Foods" /></label>
      <label className="block text-sm text-gray-700 dark:text-gray-300">Handle
        <div className="flex items-center mt-1"><span className="text-gray-500 mr-1">@</span>
          <input className={field} value={f.handle} onChange={set('handle')} maxLength={30} placeholder="acmefoods" /></div>
        <span className="text-xs text-gray-500">3 to 30 letters, numbers or underscores.</span></label>
      <label className="block text-sm text-gray-700 dark:text-gray-300">Type
        <select className={`${field} mt-1`} value={f.org_type} onChange={set('org_type')}>
          {ORG_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
      <label className="block text-sm text-gray-700 dark:text-gray-300">About (optional)
        <textarea className={`${field} mt-1`} rows={3} maxLength={600} value={f.description} onChange={set('description')} /></label>
      <label className="block text-sm text-gray-700 dark:text-gray-300">Website (optional)
        <input className={`${field} mt-1`} value={f.website} onChange={set('website')} placeholder="https://" inputMode="url" /></label>
      {err && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{err}</p>}
      <div className="flex gap-2">
        <button onClick={onDone} className="flex-1 border border-gray-300 dark:border-gray-700 rounded-full py-2 font-semibold text-gray-900 dark:text-white">Cancel</button>
        <button onClick={submit} disabled={busy || f.handle.length < 3 || !f.name.trim()} className="flex-1 bg-brand text-white rounded-full py-2 font-semibold disabled:opacity-40">{busy ? 'Creating…' : 'Create'}</button>
      </div>
      <p className="text-xs text-gray-500">You can add a logo, cover and team after creating it. Verification is reviewed by the Deemona team.</p>
    </div>
  );
}

export default function Orgs() {
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const dq = useDebounce(q, 300);
  const mine = useQuery({ queryKey: ['my-orgs'], queryFn: orgsService.mine, retry: false });
  const list = useQuery({ queryKey: ['orgs', dq], queryFn: () => orgsService.search(dq) });

  return (
    <div>
      <div className="sticky top-0 z-10 bg-white/90 dark:bg-black/90 backdrop-blur border-b border-gray-100 dark:border-gray-800 px-4 py-3 flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Organizations</h1>
        <button onClick={() => setCreating(true)} className="bg-brand text-white text-sm font-semibold rounded-full px-4 py-1.5">+ New</button>
      </div>
      <div className="p-4">
        {creating && <CreateOrg onDone={() => { setCreating(false); mine.refetch(); list.refetch(); }} />}

        {(mine.data?.length ?? 0) > 0 && (
          <section className="mb-5" aria-label="Your organizations">
            <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Yours</h2>
            <div className="flex flex-wrap gap-2">
              {mine.data!.map((o) => (
                <Link key={o.id} to={`/org/${o.handle}`} className="flex items-center gap-2 rounded-full border border-gray-200 dark:border-gray-800 pl-1.5 pr-3 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-900">
                  <OrgAvatar name={o.name} url={o.avatar_url} size={24} /><span className="text-sm font-medium text-gray-900 dark:text-white">{o.name}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search organizations…" aria-label="Search organizations" className={`${field} rounded-full mb-4`} />

        {list.isLoading && <p className="text-center text-gray-500 py-8">Loading…</p>}
        {list.data && list.data.length === 0 && (
          <p className="text-center text-gray-600 dark:text-gray-400 py-8">{dq ? 'No organizations match that.' : 'No organizations yet. Create the first one for your brand, newsroom or NGO.'}</p>
        )}
        <ul className="space-y-3">
          {list.data?.map((o) => (
            <li key={o.id}>
              <Link to={`/org/${o.handle}`} className="flex items-start gap-3 p-4 rounded-2xl border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900">
                <OrgAvatar name={o.name} url={o.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-900 dark:text-white flex items-center gap-1 truncate">{o.name}{o.verified && <BadgeCheck size={16} className="text-brand shrink-0" aria-label="Verified" />}</p>
                  <p className="text-xs text-gray-500">@{o.handle} · {o.follower_count.toLocaleString('en-IN')} follower{o.follower_count === 1 ? '' : 's'}</p>
                  {o.description && <p className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2 mt-1">{o.description}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
