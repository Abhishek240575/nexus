/** Normalise Indian-style input to E.164. Accepts 9876543210, 09876543210, +919876543210, 91 98765 43210 */
export function toE164(input: string, defaultCc = '91'): string | null {
  let s = String(input || '').replace(/[\s\-()]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  else {
    s = s.replace(/^0+/, '');
    if (s.length === 10) s = defaultCc + s;
  }
  if (!/^\d{11,15}$/.test(s)) return null;
  if (s.startsWith('91') && !/^91[6-9]\d{9}$/.test(s)) return null; // India mobile rule
  return '+' + s;
}
