import { api } from './api.client';

export interface NexusEvent {
  id: string; title: string; description: string; starts_at: string; ends_at: string; location_text: string | null; online_url: string | null;
  capacity: number | null; status: 'scheduled' | 'cancelled'; host_handle: string; host_name: string | null; host_avatar: string | null;
  community_handle: string | null; community_name: string | null; going_count: number; interested_count: number; waitlist_count: number;
  my_rsvp: 'going' | 'interested' | 'waitlist' | null; is_host: boolean;
}
export interface NewEvent { title: string; description?: string; starts_at: string; ends_at: string; location_text?: string; online_url?: string; capacity?: number | null; community?: string }
const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const eventsService = {
  list: (scope: 'upcoming' | 'going' | 'mine', community?: string) => d<NexusEvent[]>(api.get('/api/events', { params: { scope, community } })),
  get: (id: string) => d<NexusEvent>(api.get(`/api/events/${id}`)),
  create: (e: NewEvent) => d<{ id: string }>(api.post('/api/events', e)),
  rsvp: (id: string, status: 'going' | 'interested' | 'none') => d<{ status: string; waitlisted: boolean }>(api.post(`/api/events/${id}/rsvp`, { status })),
  cancel: (id: string) => d<{ status: string }>(api.delete(`/api/events/${id}`)),
  icsUrl: (id: string) => `${(api.defaults.baseURL ?? '').replace(/\/$/, '')}/api/events/${id}/ics`,
};
