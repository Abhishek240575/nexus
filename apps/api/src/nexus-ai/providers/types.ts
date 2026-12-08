// Provider-independent contract. Add OpenAI/xAI adapters later by implementing this.

export interface ToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface TurnRequest {
  model: string;
  system: string;
  /** Anthropic-style messages; content is a string or an array of content blocks. */
  messages: Array<{ role: 'user' | 'assistant'; content: unknown }>;
  maxTokens: number;
  tools?: ToolSpec[];
  /** Anthropic's server-side web search. Anthropic runs the searches; results arrive as blocks in the reply. */
  webSearch?: { maxUses: number; blockedDomains?: string[] };
}

export interface WebCitation { url: string; title: string }
export interface TextPiece { text: string; citations: WebCitation[] }

export interface ToolUse {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface TurnResult {
  text: string;
  /** Content blocks to send back on the next turn (empty text blocks removed). */
  content: unknown[];
  toolUses: ToolUse[];
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
  /** Text split into the pieces the model wrote, each with the web pages it cited (empty without web search). */
  pieces: TextPiece[];
  /** Searches Anthropic actually ran in this request (billed per search). */
  webSearches: number;
  /** Set when a search failed, e.g. 'too_many_requests' or 'max_uses_exceeded'. */
  webError?: string;
}

export class ProviderError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface AIProvider {
  readonly name: string;
  streamTurn(req: TurnRequest, onToken: (t: string) => void, signal?: AbortSignal): Promise<TurnResult>;
}
