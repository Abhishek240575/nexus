import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis';

const MAX_FAILS = Number(process.env.LOGIN_MAX_FAILS || 5);
const LOCK_SECONDS = Number(process.env.LOGIN_LOCK_MINUTES || 15) * 60;

const keys = (req: Request) => {
  const id = String(req.body?.identifier || '').trim().toLowerCase();
  return [`loginfail:id:${id}`, `loginfail:ip:${req.ip}`];
};

/** Locks an account/IP after repeated failed logins. Counts any 401 from the login handler. */
export async function loginGuard(req: Request, res: Response, next: NextFunction) {
  try {
    const ks = keys(req);
    const counts = await Promise.all(ks.map((k) => redis.get(k)));
    if (counts.some((c) => Number(c || 0) >= MAX_FAILS)) {
      const ttl = Math.max(...(await Promise.all(ks.map((k) => redis.ttl(k)))));
      res.set('Retry-After', String(Math.max(ttl, 1)));
      return res.status(429).json({
        success: false,
        error: `Too many failed attempts. Try again in ${Math.ceil(Math.max(ttl, 60) / 60)} minutes.`,
        message: `Too many failed attempts. Try again in ${Math.ceil(Math.max(ttl, 60) / 60)} minutes.`,
      });
    }
    res.on('finish', async () => {
      try {
        if (res.statusCode === 401) {
          for (const k of ks) {
            const n = await redis.incr(k);
            if (n === 1) await redis.expire(k, LOCK_SECONDS);
          }
        } else if (res.statusCode < 400) {
          await redis.del(ks[0]);
        }
      } catch { /* never break login on redis error */ }
    });
  } catch { /* redis down: fail open */ }
  next();
}
