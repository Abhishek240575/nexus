import Anthropic from '@anthropic-ai/sdk';
import { AIProvider, GenerateRequest, GenerateResult } from './types';

export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  }

  async streamResponse(req: GenerateRequest, onToken: (t: string) => void, signal?: AbortSignal): Promise<GenerateResult> {
    const stream = this.client.messages.stream(
      { model: req.model, max_tokens: req.maxTokens, system: req.system, messages: req.messages },
      { signal },
    );
    stream.on('text', (t: string) => onToken(t));
    const final = await stream.finalMessage();
    const text = final.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    return {
      text,
      inputTokens: final.usage.input_tokens,
      outputTokens: final.usage.output_tokens,
      stopReason: final.stop_reason ?? null,
    };
  }
}
