import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareQuote, ThumbsUp, ThumbsDown, ExternalLink } from 'lucide-react';
import { notesService } from '@/services/notes.service';

const errMsg = (e: any) => e?.response?.data?.error || 'Something went wrong. Please try again.';

/** Context readers added to a post. `compose` opens the write/rate area (from the post menu). */
export default function NotesPanel({ postId, compose, isAuthor, signedIn }: { postId: string; compose: boolean; isAuthor: boolean; signedIn: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['notes', postId], queryFn: () => notesService.list(postId), staleTime: 60_000 });
  const [text, setText] = useState(''); const [source, setSource] = useState(''); const [msg, setMsg] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['notes', postId] });
  const add = useMutation({ mutationFn: () => notesService.create(postId, text.trim(), source.trim()), onSuccess: () => { setText(''); setSource(''); setMsg('Thanks. Your note will appear once enough readers rate it helpful.'); refresh(); }, onError: (e) => setMsg(errMsg(e)) });
  const rate = useMutation({ mutationFn: (v: { id: string; helpful: boolean }) => notesService.rate(v.id, v.helpful), onSuccess: () => { setMsg('Rating saved.'); refresh(); }, onError: (e) => setMsg(errMsg(e)) });
  if (!data) return null;
  const nothing = data.shown.length === 0 && !compose;
  if (nothing) return null;

  return (
    <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
      {data.shown.map((n) => (
        <div key={n.id} className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-900/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300"><MessageSquareQuote size={14} /> Readers added context</p>
          <p className="mt-1 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">{n.body}</p>
          {n.source_url && <a href={n.source_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-xs text-sky-700 dark:text-sky-300 underline break-all"><ExternalLink size={12} /> Source</a>}
          <p className="mt-1 text-[11px] text-gray-500">Rated helpful by {n.helpful} of {n.helpful + n.not_helpful} readers who rated it.</p>
        </div>
      ))}
      {compose && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-3">
          {!signedIn && <p className="text-sm text-gray-500">Sign in to add or rate context.</p>}
          {signedIn && isAuthor && <p className="text-sm text-gray-500">Notes on your own post are written and rated by other readers.</p>}
          {signedIn && !isAuthor && data.to_rate.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Is this note helpful?</p>
              {data.to_rate.map((n) => (
                <div key={n.id} className="rounded-lg bg-gray-50 dark:bg-gray-900 p-2.5">
                  <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">{n.body}</p>
                  {n.source_url && <a href={n.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-sky-700 dark:text-sky-300 underline break-all">{n.source_url}</a>}
                  <div className="mt-2 flex gap-2">
                    <button className="btn-ghost text-xs inline-flex items-center gap-1 px-2 py-1 rounded-full border border-gray-200 dark:border-gray-700" disabled={rate.isPending} onClick={() => rate.mutate({ id: n.id, helpful: true })}><ThumbsUp size={13} /> Helpful</button>
                    <button className="btn-ghost text-xs inline-flex items-center gap-1 px-2 py-1 rounded-full border border-gray-200 dark:border-gray-700" disabled={rate.isPending} onClick={() => rate.mutate({ id: n.id, helpful: false })}><ThumbsDown size={13} /> Not helpful</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {signedIn && !isAuthor && data.can_write && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Add context</p>
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} placeholder="What is missing or wrong, and how do you know?" className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent p-2 text-sm" />
              <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Link to a source (optional)" className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent p-2 text-sm" />
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{text.trim().length}/500 · at least 20 characters</span>
                <button className="px-3 py-1.5 rounded-full bg-sky-500 text-white text-sm disabled:opacity-50" disabled={add.isPending || text.trim().length < 20} onClick={() => add.mutate()}>Submit note</button>
              </div>
            </div>
          )}
          {signedIn && !isAuthor && !data.can_write && <p className="text-xs text-gray-500">Adding notes opens once your account is 7 days old with a Trust score of 50 or more. Rating opens at 14 days and Trust 40. <a href="/reputation" className="underline">See your reputation</a>.</p>}
          {msg && <p role="status" className="text-xs text-gray-600 dark:text-gray-400">{msg}</p>}
          <p className="text-[11px] text-gray-500">A note appears only after at least {data.rules.min_ratings} readers rate it and {Math.round(data.rules.show_ratio * 100)}% find it helpful. No one at Nexus decides what is true.</p>
        </div>
      )}
    </div>
  );
}
