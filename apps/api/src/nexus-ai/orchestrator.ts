import { logAiUsage } from '../ai/usage';
import { db } from './deps';
import { aiConfig, systemPrompt } from './config';
import { AiError } from './errors';
import { AIProvider, ProviderError, TurnResult, WebCitation } from './providers/types';
import { AnthropicProvider } from './providers/anthropic';
import { reserve, release, chargeSpend, webRemaining, chargeWeb } from './quota.service';
import { executeTool, TOOL_SPECS, toolStatus } from './tools';
import { ToolSource } from './tools/types';

let provider: AIProvider | null = null;
const getProvider = (): AIProvider => {
  if (!provider) provider = new AnthropicProvider(aiConfig().apiKey);
  return provider;
};

export interface ChatOptions {
  userId: string;
  message: string;
  conversationId?: string;
  /** The user switched on "search the web" for this message. */
  web?: boolean;
  onStart?: (conversationId: string) => void;
  onStatus?: (text: string) => void;
  onToken?: (t: string) => void;
  signal?: AbortSignal;
}

export interface ChatResult {
  conversationId: string;
  messageId: string;
  text: string;
  /** Present only when invalid citations were removed, so the client can replace the streamed text. */
  cleanedText?: string;
  sources: ToolSource[];
  stopped: boolean;
  inputTokens: number;
  outputTokens: number;
  /** Explains when web search was requested but not used. */
  webNote?: string;
  webSearches?: number;
}

const makeTitle = (m: string) => {
  const t = m.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? t.slice(0, 57) + '...' : t;
};

type Msg = { role: 'user' | 'assistant'; content: unknown };

/** Keep the most recent messages that fit the budget (no unlimited history). */
const buildHistory = async (conversationId: string): Promise<Msg[]> => {
  const cfg = aiConfig();
  const r = await db.query(
    `SELECT role, content FROM nexus_ai_messages
      WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [conversationId, cfg.historyMessages],
  );
  const rows: Msg[] = r.rows.reverse();
  let total = 0;
  const kept: Msg[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    total += String(rows[i].content).length;
    if (total > cfg.historyCharBudget) break;
    kept.unshift(rows[i]);
  }
  while (kept.length && kept[0].role !== 'user') kept.shift(); // must start with a user turn
  return kept;
};

/**
 * Citations are validated against what the tools really returned: unknown [n] markers are removed.
 * Sources shown to the user come from the database rows, never from the model's text.
 */
export const validateCitations = (text: string, sources: ToolSource[]) => {
  const valid = new Set(sources.map((s) => s.ref));
  let removed = false;
  const cleaned = text.replace(/\s?\[(\d{1,3})\]/g, (m, n) => {
    if (valid.has(Number(n))) return m;
    removed = true;
    return '';
  });
  const cited = new Set<number>();
  for (const m of cleaned.matchAll(/\[(\d{1,3})\]/g)) cited.add(Number(m[1]));
  const shown = sources.filter((s) => cited.has(s.ref));
  return { text: cleaned, changed: removed, sources: shown.length ? shown : sources };
};

export const runChat = async (o: ChatOptions): Promise<ChatResult> => {
  const cfg = aiConfig();
  if (!cfg.enabled || !cfg.apiKey) throw new AiError(503, 'Nexus AI is not available right now.', 'disabled');

  const message = (o.message ?? '').trim();
  if (!message) throw new AiError(400, 'Please type a message.', 'validation');
  if (message.length > cfg.maxInputChars) {
    throw new AiError(400, `Message too long (max ${cfg.maxInputChars} characters).`, 'validation');
  }

  let conversationId = o.conversationId;
  if (conversationId) {
    const c = await db.query(
      'SELECT id FROM nexus_ai_conversations WHERE id = $1 AND user_id = $2 AND archived_at IS NULL',
      [conversationId, o.userId],
    );
    if (!c.rows.length) throw new AiError(404, 'Conversation not found.', 'not_found');
  }

  await reserve(o.userId); // throws on quota / budget
  let charged = true;

  try {
    if (!conversationId) {
      const c = await db.query(
        'INSERT INTO nexus_ai_conversations (user_id, title) VALUES ($1, $2) RETURNING id',
        [o.userId, makeTitle(message)],
      );
      conversationId = c.rows[0].id as string;
    }
    const convId = conversationId as string;
    o.onStart?.(convId);

    const history = await buildHistory(convId);
    await db.query(
      `INSERT INTO nexus_ai_messages (conversation_id, role, content) VALUES ($1, 'user', $2)`,
      [convId, message],
    );

    const useTools = cfg.toolsEnabled;
    const messages: Msg[] = [...history, { role: 'user', content: message }];
    const sources: ToolSource[] = [];
    let refCounter = 0;
    const nextRef = () => ++refCounter;

    // ---- Web research (opt-in per message, quota-limited, off unless enabled on the server) ----
    let webNote: string | undefined;
    let webOn = false;
    let webMax = 0;
    let webSearches = 0;
    if (o.web) {
      try {
        const w = await webRemaining(o.userId);
        if (!w.enabled) webNote = 'Web search is not available right now. This answer uses Nexus only.';
        else if (w.remaining <= 0) webNote = `You have used today's web searches (${w.limit}). They reset at midnight IST. This answer uses Nexus only.`;
        else { webOn = true; webMax = Math.min(cfg.webMaxUsesPerAnswer, w.remaining); }
      } catch { webNote = 'Web search is not available right now. This answer uses Nexus only.'; }
    }
    const webSources: ToolSource[] = [];
    const urlRef = new Map<string, number>();
    const annotated: string[] = [];
    const refForWeb = (c: WebCitation): number | null => {
      if (!/^https?:\/\//i.test(c.url) || c.url.length > 500) return null;
      let r = urlRef.get(c.url);
      if (!r) {
        r = nextRef(); urlRef.set(c.url, r);
        webSources.push({ ref: r, type: 'web', title: (c.title || c.url).replace(/\s+/g, ' ').trim().slice(0, 140), url: c.url });
      }
      return r;
    };
    /** Turns the API's structured citations into [n] markers the app can render as links. */
    const annotate = (turn: TurnResult): string => turn.pieces.map((p) => {
      const marks = p.citations.slice(0, 3).map(refForWeb).filter((r): r is number => r !== null).map((r) => `[${r}]`).join('');
      return marks ? p.text.replace(/(\s*)$/, ` ${marks}$1`) : p.text;
    }).join('');

    let text = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let stopped = false;
    let turnText = '';

    const emit = (t: string) => { text += t; turnText += t; o.onToken?.(t); };

    try {
      for (let round = 0; round <= cfg.maxToolRounds; round++) {
        const allowTools = useTools && round < cfg.maxToolRounds;
        turnText = '';
        let turn: TurnResult;
        try {
          turn = await getProvider().streamTurn(
            {
              model: cfg.model,
              system: systemPrompt(useTools, webOn),
              messages,
              maxTokens: cfg.maxOutputTokens,
              tools: allowTools ? TOOL_SPECS : undefined,
              webSearch: webOn ? { maxUses: Math.max(1, webMax - webSearches), blockedDomains: cfg.webBlockedDomains } : undefined,
            },
            emit,
            o.signal,
          );
        } catch (e) {
          // Web search switched off in the Anthropic Console: carry on without it instead of failing the answer.
          if (webOn && e instanceof ProviderError && e.status === 400 && /web.?search/i.test(e.message)) {
            console.error('[NexusAI] web search rejected by provider:', e.message);
            webOn = false; webNote = 'Web search is not available right now. This answer uses Nexus only.';
            round--; continue;
          }
          throw e;
        }
        inputTokens += turn.inputTokens;
        outputTokens += turn.outputTokens;
        webSearches += turn.webSearches;
        if (turn.webError && !webNote) webNote = 'Web search had a problem, so this answer may rely on older information.';
        if (webOn) annotated.push(annotate(turn));

        // Anthropic paused a long search turn: send it back unchanged to continue.
        if (turn.stopReason === 'pause_turn') { messages.push({ role: 'assistant', content: turn.content }); continue; }

        if (!(allowTools && turn.stopReason === 'tool_use' && turn.toolUses.length)) break;

        messages.push({ role: 'assistant', content: turn.content });
        const results: unknown[] = [];
        for (const tu of turn.toolUses.slice(0, cfg.maxToolCallsPerRound)) {
          o.onStatus?.(toolStatus(tu.name));
          const r = await executeTool(tu.name, tu.input, nextRef, { userId: o.userId });
          sources.push(...r.sources);
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: r.payload, ...(r.isError ? { is_error: true } : {}) });
        }
        // Every tool_use in the assistant turn needs a result, including any we skipped.
        for (const tu of turn.toolUses.slice(cfg.maxToolCallsPerRound)) {
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify({ error: 'Skipped: too many lookups.' }), is_error: true });
        }
        messages.push({ role: 'user', content: results });
        if (turnText.trim()) emit('\n\n');
      }
    } catch (e) {
      if (o.signal?.aborted && text.trim()) {
        stopped = true;
        if (!outputTokens) outputTokens = Math.ceil(text.length / 4);
      } else {
        await db.query(
          `INSERT INTO nexus_ai_usage (user_id, provider, model, input_tokens, output_tokens, request_status)
           VALUES ($1,$2,$3,$4,$5,'error')`,
          [o.userId, getProvider().name, cfg.model, inputTokens, outputTokens],
        ).catch(() => undefined);
        void logAiUsage({ feature: webSearches ? 'nexus_ai_web' : 'nexus_ai', model: cfg.model, provider: getProvider().name, userId: o.userId,
          input: inputTokens, output: outputTokens, webSearches, status: 'error' });
        await chargeWeb(o.userId, webSearches).catch(() => undefined);
        const detail = e instanceof ProviderError ? `${e.status} ${e.message}` : (e as Error).message;
        console.error('[NexusAI] provider error:', detail);
        throw new AiError(502, 'Nexus AI could not answer right now. Please try again.', 'provider');
      }
    }

    text = text.trim();
    const streamedText = text;
    let answer = text;
    if (webSources.length && !stopped) {
      const a = annotated.filter((s) => s.trim()).join('\n\n').trim();
      if (a) answer = a;
    }
    sources.push(...webSources);
    const checked = sources.length ? validateCitations(answer, sources) : { text: answer, changed: false, sources: [] as ToolSource[] };
    const finalText = checked.text;

    const cost = (inputTokens * cfg.priceInPerMTok + outputTokens * cfg.priceOutPerMTok) / 1_000_000 + webSearches * cfg.webSearchPriceUsd;
    const m = await db.query(
      `INSERT INTO nexus_ai_messages (conversation_id, role, content, model_name, input_tokens, output_tokens, status, sources)
       VALUES ($1,'assistant',$2,$3,$4,$5,$6,$7) RETURNING id`,
      [convId, finalText, cfg.model, inputTokens, outputTokens, stopped ? 'stopped' : 'complete',
       checked.sources.length ? JSON.stringify(checked.sources) : null],
    );
    await db.query(
      `INSERT INTO nexus_ai_usage (user_id, provider, model, task_type, input_tokens, output_tokens, estimated_cost, request_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [o.userId, getProvider().name, cfg.model, webSearches ? 'chat_web' : sources.length ? 'chat_tools' : 'chat', inputTokens, outputTokens, cost, stopped ? 'stopped' : 'ok'],
    );
    void logAiUsage({ feature: webSearches ? 'nexus_ai_web' : 'nexus_ai', model: cfg.model, provider: getProvider().name, userId: o.userId,
      input: inputTokens, output: outputTokens, webSearches, status: stopped ? 'stopped' : 'ok' });
    await db.query('UPDATE nexus_ai_conversations SET updated_at = NOW() WHERE id = $1', [convId]);
    await chargeSpend(cost);
    await chargeWeb(o.userId, webSearches).catch(() => undefined);
    charged = false;

    return {
      conversationId: convId,
      messageId: m.rows[0].id,
      text: finalText,
      cleanedText: checked.changed || finalText !== streamedText ? finalText : undefined,
      sources: checked.sources,
      stopped,
      inputTokens,
      outputTokens,
      webNote,
      webSearches,
    };
  } finally {
    if (charged) await release(o.userId);
  }
};
