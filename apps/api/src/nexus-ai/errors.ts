export class AiError extends Error {
  constructor(public status: number, message: string, public code = 'ai_error') {
    super(message);
  }
}
