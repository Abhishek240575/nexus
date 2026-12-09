import { api } from './api.client';

export interface PollOption { id: string; label: string; votes?: number; percentage?: number }
export interface Poll { id: string; post_id: string; ends_at: string; expired: boolean; total_votes: number; user_vote: string | null; results_visible: boolean; options: PollOption[] }
export interface Seg { segment: string; votes: number; percent: number | null }
export interface PollAnalytics {
  total_votes: number; views: number; participation_pct: number | null; expired: boolean; ends_at: string;
  options: { id: string; label: string; votes: number; percent: number | null }[];
  by_language: Seg[]; by_relationship: Seg[]; by_account_age: Seg[]; by_location: Seg[]; votes_over_time: { hour: string; votes: number }[]; note: string;
}
export interface PollHistory {
  polls: { post_id: string; question: string; created_at: string; ends_at: string; ended: boolean; votes: number; views: number; participation_pct: number | null; leading_option: string | null }[];
  summary: { polls: number; total_votes: number; avg_votes_per_poll: number; best: { post_id: string; question: string; votes: number } | null };
}
const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const pollsService = {
  create: (data: { content: string; options: string[]; hours: number; language?: string; org_handle?: string }) => api.post('/api/polls', data),
  get: (postId: string) => d<Poll>(api.get(`/api/polls/post/${postId}`)),
  vote: (postId: string, optionId: string) => d<Poll>(api.post(`/api/polls/post/${postId}/vote`, { option_id: optionId })),
  analytics: (postId: string) => d<PollAnalytics>(api.get(`/api/polls/post/${postId}/analytics`)),
  mine: () => d<PollHistory>(api.get('/api/polls/mine')),
};
