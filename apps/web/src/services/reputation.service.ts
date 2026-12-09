import { api } from './api.client';

export type Level = 'Starting' | 'Growing' | 'Established' | 'Top';
export interface MyReputation {
  scores: { label: string; score: number; level: Level; what: string }[];
  tips: { score: string; tip: string }[];
  facts: Record<string, number | boolean>;
  updated_at: string; effects: string[]; fairness: string;
}
export interface PublicReputation { trust: Level; creator: Level; helpful: Level; community: Level; debate: Level }
const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const reputationService = {
  me: () => d<MyReputation>(api.get('/api/reputation/me')),
  of: (handle: string) => d<PublicReputation>(api.get(`/api/reputation/${handle}`)),
};
