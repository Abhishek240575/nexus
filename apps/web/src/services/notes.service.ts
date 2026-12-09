import { api } from './api.client';

export interface ShownNote { id: string; body: string; source_url: string | null; helpful: number; not_helpful: number }
export interface PendingNote { id: string; body: string; source_url: string | null }
export interface NotesView { shown: ShownNote[]; to_rate: PendingNote[]; can_write: boolean; can_rate: boolean; rules: { min_ratings: number; show_ratio: number } }
const d = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const notesService = {
  list: (postId: string) => d<NotesView>(api.get(`/api/notes/post/${postId}`)),
  create: (postId: string, body: string, source_url?: string) => d<{ id: string; status: string }>(api.post(`/api/notes/post/${postId}`, { body, source_url: source_url || undefined })),
  rate: (id: string, helpful: boolean) => d<{ status: string }>(api.post(`/api/notes/${id}/rate`, { helpful })),
};
