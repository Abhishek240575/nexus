// The verification tiers. One list, so the API, the admin screen and the badges agree.
export const VERIFICATION_TIERS = ['government', 'business', 'media', 'educational', 'ngo'] as const;
export type VerificationTier = (typeof VERIFICATION_TIERS)[number];
export const isTier = (v: unknown): v is VerificationTier => (VERIFICATION_TIERS as readonly string[]).includes(String(v));

/** Suggested tier from the organization type (the owner can request another one). */
export const TIER_FOR_TYPE: Record<string, VerificationTier> = {
  government: 'government', media: 'media', ngo: 'ngo', education: 'educational', brand: 'business', startup: 'business',
};
export const tierForType = (t: string): VerificationTier => TIER_FOR_TYPE[t] ?? 'business';
