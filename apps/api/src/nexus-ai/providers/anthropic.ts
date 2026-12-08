import { AIProvider, ProviderError, ToolUse, TurnRequest, TurnResult } from './types';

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
      if (req.tools && req.tools.length) body.tools = req.tools;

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

      type Block = { type: string; text?: string; id?: string; name?: string; json?: string; input?: Record<string, unknown> };
      const blocks: Block[] = [];
      let inputTokens = 0;
      let outputTokens = 0;
      let stopReason: string | null = null;

      const handle = (event: string, raw: string) => {
        let d: any;
        try { d = JSON.parse(raw); } catch { return; }
        const type = d.type || event;
        if (type === 'message_start') {
          inputTokens = d.message?.usage?.input_tokens ?? inputTokens;
          outputTokens = d.message?.usage?.output_tokens ?? outputTokens;
        } else if (type === 'content_block_start') {
          const cb = d.content_block || {};
          blocks[d.index] = cb.type === 'tool_use'
            ? { type: 'tool_use', id: cb.id, name: cb.name, json: '' }
            : { type: 'text', text: '' };
        } else if (type === 'content_block_delta') {
          const b = blocks[d.index];
          if (!b) return;
          if (d.delta?.type === 'text_delta' && b.type === 'text') {
            const t = String(d.delta.text ?? '');
            b.text = (b.text ?? '') + t;
            if (t) onToken(t);
          } else if (d.delta?.type === 'input_json_delta' && b.type === 'tool_use') {
            b.json = (b.json ?? '') + String(d.delta.partial_json ?? '');
          }
        } else if (type === 'content_block_stop') {
          const b = blocks[d.index];
          if (b && b.type === 'tool_use') {
            try { b.input = b.json ? JSON.parse(b.json) : {}; } catch { b.input = {}; }
          }
        } else if (type === 'message_delta') {
          stopReason = d.delta?.stop_reason ?? stopReason;
          outputTokens = d.usage?.output_tokens ?? outputTokens;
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
      let text = '';
      for (const b of blocks) {
        if (!b) continue;
        if (b.type === 'text') {
          if (b.text && b.text.trim()) { content.push({ type: 'text', text: b.text }); text += b.text; }
        } else if (b.type === 'tool_use' && b.id && b.name) {
          const input = b.input ?? {};
          content.push({ type: 'tool_use', id: b.id, name: b.name, input });
          toolUses.push({ id: b.id, name: b.name, input });
        }
      }
      return { text, content, toolUses, inputTokens, outputTokens, stopReason };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}
