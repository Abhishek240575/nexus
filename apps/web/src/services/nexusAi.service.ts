import { api } from './api.client';

export interface AiConversation { id: string; title: string; updated_at: string }
export interface AiSource { ref: number; type: 'post' | 'community' | 'debate' | 'topic' | 'user' | 'web'; title: string; url: string }
export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  feedback_type?: 'up' | 'down' | null;
  sources?: AiSource[] | null;
  webNote?: string;
}
export interface AiUsage { tier: string; usedToday: number; dailyLimit: number; web?: { enabled: boolean; remaining: number; limit: number } }

export const listConversations = async (): Promise<AiConversation[]> =>
  (await api.get('/api/nexus-ai/conversations')).data.data;

export const getConversation = async (id: string): Promise<{ id: string; title: string; messages: AiMessage[] }> =>
  (await api.get(`/api/nexus-ai/conversations/${id}`)).data.data;

export const renameConversation = async (id: string, title: string) =>
  (await api.patch(`/api/nexus-ai/conversations/${id}`, { title })).data.data;

export const deleteConversation = async (id: string) =>
  (await api.delete(`/api/nexus-ai/conversations/${id}`)).data.data;

export const getUsage = async (): Promise<AiUsage> => (await api.get('/api/nexus-ai/usage')).data.data;

export const sendFeedback = async (messageId: string, type: 'up' | 'down') =>
  (await api.post('/api/nexus-ai/feedback', { messageId, type })).data.data;

export interface StreamHandlers {
  onMeta: (conversationId: string) => void;
  onStatus?: (text: string) => void;
  onToken: (t: string) => void;
  onDone: (d: { messageId: string; conversationId: string; stopped: boolean; sources?: AiSource[]; text?: string; webNote?: string }) => void;
  onError: (message: string) => void;
}

/**
 * Streams through the shared axios client (so login/refresh handling is reused).
 * Parses Server-Sent Events from the growing response text.
 */
export const streamChat = async (
  message: string,
  conversationId: string | null,
  h: StreamHandlers,
  signal: AbortSignal,
  web = false,
): Promise<void> => {
  let seen = 0;
  let finished = false;
  const parse = (text: string) => {
    const chunk = text.slice(seen);
    const end = chunk.lastIndexOf('\n\n');
    if (end < 0) return;
    seen += end + 2;
    for (const block of chunk.slice(0, end).split('\n\n')) {
      const ev = /^event: (.+)$/m.exec(block)?.[1];
      const raw = /^data: (.+)$/m.exec(block)?.[1];
      if (!ev || !raw) continue;
      let d: any;
      try { d = JSON.parse(raw); } catch { continue; }
      if (ev === 'meta') h.onMeta(d.conversationId);
      else if (ev === 'status') h.onStatus?.(d.text);
      else if (ev === 'token') h.onToken(d.t);
      else if (ev === 'done') { finished = true; h.onDone(d); }
      else if (ev === 'error') { finished = true; h.onError(d.error || 'Something went wrong.'); }
    }
  };
  try {
    const res = await api.post(
      '/api/nexus-ai/chat/stream',
      { message, conversationId, web },
      {
        responseType: 'text',
        signal,
        timeout: 0,
        transformResponse: (r: unknown) => r,
        onDownloadProgress: (e: any) => {
          const xhr = e?.event?.target ?? e?.target;
          if (xhr && typeof xhr.responseText === 'string') parse(xhr.responseText);
        },
      },
    );
    if (typeof res.data === 'string') parse(res.data + '\n\n'); // final flush (also covers buffered proxies)
  } catch (err: any) {
    if (signal.aborted) return;
    const m = err?.response?.data;
    let msg = 'Something went wrong.';
    if (typeof m === 'string') { try { msg = JSON.parse(m).error || msg; } catch { /* keep default */ } }
    else if (m?.error) msg = m.error;
    h.onError(msg);
    return;
  }
  if (!finished && !signal.aborted) h.onError('The connection ended early. Please try again.');
};
