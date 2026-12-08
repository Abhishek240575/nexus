import { useState, useEffect } from 'react';
import { Search, Loader2, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '@/services/api.client';
import Feed from '@/components/feed/Feed';
import VerifiedBadge from '@/components/common/VerifiedBadge';

export default function Explore() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const isSearch = q.trim().length >= 2;

  useEffect(() => {
    if (!isSearch) { setResults(null); return; }
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await api.get('/api/users/search', { params: { q: q.trim(), type: 'all', limit: 20 } });
        setResults(res.data?.data ?? null);
      } catch { setResults(null); }
      finally { setIsLoading(false); }
    }, 500);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div>
      {/* Search bar */}
      <div className="sticky top-0 bg-white/90 dark:bg-black/90 backdrop-blur-sm z-10 px-4 py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search Deemona"
            className="w-full bg-gray-100 dark:bg-gray-900 rounded-full pl-9 pr-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand/30 text-gray-900 dark:text-white placeholder-gray-400"
          />
          {q && (
            <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              &times;
            </button>
          )}
        </div>
      </div>

      {/* Loading */}
      {isSearch && isLoading && (
        <div className="flex justify-center py-12">
          <Loader2 size={24} className="animate-spin text-brand" />
        </div>
      )}

      {/* Results */}
      {isSearch && !isLoading && results && (
        <div className="divide-y divide-gray-50 dark:divide-gray-900">
          {/* Users */}
          {results.users?.length > 0 && (
            <div className="px-4 py-3">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <User size={12} /> People
              </p>
              <div className="space-y-3">
                {results.users.map((u: any) => (
                  <Link key={u.id} to={`/${u.handle}`} className="flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 py-1.5 rounded-xl transition-colors">
                    <img
                      src={u.avatar_url || `https://ui-avatars.com/api/?name=${u.handle}&background=1d9bf0&color=fff&size=40`}
                      className="w-10 h-10 rounded-full object-cover"
                      alt={u.handle}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{u.display_name || u.handle}</p>
                        {u.verified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-xs text-gray-500">@{u.handle}</p>
                      {u.bio && <p className="text-xs text-gray-500 truncate mt-0.5">{u.bio}</p>}
                    </div>
                    <span className="text-xs text-gray-400">{u.followers_count} followers</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Posts */}
          {results.posts?.length > 0 && (
            <div className="px-4 py-3">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Posts</p>
              {results.posts.map((post: any) => (
                <Link key={post.id} to={`/${post.author_handle}/post/${post.id}`}
                  className="block py-2 border-b border-gray-50 dark:border-gray-900 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-900/30 -mx-2 px-2 rounded-xl transition-colors">
                  <p className="text-xs text-gray-500 mb-1">@{post.author_handle}</p>
                  <p className="text-sm text-gray-900 dark:text-white line-clamp-2">{post.content}</p>
                </Link>
              ))}
            </div>
          )}

          {/* No results */}
          {!results.users?.length && !results.posts?.length && (
            <div className="text-center py-12 text-gray-400">
              No results for &ldquo;{q}&rdquo;
            </div>
          )}
        </div>
      )}

      {/* Default feed */}
      {!isSearch && <Feed type="explore" />}
    </div>
  );
}
