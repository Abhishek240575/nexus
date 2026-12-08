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

export const usageToday = async (userId: string) => {
  const tier = await getTier(userId);
  const used = parseInt((await redis.get(dayKey(userId))) || '0', 10);
  return { tier, usedToday: Math.max(0, used), dailyLimit: dailyLimitFor(tier) };
};
