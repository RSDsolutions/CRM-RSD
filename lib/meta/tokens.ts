import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import {
  DEFAULT_WORKSPACE_KEY,
  getMetaEncryptionKeyMaterial,
  getMetaOAuthConfig,
} from './config';
import { decryptSecret, encryptSecret } from './crypto';
import { metaGraphRequest, MetaGraphApiError } from './graph-client';
import { MetaConnectionPublic, MetaConnectionStatus } from '@/types/database.types';
import { sanitizeForLog } from './hashing';

export const CONNECTION_PUBLIC_COLUMNS =
  'id, workspace_key, connection_mode, meta_app_id, meta_user_id, meta_user_name, business_id, business_name, token_type, granted_scopes, token_expires_at, data_access_expires_at, last_verified_at, status, last_error_code, last_error_message, connected_by, disconnected_at, created_at, updated_at';

export interface ActiveConnectionWithToken {
  connection: MetaConnectionPublic;
  accessToken: string;
}

/**
 * Obtiene el resumen público (SIN token) de la última conexión Meta del workspace.
 */
export async function getMetaConnectionPublic(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<MetaConnectionPublic | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('meta_connections')
    .select(CONNECTION_PUBLIC_COLUMNS)
    .eq('workspace_key', workspaceKey)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as MetaConnectionPublic | null) ?? null;
}

/**
 * Obtiene la conexión activa y descifra su token EXCLUSIVAMENTE en backend.
 * Si el token fue cifrado con la clave anterior, realiza re-cifrado transparente (rotación).
 */
export async function getActiveConnectionWithToken(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<ActiveConnectionWithToken | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('meta_connections')
    .select(`${CONNECTION_PUBLIC_COLUMNS}, access_token_encrypted, encryption_key_version`)
    .eq('workspace_key', workspaceKey)
    .in('status', ['active', 'expiring_soon'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data || !data.access_token_encrypted) {
    return null;
  }

  const { currentKey, previousKey } = getMetaEncryptionKeyMaterial();
  const decrypted = decryptSecret(data.access_token_encrypted, currentKey, previousKey);

  if (decrypted.usedPreviousKey) {
    const rotatedEnvelope = encryptSecret(decrypted.plaintext, currentKey);
    await admin
      .from('meta_connections')
      .update({
        access_token_encrypted: rotatedEnvelope,
        encryption_key_version: Number(data.encryption_key_version || 1) + 1,
      })
      .eq('id', data.id);
  }

  const { access_token_encrypted: _ignored, encryption_key_version: _ver, ...publicFields } = data;

  return {
    connection: publicFields as MetaConnectionPublic,
    accessToken: decrypted.plaintext,
  };
}

/**
 * Obtiene el token descifrado de una Página específica (o fallback al System User Token).
 */
export async function getPageAccessToken(
  metaPageId: string,
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<{ token: string; connectionId: string } | null> {
  const admin = createAdminClient();
  const { currentKey, previousKey } = getMetaEncryptionKeyMaterial();

  const { data: asset } = await admin
    .from('meta_assets')
    .select('id, connection_id, access_token_encrypted, encryption_key_version')
    .eq('workspace_key', workspaceKey)
    .eq('asset_type', 'page')
    .eq('meta_asset_id', metaPageId)
    .maybeSingle();

  if (asset?.access_token_encrypted) {
    const decrypted = decryptSecret(asset.access_token_encrypted, currentKey, previousKey);
    if (decrypted.usedPreviousKey) {
      const rotated = encryptSecret(decrypted.plaintext, currentKey);
      await admin
        .from('meta_assets')
        .update({
          access_token_encrypted: rotated,
          encryption_key_version: Number(asset.encryption_key_version || 1) + 1,
        })
        .eq('id', asset.id);
    }
    return { token: decrypted.plaintext, connectionId: asset.connection_id };
  }

  // Fallback para conexiones en modo system_user donde el System User Token tiene acceso directo a la página
  const active = await getActiveConnectionWithToken(workspaceKey);
  if (active && active.connection.connection_mode === 'system_user') {
    return { token: active.accessToken, connectionId: active.connection.id };
  }

  return null;
}

/**
 * Inspecciona la validez del token activo llamando a /debug_token de Meta Graph API.
 * Detecta tokens expirados, revocados o próximos a vencer (< 7 días).
 */
export async function verifyActiveTokenHealth(workspaceKey = DEFAULT_WORKSPACE_KEY): Promise<{
  isValid: boolean;
  status: MetaConnectionStatus;
  scopes: string[];
  expiresAt: string | null;
  dataAccessExpiresAt: string | null;
  errorMessage?: string;
}> {
  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    return {
      isValid: false,
      status: 'disconnected',
      scopes: [],
      expiresAt: null,
      dataAccessExpiresAt: null,
      errorMessage: 'No existe ninguna conexión Meta activa.',
    };
  }

  const admin = createAdminClient();
  const { appId, appSecret } = getMetaOAuthConfig();
  const appAccessToken = `${appId}|${appSecret}`;

  try {
    const res = await metaGraphRequest<{
      data?: {
        is_valid?: boolean;
        scopes?: string[];
        expires_at?: number;
        data_access_expires_at?: number;
        error?: { code?: number; message?: string };
      };
    }>('/debug_token', {
      method: 'GET',
      accessToken: appAccessToken,
      params: { input_token: active.accessToken },
    });

    const info = res.data.data;
    const isValid = Boolean(info?.is_valid);
    const expiresAt =
      info?.expires_at && info.expires_at > 0
        ? new Date(info.expires_at * 1000).toISOString()
        : null;
    const dataAccessExpiresAt =
      info?.data_access_expires_at && info.data_access_expires_at > 0
        ? new Date(info.data_access_expires_at * 1000).toISOString()
        : null;
    const scopes = Array.isArray(info?.scopes) ? info.scopes : active.connection.granted_scopes;

    let nextStatus: MetaConnectionStatus = 'active';
    let errorMsg: string | null = null;
    let errorCode: string | null = null;

    if (!isValid) {
      nextStatus = info?.error?.code === 190 ? 'revoked' : 'expired';
      errorCode = info?.error?.code ? String(info.error.code) : 'INVALID_TOKEN';
      errorMsg = sanitizeForLog(
        info?.error?.message || 'El token de Meta dejó de ser válido o fue revocado.'
      );
    } else if (expiresAt) {
      const msLeft = new Date(expiresAt).getTime() - Date.now();
      if (msLeft <= 0) {
        nextStatus = 'expired';
      } else if (msLeft < 7 * 24 * 60 * 60 * 1000) {
        nextStatus = 'expiring_soon';
      }
    }

    await admin
      .from('meta_connections')
      .update({
        status: nextStatus,
        granted_scopes: scopes,
        token_expires_at: expiresAt,
        data_access_expires_at: dataAccessExpiresAt,
        last_verified_at: new Date().toISOString(),
        last_error_code: errorCode,
        last_error_message: errorMsg,
      })
      .eq('id', active.connection.id);

    return {
      isValid,
      status: nextStatus,
      scopes,
      expiresAt,
      dataAccessExpiresAt,
      errorMessage: errorMsg ?? undefined,
    };
  } catch (err) {
    const isAuthErr = err instanceof MetaGraphApiError && err.category === 'auth_revoked';
    const nextStatus: MetaConnectionStatus = isAuthErr ? 'revoked' : 'error';
    const safeMsg = sanitizeForLog(err instanceof Error ? err.message : 'Error verificando token Meta');

    await admin
      .from('meta_connections')
      .update({
        status: nextStatus,
        last_verified_at: new Date().toISOString(),
        last_error_code: err instanceof MetaGraphApiError && err.code ? String(err.code) : 'VERIFY_ERROR',
        last_error_message: safeMsg,
      })
      .eq('id', active.connection.id);

    return {
      isValid: false,
      status: nextStatus,
      scopes: active.connection.granted_scopes,
      expiresAt: active.connection.token_expires_at,
      dataAccessExpiresAt: active.connection.data_access_expires_at,
      errorMessage: safeMsg,
    };
  }
}

/**
 * Desconecta limpiamente la integración activa, limpiando tokens cifrados almacenados.
 */
export async function disconnectMetaConnection(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<{ disconnectedCount: number }> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data: activeConns } = await admin
    .from('meta_connections')
    .select('id')
    .eq('workspace_key', workspaceKey)
    .neq('status', 'disconnected');

  const ids = (activeConns || []).map((c) => c.id);
  if (ids.length === 0) return { disconnectedCount: 0 };

  // Limpiar tokens de página y marcar assets como no seleccionados
  await admin
    .from('meta_assets')
    .update({
      access_token_encrypted: null,
      is_selected: false,
      webhook_subscribed: false,
    })
    .in('connection_id', ids);

  // Marcar conexión como desconectada y reemplazar sobre cifrado por marcador vacío revocado
  await admin
    .from('meta_connections')
    .update({
      status: 'disconnected',
      access_token_encrypted: 'REVOKED',
      disconnected_at: nowIso,
      last_error_code: null,
      last_error_message: null,
    })
    .in('id', ids);

  return { disconnectedCount: ids.length };
}
