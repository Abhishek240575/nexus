import { AIProvider, ProviderError, TextPiece, ToolUse, TurnRequest, TurnResult } from './types';

/**
 * Talks to the Messages API directly (Node 18 fetch). Used instead of the SDK because the
 * SDK version deployed on the server predates stable tool use, and this needs no new install.
 */
export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';

  constructor(
    private apiKey: string,
    private baseUrl: string = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
    private timeoutMs = 60_000,
  ) {}

  async streamTurn(req: TurnRequest, onToken: (t: string) => void, signal?: AbortSignal): Promise<TurnResult> {
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (signal) {
      if (signal.aborted) ac.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => ac.abort(), this.timeoutMs);

    try {
      const body: Record<string, unknown> = {
        model: req.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: req.messages,
        stream: true,
      };
      const tools: unknown[] = [...(req.tools ?? [])];
      if (req.webSearch) {
        tools.push({
          type: 'web_search_20250305', name: 'web_search', max_uses: req.webSearch.maxUses,
          ...(req.webSearch.blockedDomains?.length ? { blocked_domains: req.webSearch.blockedDomains } : {}),
          user_location: { type: 'approximate', country: 'IN', timezone: 'Asia/Kolkata' },
        });
      }
      if (tools.length) body.tools = tools;

      const res = await fetch(`${this.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const t = await res.text().catch(() => '');
        throw new ProviderError(res.status, t.slice(0, 300));
      }

      type Block = { type: string; text?: string; id?: string; name?: string; json?: string; input?: Record<string, unknown>;
                     citations?: any[]; raw?: any };
      const blocks: Block[] = [];
      let inputTokens = 0;
      let outputTokens = 0;
      let stopReason: string | null = null;
      let webSearches = 0;
      let webError: string | undefined;

      const handle = (event: string, raw: string) => {
        let d: any;
        try { d = JSON.parse(raw); } catch { return; }
        const type = d.type || event;
        if (type === 'message_start') {
          inputTokens = d.message?.usage?.input_tokens ?? inputTokens;
          outputTokens = d.message?.usage?.output_tokens ?? outputTokens;
          webSearches = Math.max(webSearches, d.message?.usage?.server_tool_use?.web_search_requests ?? 0);
        } else if (type === 'content_block_start') {
          const cb = d.content_block || {};
          if (cb.type === 'tool_use') blocks[d.index] = { type: 'tool_use', id: cb.id, name: cb.name, json: '' };
          else if (cb.type === 'server_tool_use') blocks[d.index] = { type: 'server_tool_use', id: cb.id, name: cb.name, json: '' };
          else if (cb.type === 'web_search_tool_result') {
            blocks[d.index] = { type: 'web_search_tool_result', raw: cb };
            const code = cb.content && !Array.isArray(cb.content) ? cb.content.error_code : undefined;
            if (code) webError = String(code);
          } else blocks[d.index] = { type: 'text', text: '', citations: [] };
        } else if (type === 'content_block_delta') {
          const b = blocks[d.index];
          if (!b) return;
          if (d.delta?.type === 'text_delta' && b.type === 'text') {
            const t = String(d.delta.text ?? '');
            b.text = (b.text ?? '') + t;
            if (t) onToken(t);
          } else if (d.delta?.type === 'input_json_delta' && (b.type === 'tool_use' || b.type === 'server_tool_use')) {
            b.json = (b.json ?? '') + String(d.delta.partial_json ?? '');
          } else if (d.delta?.type === 'citations_delta' && b.type === 'text' && d.delta.citation) {
            (b.citations ??= []).push(d.delta.citation);
          }
        } else if (type === 'content_block_stop') {
          const b = blocks[d.index];
          if (b && (b.type === 'tool_use' || b.type === 'server_tool_use')) {
            try { b.input = b.json ? JSON.parse(b.json) : {}; } catch { b.input = {}; }
          }
        } else if (type === 'message_delta') {
          stopReason = d.delta?.stop_reason ?? stopReason;
          outputTokens = d.usage?.output_tokens ?? outputTokens;
          webSearches = Math.max(webSearches, d.usage?.server_tool_use?.web_search_requests ?? 0);
        } else if (type === 'error') {
          throw new ProviderError(500, String(d.error?.message ?? 'stream error').slice(0, 300));
        }
      };

      const decoder = new TextDecoder();
      let buf = '';
      for await (const chunk of res.body as any) {
        buf += decoder.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (.+)$/m.exec(block)?.[1] ?? '';
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (data) handle(ev, data);
        }
      }

      const content: unknown[] = [];
      const toolUses: ToolUse[] = [];
      const pieces: TextPiece[] = [];
      let text = '';
      for (const b of blocks) {
        if (!b) continue;
        if (b.type === 'text') {
          if (b.text && b.text.trim()) {
            // Sent back exactly as received (citations carry encrypted_index that the API needs on the next request).
            content.push({ type: 'text', text: b.text, ...(b.citations && b.citations.length ? { citations: b.citations } : {}) });
            text += b.text;
            const seen = new Set<string>();
            const cites = (b.citations ?? []).filter((c) => c?.type === 'web_search_result_location' && typeof c.url === 'string' && !seen.has(c.url) && seen.add(c.url))
              .map((c) => ({ url: String(c.url), title: String(c.title ?? c.url) }));
            pieces.push({ text: b.text, citations: cites });
          }
        } else if (b.type === 'server_tool_use' && b.id && b.name) {
          content.push({ type: 'server_tool_use', id: b.id, name: b.name, input: b.input ?? {} });
        } else if (b.type === 'web_search_tool_result' && b.raw) {
          content.push(b.raw);
        } else if (b.type === 'tool_use' && b.id && b.name) {
          const input = b.input ?? {};
          content.push({ type: 'tool_use', id: b.id, name: b.name, input });
          toolUses.push({ id: b.id, name: b.name, input });
        }
      }
      return { text, content, toolUses, inputTokens, outputTokens, stopReason, pieces, webSearches, webError };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}
