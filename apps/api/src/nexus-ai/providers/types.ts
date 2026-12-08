// Provider-independent contract. Add OpenAI/xAI adapters later by implementing this.
export interface ChatMessage { role: 'user' | 'assistant'; content: string }

export interface GenerateRequest {
  model: string;
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
}

export interface GenerateResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
}

export interface AIProvider {
  readonly name: string;
  streamResponse(req: GenerateRequest, onToken: (t: string) => void, signal?: AbortSignal): Promise<GenerateResult>;
}
