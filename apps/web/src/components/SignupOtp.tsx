import { useEffect, useState } from 'react';
import { otpService } from '@/services/otp.service';

interface Props { email: string; verified: boolean; onVerified: (token: string, phone: string) => void; onReset: () => void }

export default function SignupOtp({ email, verified, onVerified, onReset }: Props) {
  const [phoneRequired, setPhoneRequired] = useState(true);
  const [phone, setPhone] = useState(''); const [ec, setEc] = useState(''); const [pc, setPc] = useState('');
  const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { otpService.config().then((c) => setPhoneRequired(c.phoneRequired)).catch(() => {}); }, []);

  const cls = 'w-full border border-gray-300 dark:border-gray-700 rounded-xl px-4 py-3 text-sm bg-white dark:bg-black text-gray-900 dark:text-white outline-none focus:border-brand transition-colors';
  const btn = 'w-full bg-brand hover:bg-brand-dark disabled:opacity-50 text-white font-semibold py-3 rounded-full transition-colors text-sm';
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e: any) { setErr(e?.response?.data?.error || e?.response?.data?.message || e.message || 'Something went wrong'); }
    finally { setBusy(false); }
  };

  if (verified) return <p className="text-sm text-green-600 dark:text-green-400">✓ {phoneRequired ? 'Email and mobile number verified' : 'Email verified'}</p>;

  const phoneOk = !phoneRequired || phone.replace(/\D/g, '').length >= 10;
  const codesOk = ec.length >= 6 && (!phoneRequired || pc.length >= 4);

  return (
    <div className="space-y-3 bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4">
      <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">{phoneRequired ? 'Verify email & mobile' : 'Verify your email'}</p>
      {phoneRequired && (
        <input className={cls} inputMode="tel" placeholder="Mobile number (e.g. 98765 43210)" value={phone}
          onChange={(e) => setPhone(e.target.value)} disabled={sent} />
      )}
      {!sent ? (
        <button type="button" className={btn} disabled={busy || !email || !phoneOk}
          onClick={() => run(async () => { await otpService.send(email, phoneRequired ? phone : undefined); setSent(true); })}>
          {busy ? 'Sending…' : phoneRequired ? 'Send OTP to email & mobile' : 'Send OTP to my email'}
        </button>
      ) : (<>
        <input className={cls} inputMode="numeric" maxLength={6} placeholder="Email OTP (6 digits)" value={ec} onChange={(e) => setEc(e.target.value)} />
        {phoneRequired && <input className={cls} inputMode="numeric" maxLength={8} placeholder="Mobile OTP" value={pc} onChange={(e) => setPc(e.target.value)} />}
        <button type="button" className={btn} disabled={busy || !codesOk}
          onClick={() => run(async () => {
            const t = await otpService.verify({ email, phone: phoneRequired ? phone : undefined, emailCode: ec, phoneCode: phoneRequired ? pc : undefined });
            onVerified(t, phoneRequired ? phone : '');
          })}>
          {busy ? 'Verifying…' : 'Verify'}
        </button>
        <button type="button" className="text-xs text-brand hover:underline" onClick={() => { setSent(false); setEc(''); setPc(''); onReset(); }}>
          Change details / resend
        </button>
      </>)}
      {err && <p className="text-red-500 text-xs">{err}</p>}
    </div>
  );
}
