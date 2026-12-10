export interface MetaBucUsageEntry {
  type?: string;
  call_count: number;
  total_cputime: number;
  total_time: number;
  estimated_time_to_regain_access?: number;
}

export interface ParsedMetaUsage {
  maxUsagePct: number;
  shouldThrottle: boolean;
  estimatedWaitSeconds: number;
  raw: Record<string, unknown>;
}

/**
 * Parsea las cabeceras x-business-use-case-usage y x-ad-account-usage de Meta Marketing API.
 */
export function parseMetaUsageHeaders(headers: Headers): ParsedMetaUsage | null {
  const bucHeader = headers.get('x-business-use-case-usage');
  const adAccountHeader = headers.get('x-ad-account-usage');

  let maxUsagePct = 0;
  let estimatedWaitSeconds = 0;
  const raw: Record<string, unknown> = {};

  if (bucHeader) {
    try {
      const parsed = JSON.parse(bucHeader) as Record<string, MetaBucUsageEntry[] | MetaBucUsageEntry>;
      raw.business_use_case = parsed;

      for (const value of Object.values(parsed)) {
        const entries = Array.isArray(value) ? value : [value];
        for (const entry of entries) {
          if (!entry || typeof entry !== 'object') continue;
          const pct = Math.max(
            Number(entry.call_count || 0),
            Number(entry.total_cputime || 0),
            Number(entry.total_time || 0)
          );
          if (pct > maxUsagePct) maxUsagePct = pct;
          const wait = Number(entry.estimated_time_to_regain_access || 0);
          if (wait > estimatedWaitSeconds) estimatedWaitSeconds = wait;
        }
      }
    } catch {
      // ignorar cabecera malformada
    }
  }

  if (adAccountHeader) {
    try {
      const parsed = JSON.parse(adAccountHeader) as Record<string, unknown>;
      raw.ad_account = parsed;
      const util = Number(parsed.acc_id_util_pct || 0);
      if (util > maxUsagePct) maxUsagePct = util;
    } catch {
      // ignorar
    }
  }

  if (Object.keys(raw).length === 0) return null;

  return {
    maxUsagePct,
    shouldThrottle: maxUsagePct >= 75 || estimatedWaitSeconds > 0,
    estimatedWaitSeconds,
    raw,
  };
}

export type MetaErrorCategory =
  | 'auth_revoked'
  | 'rate_limit'
  | 'transient'
  | 'permission'
  | 'permanent_validation';

/**
 * Clasifica códigos de error oficiales de Meta Graph / Marketing / Conversions API.
 */
export function classifyMetaError(
  httpStatus: number,
  metaErrorCode?: number | string | null,
  metaErrorSubcode?: number | string | null
): MetaErrorCategory {
  const code = Number(metaErrorCode || 0);
  const subcode = Number(metaErrorSubcode || 0);

  // Token expirado, revocado o inválido
  if (code === 190 || subcode === 463 || subcode === 467 || subcode === 458) {
    return 'auth_revoked';
  }

  // Permisos insuficientes o acceso no aprobado
  if (code === 10 || code === 200 || (code >= 200 && code <= 299)) {
    return 'permission';
  }

  // Rate limits Business Use Case / Platform
  if (httpStatus === 429 || code === 4 || code === 17 || code === 32 || code === 613 || code === 80000 || code === 80004) {
    return 'rate_limit';
  }

  // Errores transitorios de servidor o red
  if (httpStatus >= 500 || httpStatus === 0 || code === 1 || code === 2) {
    return 'transient';
  }

  return 'permanent_validation';
}

/**
 * Calcula el próximo tiempo de reintento con backoff exponencial acotado (1m -> 5m -> 15m -> 1h -> 4h).
 */
export function computeNextRetryIso(attemptNumber: number, minWaitSeconds = 0): string {
  const scheduleMinutes = [1, 5, 15, 60, 240];
  const idx = Math.max(0, Math.min(attemptNumber - 1, scheduleMinutes.length - 1));
  const waitMs = Math.max(scheduleMinutes[idx] * 60_000, minWaitSeconds * 1000);
  return new Date(Date.now() + waitMs).toISOString();
}

/**
 * Rate limiter ligero por ventana deslizante en memoria para endpoints webhook / admin API.
 */
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkSlidingRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const current = rateLimitBuckets.get(bucketKey);

  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    rateLimitBuckets.set(bucketKey, { count: 1, resetAt });
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (current.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}
