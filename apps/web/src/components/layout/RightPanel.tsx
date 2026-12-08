import { Search } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/services/api.client';
import { postsService, usersService } from '@/services/posts.service';
import { Link } from 'react-router-dom';

export default function RightPanel() {
  const { data: trendingData } = useQuery({
    queryKey: ['trending'],
    queryFn:  () => postsService.getTrending(),
    staleTime: 1000 * 60 * 3,
  });

  const trending = trendingData?.data?.data ?? [];

  const queryClient = useQueryClient();
  const { data: sugData } = useQuery({
    queryKey: ['follow-suggestions'],
    queryFn:  () => api.get('/api/users/suggestions', { params: { limit: 3 } }),
    staleTime: 1000 * 60 * 5,
  });
  const suggestions: any[] = sugData?.data?.data ?? [];
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const follow = async (id: string) => {
    setFollowed((f) => ({ ...f, [id]: true }));
    try { await usersService.followUser(id); queryClient.invalidateQueries({ queryKey: ['follow-suggestions'] }); }
    catch { setFollowed((f) => ({ ...f, [id]: false })); }
  };

  return (
    <div className="px-4 py-3 space-y-4">
      <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-900 rounded-full px-4 py-2">
        <Search size={16} className="text-gray-500" />
        <input
          placeholder="Search Deemona"
          className="bg-transparent flex-1 text-sm outline-none text-gray-900 dark:text-white placeholder-gray-500"
        />
      </div>

      <div className="bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4">
        <h2 className="font-bold text-lg mb-3 text-gray-900 dark:text-white">Trending now</h2>
        {trending.length > 0
          ? trending.map((tag: any) => (
            <Link key={tag.id} to={`/hashtag/${tag.name}`}
              className="block py-2 border-b border-gray-100 dark:border-gray-800 last:border-0 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 -mx-4 px-4 transition-colors">
              <p className="text-xs text-gray-500">Trending</p>
              <p className="font-semibold text-sm text-gray-900 dark:text-white">#{tag.name}</p>
              <p className="text-xs text-gray-400">{tag.recent_posts} posts</p>
            </Link>
          ))
          : <p className="text-sm text-gray-500 py-2">Nothing is trending yet. Posts with hashtags will show up here.</p>
        }
      </div>

      {suggestions.length > 0 && (
        <div className="bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4">
          <h2 className="font-bold text-lg mb-3 text-gray-900 dark:text-white">Who to follow</h2>
          {suggestions.map((u: any) => {
            const name = u.display_name || u.handle;
            return (
              <div key={u.id} className="flex items-center gap-3 py-2">
                <Link to={`/${u.handle}`} className="flex items-center gap-3 flex-1 min-w-0">
                  <img
                    src={u.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=1d9bf0&color=fff&size=36`}
                    className="w-9 h-9 rounded-full object-cover" alt={name}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{name}</p>
                    <p className="text-xs text-gray-500 truncate">@{u.handle}</p>
                  </div>
                </Link>
                <button
                  onClick={() => follow(u.id)} disabled={!!followed[u.id]}
                  className="text-sm font-semibold border border-gray-900 dark:border-white text-gray-900 dark:text-white px-4 py-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-60">
                  {followed[u.id] ? 'Following' : 'Follow'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
