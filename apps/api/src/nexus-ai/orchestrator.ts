import { db } from './deps';
import { aiConfig, SYSTEM_PROMPT } from './config';
import { AiError } from './errors';
import { AIProvider, ChatMessage } from './providers/types';
import { AnthropicProvider } from './providers/anthropic';
import { reserve, release, chargeSpend } from './quota.service';

let provider: AIProvider | null = null;
const getProvider = (): AIProvider => {
  if (!provider) provider = new AnthropicProvider(aiConfig().apiKey);
  return provider;
};

export interface ChatOptions {
  userId: string;
  message: string;
  conversationId?: string;
  onStart?: (conversationId: string) => void;
  onToken?: (t: string) => void;
  signal?: AbortSignal;
}

export interface ChatResult {
  conversationId: string;
  messageId: string;
  text: string;
  stopped: boolean;
  inputTokens: number;
  outputTokens: number;
}

const makeTitle = (m: string) => {
  const t = m.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? t.slice(0, 57) + '...' : t;
};

/** Keep the most recent messages that fit the budget (no unlimited history). */
const buildHistory = async (conversationId: string): Promise<ChatMessage[]> => {
  const cfg = aiConfig();
  const r = await db.query(
    `SELECT role, content FROM nexus_ai_messages
      WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [conversationId, cfg.historyMessages],
  );
  const rows: ChatMessage[] = r.rows.reverse();
  let total = 0;
  const kept: ChatMessage[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    total += rows[i].content.length;
    if (total > cfg.historyCharBudget) break;
    kept.unshift(rows[i]);
  }
  while (kept.length && kept[0].role !== 'user') kept.shift(); // must start with a user turn
  return kept;
};

export const runChat = async (o: ChatOptions): Promise<ChatResult> => {
  const cfg = aiConfig();
  if (!cfg.enabled || !cfg.apiKey) throw new AiError(503, 'Nexus AI is not available right now.', 'disabled');

  const message = (o.message ?? '').trim();
  if (!message) throw new AiError(400, 'Please type a message.', 'validation');
  if (message.length > cfg.maxInputChars) {
    throw new AiError(400, `Message too long (max ${cfg.maxInputChars} characters).`, 'validation');
  }

  // Conversation (must belong to the caller)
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

    let partial = '';
    let stopped = false;
    let result = { text: '', inputTokens: 0, outputTokens: 0 };
    try {
      const r = await getProvider().streamResponse(
        {
          model: cfg.model,
          system: SYSTEM_PROMPT,
          messages: [...history, { role: 'user', content: message }],
          maxTokens: cfg.maxOutputTokens,
        },
        (t) => { partial += t; o.onToken?.(t); },
        o.signal,
      );
      result = r;
    } catch (e) {
      if (o.signal?.aborted && partial) {
        stopped = true;
        result = { text: partial, inputTokens: 0, outputTokens: Math.ceil(partial.length / 4) };
      } else {
        await db.query(
          `INSERT INTO nexus_ai_usage (user_id, provider, model, request_status) VALUES ($1,$2,$3,'error')`,
          [o.userId, getProvider().name, cfg.model],
        ).catch(() => undefined);
        console.error('[NexusAI] provider error:', (e as Error).message);
        throw new AiError(502, 'Nexus AI could not answer right now. Please try again.', 'provider');
      }
    }

    const cost =
      (result.inputTokens * cfg.priceInPerMTok + result.outputTokens * cfg.priceOutPerMTok) / 1_000_000;

    const m = await db.query(
      `INSERT INTO nexus_ai_messages (conversation_id, role, content, model_name, input_tokens, output_tokens, status)
       VALUES ($1,'assistant',$2,$3,$4,$5,$6) RETURNING id`,
      [convId, result.text, cfg.model, result.inputTokens, result.outputTokens, stopped ? 'stopped' : 'complete'],
    );
    await db.query(
      `INSERT INTO nexus_ai_usage (user_id, provider, model, input_tokens, output_tokens, estimated_cost, request_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [o.userId, getProvider().name, cfg.model, result.inputTokens, result.outputTokens, cost, stopped ? 'stopped' : 'ok'],
    );
    await db.query('UPDATE nexus_ai_conversations SET updated_at = NOW() WHERE id = $1', [convId]);
    await chargeSpend(cost);
    charged = false;

    return {
      conversationId: convId,
      messageId: m.rows[0].id,
      text: result.text,
      stopped,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    };
  } finally {
    // If the request failed before being recorded, give the user their reserved message back.
    if (charged) await release(o.userId);
  }
};
