import { db, redis } from './deps';
import { aiConfig } from './config';
import { AiError } from './errors';

let tierColumnBroken = false;

export const getTier = async (userId: string): Promise<string> => {
  if (tierColumnBroken) return 'free';
  try {
    const r = await db.query('SELECT premium_tier FROM users WHERE id = $1', [userId]);
    const p = String(r.rows[0]?.premium_tier ?? 'free').toLowerCase();
    return ['free', 'plus', 'pro', 'enterprise'].includes(p) ? p : 'free';
  } catch {
    tierColumnBroken = true; // column name differs; everyone is treated as free until adjusted
    return 'free';
  }
};

const istDate = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const dayKey = (u: string) => `nxai:day:${u}:${istDate()}`;
const monthKey = () => `nxai:spend:${istDate().slice(0, 7)}`;

export const dailyLimitFor = (tier: string): number => {
  const l = aiConfig().dailyLimit;
  return l[tier] ?? l.free;
};

/** Reserve one request. Throws if the user is over quota or the monthly budget is spent. */
export const reserve = async (userId: string): Promise<{ tier: string; limit: number }> => {
  const cfg = aiConfig();
  const spent = parseFloat((await redis.get(monthKey())) || '0');
  if (spent >= cfg.monthlyBudgetUsd) {
    throw new AiError(503, 'Nexus AI has reached its monthly usage limit. Please try again later.', 'budget');
  }
  const tier = await getTier(userId);
  const limit = dailyLimitFor(tier);
  const key = dayKey(userId);
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 172800);
  if (n > limit) {
    await redis.decr(key);
    throw new AiError(429, `Daily Nexus AI limit reached (${limit} messages). It resets at midnight IST.`, 'quota');
  }
  return { tier, limit };
};

export const release = async (userId: string): Promise<void> => {
  try { await redis.decr(dayKey(userId)); } catch { /* best effort */ }
};

export const chargeSpend = async (usd: number): Promise<void> => {
  if (!(usd > 0)) return;
  const key = monthKey();
  await redis.incrbyfloat(key, usd);
  await redis.expire(key, 40 * 86400);
};

const webKey = (u: string) => `nxai:web:${u}:${istDate()}`;
export const webLimitFor = (tier: string): number => {
  const l = aiConfig().webDailyLimit;
  return l[tier] ?? l.free;
};
/** Searches this user may still run today (0 when web research is off). */
export const webRemaining = async (userId: string): Promise<{ enabled: boolean; remaining: number; limit: number }> => {
  const cfg = aiConfig();
  if (!cfg.webSearchEnabled) return { enabled: false, remaining: 0, limit: 0 };
  const limit = webLimitFor(await getTier(userId));
  const used = parseInt((await redis.get(webKey(userId))) || '0', 10);
  return { enabled: true, remaining: Math.max(0, limit - used), limit };
};
export const chargeWeb = async (userId: string, searches: number): Promise<void> => {
  if (!(searches > 0)) return;
  const key = webKey(userId);
  await redis.incrby(key, searches);
  await redis.expire(key, 172800);
};

export const usageToday = async (userId: string) => {
  const tier = await getTier(userId);
  const used = parseInt((await redis.get(dayKey(userId))) || '0', 10);
  return { tier, usedToday: Math.max(0, used), dailyLimit: dailyLimitFor(tier), web: await webRemaining(userId) };
};

/** Nexus AI spend counted against NEXUS_AI_MONTHLY_BUDGET_USD this month (IST). */
export const monthSpend = async (): Promise<number> => parseFloat((await redis.get(monthKey())) || '0');
