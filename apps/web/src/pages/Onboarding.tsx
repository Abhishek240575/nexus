import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Check, Users, UserPlus, MessageCircle, Heart } from 'lucide-react';
import { api } from '@/services/api.client';
import { postsService } from '@/services/posts.service';

const STEPS = ['About you', 'Communities', 'People', 'Say hello'] as const;
const GOAL = 3; // follows + communities joined that make a feed worth coming back to

const INTEREST_TAGS = [
  'Technology', 'Startups', 'Business', 'Finance', 'Science', 'Education',
  'Health', 'Politics', 'Sports', 'Entertainment', 'Cinema', 'Music',
  'Culture', 'Travel', 'Food', 'Fashion', 'Environment', 'Law & Justice',
  'Agriculture', 'Defence',
];

const LANGUAGES = [
  { code: 'en', label: 'English' }, { code: 'hi', label: 'Hindi' }, { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' }, { code: 'bn', label: 'Bengali' }, { code: 'mr', label: 'Marathi' },
  { code: 'gu', label: 'Gujarati' }, { code: 'kn', label: 'Kannada' }, { code: 'ml', label: 'Malayalam' },
  { code: 'pa', label: 'Punjabi' }, { code: 'ur', label: 'Urdu' }, { code: 'ar', label: 'Arabic' },
  { code: 'zh', label: 'Mandarin' }, { code: 'ru', label: 'Russian' }, { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' }, { code: 'de', label: 'German' },
];

const chip = (on: boolean) =>
  `px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
    on ? 'bg-brand text-white border-brand'
       : 'border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:border-brand'}`;

const primaryBtn = 'flex-1 bg-brand text-white font-bold py-3 rounded-full disabled:opacity-40 hover:opacity-90 transition-opacity';
const ghostBtn = 'flex-1 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200 font-semibold py-3 rounded-full hover:bg-gray-50 dark:hover:bg-gray-900';

const unwrapList = (res: any): any[] => {
  const d = res?.data?.data;
  return Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
};

function GoalMeter({ count }: { count: number }) {
  const done = Math.min(GOAL, count);
  return (
    <div className="rounded-2xl bg-brand/10 border border-brand/30 px-4 py-3 mb-5" role="status">
      <div className="flex items-center justify-between text-sm font-semibold text-gray-900 dark:text-white">
        <span>{done >= GOAL ? 'Your feed is ready' : 'Start your feed'}</span>
        <span>{done} of {GOAL}</span>
      </div>
      <div className="flex gap-1.5 mt-2" aria-hidden="true">
        {Array.from({ length: GOAL }).map((_, i) => (
          <span key={i} className={`h-2 flex-1 rounded-full ${i < done ? 'bg-brand' : 'bg-gray-200 dark:bg-gray-800'}`} />
        ))}
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400 mt-2">
        {done >= GOAL ? 'Nice. You can always follow more later.' : `Join communities or follow people. ${GOAL - done} more makes your feed worth opening.`}
      </p>
    </div>
  );
}

export default function Onboarding() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<string[]>(['en']);
  const [showAllLangs, setShowAllLangs] = useState(false);
  const [interests, setInterests] = useState<string[]>([]);
  const [joined, setJoined] = useState<string[]>([]);       // community slugs
  const [followed, setFollowed] = useState<string[]>([]);   // user ids
  const [liked, setLiked] = useState<string[]>([]);         // post ids
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [intro, setIntro] = useState('');
  const [posted, setPosted] = useState<'no' | 'yes' | 'review'>('no');
  const [saving, setSaving] = useState(false);

  const interestsParam = interests.join(',');

  const { data: commData, isLoading: commLoading } = useQuery({
    queryKey: ['onb-communities'],
    queryFn: () => api.get('/api/communities', { params: { limit: 30 } }),
    enabled: step === 1,
  });
  const { data: sugData, isLoading: sugLoading } = useQuery({
    queryKey: ['onb-suggestions', interestsParam],
    queryFn: () => api.get('/api/users/suggestions', { params: { limit: 12, interests: interestsParam } }),
    enabled: step === 2,
  });
  const { data: feedData, isLoading: feedLoading } = useQuery({
    queryKey: ['onb-feed'],
    queryFn: () => postsService.getExploreFeed(),
    enabled: step === 3,
  });

  const communities = useMemo(() => {
    const list = unwrapList(commData).filter((c: any) => !c.is_private);
    const score = (c: any) => {
      const text = `${c.name || ''} ${c.description || ''}`.toLowerCase();
      return interests.filter((i) => text.includes(i.toLowerCase().split(' ')[0])).length;
    };
    return [...list].sort((a, b) => score(b) - score(a) || (b.members_count ?? b.member_count ?? 0) - (a.members_count ?? a.member_count ?? 0));
  }, [commData, interests]);
  const people = unwrapList({ data: { data: sugData?.data?.data } });
  const feedPosts = unwrapList(feedData).filter((p: any) => p.content && !p.reply_to_id).slice(0, 3);

  const slugOf = (c: any) => c.slug ?? c.handle;
  const alreadyMember = (c: any) => c.is_member === true || joined.includes(slugOf(c));
  const memberOf = communities.filter((c: any) => c.is_member === true && !joined.includes(slugOf(c))).length;
  const count = joined.length + followed.length + memberOf;

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setNote('');
    try { await fn(); } catch { setNote('That did not work. Please try again.'); }
    finally { setBusy(null); }
  };

  const joinCommunity = (c: any) => act('c' + slugOf(c), async () => {
    await api.post(`/api/communities/${slugOf(c)}/join`);
    setJoined((j) => [...j, slugOf(c)]);
  });
  const followPerson = (p: any) => act('u' + p.id, async () => {
    await api.post(`/api/users/${p.id}/follow`);
    setFollowed((f) => [...f, p.id]);
  });
  const likePost = (p: any) => act('p' + p.id, async () => {
    if (!p.is_liked) await postsService.likePost(p.id);
    setLiked((l) => [...l, p.id]);
  });

  const defaultIntro = () => {
    const mine = interests.slice(0, 3).join(', ').replace(/, ([^,]*)$/, ' and $1');
    return `Hi Nexus! I'm new here. I'm interested in ${mine || 'a bit of everything'}. Who should I follow? #introduction`.slice(0, 280);
  };

  const sendIntro = () => act('post', async () => {
    const res: any = await postsService.createPost({ content: intro.trim() });
    setPosted(res?.data?.data?.moderation_status === 'under_review' ? 'review' : 'yes');
  });

  const finish = async () => {
    setSaving(true);
    try { await api.post('/api/users/me/onboarding', { languages: langs, interests }); } catch { /* retried from Settings later */ }
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['follow-suggestions'] });
    navigate('/');
  };

  const next = () => { setNote(''); setStep((s) => s + 1); if (step === 2 && !intro) setIntro(defaultIntro()); };
  const back = () => { setNote(''); setStep((s) => s - 1); };

  const shownLangs = showAllLangs ? LANGUAGES : LANGUAGES.slice(0, 6);

  return (
    <div className="min-h-screen bg-white dark:bg-black flex flex-col">
      <div className="max-w-lg mx-auto w-full px-5 pt-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-2xl font-black text-brand">Deemona</span>
          <span className="text-sm text-gray-600 dark:text-gray-400">Step {step + 1} of {STEPS.length}</span>
        </div>
        <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} aria-label="Onboarding progress">
          {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-brand' : 'bg-gray-200 dark:bg-gray-800'}`} />)}
        </div>
      </div>

      <main className="flex-1 max-w-lg mx-auto w-full px-5 py-6 pb-28">
        {note && <p className="text-sm text-red-600 dark:text-red-400 mb-3" role="alert">{note}</p>}

        {step === 0 && (
          <section>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Make Nexus yours</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1 mb-6">Two quick choices so your first feed is not empty.</p>

            <h2 className="font-semibold text-gray-900 dark:text-white mb-2">Languages you read</h2>
            <div className="flex flex-wrap gap-2 mb-2">
              {shownLangs.map((l) => (
                <button key={l.code} aria-pressed={langs.includes(l.code)} onClick={() => toggle(langs, setLangs, l.code)} className={chip(langs.includes(l.code))}>
                  {langs.includes(l.code) && <Check size={12} className="inline mr-1" />}{l.label}
                </button>
              ))}
            </div>
            {!showAllLangs && <button onClick={() => setShowAllLangs(true)} className="text-sm text-brand mb-6">Show all languages</button>}

            <h2 className="font-semibold text-gray-900 dark:text-white mt-6 mb-1">What are you into?</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Pick at least 3. {interests.length} picked.</p>
            <div className="flex flex-wrap gap-2">
              {INTEREST_TAGS.map((t) => (
                <button key={t} aria-pressed={interests.includes(t)} onClick={() => toggle(interests, setInterests, t)} className={chip(interests.includes(t))}>
                  {interests.includes(t) && <Check size={12} className="inline mr-1" />}{t}
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Join a community</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1 mb-4">Communities are where conversations happen. We put the ones matching your interests first.</p>
            <GoalMeter count={count} />
            {commLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-brand" /></div>}
            <ul className="space-y-3">
              {communities.map((c: any) => {
                const isIn = alreadyMember(c);
                return (
                  <li key={c.id} className="flex items-start gap-3 p-4 rounded-2xl border border-gray-200 dark:border-gray-800">
                    <span className="w-10 h-10 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0"><Users size={18} /></span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900 dark:text-white truncate">{c.name}</p>
                      {c.description && <p className="text-sm text-gray-600 dark:text-gray-400 line-clamp-2">{c.description}</p>}
                      <p className="text-xs text-gray-500 mt-1">{(c.members_count ?? c.member_count ?? 0).toLocaleString('en-IN')} members</p>
                    </div>
                    <button onClick={() => joinCommunity(c)} disabled={isIn || busy === 'c' + slugOf(c)}
                      className={`shrink-0 text-sm font-semibold px-4 py-1.5 rounded-full ${isIn ? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300' : 'bg-gray-900 dark:bg-white text-white dark:text-black hover:opacity-80'}`}>
                      {isIn ? 'Joined' : busy === 'c' + slugOf(c) ? '…' : 'Join'}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!commLoading && communities.length === 0 && (
              <p className="text-center text-gray-600 dark:text-gray-400 py-8">There are no public communities yet. Continue, and follow people next.</p>
            )}
          </section>
        )}

        {step === 2 && (
          <section>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Follow people</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1 mb-4">Active people first{interests.length ? ', and anyone whose bio matches your interests' : ''}.</p>
            <GoalMeter count={count} />
            {sugLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-brand" /></div>}
            {!sugLoading && people.length > 0 && people.length < GOAL && (
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Nexus is still small, so there are only a few people to suggest. Joining communities counts toward your goal too.</p>
            )}
            <ul className="space-y-3">
              {people.map((p: any) => {
                const isF = followed.includes(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-3 p-3 rounded-2xl border border-gray-200 dark:border-gray-800">
                    <img src={p.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.display_name || p.handle)}&background=1d9bf0&color=fff&size=44`}
                      className="w-11 h-11 rounded-full object-cover" alt="" />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900 dark:text-white truncate">{p.display_name || p.handle}</p>
                      <p className="text-xs text-gray-500 truncate">@{p.handle}{p.recent_posts > 0 ? ` · ${p.recent_posts} recent post${p.recent_posts > 1 ? 's' : ''}` : ''}</p>
                      {p.bio && <p className="text-sm text-gray-600 dark:text-gray-400 line-clamp-1">{p.bio}</p>}
                    </div>
                    <button onClick={() => followPerson(p)} disabled={isF || busy === 'u' + p.id}
                      className={`shrink-0 text-sm font-semibold px-4 py-1.5 rounded-full ${isF ? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300' : 'bg-gray-900 dark:bg-white text-white dark:text-black hover:opacity-80'}`}>
                      {isF ? 'Following' : busy === 'u' + p.id ? '…' : <><UserPlus size={13} className="inline mr-1" />Follow</>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!sugLoading && people.length === 0 && <p className="text-center text-gray-600 dark:text-gray-400 py-8">No one to suggest yet. You can follow people from their profiles later.</p>}
          </section>
        )}

        {step === 3 && (
          <section>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Say hello</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1 mb-5">People who take one small action in their first day are far more likely to come back. Pick either.</p>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4 mb-4">
              <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-2"><MessageCircle size={16} /> Introduce yourself</h2>
              {posted === 'no' ? (
                <>
                  <textarea value={intro} onChange={(e) => setIntro(e.target.value.slice(0, 280))} rows={4} aria-label="Your first post"
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-transparent p-3 text-gray-900 dark:text-white outline-none focus:border-brand" />
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-xs text-gray-500">{intro.length}/280</span>
                    <button onClick={sendIntro} disabled={intro.trim().length < 5 || busy === 'post'}
                      className="bg-brand text-white font-semibold px-5 py-2 rounded-full disabled:opacity-40">{busy === 'post' ? 'Posting…' : 'Post'}</button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                  {posted === 'review' ? 'Posted. It is under review and will appear once approved.' : 'Posted. Welcome to Nexus!'}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
              <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-2"><Heart size={16} /> Or like something you enjoy</h2>
              {feedLoading && <div className="flex justify-center py-4"><Loader2 className="animate-spin text-brand" /></div>}
              {!feedLoading && feedPosts.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">No posts to show yet.</p>}
              <ul className="space-y-3">
                {feedPosts.map((p: any) => {
                  const isL = liked.includes(p.id) || p.is_liked;
                  return (
                    <li key={p.id} className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gray-500">@{p.author_handle}</p>
                        <p className="text-sm text-gray-900 dark:text-white line-clamp-3">{p.content}</p>
                      </div>
                      <button onClick={() => likePost(p)} disabled={isL || busy === 'p' + p.id} aria-label="Like this post"
                        className={`shrink-0 text-sm font-semibold px-3 py-1.5 rounded-full border ${isL ? 'border-pink-300 text-pink-600 dark:border-pink-800 dark:text-pink-300' : 'border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200'}`}>
                        <Heart size={13} className={`inline mr-1 ${isL ? 'fill-current' : ''}`} />{isL ? 'Liked' : 'Like'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-white/95 dark:bg-black/95 backdrop-blur border-t border-gray-200 dark:border-gray-800">
        <div className="max-w-lg mx-auto w-full px-5 py-3 flex gap-3">
          {step > 0 && <button onClick={back} className={ghostBtn}>Back</button>}
          {step === 0 && (
            <button onClick={next} disabled={langs.length === 0 || interests.length < 3} className={primaryBtn}>
              {interests.length < 3 ? `Pick ${3 - interests.length} more` : 'Continue'}
            </button>
          )}
          {step === 1 && <button onClick={next} className={primaryBtn}>{joined.length ? 'Continue' : 'Skip for now'}</button>}
          {step === 2 && <button onClick={next} className={primaryBtn}>{followed.length ? 'Continue' : 'Skip for now'}</button>}
          {step === 3 && <button onClick={finish} disabled={saving} className={primaryBtn}>{saving ? 'Setting up…' : posted !== 'no' || liked.length ? 'Start exploring' : 'Skip and start exploring'}</button>}
        </div>
      </footer>
    </div>
  );
}
