import { Request, Response } from 'express';
import crypto from 'crypto';
import { redis } from '../config/redis';
import { db } from '../config/db';
import { toE164 } from '../utils/phone';
import { sendEmailOtp } from '../services/emailOtp.service';
import { sendOtp as sendSms, checkOtp as checkSms } from '../services/twilioVerify.service';

// Mobile OTP is required unless PHONE_OTP_REQUIRED=false
export const phoneRequired = () => process.env.PHONE_OTP_REQUIRED !== 'false';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const cleanEmail = (e: any) => String(e || '').trim().toLowerCase();
const bad = (res: Response, m: string, c = 400) => res.status(c).json({ success: false, error: m, message: m });

export function config(_req: Request, res: Response) {
  res.json({ success: true, data: { phoneRequired: phoneRequired() } });
}

/** POST /api/otp/send  {email, phone?} */
export async function send(req: Request, res: Response) {
  try {
    const email = cleanEmail(req.body.email);
    const needPhone = phoneRequired();
    const phone = needPhone ? toE164(req.body.phone) : null;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Enter a valid email.');
    if (needPhone && !phone) return bad(res, 'Enter a valid mobile number.');

    const dup = needPhone
      ? await db.query('SELECT 1 FROM users WHERE lower(email)=$1 OR phone=$2', [email, phone])
      : await db.query('SELECT 1 FROM users WHERE lower(email)=$1', [email]);
    if (dup.rowCount) return bad(res, needPhone
      ? 'An account with this email or mobile number already exists.'
      : 'An account with this email already exists.', 409);

    const n = await redis.incr(`otpsend:${email}`);
    if (n === 1) await redis.expire(`otpsend:${email}`, 3600);
    if (n > 5) return bad(res, 'Too many OTP requests. Try again in an hour.', 429);

    const code = String(crypto.randomInt(100000, 1000000));
    await redis.setex(`otp:email:${email}`, 600, sha(code));
    await redis.del(`otpfail:${email}`);
    await sendEmailOtp(email, code);
    if (needPhone && phone) await sendSms(phone);
    res.json({ success: true, message: needPhone ? 'OTPs sent to your email and mobile.' : 'OTP sent to your email.' });
  } catch (e: any) { bad(res, e.message || 'Could not send OTP', 502); }
}

/** POST /api/otp/verify {email, emailCode, phone?, phoneCode?} -> {verificationToken} */
export async function verify(req: Request, res: Response) {
  try {
    const email = cleanEmail(req.body.email);
    const needPhone = phoneRequired();
    const phone = needPhone ? toE164(req.body.phone) : null;
    const emailCode = String(req.body.emailCode || '').trim();
    const phoneCode = String(req.body.phoneCode || '').trim();
    if (!emailCode || (needPhone && (!phone || !phoneCode))) return bad(res, needPhone ? 'Enter both codes.' : 'Enter the code.');

    const fails = await redis.incr(`otpfail:${email}`);
    if (fails === 1) await redis.expire(`otpfail:${email}`, 600);
    if (fails > 6) return bad(res, 'Too many wrong attempts. Request a new code.', 429);

    const stored = await redis.get(`otp:email:${email}`);
    if (!stored || stored !== sha(emailCode)) return bad(res, 'Incorrect or expired email code.');
    if (needPhone && phone && !(await checkSms(phone, phoneCode))) return bad(res, 'Incorrect or expired mobile code.');

    await redis.del(`otp:email:${email}`, `otpfail:${email}`);
    const token = crypto.randomBytes(32).toString('hex');
    await redis.setex(`regproof:${token}`, 1800, JSON.stringify({ email, phone }));
    res.json({ success: true, data: { verificationToken: token } });
  } catch (e: any) { bad(res, e.message || 'Verification failed', 502); }
}
