const base = () => `https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SID}`;
const auth = () =>
  'Basic ' + Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');

async function call(path: string, body: Record<string, string>) {
  const res = await fetch(`${base()}/${path}`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  const data: any = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function sendOtp(phone: string) {
  const r = await call('Verifications', { To: phone, Channel: 'sms' });
  if (!r.ok) throw new Error(r.data?.message || 'Could not send OTP');
}

export async function checkOtp(phone: string, code: string): Promise<boolean> {
  const r = await call('VerificationCheck', { To: phone, Code: code });
  if (r.status === 404) return false; // expired / not found
  if (!r.ok) throw new Error(r.data?.message || 'Could not verify OTP');
  return r.data.status === 'approved';
}
