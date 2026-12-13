import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import type { MetaCronJobStatusItem, MetaSupabaseCronStatus } from '@/types/database.types';
import { getCronSecret } from './config';

export type { MetaCronJobStatusItem, MetaSupabaseCronStatus };

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.|0\.0\.0\.0$|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/i;

/**
 * Normaliza y valida una URL HTTPS pública para ser invocada desde Supabase pg_net.
 * Bloquea protocolos no HTTPS y hosts locales/privados (protección SSRF).
 */
export function validatePublicHttpsOrigin(raw: string): {
  origin: string | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { origin: null, error: 'Ingresa la URL pública HTTPS de producción en Vercel.' };
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { origin: null, error: 'URL inválida. Ejemplo esperado: https://crm-rsd.vercel.app' };
  }

  if (parsed.protocol !== 'https:') {
    return { origin: null, error: 'La URL base para Supabase Cron debe usar HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { origin: null, error: 'La URL no debe contener credenciales embebidas.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname.includes('.') || PRIVATE_OR_LOCAL_HOST_REGEX.test(hostname)) {
    return {
      origin: null,
      error: 'La URL debe apuntar a un dominio público de producción (no localhost ni redes privadas).',
    };
  }

  return { origin: parsed.origin };
}

/**
 * Detecta la URL pública de producción desde variables de entorno de Vercel o Meta Redirect URI.
 */
export function detectProductionAppBaseUrl(): string | null {
  const candidates = [
    process.env.APP_BASE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.META_REDIRECT_URI,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ];

  for (const candidate of candidates) {
    if (!candidate || !candidate.trim()) continue;
    const { origin } = validatePublicHttpsOrigin(candidate);
    if (origin) return origin;
  }

  return null;
}

export async function getMetaSupabaseCronStatus(): Promise<MetaSupabaseCronStatus> {
  const detected = detectProductionAppBaseUrl();
  const empty: MetaSupabaseCronStatus = {
    configured: false,
    app_base_url: null,
    has_cron_secret: false,
    active_jobs_count: 0,
    jobs: [],
    detected_app_base_url: detected,
  };

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('get_meta_cron_jobs_status');
    if (error || !data || typeof data !== 'object') {
      return {
        ...empty,
        error: error?.message || 'No se pudo consultar el estado de pg_cron en Supabase.',
      };
    }

    const row = data as Record<string, unknown>;
    return {
      configured: Boolean(row.configured),
      app_base_url: typeof row.app_base_url === 'string' ? row.app_base_url : null,
      has_cron_secret: Boolean(row.has_cron_secret),
      active_jobs_count: Number(row.active_jobs_count || 0),
      jobs: Array.isArray(row.jobs) ? (row.jobs as MetaCronJobStatusItem[]) : [],
      detected_app_base_url: detected,
    };
  } catch (err) {
    return {
      ...empty,
      error: err instanceof Error ? err.message : 'Error consultando Supabase Cron.',
    };
  }
}

export async function activateMetaSupabaseCronJobs(explicitBaseUrl?: string): Promise<{
  success: boolean;
  appBaseUrl?: string;
  jobsCount?: number;
  error?: string;
}> {
  const candidate = explicitBaseUrl?.trim() || detectProductionAppBaseUrl() || '';
  const { origin, error: urlError } = validatePublicHttpsOrigin(candidate);
  if (!origin) {
    return { success: false, error: urlError || 'URL base HTTPS no válida.' };
  }

  let cronSecret: string;
  try {
    cronSecret = getCronSecret();
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Configura la variable de entorno CRON_SECRET en Vercel antes de activar Supabase Cron.',
    };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('configure_meta_cron_jobs', {
    p_app_base_url: origin,
    p_cron_secret: cronSecret,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  const result = (data || {}) as Record<string, unknown>;
  return {
    success: true,
    appBaseUrl: typeof result.app_base_url === 'string' ? result.app_base_url : origin,
    jobsCount: Number(result.jobs_count || 6),
  };
}

export async function pauseMetaSupabaseCronJobs(): Promise<{
  success: boolean;
  unscheduledCount?: number;
  error?: string;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('unschedule_meta_cron_jobs');
  if (error) {
    return { success: false, error: error.message };
  }
  const result = (data || {}) as Record<string, unknown>;
  return {
    success: true,
    unscheduledCount: Number(result.unscheduled_count || 0),
  };
}
