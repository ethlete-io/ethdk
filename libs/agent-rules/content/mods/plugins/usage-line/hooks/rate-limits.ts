type RateLimit = { kind: string; percentUsed: number; resetsAt?: string };

export type RateLimitsFile = {
  updatedAt: string;
  limits: { kind: string; usedPercent: number; resetsAt: string | null }[];
};

export const RATE_LIMITS_FILE = 'state/rate-limits.json';

export function rateLimitsFileOf(limits: readonly RateLimit[], now: number): RateLimitsFile {
  return {
    updatedAt: new Date(now).toISOString(),
    limits: limits.map(({ kind, percentUsed, resetsAt }) => ({
      kind,
      usedPercent: percentUsed,
      resetsAt: resetsAt ?? null,
    })),
  };
}

export function rateLimitsKey(limits: readonly RateLimit[]) {
  return JSON.stringify(limits.map(({ kind, percentUsed, resetsAt }) => [kind, percentUsed, resetsAt ?? null]));
}
