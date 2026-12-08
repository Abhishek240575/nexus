// List prices in USD per million tokens (Anthropic, checked December 2026). Estimates only: the
// Anthropic invoice is the source of truth. Override any model with AI_PRICE_<MODEL_ID>="in,out"
// (dashes as underscores, e.g. AI_PRICE_CLAUDE_SONNET_4_6="3,15").
export interface Price { in: number; out: number; cacheRead: number; cacheWrite: number }

const P = (inp: number, out: number, cacheRead = inp * 0.1, cacheWrite = inp * 1.25): Price => ({ in: inp, out, cacheRead, cacheWrite });

const LIST: { prefix: string; price: Price; over100k?: Price }[] = [
  // Haiku 5.5 is priced by prompt length: prompts over 100K tokens pay 5x.
  { prefix: 'claude-haiku-5-5',  price: P(0.10, 0.50, 0.01, 0.125), over100k: P(0.50, 2.50, 0.05, 0.625) },
  { prefix: 'claude-sonnet-5-5', price: P(2, 10, 0.10, 2.5) },
  { prefix: 'claude-opus-5-5',   price: P(4, 20) },
  { prefix: 'claude-sonnet-4-6', price: P(3, 15, 0.30, 3.75) },
  { prefix: 'claude-sonnet-4-5', price: P(3, 15, 0.30, 3.75) },
  { prefix: 'claude-haiku-4-5',  price: P(1, 5, 0.10, 1.25) },
];
/** Unknown models are priced like Sonnet 4.6 so cost is never under-reported. */
const FALLBACK = P(3, 15, 0.30, 3.75);
export const WEB_SEARCH_USD = 0.01;

const fromEnv = (model: string): Price | null => {
  const raw = process.env['AI_PRICE_' + model.toUpperCase().replace(/[^A-Z0-9]/g, '_')];
  if (!raw) return null;
  const [a, b] = raw.split(',').map(Number);
  return Number.isFinite(a) && Number.isFinite(b) ? P(a, b) : null;
};

export const priceFor = (model: string, promptTokens = 0): { price: Price; known: boolean } => {
  const env = fromEnv(model);
  if (env) return { price: env, known: true };
  const hit = LIST.find((l) => model.startsWith(l.prefix));
  if (!hit) return { price: FALLBACK, known: false };
  return { price: hit.over100k && promptTokens > 100_000 ? hit.over100k : hit.price, known: true };
};

export interface Usage { input: number; output: number; cacheRead?: number; cacheWrite?: number; webSearches?: number }

export const costUsd = (model: string, u: Usage): number => {
  const prompt = u.input + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
  const { price } = priceFor(model, prompt);
  return (u.input * price.in + u.output * price.out + (u.cacheRead ?? 0) * price.cacheRead + (u.cacheWrite ?? 0) * price.cacheWrite) / 1e6
    + (u.webSearches ?? 0) * WEB_SEARCH_USD;
};
