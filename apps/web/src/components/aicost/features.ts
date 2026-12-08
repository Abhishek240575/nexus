/** Every AI feature with a fixed colour slot (colour follows the feature, never its rank). */
export const FEATURES: Record<string, { label: string; what: string; slot: number }> = {
  nexus_ai:               { label: 'Nexus AI chat',          what: 'Answers in the Nexus AI assistant',                    slot: 1 },
  nexus_ai_web:           { label: 'Nexus AI with web',      what: 'Answers that searched the web ($0.01 per search)',     slot: 2 },
  moderation:             { label: 'Post moderation',        what: 'AI check on every new post',                          slot: 3 },
  language_detection:     { label: 'Language detection',     what: 'Detects each new post\'s language',                    slot: 4 },
  translation:            { label: 'Translation',            what: 'Globe button on posts (cached repeats are free)',      slot: 5 },
  writing_assist:         { label: 'AI Assist',              what: 'Improve, shorten, hashtags… in the composer',         slot: 6 },
  search_expansion:       { label: 'Search expansion',       what: 'Old /api/search: AI rewrites each query',              slot: 7 },
  growth_recommendations: { label: 'Growth advice',          what: 'AI recommendations on the Growth dashboard',           slot: 8 },
  feed_ranking:           { label: 'Feed ranking',           what: 'AI feed scoring (not used by the app today)',          slot: 0 },
};
export const featureLabel = (k: string) => FEATURES[k]?.label ?? k;
export const featureVar = (k: string) => `var(--ai-s${FEATURES[k]?.slot ?? 0})`;

/** Validated categorical palette (8 slots, light and dark) + a neutral for "other". */
export const PALETTE_CSS = `
.ai-viz{--ai-s1:#257de0;--ai-s2:#f47230;--ai-s3:#00b894;--ai-s4:#f2a600;--ai-s5:#ee7fac;--ai-s6:#008a17;--ai-s7:#6a4ce2;--ai-s8:#ec4647;--ai-s0:#8a8a8a;--ai-surface:#ffffff}
.dark .ai-viz{--ai-s1:#338ced;--ai-s2:#e76624;--ai-s3:#00a888;--ai-s4:#d28e05;--ai-s5:#e24d8b;--ai-s6:#0aac23;--ai-s7:#9887ef;--ai-s8:#eb6263;--ai-s0:#7a7a7a;--ai-surface:#111827}
`;

export const fmtUsd = (v: number | null | undefined, digits?: number) => {
  if (v == null) return '—';
  const d = digits ?? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : Math.abs(v) >= 0.01 ? 3 : 5);
  return '$' + v.toLocaleString('en-IN', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
};
export const fmtInr = (usd: number | null | undefined, rate: number) =>
  usd == null ? '—' : '₹' + (usd * rate).toLocaleString('en-IN', { maximumFractionDigits: usd * rate >= 100 ? 0 : 2 });
export const fmtNum = (v: number) => v.toLocaleString('en-IN');
