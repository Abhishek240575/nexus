import { api } from './api.client';

export const postsService = {
  // Feed
  getHomeFeed:    (cursor?: string) =>
    api.get('/api/posts/feed', { params: { cursor, limit: 20 } }),
  getTopFeed: (cursor?: string) =>
    api.get('/api/posts/feed/top', { params: { cursor, limit: 20 } }),
  getForYouFeed: (cursor?: string) =>
    api.get('/api/posts/feed/foryou', { params: { cursor, limit: 20 } }),
  getExploreFeed: (cursor?: string, sort?: 'popular') =>
    api.get('/api/posts/feed/explore', { params: { cursor, limit: 20, sort } }),

  // CRUD
  createPost: (data: {
    content?: string; media_urls?: string[];
    reply_to_id?: string; quote_of_id?: string;
    community_id?: string; scheduled_at?: string; language?: string; is_exclusive?: boolean; org_handle?: string;
  }) => api.post('/api/posts', data),

  createThread: (data: { posts: { content: string | null; media_urls?: string[] }[]; language?: string; community_id?: string; org_handle?: string }) =>
    api.post('/api/posts/thread', data),

  getPost:    (id: string) => api.get(`/api/posts/${id}`),
  updatePost: (id: string, content: string) => api.patch(`/api/posts/${id}`, { content }),
  reschedulePost: (id: string, scheduled_at: string | null) => api.patch(`/api/posts/${id}/schedule`, { scheduled_at }),
  hidePost:   (id: string) => api.post(`/api/posts/${id}/hide`),
  unhidePost: (id: string) => api.post(`/api/posts/${id}/unhide`),
  deletePost: (id: string) => api.delete(`/api/posts/${id}`),
  getReplies: (id: string, cursor?: string) =>
    api.get(`/api/posts/${id}/replies`, { params: { cursor } }),

  // Interactions
  likePost:     (id: string) => api.post(`/api/posts/${id}/like`),
  repostPost:   (id: string) => api.post(`/api/posts/${id}/repost`),
  bookmarkPost: (id: string) => api.post(`/api/posts/${id}/bookmark`),
  getBookmarks: (cursor?: string) =>
    api.get('/api/posts/bookmarks/me', { params: { cursor } }),

  // Hashtags
  getTrending:       () => api.get('/api/posts/hashtags/trending'),
  getPostsByHashtag: (tag: string, cursor?: string) =>
    api.get(`/api/posts/hashtags/${tag}/posts`, { params: { cursor } }),
};

export const usersService = {
  getProfile:  (handle: string) => api.get(`/api/users/${handle}`),
  getUserPosts:(handle: string, tab?: string, cursor?: string) =>
    api.get(`/api/users/${handle}/posts`, { params: { tab, cursor } }),
  followUser:  (id: string)     => api.post(`/api/users/${id}/follow`),
  getFollowers:(id: string)     => api.get(`/api/users/${id}/followers`),
  getFollowing:(id: string)     => api.get(`/api/users/${id}/following`),
  updateProfile:(data: any)     => api.patch('/api/users/me/profile', data),
  search:      (q: string, type?: string) =>
    api.get('/api/users/search', { params: { q, type } }),
};
