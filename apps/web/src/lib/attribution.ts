// First-touch attribution. Reads utm_* / ref from the landing URL (and the referring site's hostname only),
// keeps it in this browser until the user is signed in, then sends it once. No cookies, no IDs, no IP.
const KEY = 'deemona-attrib';
const SENT = 'deemona-attrib-sent';

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };

export function captureAttribution(): void {
  if (get(KEY) || get(SENT)) return; // first touch wins
  const q = new URLSearchParams(window.location.search);
  const ref = q.get('ref');
  let source = q.get('utm_source');
  if (!source && !ref && document.referrer) {
    try {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (host && !host.endsWith('deemona.com')) source = host;
    } catch { /* ignore */ }
  }
  if (!source && !ref && !q.get('utm_medium') && !q.get('utm_campaign')) return;
  set(KEY, JSON.stringify({ source, medium: q.get('utm_medium'), campaign: q.get('utm_campaign'), ref }));
}

export function pendingAttribution(): Record<string, string | null> | null {
  if (get(SENT)) return null;
  const raw = get(KEY);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export const markAttributionSent = () => { set(SENT, '1'); try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
