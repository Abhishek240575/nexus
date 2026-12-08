import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis';
import { db } from '../config/db';
import { toE164 } from '../utils/phone';

const MSG = 'Please verify your email first.';

/** Put before the register handler. Registration succeeds only with a valid OTP proof. */
export async function requireRegistrationProof(req: Request, res: Response, next: NextFunction) {
  const exempt = (process.env.OTP_EXEMPT_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (process.env.SIGNUP_OTP_REQUIRED !== 'true' || exempt.includes(email)) return next();
  try {
    const needPhone = process.env.PHONE_OTP_REQUIRED !== 'false';
    const token = String(req.body?.verificationToken || '');
    const raw = token ? await redis.get(`regproof:${token}`) : null;
    const proof = raw ? JSON.parse(raw) : null;
    const phone = needPhone ? toE164(req.body?.phone) : null;
    if (!proof || proof.email !== email || (needPhone && proof.phone !== phone)) {
      return res.status(403).json({ success: false, code: 'OTP_REQUIRED', error: MSG, message: MSG });
    }
    res.on('finish', async () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        try {
          if (needPhone && phone) {
            await db.query('UPDATE users SET phone=$1, phone_verified_at=NOW(), email_verified=TRUE, verified=TRUE WHERE lower(email)=$2', [phone, email]);
          } else {
            await db.query('UPDATE users SET email_verified=TRUE, verified=TRUE WHERE lower(email)=$1', [email]);
          }
          await redis.del(`regproof:${token}`);
        } catch { /* ignore */ }
      }
    });
    next();
  } catch (e) { next(e); }
}
