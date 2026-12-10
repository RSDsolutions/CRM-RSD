import 'server-only';
import { z } from 'zod';

/**
 * Permisos mínimos requeridos según principio de mínimo privilegio.
 * NO incluye ads_management en esta etapa (módulo de campañas en solo lectura).
 */
export const META_OAUTH_MINIMAL_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'pages_manage_ads',
  'leads_retrieval',
  'ads_read',
] as const;

export const DEFAULT_META_GRAPH_API_VERSION = 'v26.0';
export const DEFAULT_WORKSPACE_KEY = 'rsd-default';

const graphVersionSchema = z
  .string()
  .trim()
  .regex(/^v\d+\.\d+$/, 'META_GRAPH_API_VERSION debe tener formato vXX.Y (ej. v26.0)');

export function getMetaGraphApiVersion(): string {
  const raw = process.env.META_GRAPH_API_VERSION?.trim() || DEFAULT_META_GRAPH_API_VERSION;
  const parsed = graphVersionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Configuración inválida: ${parsed.error.issues[0]?.message}`);
  }
  return parsed.data;
}

export function getMetaGraphBaseUrl(): string {
  return `https://graph.facebook.com/${getMetaGraphApiVersion()}`;
}

export function getMetaOAuthConfig() {
  const schema = z.object({
    appId: z.string().trim().min(5, 'META_APP_ID es obligatorio'),
    appSecret: z.string().trim().min(10, 'META_APP_SECRET es obligatorio'),
    redirectUri: z.string().trim().url('META_REDIRECT_URI debe ser una URL HTTPS válida'),
    graphVersion: graphVersionSchema,
  });

  const parsed = schema.safeParse({
    appId: process.env.META_APP_ID,
    appSecret: process.env.META_APP_SECRET,
    redirectUri: process.env.META_REDIRECT_URI,
    graphVersion: process.env.META_GRAPH_API_VERSION?.trim() || DEFAULT_META_GRAPH_API_VERSION,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => i.message).join('; ');
    throw new Error(`Configuración Meta OAuth incompleta: ${details}`);
  }

  return parsed.data;
}

export function getMetaWebhookConfig() {
  const schema = z.object({
    appSecret: z.string().trim().min(10, 'META_APP_SECRET es obligatorio para verificar firmas X-Hub-Signature-256'),
    verifyToken: z.string().trim().min(8, 'META_WEBHOOK_VERIFY_TOKEN es obligatorio (mínimo 8 caracteres)'),
  });

  const parsed = schema.safeParse({
    appSecret: process.env.META_APP_SECRET,
    verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => i.message).join('; ');
    throw new Error(`Configuración Meta Webhook incompleta: ${details}`);
  }

  return parsed.data;
}

export function getMetaEncryptionKeyMaterial(): {
  currentKey: string;
  previousKey: string | null;
} {
  const currentKey = process.env.META_TOKEN_ENCRYPTION_KEY?.trim() || '';
  if (!currentKey) {
    throw new Error(
      'META_TOKEN_ENCRYPTION_KEY es obligatoria para cifrar tokens de Meta (32 bytes en hex o base64).'
    );
  }
  const previousKey = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS?.trim() || null;
  return { currentKey, previousKey };
}

export function getCronSecret(): string {
  const secret = process.env.CRON_SECRET?.trim() || '';
  if (secret.length < 16) {
    throw new Error('CRON_SECRET es obligatorio (mínimo 16 caracteres) para autenticar jobs programados.');
  }
  return secret;
}

export function getDefaultLeadEventSource(): string {
  return process.env.META_CAPI_LEAD_EVENT_SOURCE?.trim() || 'RSD Solutions CRM';
}

export interface MetaEnvReadiness {
  hasSupabaseServiceRole: boolean;
  hasMetaAppId: boolean;
  hasMetaAppSecret: boolean;
  hasMetaRedirectUri: boolean;
  hasWebhookVerifyToken: boolean;
  hasTokenEncryptionKey: boolean;
  hasCronSecret: boolean;
  graphApiVersion: string;
  allCoreConfigured: boolean;
}

/**
 * Retorna únicamente presencia booleana de variables (JAMÁS valores ni fragmentos de secretos).
 */
export function getMetaEnvReadiness(): MetaEnvReadiness {
  const hasSupabaseServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const hasMetaAppId = Boolean(process.env.META_APP_ID?.trim());
  const hasMetaAppSecret = Boolean(process.env.META_APP_SECRET?.trim());
  const hasMetaRedirectUri = Boolean(process.env.META_REDIRECT_URI?.trim());
  const hasWebhookVerifyToken = Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN?.trim());
  const hasTokenEncryptionKey = Boolean(process.env.META_TOKEN_ENCRYPTION_KEY?.trim());
  const hasCronSecret = Boolean(process.env.CRON_SECRET?.trim());

  let graphApiVersion = DEFAULT_META_GRAPH_API_VERSION;
  try {
    graphApiVersion = getMetaGraphApiVersion();
  } catch {
    graphApiVersion = 'INVALIDA';
  }

  return {
    hasSupabaseServiceRole,
    hasMetaAppId,
    hasMetaAppSecret,
    hasMetaRedirectUri,
    hasWebhookVerifyToken,
    hasTokenEncryptionKey,
    hasCronSecret,
    graphApiVersion,
    allCoreConfigured:
      hasSupabaseServiceRole &&
      hasMetaAppId &&
      hasMetaAppSecret &&
      hasMetaRedirectUri &&
      hasWebhookVerifyToken &&
      hasTokenEncryptionKey &&
      hasCronSecret,
  };
}
