import StoriesBar from '@/components/stories/StoriesBar';
import { useState }    from 'react';
import PostComposer    from '@/components/post/PostComposer';
import Feed            from '@/components/feed/Feed';

export default function Home() {
  const [tab, setTab] = useState<'for-you' | 'top' | 'following'>(() => {
    try { const t = localStorage.getItem('deemona-home-tab'); return t === 'top' || t === 'following' ? t : 'for-you'; } catch { return 'for-you'; }
  });
  const pick = (t: 'for-you' | 'top' | 'following') => { setTab(t); try { localStorage.setItem('deemona-home-tab', t); } catch { /* storage blocked */ } };

  return (
    <div>
      <div className="sticky top-0 bg-white/80 dark:bg-black/80 backdrop-blur-sm border-b border-gray-100 dark:border-gray-800 z-10">
        <div className="flex">
          {(['for-you', 'top', 'following'] as const).map(t => (
            <button key={t} onClick={() => pick(t)} aria-pressed={tab === t}
              className={`flex-1 py-4 text-sm font-medium transition-colors border-b-2 ${
                tab === t
                  ? 'border-brand text-gray-900 dark:text-white'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              }`}>
              {t === 'for-you' ? 'For you' : t === 'top' ? 'Top' : 'Following'}
            </button>
          ))}
        </div>
      </div>
      <PostComposer placeholder="What's happening?" />
      <StoriesBar />
      {tab === 'top' && <p className="px-4 pt-2 text-xs text-gray-500">Ranked for you by people you follow, your interests, languages and communities, then freshness. Not just likes.</p>}
      <Feed type={tab === 'for-you' ? 'foryou' : tab === 'top' ? 'top' : 'home'} />
    </div>
  );
}
