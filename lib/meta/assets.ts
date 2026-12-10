import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY, getMetaEncryptionKeyMaterial } from './config';
import { encryptSecret } from './crypto';
import { metaGraphPaginate, metaGraphRequest } from './graph-client';
import { getActiveConnectionWithToken, getPageAccessToken } from './tokens';
import { MetaAdAccount, MetaAssetPublic } from '@/types/database.types';

export const ASSET_PUBLIC_COLUMNS =
  'id, workspace_key, connection_id, asset_type, meta_asset_id, name, category, is_selected, webhook_subscribed, webhook_subscribed_fields, metadata, last_synced_at, created_at, updated_at';

interface MetaPageApiNode {
  id: string;
  name: string;
  category?: string;
  access_token?: string;
  instagram_business_account?: {
    id: string;
    username?: string;
    name?: string;
  };
}

interface MetaAdAccountApiNode {
  id: string; // ej. act_123456
  account_id: string;
  name: string;
  account_status?: number;
  currency?: string;
  timezone_name?: string;
  timezone_offset_hours_utc?: number;
}

/**
 * Recupera páginas (/me/accounts), cuentas de Instagram vinculadas y cuentas publicitarias (/me/adaccounts)
 * autorizadas por el token activo, cifrando los Page Access Tokens en servidor.
 */
export async function syncMetaAuthorizedAssets(params: {
  connectionId: string;
  accessToken: string;
  workspaceKey?: string;
}): Promise<{ pages: number; adAccounts: number }> {
  const workspaceKey = params.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const admin = createAdminClient();
  const { currentKey } = getMetaEncryptionKeyMaterial();
  const nowIso = new Date().toISOString();

  let pagesCount = 0;
  let adAccountsCount = 0;

  // 1. Páginas de Facebook (e Instagram Business Account vinculada si existe)
  try {
    const pagesRes = await metaGraphPaginate<MetaPageApiNode>('/me/accounts', {
      accessToken: params.accessToken,
      params: {
        fields: 'id,name,category,access_token,instagram_business_account{id,username,name}',
        limit: 100,
      },
      maxPages: 5,
    });

    for (const page of pagesRes.items) {
      const encryptedPageToken = page.access_token
        ? encryptSecret(page.access_token, currentKey)
        : null;

      await admin.from('meta_assets').upsert(
        {
          workspace_key: workspaceKey,
          connection_id: params.connectionId,
          asset_type: 'page',
          meta_asset_id: String(page.id),
          name: page.name || `Página ${page.id}`,
          category: page.category || null,
          access_token_encrypted: encryptedPageToken,
          encryption_key_version: 1,
          metadata: page.instagram_business_account
            ? { instagram_business_account_id: page.instagram_business_account.id }
            : {},
          last_synced_at: nowIso,
        },
        { onConflict: 'workspace_key,asset_type,meta_asset_id' }
      );
      pagesCount += 1;

      if (page.instagram_business_account?.id) {
        await admin.from('meta_assets').upsert(
          {
            workspace_key: workspaceKey,
            connection_id: params.connectionId,
            asset_type: 'instagram_account',
            meta_asset_id: String(page.instagram_business_account.id),
            name:
              page.instagram_business_account.username ||
              page.instagram_business_account.name ||
              `IG ${page.instagram_business_account.id}`,
            category: 'Instagram Business',
            access_token_encrypted: null,
            metadata: { linked_page_id: String(page.id) },
            last_synced_at: nowIso,
          },
          { onConflict: 'workspace_key,asset_type,meta_asset_id' }
        );
      }
    }
  } catch (err) {
    console.warn('Advertencia recuperando páginas de Meta:', err instanceof Error ? err.message : err);
  }

  // 2. Cuentas Publicitarias (/me/adaccounts)
  try {
    const accountsRes = await metaGraphPaginate<MetaAdAccountApiNode>('/me/adaccounts', {
      accessToken: params.accessToken,
      params: {
        fields: 'id,account_id,name,account_status,currency,timezone_name,timezone_offset_hours_utc',
        limit: 100,
      },
      maxPages: 5,
    });

    for (const acc of accountsRes.items) {
      const metaId = acc.id.startsWith('act_') ? acc.id : `act_${acc.account_id || acc.id}`;
      const numericId = acc.account_id || metaId.replace(/^act_/, '');

      await admin.from('meta_ad_accounts').upsert(
        {
          workspace_key: workspaceKey,
          connection_id: params.connectionId,
          meta_ad_account_id: metaId,
          account_numeric_id: String(numericId),
          name: acc.name || metaId,
          account_status: acc.account_status ?? null,
          currency: acc.currency || 'USD',
          timezone_name: acc.timezone_name || null,
          timezone_offset_hours: acc.timezone_offset_hours_utc ?? null,
          last_synced_at: nowIso,
        },
        { onConflict: 'workspace_key,meta_ad_account_id' }
      );
      adAccountsCount += 1;
    }
  } catch (err) {
    console.warn(
      'Advertencia recuperando cuentas publicitarias de Meta:',
      err instanceof Error ? err.message : err
    );
  }

  return { pages: pagesCount, adAccounts: adAccountsCount };
}

/**
 * Lista activos públicos (sin tokens) y cuentas publicitarias para la UI administrativa.
 */
export async function listMetaAssetsAndAccounts(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<{
  assets: MetaAssetPublic[];
  adAccounts: MetaAdAccount[];
}> {
  const admin = createAdminClient();
  const [{ data: assets }, { data: adAccounts }] = await Promise.all([
    admin
      .from('meta_assets')
      .select(ASSET_PUBLIC_COLUMNS)
      .eq('workspace_key', workspaceKey)
      .order('asset_type', { ascending: true })
      .order('name', { ascending: true }),
    admin
      .from('meta_ad_accounts')
      .select('*')
      .eq('workspace_key', workspaceKey)
      .order('name', { ascending: true }),
  ]);

  return {
    assets: (assets as MetaAssetPublic[]) || [],
    adAccounts: (adAccounts as MetaAdAccount[]) || [],
  };
}

/**
 * Suscribe una Página seleccionada al campo `leadgen` del Webhook de la App.
 * Ejecuta POST /{page_id}/subscribed_apps?subscribed_fields=leadgen con el Page Access Token.
 */
export async function subscribeMetaPageToLeadgen(
  metaPageId: string,
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<{ subscribed: boolean; formsSynced: number }> {
  const pageAuth = await getPageAccessToken(metaPageId, workspaceKey);
  if (!pageAuth) {
    throw new Error(
      `No existe un Page Access Token disponible para la página ${metaPageId}. Reconecta OAuth o asigna la página al System User.`
    );
  }

  const res = await metaGraphRequest<{ success?: boolean }>(
    `/${encodeURIComponent(metaPageId)}/subscribed_apps`,
    {
      method: 'POST',
      accessToken: pageAuth.token,
      params: { subscribed_fields: 'leadgen' },
    }
  );

  if (!res.data.success) {
    throw new Error('Meta no confirmó la suscripción de la página al webhook leadgen.');
  }

  const admin = createAdminClient();
  await admin
    .from('meta_assets')
    .update({
      is_selected: true,
      webhook_subscribed: true,
      webhook_subscribed_fields: ['leadgen'],
      last_synced_at: new Date().toISOString(),
    })
    .eq('workspace_key', workspaceKey)
    .eq('asset_type', 'page')
    .eq('meta_asset_id', metaPageId);

  const formsSynced = await syncLeadFormsForPage(metaPageId, workspaceKey);
  return { subscribed: true, formsSynced };
}

/**
 * Sincroniza los Formularios Instantáneos (`/{page_id}/leadgen_forms`) de una Página.
 */
export async function syncLeadFormsForPage(
  metaPageId: string,
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<number> {
  const pageAuth = await getPageAccessToken(metaPageId, workspaceKey);
  if (!pageAuth) return 0;

  const admin = createAdminClient();
  const { data: asset } = await admin
    .from('meta_assets')
    .select('id')
    .eq('workspace_key', workspaceKey)
    .eq('asset_type', 'page')
    .eq('meta_asset_id', metaPageId)
    .maybeSingle();

  const formsRes = await metaGraphPaginate<{
    id: string;
    name?: string;
    status?: string;
    locale?: string;
    leads_count?: number;
    questions?: Array<Record<string, unknown>>;
  }>(`/${encodeURIComponent(metaPageId)}/leadgen_forms`, {
    accessToken: pageAuth.token,
    params: {
      fields: 'id,name,status,locale,leads_count,questions',
      limit: 50,
    },
    maxPages: 5,
  });

  for (const form of formsRes.items) {
    await admin.from('meta_forms').upsert(
      {
        workspace_key: workspaceKey,
        page_asset_id: asset?.id || null,
        meta_page_id: metaPageId,
        meta_form_id: String(form.id),
        name: form.name || `Formulario ${form.id}`,
        status: form.status || 'ACTIVE',
        locale: form.locale || null,
        questions: Array.isArray(form.questions) ? form.questions : [],
        leads_count_meta: form.leads_count ?? null,
        is_active: (form.status || 'ACTIVE').toUpperCase() === 'ACTIVE',
      },
      { onConflict: 'workspace_key,meta_form_id' }
    );
  }

  return formsRes.items.length;
}

/**
 * Fuerza re-sincronización de activos usando el token activo actual.
 */
export async function refreshMetaAssetsFromActiveConnection(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<{ pages: number; adAccounts: number }> {
  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    throw new Error('No hay una conexión Meta activa. Conecta primero tu cuenta en Integraciones.');
  }
  return syncMetaAuthorizedAssets({
    connectionId: active.connection.id,
    accessToken: active.accessToken,
    workspaceKey,
  });
}
