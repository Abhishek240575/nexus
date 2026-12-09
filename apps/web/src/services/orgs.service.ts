import { api } from './api.client';

export interface Org {
  id: string; handle: string; name: string; description: string | null; avatar_url: string | null; cover_url: string | null;
  website: string | null; org_type: string; verified: boolean; verification_tier?: string | null; follower_count: number; created_at: string;
  owner_handle?: string; is_following?: boolean; my_role?: 'owner' | 'admin' | 'member' | null; member_count?: number; verification_status?: string | null; verification_note?: string | null;
}
export interface OrgSummary { id: string; handle: string; name: string; avatar_url: string | null; verified: boolean; verification_tier?: string | null; org_type: string; role: string }
export interface OrgAnalytics {
  days: number; followers: number; new_followers: number; prev_new_followers: number; posts: number; views: number; engagement: number;
  likes: number; reposts: number; replies: number; engagement_rate_pct: number | null;
  series: { day: string; new_followers: number }[];
  top_posts: { id: string; snippet: string; views: number; likes: number; reposts: number; replies: number }[];
}
export interface OrgMember { handle: string; display_name: string | null; avatar_url: string | null; verified: boolean; role: string }

export const ORG_TYPES: { value: string; label: string }[] = [
  { value: 'brand', label: 'Brand / business' }, { value: 'startup', label: 'Startup' }, { value: 'media', label: 'Media' },
  { value: 'ngo', label: 'NGO / non-profit' }, { value: 'education', label: 'School / college / university' }, { value: 'government', label: 'Government' },
];

const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const orgsService = {
  search: (q: string) => d<Org[]>(api.get('/api/organizations/search', { params: { q } })),
  mine: () => d<OrgSummary[]>(api.get('/api/organizations/mine')),
  get: (handle: string) => d<Org>(api.get(`/api/organizations/${handle}`)),
  create: (body: { handle: string; name: string; org_type: string; description?: string; website?: string }) => d<Org>(api.post('/api/organizations', body)),
  update: (handle: string, body: Partial<Pick<Org, 'name' | 'description' | 'website' | 'avatar_url' | 'cover_url'>>) => d<Org>(api.patch(`/api/organizations/${handle}`, body)),
  follow: (handle: string) => d<{ following: boolean; follower_count: number }>(api.post(`/api/organizations/${handle}/follow`)),
  feed: (handle: string, cursor?: string) => d<{ data: any[]; next_cursor: string | null; has_more: boolean }>(api.get(`/api/organizations/${handle}/feed`, { params: { cursor } })),
  members: (handle: string) => d<OrgMember[]>(api.get(`/api/organizations/${handle}/members`)),
  addMember: (handle: string, body: { handle: string; role: 'admin' | 'member' }) => api.post(`/api/organizations/${handle}/members`, body),
  removeMember: (handle: string, userHandle: string) => api.delete(`/api/organizations/${handle}/members/${userHandle}`),
  analytics: (handle: string, days: number) => d<OrgAnalytics>(api.get(`/api/organizations/${handle}/analytics`, { params: { days } })),
  requestVerification: (handle: string, note: string, tier?: string) => api.post(`/api/organizations/${handle}/verification-request`, { note, tier }),
};

export const apiMessage = (e: any, fallback: string): string => e?.response?.data?.message || fallback;
