import { api } from './api.client';

export interface DiscoverPerson { id: string; handle: string; display_name: string | null; avatar_url: string | null; verified: boolean; bio: string | null; followers_count: number }
export interface DiscoverCommunity { id: string; slug: string; name: string; description: string | null; members_count: number }
export interface DiscoverOrg { id: string; handle: string; name: string; description: string | null; avatar_url: string | null; org_type: string; verified: boolean; follower_count: number }
export interface DiscoverTag { tag: string; posts: number; authors?: number }
export interface DiscoverOverview { tags: DiscoverTag[]; people: DiscoverPerson[]; communities: DiscoverCommunity[]; orgs: DiscoverOrg[] }
export interface DiscoverPost { id: string; content: string; author_handle: string; author_name: string | null; author_verified: boolean; created_at: string }
export interface DiscoverSearch { users?: DiscoverPerson[]; posts?: DiscoverPost[]; communities?: DiscoverCommunity[]; orgs?: DiscoverOrg[]; tags?: DiscoverTag[] }
export type SearchType = 'all' | 'users' | 'posts' | 'communities' | 'orgs' | 'tags';

export const discoverService = {
  overview: async (): Promise<DiscoverOverview> => (await api.get('/api/discover/overview')).data.data,
  search: async (q: string, type: SearchType): Promise<DiscoverSearch> =>
    (await api.get('/api/discover/search', { params: { q, type } })).data.data,
};
