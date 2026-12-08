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
}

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
