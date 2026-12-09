import { BadgeCheck } from 'lucide-react';

export const TIERS = [
  { value: 'government', label: 'Government Verified', short: 'Government', color: 'text-emerald-600' },
  { value: 'business', label: 'Business Verified', short: 'Business', color: 'text-brand' },
  { value: 'media', label: 'Media Verified', short: 'Media', color: 'text-amber-600' },
  { value: 'educational', label: 'Educational Institution Verified', short: 'Educational', color: 'text-violet-600' },
  { value: 'ngo', label: 'NGO Verified', short: 'NGO', color: 'text-rose-600' },
] as const;
export const tierInfo = (t?: string | null) => TIERS.find((x) => x.value === t) ?? null;

/** The verified tick, coloured and named by the kind of verification. Falls back to the plain tick for old data. */
export default function TierBadge({ tier, size = 16, label = false }: { tier?: string | null; size?: number; label?: boolean }) {
  const t = tierInfo(tier);
  const text = t?.label ?? 'Verified by Deemona';
  return (
    <span className="inline-flex items-center gap-1 shrink-0" title={text}>
      <BadgeCheck size={size} className={t?.color ?? 'text-brand'} aria-label={text} />
      {label && <span className={`text-xs font-medium ${t?.color ?? 'text-brand'}`}>{t?.short ?? 'Verified'}</span>}
    </span>
  );
}
