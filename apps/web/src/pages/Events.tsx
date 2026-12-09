import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, MapPin, Video, Users, Plus, Loader2, ArrowLeft } from 'lucide-react';
import { format } from 'date-fns';
import { eventsService, type NexusEvent } from '@/services/events.service';
import { useAuthStore } from '@/stores/auth.store';

const errMsg = (e: any) => e?.response?.data?.error || 'Something went wrong. Please try again.';
const when = (e: NexusEvent) => `${format(new Date(e.starts_at), 'EEE d MMM, h:mm a')} to ${format(new Date(e.ends_at), new Date(e.starts_at).toDateString() === new Date(e.ends_at).toDateString() ? 'h:mm a' : 'd MMM, h:mm a')}`;

function Card({ e }: { e: NexusEvent }) {
  return (
    <Link to={`/events/${e.id}`} className="block rounded-xl border border-gray-200 dark:border-gray-800 p-4 hover:bg-gray-50 dark:hover:bg-gray-900/50">
      <p className="text-xs font-medium text-sky-600">{when(e)}</p>
      <p className="mt-0.5 font-semibold text-gray-900 dark:text-white">{e.title}</p>
      <p className="mt-1 text-xs text-gray-500 flex flex-wrap gap-x-3 gap-y-1">
        <span>Hosted by @{e.host_handle}</span>
        {e.community_name && <span>in {e.community_name}</span>}
        <span className="inline-flex items-center gap-1"><Users size={12} /> {e.going_count}{e.capacity ? `/${e.capacity}` : ''} going</span>
        {e.my_rsvp && <span className="text-emerald-600">{e.my_rsvp === 'waitlist' ? 'On waitlist' : e.my_rsvp === 'going' ? 'You are going' : 'You are interested'}</span>}
      </p>
    </Link>
  );
}

function Detail({ id }: { id: string }) {
  const { user } = useAuthStore(); const qc = useQueryClient(); const nav = useNavigate(); const [msg, setMsg] = useState('');
  const { data: e, isLoading, isError } = useQuery({ queryKey: ['event', id], queryFn: () => eventsService.get(id) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event', id] }); qc.invalidateQueries({ queryKey: ['events'] }); };
  const rsvp = useMutation({ mutationFn: (s: 'going' | 'interested' | 'none') => eventsService.rsvp(id, s), onSuccess: (r) => { setMsg(r.waitlisted ? 'The event is full. You are on the waitlist and will be told if a spot opens.' : ''); refresh(); }, onError: (x) => setMsg(errMsg(x)) });
  const cancel = useMutation({ mutationFn: () => eventsService.cancel(id), onSuccess: () => { refresh(); nav('/events'); }, onError: (x) => setMsg(errMsg(x)) });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="animate-spin text-sky-500" /></div>;
  if (isError || !e) return <p className="p-4 text-sm text-gray-500">This event was not found, or you do not have access to it.</p>;
  const past = new Date(e.ends_at) < new Date(); const closed = past || e.status === 'cancelled';
  const btn = (s: 'going' | 'interested', label: string) => (
    <button disabled={rsvp.isPending || closed} onClick={() => rsvp.mutate(e.my_rsvp === s ? 'none' : s)}
      className={`px-4 py-2 rounded-full text-sm font-medium border disabled:opacity-50 ${e.my_rsvp === s || (s === 'going' && e.my_rsvp === 'waitlist') ? 'bg-sky-500 text-white border-sky-500' : 'border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200'}`}>
      {s === 'going' && e.my_rsvp === 'waitlist' ? 'On waitlist' : label}
    </button>);
  return (
    <div className="p-4 space-y-4">
      <Link to="/events" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:underline"><ArrowLeft size={14} /> All events</Link>
      {e.status === 'cancelled' && <p className="rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm p-3">This event was cancelled by the host.</p>}
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">{e.title}</h1>
        <p className="text-sm text-gray-500">Hosted by <Link className="underline" to={`/${e.host_handle}`}>@{e.host_handle}</Link>{e.community_name && <> in <Link className="underline" to={`/communities/${e.community_handle}`}>{e.community_name}</Link></>}</p>
      </div>
      <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
        <li className="flex items-center gap-2"><Calendar size={16} /> {when(e)}</li>
        {e.location_text && <li className="flex items-center gap-2"><MapPin size={16} /> {e.location_text}</li>}
        {e.online_url && <li className="flex items-center gap-2"><Video size={16} /> <a className="text-sky-600 underline break-all" href={e.online_url} target="_blank" rel="noopener noreferrer nofollow">Join online</a></li>}
        <li className="flex items-center gap-2"><Users size={16} /> {e.going_count}{e.capacity ? ` of ${e.capacity}` : ''} going · {e.interested_count} interested{e.waitlist_count ? ` · ${e.waitlist_count} on waitlist` : ''}</li>
      </ul>
      {e.description && <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">{e.description}</p>}
      {user && !e.is_host && !closed && <div className="flex gap-2">{btn('going', 'Going')}{btn('interested', 'Interested')}</div>}
      {!user && !closed && <p className="text-sm text-gray-500">Sign in to RSVP.</p>}
      {msg && <p role="status" className="text-sm text-gray-600 dark:text-gray-400">{msg}</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        {e.status === 'scheduled' && <a className="text-sky-600 underline" href={eventsService.icsUrl(e.id)}>Add to calendar</a>}
        {e.is_host && !closed && <button className="text-red-600 underline" disabled={cancel.isPending} onClick={() => { if (window.confirm('Cancel this event? Everyone who responded will be told.')) cancel.mutate(); }}>Cancel event</button>}
      </div>
    </div>
  );
}

function Create({ onDone }: { onDone: (id: string) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ title: '', description: '', starts: '', ends: '', place: '', online: '', capacity: '', community: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: ev.target.value });
  const create = useMutation({
    mutationFn: () => eventsService.create({ title: f.title, description: f.description, starts_at: new Date(f.starts).toISOString(), ends_at: new Date(f.ends).toISOString(), location_text: f.place, online_url: f.online,
      capacity: f.capacity ? Number(f.capacity) : null, community: f.community.trim() || undefined }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['events'] }); onDone(r.id); }, onError: (x) => setErr(errMsg(x)),
  });
  const inp = 'w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent p-2 text-sm';
  const ready = f.title.trim().length >= 3 && f.starts && f.ends && (f.place.trim() || f.online.trim());
  return (
    <form className="p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); setErr(''); create.mutate(); }}>
      <h2 className="font-semibold text-gray-900 dark:text-white">Create an event</h2>
      <label className="block text-sm">Title<input className={inp} value={f.title} onChange={set('title')} maxLength={120} required /></label>
      <label className="block text-sm">Description<textarea className={inp} rows={3} value={f.description} onChange={set('description')} maxLength={2000} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">Starts<input type="datetime-local" className={inp} value={f.starts} onChange={set('starts')} required /></label>
        <label className="block text-sm">Ends<input type="datetime-local" className={inp} value={f.ends} onChange={set('ends')} required /></label>
      </div>
      <label className="block text-sm">Place<input className={inp} value={f.place} onChange={set('place')} maxLength={200} placeholder="Venue and city" /></label>
      <label className="block text-sm">Online link (https)<input className={inp} value={f.online} onChange={set('online')} maxLength={500} placeholder="https://" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">Capacity (optional)<input type="number" min={1} className={inp} value={f.capacity} onChange={set('capacity')} /></label>
        <label className="block text-sm">Community handle (optional)<input className={inp} value={f.community} onChange={set('community')} placeholder="owners and moderators only" /></label>
      </div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <button type="submit" disabled={!ready || create.isPending} className="px-4 py-2 rounded-full bg-sky-500 text-white text-sm disabled:opacity-50">Create event</button>
    </form>
  );
}

export default function Events() {
  const { id } = useParams<{ id: string }>(); const nav = useNavigate(); const { user } = useAuthStore();
  const [tab, setTab] = useState<'upcoming' | 'going' | 'mine' | 'new'>('upcoming');
  const { data, isLoading } = useQuery({ queryKey: ['events', tab], queryFn: () => eventsService.list(tab as 'upcoming'), enabled: !id && tab !== 'new' });
  if (id) return <Detail id={id} />;
  const tabs: ['upcoming' | 'going' | 'mine', string][] = [['upcoming', 'Upcoming'], ['going', 'Going'], ['mine', 'Hosting']];
  return (
    <div>
      <div className="sticky top-0 bg-white/80 dark:bg-black/80 backdrop-blur-sm border-b border-gray-100 dark:border-gray-800 z-10 px-4 py-3 flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Events</h1>
        {user && <button onClick={() => setTab('new')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-sky-500 text-white text-sm"><Plus size={14} /> Create</button>}
      </div>
      {tab === 'new' ? <Create onDone={(i) => nav(`/events/${i}`)} /> : (<>
        <div className="flex gap-1 px-4 pt-3" role="tablist">
          {tabs.filter(([k]) => user || k === 'upcoming').map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-full text-sm ${tab === k ? 'bg-sky-500 text-white' : 'text-gray-600 dark:text-gray-300'}`}>{l}</button>))}
        </div>
        <div className="p-4 space-y-3">
          {isLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-sky-500" /></div>}
          {data && data.length === 0 && <p className="text-sm text-gray-500 text-center py-10">{tab === 'upcoming' ? 'No upcoming events yet. Be the first to create one.' : tab === 'going' ? 'You have not joined any events yet.' : 'You are not hosting any events.'}</p>}
          {data?.map((e) => <Card key={e.id} e={e} />)}
        </div>
      </>)}
    </div>
  );
}
