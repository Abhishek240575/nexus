import { api } from './api.client';

export interface Reward { id: string; title: string; description: string; cost: number; stock: number | null; active: boolean }
export interface Overview {
  community: { name: string }; rules: { POST: number; POST_DAILY_MAX: number; LIKE: number; LIKE_DAILY_MAX: number; EVENT: number; NOTE: number };
  rewards: Reward[]; is_mod: boolean; is_owner: boolean; is_member: boolean;
  me: { earned: number; spent: number; balance: number; breakdown: { posts: number; likes: number; events: number; notes: number } } | null;
  my_redemptions: { id: string; title: string; points_spent: number; status: 'pending' | 'fulfilled' | 'refunded'; created_at: string }[];
}
export interface Row { rank: number; handle: string; display_name: string | null; avatar_url: string | null; points: number }
export interface Redemption { id: string; title: string; handle: string; points_spent: number; status: 'pending' | 'fulfilled' | 'refunded'; created_at: string }
const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const economyService = {
  overview: (h: string) => d<Overview>(api.get(`/api/economy/${h}`)),
  leaderboard: (h: string, period: 'all' | '30d') => d<Row[]>(api.get(`/api/economy/${h}/leaderboard`, { params: { period } })),
  createReward: (h: string, r: { title: string; description?: string; cost: number; stock?: number | null }) => d<{ id: string }>(api.post(`/api/economy/${h}/rewards`, r)),
  retire: (h: string, id: string) => d<unknown>(api.delete(`/api/economy/${h}/rewards/${id}`)),
  redeem: (h: string, id: string) => d<{ balance: number }>(api.post(`/api/economy/${h}/rewards/${id}/redeem`)),
  redemptions: (h: string) => d<Redemption[]>(api.get(`/api/economy/${h}/redemptions`)),
  resolve: (h: string, id: string, action: 'fulfill' | 'refund') => d<unknown>(api.post(`/api/economy/${h}/redemptions/${id}/resolve`, { action })),
};
