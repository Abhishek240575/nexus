import { TIERS } from '@/components/org/TierBadge';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Check, X, Loader2, ExternalLink } from 'lucide-react';
import { api } from '@/services/api.client';
import OrgAvatar from '@/components/org/OrgAvatar';

type Tab = 'pending' | 'reviewed' | 'audit';
const when = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Platform admin: approve or reject organization verification, with notes and an audit trail. */
export default function AdminVerification() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tiers, setTiers] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [unv, setUnv] = useState({ handle: '', note: '' });

  const list = useQuery({
    queryKey: ['admin-orgverif', tab],
    queryFn: async () => (await api.get('/api/admin/org-verification', { params: { status: tab } })).data.data as any[],
    enabled: tab !== 'audit', retry: false,
  });
  const audit = useQuery({
    queryKey: ['admin-audit'], queryFn: async () => (await api.get('/api/admin/audit', { params: { action: 'org_verification' } })).data.data as any[],
    enabled: tab === 'audit', retry: false,
  });
  const review = useMutation({
    mutationFn: ({ id, action, tier }: { id: string; action: 'approve' | 'reject'; tier?: string }) => api.post(`/api/admin/org-verification/${id}`, { action, note: notes[id] || '', tier }),
    onSuccess: () => { setErr(''); qc.invalidateQueries({ queryKey: ['admin-orgverif'] }); qc.invalidateQueries({ queryKey: ['admin-audit'] }); },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Could not save the decision.'),
  });
  const unverify = useMutation({
    mutationFn: () => api.post(`/api/admin/orgs/${unv.handle.replace(/^@/, '').trim()}/unverify`, { note: unv.note }),
    onSuccess: () => { setErr(''); setUnv({ handle: '', note: '' }); qc.invalidateQueries({ queryKey: ['admin-audit'] }); },
    onError: (e: any) => setErr(e?.response?.data?.error || 'Could not remove verification.'),
  });
  const forbidden = (list.error as any)?.response?.status === 403 || (audit.error as any)?.response?.status === 403;
  const rows = list.data ?? [];
  const field = 'w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-black text-gray-900 dark:text-white outline-none focus:border-brand';

  return (
    <div>
      <div className="sticky top-0 z-10 bg-white/90 dark:bg-black/90 backdrop-blur border-b border-gray-100 dark:border-gray-800 px-4 pt-3">
        <div className="flex items-center gap-2 mb-2"><BadgeCheck size={18} className="text-brand" /><h1 className="text-lg font-bold">Organization verification</h1></div>
        <div className="flex gap-2 pb-2" role="tablist">
          {(['pending', 'reviewed', 'audit'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium ${tab === t ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
              {t === 'pending' ? 'Waiting' : t === 'reviewed' ? 'Decided' : 'Audit trail'}
            </button>
          ))}
        </div>
      </div>
      <div className="p-4 space-y-3">
        {forbidden && <p className="text-sm text-gray-500">Only platform admins can review verification. Ask the server owner to add your handle to PLATFORM_ADMIN_HANDLES.</p>}
        {err && <p role="alert" className="text-sm text-red-500">{err}</p>}
        {(list.isLoading || audit.isLoading) && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-brand" /></div>}

        {tab !== 'audit' && !forbidden && !list.isLoading && rows.length === 0 && (
          <p className="text-center text-gray-400 py-10">{tab === 'pending' ? 'No requests waiting' : 'No decisions yet'}</p>
        )}
        {tab !== 'audit' && rows.map((r) => (
          <div key={r.id} className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
            <div className="flex items-start gap-3">
              <OrgAvatar name={r.name} url={r.avatar_url} size={44} />
              <div className="flex-1 min-w-0">
                <Link to={`/org/${r.handle}`} className="font-semibold text-gray-900 dark:text-white hover:underline">{r.name}</Link>
                <p className="text-xs text-gray-500">@{r.handle} · {r.org_type} · {r.follower_count} followers · {r.post_count} posts · created {when(r.org_created_at)}</p>
                {r.website && <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-brand inline-flex items-center gap-1">{r.website} <ExternalLink size={11} /></a>}
                <p className="text-xs text-gray-500 mt-1">Requested by @{r.requested_by_handle} (email domain: {r.requester_email_domain || 'unknown'}) · {when(r.created_at)}</p>
              </div>
            </div>
            {r.description && <p className="text-sm text-gray-700 dark:text-gray-300 mt-2">{r.description}</p>}
            <div className="mt-2 rounded-xl bg-gray-50 dark:bg-gray-900 p-3 text-sm"><span className="text-xs text-gray-500 block mb-1">How to confirm them</span>{r.note}</div>
            {tab === 'pending' ? (
              <>
                <textarea className={field + ' mt-2'} rows={2} placeholder="Note (required to reject; shown to the organization)" aria-label={`Note for ${r.name}`}
                  value={notes[r.id] || ''} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
                <label className="text-xs text-gray-500 block mt-2" htmlFor={`tier-${r.id}`}>Verification type (they asked for: {TIERS.find((t) => t.value === r.requested_tier)?.short ?? 'not specified'})</label>
                <select id={`tier-${r.id}`} className={field} value={tiers[r.id] ?? r.requested_tier ?? 'business'} onChange={(e) => setTiers((t) => ({ ...t, [r.id]: e.target.value }))}>
                  {TIERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <div className="flex gap-2 mt-2">
                  <button onClick={() => review.mutate({ id: r.id, action: 'approve', tier: tiers[r.id] ?? r.requested_tier ?? 'business' })} disabled={review.isPending}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-green-600 hover:bg-green-700 text-white py-2 rounded-full text-sm font-medium disabled:opacity-50"><Check size={14} /> Approve</button>
                  <button onClick={() => review.mutate({ id: r.id, action: 'reject' })} disabled={review.isPending || !(notes[r.id] || '').trim()}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-red-500 hover:bg-red-600 text-white py-2 rounded-full text-sm font-medium disabled:opacity-50"><X size={14} /> Reject</button>
                </div>
              </>
            ) : (
              <p className={`text-sm mt-2 ${r.status === 'approved' ? 'text-green-600' : 'text-red-500'}`}>
                {r.status === 'approved' ? 'Approved' : 'Rejected'} by @{r.reviewed_by_handle || 'unknown'}{r.reviewed_at ? ` · ${when(r.reviewed_at)}` : ''}{r.review_note ? ` · “${r.review_note}”` : ''}
              </p>
            )}
          </div>
        ))}

        {tab === 'audit' && !forbidden && (
          <>
            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4 space-y-2">
              <p className="font-semibold text-sm">Remove a verified badge</p>
              <input className={field} placeholder="@organization handle" value={unv.handle} onChange={(e) => setUnv((u) => ({ ...u, handle: e.target.value }))} />
              <input className={field} placeholder="Reason (recorded and shown to the owner)" value={unv.note} onChange={(e) => setUnv((u) => ({ ...u, note: e.target.value }))} />
              <button onClick={() => unverify.mutate()} disabled={!unv.handle.trim() || !unv.note.trim() || unverify.isPending}
                className="border border-red-300 text-red-600 rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40">Remove verification</button>
            </div>
            {(audit.data ?? []).map((a) => (
              <div key={a.id} className="text-sm border-b border-gray-100 dark:border-gray-800 py-2">
                <span className="font-medium">{a.action.replace(/_/g, ' ')}</span> · @{a.details?.handle} by @{a.actor_handle || 'unknown'} · <span className="text-gray-500">{when(a.created_at)}</span>
                {a.details?.note && <p className="text-xs text-gray-500">“{a.details.note}”</p>}
              </div>
            ))}
            {audit.data && audit.data.length === 0 && <p className="text-center text-gray-400 py-6">No entries yet</p>}
          </>
        )}
      </div>
    </div>
  );
}
