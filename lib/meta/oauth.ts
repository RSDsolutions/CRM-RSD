import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import {
  DEFAULT_WORKSPACE_KEY,
  getMetaEncryptionKeyMaterial,
  getMetaOAuthConfig,
  META_OAUTH_MINIMAL_SCOPES,
} from './config';
import { encryptSecret, generateSecureRandomHex, sha256Hex } from './crypto';
import { metaGraphRequest } from './graph-client';
import { syncMetaAuthorizedAssets } from './assets';
import { MetaConnectionPublic } from '@/types/database.types';
import { CONNECTION_PUBLIC_COLUMNS, disconnectMetaConnection } from './tokens';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos

/**
 * Inicia el flujo OAuth con Meta generando un `state` criptográfico de un solo uso almacenado hasheado en BD.
 */
export async function createMetaOAuthAuthorizationUrl(params: {
  userId: string;
  redirectAfter?: string;
  workspaceKey?: string;
}): Promise<{ authorizationUrl: string }> {
  const oauthCfg = getMetaOAuthConfig();
  const admin = createAdminClient();

  const rawState = generateSecureRandomHex(32);
  const stateHash = sha256Hex(rawState);
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString();

  const { error } = await admin.from('meta_oauth_states').insert([
    {
      workspace_key: params.workspaceKey || DEFAULT_WORKSPACE_KEY,
      state_hash: stateHash,
      user_id: params.userId,
      redirect_after: params.redirectAfter || '/advertising/integraciones',
      expires_at: expiresAt,
    },
  ]);

  if (error) {
    throw new Error(`No se pudo iniciar la sesión OAuth de Meta: ${error.message}`);
  }

  const dialogUrl = new URL(`https://www.facebook.com/${oauthCfg.graphVersion}/dialog/oauth`);
  dialogUrl.searchParams.set('client_id', oauthCfg.appId);
  dialogUrl.searchParams.set('redirect_uri', oauthCfg.redirectUri);
  dialogUrl.searchParams.set('state', rawState);
  dialogUrl.searchParams.set('response_type', 'code');
  dialogUrl.searchParams.set('scope', META_OAUTH_MINIMAL_SCOPES.join(','));

  return { authorizationUrl: dialogUrl.toString() };
}

/**
 * Valida y consume el `state` OAuth (anti-CSRF y anti-replay).
 */
export async function consumeMetaOAuthState(
  rawState: string
): Promise<{ userId: string; workspaceKey: string; redirectAfter: string }> {
  if (!rawState || rawState.trim().length < 32) {
    throw new Error('INVALID_STATE: Parámetro state ausente o inválido.');
  }

  const admin = createAdminClient();
  const stateHash = sha256Hex(rawState.trim());
  const nowIso = new Date().toISOString();

  const { data: stateRow, error } = await admin
    .from('meta_oauth_states')
    .select('id, user_id, workspace_key, redirect_after, expires_at, consumed_at')
    .eq('state_hash', stateHash)
    .maybeSingle();

  if (error || !stateRow) {
    throw new Error('INVALID_STATE: El parámetro state no corresponde a una solicitud válida.');
  }

  if (stateRow.consumed_at) {
    throw new Error('REPLAY_STATE: Este enlace de autorización OAuth ya fue utilizado.');
  }

  if (new Date(stateRow.expires_at).getTime() <= Date.now()) {
    throw new Error('EXPIRED_STATE: La solicitud de autorización OAuth expiró. Intenta nuevamente.');
  }

  // Marcar como consumido de forma atómica
  const { data: updated, error: consumeErr } = await admin
    .from('meta_oauth_states')
    .update({ consumed_at: nowIso })
    .eq('id', stateRow.id)
    .is('consumed_at', null)
    .select('id')
    .maybeSingle();

  if (consumeErr || !updated) {
    throw new Error('REPLAY_STATE: No se pudo consumir el state de forma exclusiva.');
  }

  return {
    userId: stateRow.user_id,
    workspaceKey: stateRow.workspace_key || DEFAULT_WORKSPACE_KEY,
    redirectAfter: stateRow.redirect_after || '/advertising/integraciones',
  };
}

/**
 * Intercambia el código OAuth por short-lived token, lo promueve a long-lived (~60 días),
 * verifica permisos vía /debug_token, guarda cifrado en BD y descubre activos autorizados.
 */
export async function completeMetaOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{
  connection: MetaConnectionPublic;
  redirectAfter: string;
  assetsSummary: { pages: number; adAccounts: number };
}> {
  const stateInfo = await consumeMetaOAuthState(params.state);
  const oauthCfg = getMetaOAuthConfig();
  const { currentKey } = getMetaEncryptionKeyMaterial();

  // 1. Intercambiar code -> short-lived user token
  const shortRes = await metaGraphRequest<{
    access_token: string;
    token_type?: string;
    expires_in?: number;
  }>('/oauth/access_token', {
    method: 'GET',
    params: {
      client_id: oauthCfg.appId,
      client_secret: oauthCfg.appSecret,
      redirect_uri: oauthCfg.redirectUri,
      code: params.code,
    },
  });

  if (!shortRes.data.access_token) {
    throw new Error('Meta no devolvió un access_token válido al intercambiar el código OAuth.');
  }

  let finalToken = shortRes.data.access_token;
  let finalExpiresIn = shortRes.data.expires_in ?? 3600;
  let tokenType = 'short_lived_user';

  // 2. Intercambiar por Long-Lived User Token (~60 días) cuando sea posible
  try {
    const longRes = await metaGraphRequest<{
      access_token?: string;
      expires_in?: number;
    }>('/oauth/access_token', {
      method: 'GET',
      params: {
        grant_type: 'fb_exchange_token',
        client_id: oauthCfg.appId,
        client_secret: oauthCfg.appSecret,
        fb_exchange_token: shortRes.data.access_token,
      },
    });
    if (longRes.data.access_token) {
      finalToken = longRes.data.access_token;
      finalExpiresIn = longRes.data.expires_in ?? 60 * 24 * 3600;
      tokenType = 'long_lived_user';
    }
  } catch {
    // Si Meta no permite exchange en este flujo, conservar el token válido actual
  }

  // 3. Consultar identidad del usuario y debug_token para scopes y expiraciones reales
  const [meRes, debugRes] = await Promise.all([
    metaGraphRequest<{ id?: string; name?: string }>('/me', {
      method: 'GET',
      accessToken: finalToken,
      params: { fields: 'id,name' },
    }),
    metaGraphRequest<{
      data?: {
        is_valid?: boolean;
        scopes?: string[];
        expires_at?: number;
        data_access_expires_at?: number;
      };
    }>('/debug_token', {
      method: 'GET',
      accessToken: `${oauthCfg.appId}|${oauthCfg.appSecret}`,
      params: { input_token: finalToken },
    }),
  ]);

  const debugInfo = debugRes.data.data;
  const expiresAt =
    debugInfo?.expires_at && debugInfo.expires_at > 0
      ? new Date(debugInfo.expires_at * 1000).toISOString()
      : new Date(Date.now() + finalExpiresIn * 1000).toISOString();
  const dataAccessExpiresAt =
    debugInfo?.data_access_expires_at && debugInfo.data_access_expires_at > 0
      ? new Date(debugInfo.data_access_expires_at * 1000).toISOString()
      : null;

  // 4. Desconectar conexión previa y registrar la nueva con token cifrado AES-256-GCM
  await disconnectMetaConnection(stateInfo.workspaceKey);

  const admin = createAdminClient();
  const encryptedToken = encryptSecret(finalToken, currentKey);

  const { data: inserted, error: insertErr } = await admin
    .from('meta_connections')
    .insert([
      {
        workspace_key: stateInfo.workspaceKey,
        connection_mode: 'oauth',
        meta_app_id: oauthCfg.appId,
        meta_user_id: meRes.data.id || null,
        meta_user_name: meRes.data.name || null,
        access_token_encrypted: encryptedToken,
        encryption_key_version: 1,
        token_type: tokenType,
        granted_scopes: Array.isArray(debugInfo?.scopes) ? debugInfo.scopes : [],
        token_expires_at: expiresAt,
        data_access_expires_at: dataAccessExpiresAt,
        last_verified_at: new Date().toISOString(),
        status: 'active',
        connected_by: stateInfo.userId,
      },
    ])
    .select(CONNECTION_PUBLIC_COLUMNS)
    .single();

  if (insertErr || !inserted) {
    throw new Error(`No se pudo guardar la conexión Meta: ${insertErr?.message}`);
  }

  // 5. Descubrir activos autorizados (Páginas y Cuentas Publicitarias)
  const assetsSummary = await syncMetaAuthorizedAssets({
    connectionId: inserted.id,
    accessToken: finalToken,
    workspaceKey: stateInfo.workspaceKey,
  });

  return {
    connection: inserted as MetaConnectionPublic,
    redirectAfter: stateInfo.redirectAfter,
    assetsSummary,
  };
}

/**
 * Conecta el CRM mediante un System User Token de Meta Business Portfolio (recomendado para operación desatendida).
 * Valida el token con /debug_token antes de persistirlo cifrado.
 */
export async function connectWithMetaSystemUserToken(params: {
  rawToken: string;
  userId: string;
  businessName?: string;
  workspaceKey?: string;
}): Promise<{
  connection: MetaConnectionPublic;
  assetsSummary: { pages: number; adAccounts: number };
}> {
  const token = params.rawToken.trim();
  if (token.length < 30) {
    throw new Error('El System User Token ingresado es demasiado corto o inválido.');
  }

  const oauthCfg = getMetaOAuthConfig();
  const { currentKey } = getMetaEncryptionKeyMaterial();
  const workspaceKey = params.workspaceKey || DEFAULT_WORKSPACE_KEY;

  // Validar token real contra Meta API antes de aceptar la conexión
  const [meRes, debugRes] = await Promise.all([
    metaGraphRequest<{ id?: string; name?: string }>('/me', {
      method: 'GET',
      accessToken: token,
      params: { fields: 'id,name' },
    }),
    metaGraphRequest<{
      data?: {
        is_valid?: boolean;
        type?: string;
        app_id?: string;
        scopes?: string[];
        expires_at?: number;
        data_access_expires_at?: number;
      };
    }>('/debug_token', {
      method: 'GET',
      accessToken: `${oauthCfg.appId}|${oauthCfg.appSecret}`,
      params: { input_token: token },
    }),
  ]);

  const debugInfo = debugRes.data.data;
  if (!debugInfo?.is_valid) {
    throw new Error('Meta rechazó el token proporcionado (is_valid = false). Verifica que no esté revocado.');
  }

  const expiresAt =
    debugInfo.expires_at && debugInfo.expires_at > 0
      ? new Date(debugInfo.expires_at * 1000).toISOString()
      : null;
  const dataAccessExpiresAt =
    debugInfo.data_access_expires_at && debugInfo.data_access_expires_at > 0
      ? new Date(debugInfo.data_access_expires_at * 1000).toISOString()
      : null;

  await disconnectMetaConnection(workspaceKey);

  const admin = createAdminClient();
  const encryptedToken = encryptSecret(token, currentKey);

  const { data: inserted, error } = await admin
    .from('meta_connections')
    .insert([
      {
        workspace_key: workspaceKey,
        connection_mode: 'system_user',
        meta_app_id: debugInfo.app_id || oauthCfg.appId,
        meta_user_id: meRes.data.id || null,
        meta_user_name: meRes.data.name || 'System User RSD',
        business_name: params.businessName?.trim() || 'RSDSOLUTIONS S.A.S.',
        access_token_encrypted: encryptedToken,
        encryption_key_version: 1,
        token_type: debugInfo.type || 'SYSTEM_USER',
        granted_scopes: Array.isArray(debugInfo.scopes) ? debugInfo.scopes : [],
        token_expires_at: expiresAt,
        data_access_expires_at: dataAccessExpiresAt,
        last_verified_at: new Date().toISOString(),
        status: 'active',
        connected_by: params.userId,
      },
    ])
    .select(CONNECTION_PUBLIC_COLUMNS)
    .single();

  if (error || !inserted) {
    throw new Error(`No se pudo registrar el System User Token: ${error?.message}`);
  }

  const assetsSummary = await syncMetaAuthorizedAssets({
    connectionId: inserted.id,
    accessToken: token,
    workspaceKey,
  });

  return {
    connection: inserted as MetaConnectionPublic,
    assetsSummary,
  };
}
