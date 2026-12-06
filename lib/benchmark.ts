// General Instagram engagement benchmarks by follower tier (public industry averages, not niche-specific).
// Lets us show where a business sits vs. a typical account of its size — a rough, clearly-labelled reference.
// Pure and import-free so `node --test` can load it directly.

export type Tier = { label: string; max: number; typical: number }; // typical = engagement rate as a fraction

// Typical engagement (likes+comments / followers) by audience size, from published influencer-marketing reports.
// Smaller accounts engage more; larger ones less. Approximate — a reference, not a guarantee.
export const ENGAGEMENT_TIERS: Tier[] = [
  { label: "under 10k", max: 10_000, typical: 0.025 },
  { label: "10k–50k", max: 50_000, typical: 0.02 },
  { label: "50k–100k", max: 100_000, typical: 0.017 },
  { label: "100k–500k", max: 500_000, typical: 0.014 },
  { label: "500k–1M", max: 1_000_000, typical: 0.012 },
  { label: "1M+", max: Infinity, typical: 0.01 },
];

/** The typical engagement rate (fraction) for an account of this size, and a vs-benchmark multiple when a rate is given. */
export function engagementBenchmark(followers: number, engagementRate?: number | null) {
  const tier = ENGAGEMENT_TIERS.find((t) => followers < t.max) ?? ENGAGEMENT_TIERS[ENGAGEMENT_TIERS.length - 1];
  const vsBenchmark = engagementRate != null && tier.typical > 0 ? engagementRate / tier.typical : null;
  return { tier: tier.label, typical: tier.typical, vsBenchmark };
}
