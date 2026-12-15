import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import {
  metaGraphRequest,
  metaGraphUploadMultipart,
  MetaGraphApiError,
} from './graph-client';
import { getActiveConnectionWithToken, getPageAccessToken } from './tokens';
import { sanitizeForLog } from './hashing';
import {
  BudgetGuardrailsConfig,
  buildMetaAdCreativePayload,
  buildMetaAdSetCreatePayload,
  buildMetaCampaignCreatePayload,
  CreativeCarouselCardInput,
  DEFAULT_MAX_DAILY_BUDGET_USD,
  DEFAULT_MAX_LIFETIME_BUDGET_USD,
  MetaCampaignObjective,
  MetaCtaType,
  MetaDestinationType,
  MetaOptimizationGoal,
  MetaSpecialAdCategory,
  validateBudgetGuardrails,
} from './marketing-guardrails';

const MAX_AD_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function getWriteContext(workspaceKey = DEFAULT_WORKSPACE_KEY) {
  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    throw new Error(
      'No existe una conexión activa con Meta Ads. Configúrala primero en /advertising/integraciones.'
    );
  }

  const scopes = active.connection.granted_scopes || [];
  if (scopes.length > 0 && !scopes.includes('ads_management')) {
    throw new Error(
      'El token conectado no tiene el permiso ads_management requerido para crear o editar campañas en Meta Ads.'
    );
  }

  const admin = createAdminClient();
  const { data: settings } = await admin
    .from('meta_capi_settings')
    .select('max_daily_budget_usd, max_lifetime_budget_usd, allow_meta_writes')
    .eq('workspace_key', workspaceKey)
    .maybeSingle();

  const guardrails: BudgetGuardrailsConfig = {
    allowMetaWrites: settings?.allow_meta_writes !== false,
    maxDailyBudgetUsd: Number(settings?.max_daily_budget_usd ?? DEFAULT_MAX_DAILY_BUDGET_USD),
    maxLifetimeBudgetUsd: Number(
      settings?.max_lifetime_budget_usd ?? DEFAULT_MAX_LIFETIME_BUDGET_USD
    ),
  };

  return { admin, active, guardrails };
}

async function recordWriteAudit(params: {
  actorUserId: string;
  adAccountId?: string | null;
  suggestionId?: string | null;
  actionType: string;
  entityType: string;
  targetMetaId?: string | null;
  entityName?: string | null;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  metaResponse?: Record<string, unknown>;
  status: 'succeeded' | 'failed';
  errorMessage?: string | null;
  workspaceKey?: string;
}) {
  try {
    const admin = createAdminClient();
    await admin.from('meta_write_audit_logs').insert([
      {
        workspace_key: params.workspaceKey || DEFAULT_WORKSPACE_KEY,
        actor_user_id: params.actorUserId,
        ad_account_id: params.adAccountId ?? null,
        suggestion_id: params.suggestionId ?? null,
        action_type: params.actionType,
        entity_type: params.entityType,
        target_meta_id: params.targetMetaId ?? null,
        entity_name: params.entityName ?? null,
        before_state: params.beforeState ?? {},
        after_state: params.afterState ?? {},
        meta_response: params.metaResponse ?? {},
        status: params.status,
        error_message: params.errorMessage ? sanitizeForLog(params.errorMessage) : null,
      },
    ]);
  } catch (err) {
    console.error('[meta-write-audit] failed to persist audit log:', err);
  }
}

function formatMetaWriteError(err: unknown): string {
  if (err instanceof MetaGraphApiError) {
    if (err.subcode === 1815089) {
      return 'La Página de Facebook aún no ha aceptado los Términos de Servicio de Lead Ads. Acéptalos primero en https://www.facebook.com/ads/leadgen/tos y vuelve a intentar.';
    }
    if (err.subcode === 1885183) {
      return 'La App de Meta está en Modo Desarrollo. Cambia el interruptor superior de tu App en Meta for Developers a Modo Activo (Live / Público) para crear anuncios.';
    }
    const codePart = err.code ? ` (Meta code ${err.code}${err.subcode ? `/${err.subcode}` : ''})` : '';
    return sanitizeForLog(`${err.message}${codePart}`);
  }
  return sanitizeForLog(err instanceof Error ? err.message : 'Error ejecutando operación en Meta Ads.');
}

async function resolveSelectedAdAccount(adAccountDbId?: string, workspaceKey = DEFAULT_WORKSPACE_KEY) {
  const admin = createAdminClient();
  let query = admin
    .from('meta_ad_accounts')
    .select('id, meta_ad_account_id, name, currency')
    .eq('workspace_key', workspaceKey);

  if (adAccountDbId) {
    query = query.eq('id', adAccountDbId);
  } else {
    query = query.eq('is_selected', true);
  }

  const { data } = await query.order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (!data) {
    throw new Error(
      'No hay ninguna cuenta publicitaria seleccionada. Activa tu cuenta en /advertising/integraciones.'
    );
  }
  return data as { id: string; meta_ad_account_id: string; name: string; currency: string };
}

/**
 * 1. CREAR CAMPAÑA EN META (siempre PAUSED por seguridad financiera)
 */
export async function createMetaCampaignInApi(params: {
  actorUserId: string;
  adAccountDbId?: string;
  name: string;
  objective: MetaCampaignObjective;
  specialAdCategories?: MetaSpecialAdCategory[];
  budgetMode: 'CBO' | 'ABO';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  enableAdsetBudgetSharing?: boolean;
}) {
  const { admin, active, guardrails } = await getWriteContext();
  const account = await resolveSelectedAdAccount(params.adAccountDbId);

  const payload = buildMetaCampaignCreatePayload({
    name: params.name,
    objective: params.objective,
    specialAdCategories: params.specialAdCategories,
    budgetMode: params.budgetMode,
    dailyBudgetUsd: params.dailyBudgetUsd,
    lifetimeBudgetUsd: params.lifetimeBudgetUsd,
    enableAdsetBudgetSharing: params.enableAdsetBudgetSharing,
    guardrails,
  });

  try {
    const res = await metaGraphRequest<{ id?: string }>(
      `/${account.meta_ad_account_id}/campaigns`,
      {
        method: 'POST',
        accessToken: active.accessToken,
        body: payload,
        timeoutMs: 20_000,
      }
    );

    const newMetaCampaignId = res.data?.id;
    if (!newMetaCampaignId) {
      throw new Error('Meta no devolvió un ID de campaña confirmado.');
    }

    const nowIso = new Date().toISOString();
    const { data: saved } = await admin
      .from('meta_campaigns')
      .upsert(
        {
          workspace_key: DEFAULT_WORKSPACE_KEY,
          ad_account_id: account.id,
          meta_campaign_id: newMetaCampaignId,
          name: String(payload.name),
          objective: params.objective,
          status: 'PAUSED',
          effective_status: 'PAUSED',
          buying_type: 'AUCTION',
          daily_budget:
            params.budgetMode === 'CBO' && params.dailyBudgetUsd ? params.dailyBudgetUsd : null,
          lifetime_budget:
            params.budgetMode === 'CBO' && params.lifetimeBudgetUsd ? params.lifetimeBudgetUsd : null,
          meta_created_time: nowIso,
          meta_updated_time: nowIso,
          last_synced_at: nowIso,
          raw_metadata: { created_from_crm: true, budget_mode: params.budgetMode },
        },
        { onConflict: 'workspace_key,meta_campaign_id' }
      )
      .select('id, meta_campaign_id, name')
      .single();

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_campaign',
      entityType: 'campaign',
      targetMetaId: newMetaCampaignId,
      entityName: String(payload.name),
      beforeState: {},
      afterState: payload,
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return {
      success: true,
      campaignDbId: saved?.id as string | undefined,
      metaCampaignId: newMetaCampaignId,
      name: String(payload.name),
    };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_campaign',
      entityType: 'campaign',
      entityName: params.name,
      afterState: payload,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 2. MODIFICAR CAMPAÑA EN META (nombre, estado ACTIVE/PAUSED, presupuesto con guardrails)
 */
export async function updateMetaCampaignInApi(params: {
  actorUserId: string;
  metaCampaignId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  suggestionId?: string | null;
}) {
  const { admin, active, guardrails } = await getWriteContext();

  const { data: existing } = await admin
    .from('meta_campaigns')
    .select('id, ad_account_id, meta_campaign_id, name, status, effective_status, daily_budget, lifetime_budget')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('meta_campaign_id', params.metaCampaignId)
    .maybeSingle();

  if (!existing) {
    return { success: false, error: 'Campaña no encontrada en el CRM. Sincroniza campañas primero.' };
  }

  const budgetCheck = validateBudgetGuardrails({
    dailyBudgetUsd: params.dailyBudgetUsd,
    lifetimeBudgetUsd: params.lifetimeBudgetUsd,
    guardrails,
    requireBudget: false,
  });

  const payload: Record<string, unknown> = {};
  if (params.name !== undefined) {
    const clean = params.name.trim();
    if (clean.length < 3 || clean.length > 180) {
      return { success: false, error: 'El nombre de la campaña debe tener entre 3 y 180 caracteres.' };
    }
    payload.name = clean;
  }
  if (params.status) payload.status = params.status;
  if (budgetCheck.dailyBudgetCents !== undefined) payload.daily_budget = budgetCheck.dailyBudgetCents;
  if (budgetCheck.lifetimeBudgetCents !== undefined) payload.lifetime_budget = budgetCheck.lifetimeBudgetCents;

  if (Object.keys(payload).length === 0) {
    return { success: false, error: 'No se especificaron cambios válidos para aplicar.' };
  }

  const beforeState = {
    name: existing.name,
    status: existing.status,
    effective_status: existing.effective_status,
    daily_budget: existing.daily_budget,
    lifetime_budget: existing.lifetime_budget,
  };

  try {
    const res = await metaGraphRequest<{ success?: boolean }>(`/${params.metaCampaignId}`, {
      method: 'POST',
      accessToken: active.accessToken,
      body: payload,
      timeoutMs: 20_000,
    });

    if (res.data?.success !== true) {
      throw new Error('Meta no confirmó la modificación de la campaña (success != true).');
    }

    const dbUpdate: Record<string, unknown> = {
      meta_updated_time: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
    };
    if (payload.name) dbUpdate.name = payload.name;
    if (params.status) {
      dbUpdate.status = params.status;
      dbUpdate.effective_status = params.status;
    }
    if (params.dailyBudgetUsd !== undefined && params.dailyBudgetUsd !== null) {
      dbUpdate.daily_budget = params.dailyBudgetUsd;
    }
    if (params.lifetimeBudgetUsd !== undefined && params.lifetimeBudgetUsd !== null) {
      dbUpdate.lifetime_budget = params.lifetimeBudgetUsd;
    }

    await admin.from('meta_campaigns').update(dbUpdate).eq('id', existing.id);

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_campaign',
      entityType: 'campaign',
      targetMetaId: params.metaCampaignId,
      entityName: String(payload.name || existing.name),
      beforeState,
      afterState: payload,
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return { success: true };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_campaign',
      entityType: 'campaign',
      targetMetaId: params.metaCampaignId,
      entityName: existing.name,
      beforeState,
      afterState: payload,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 3. CREAR CONJUNTO DE ANUNCIOS (AD SET) EN META (siempre PAUSED)
 */
export async function createMetaAdSetInApi(params: {
  actorUserId: string;
  metaCampaignId: string;
  name: string;
  optimizationGoal: MetaOptimizationGoal;
  destinationType: MetaDestinationType;
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  startTimeIso?: string | null;
  endTimeIso?: string | null;
  countries: string[];
  ageMin?: number;
  ageMax?: number;
  genders?: number[];
  advantageAudience?: boolean;
  pageId?: string | null;
}) {
  const { admin, active, guardrails } = await getWriteContext();

  const { data: campaign } = await admin
    .from('meta_campaigns')
    .select('id, ad_account_id, meta_campaign_id, name, daily_budget, lifetime_budget')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('meta_campaign_id', params.metaCampaignId)
    .maybeSingle();

  if (!campaign) {
    return { success: false, error: 'La campaña padre seleccionada no existe en el CRM.' };
  }

  const account = await resolveSelectedAdAccount(campaign.ad_account_id);
  const campaignHasCboBudget =
    Number(campaign.daily_budget || 0) > 0 || Number(campaign.lifetime_budget || 0) > 0;

  let resolvedPageId = params.pageId?.trim() || null;
  if (!resolvedPageId) {
    const { data: page } = await admin
      .from('meta_assets')
      .select('meta_asset_id')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('asset_type', 'page')
      .order('webhook_subscribed', { ascending: false })
      .limit(1)
      .maybeSingle();
    resolvedPageId = page?.meta_asset_id || null;
  }

  const payload = buildMetaAdSetCreatePayload({
    name: params.name,
    metaCampaignId: params.metaCampaignId,
    optimizationGoal: params.optimizationGoal,
    destinationType: params.destinationType,
    dailyBudgetUsd: params.dailyBudgetUsd,
    lifetimeBudgetUsd: params.lifetimeBudgetUsd,
    startTimeIso: params.startTimeIso,
    endTimeIso: params.endTimeIso,
    countries: params.countries,
    ageMin: params.ageMin,
    ageMax: params.ageMax,
    genders: params.genders,
    advantageAudience: params.advantageAudience,
    pageId: resolvedPageId,
    campaignHasCboBudget,
    guardrails,
  });

  try {
    const res = await metaGraphRequest<{ id?: string }>(
      `/${account.meta_ad_account_id}/adsets`,
      {
        method: 'POST',
        accessToken: active.accessToken,
        body: payload,
        timeoutMs: 20_000,
      }
    );

    const newAdSetId = res.data?.id;
    if (!newAdSetId) {
      throw new Error('Meta no devolvió un ID de conjunto de anuncios confirmado.');
    }

    const nowIso = new Date().toISOString();
    const { data: saved } = await admin
      .from('meta_ad_sets')
      .upsert(
        {
          workspace_key: DEFAULT_WORKSPACE_KEY,
          ad_account_id: account.id,
          campaign_id: campaign.id,
          meta_adset_id: newAdSetId,
          meta_campaign_id: campaign.meta_campaign_id,
          name: String(payload.name),
          status: 'PAUSED',
          effective_status: 'PAUSED',
          optimization_goal: params.optimizationGoal,
          billing_event: 'IMPRESSIONS',
          daily_budget: !campaignHasCboBudget && params.dailyBudgetUsd ? params.dailyBudgetUsd : null,
          lifetime_budget:
            !campaignHasCboBudget && params.lifetimeBudgetUsd ? params.lifetimeBudgetUsd : null,
          targeting_summary: (payload.targeting as Record<string, unknown>) || {},
          start_time: params.startTimeIso || null,
          end_time: params.endTimeIso || null,
          last_synced_at: nowIso,
        },
        { onConflict: 'workspace_key,meta_adset_id' }
      )
      .select('id, meta_adset_id, name')
      .single();

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_adset',
      entityType: 'adset',
      targetMetaId: newAdSetId,
      entityName: String(payload.name),
      afterState: payload,
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return {
      success: true,
      adSetDbId: saved?.id as string | undefined,
      metaAdSetId: newAdSetId,
      name: String(payload.name),
    };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_adset',
      entityType: 'adset',
      entityName: params.name,
      afterState: payload,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 4. MODIFICAR CONJUNTO DE ANUNCIOS (AD SET) EN META
 */
export async function updateMetaAdSetInApi(params: {
  actorUserId: string;
  metaAdSetId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  suggestionId?: string | null;
}) {
  const { admin, active, guardrails } = await getWriteContext();

  const { data: existing } = await admin
    .from('meta_ad_sets')
    .select('id, ad_account_id, meta_adset_id, name, status, effective_status, daily_budget, lifetime_budget')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('meta_adset_id', params.metaAdSetId)
    .maybeSingle();

  if (!existing) {
    return { success: false, error: 'Conjunto de anuncios no encontrado en el CRM.' };
  }

  const budgetCheck = validateBudgetGuardrails({
    dailyBudgetUsd: params.dailyBudgetUsd,
    lifetimeBudgetUsd: params.lifetimeBudgetUsd,
    guardrails,
    requireBudget: false,
  });

  const payload: Record<string, unknown> = {};
  if (params.name !== undefined) {
    const clean = params.name.trim();
    if (clean.length < 3 || clean.length > 180) {
      return { success: false, error: 'El nombre del conjunto debe tener entre 3 y 180 caracteres.' };
    }
    payload.name = clean;
  }
  if (params.status) payload.status = params.status;
  if (budgetCheck.dailyBudgetCents !== undefined) payload.daily_budget = budgetCheck.dailyBudgetCents;
  if (budgetCheck.lifetimeBudgetCents !== undefined) payload.lifetime_budget = budgetCheck.lifetimeBudgetCents;

  if (Object.keys(payload).length === 0) {
    return { success: false, error: 'No se indicaron cambios válidos para el conjunto.' };
  }

  const beforeState = {
    name: existing.name,
    status: existing.status,
    effective_status: existing.effective_status,
    daily_budget: existing.daily_budget,
    lifetime_budget: existing.lifetime_budget,
  };

  try {
    const res = await metaGraphRequest<{ success?: boolean }>(`/${params.metaAdSetId}`, {
      method: 'POST',
      accessToken: active.accessToken,
      body: payload,
      timeoutMs: 20_000,
    });

    if (res.data?.success !== true) {
      throw new Error('Meta no confirmó la modificación del conjunto de anuncios.');
    }

    const dbUpdate: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
    if (payload.name) dbUpdate.name = payload.name;
    if (params.status) {
      dbUpdate.status = params.status;
      dbUpdate.effective_status = params.status;
    }
    if (params.dailyBudgetUsd !== undefined && params.dailyBudgetUsd !== null) {
      dbUpdate.daily_budget = params.dailyBudgetUsd;
    }
    if (params.lifetimeBudgetUsd !== undefined && params.lifetimeBudgetUsd !== null) {
      dbUpdate.lifetime_budget = params.lifetimeBudgetUsd;
    }

    await admin.from('meta_ad_sets').update(dbUpdate).eq('id', existing.id);

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_adset',
      entityType: 'adset',
      targetMetaId: params.metaAdSetId,
      entityName: String(payload.name || existing.name),
      beforeState,
      afterState: payload,
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return { success: true };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_adset',
      entityType: 'adset',
      targetMetaId: params.metaAdSetId,
      entityName: existing.name,
      beforeState,
      afterState: payload,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 5. SUBIR IMAGEN CREATIVA A LA CUENTA PUBLICITARIA DE META (/act_{id}/adimages)
 */
export async function uploadMetaAdImageToApi(params: {
  actorUserId: string;
  file: File;
  adAccountDbId?: string;
}) {
  const { active, guardrails } = await getWriteContext();
  if (!guardrails.allowMetaWrites) {
    return {
      success: false,
      error: 'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.',
    };
  }

  if (!params.file || params.file.size === 0) {
    return { success: false, error: 'Selecciona una imagen válida para subir.' };
  }
  if (params.file.size > MAX_AD_IMAGE_BYTES) {
    return { success: false, error: 'La imagen supera el máximo permitido de 8 MB.' };
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(params.file.type)) {
    return { success: false, error: 'Formato no permitido. Usa JPG, PNG o WEBP.' };
  }

  const account = await resolveSelectedAdAccount(params.adAccountDbId);
  const safeName = (params.file.name || 'creativo.png').replace(/[^A-Za-z0-9._-]/g, '_');

  const formData = new FormData();
  const buffer = await params.file.arrayBuffer();
  formData.append('filename', new Blob([buffer], { type: params.file.type }), safeName);

  try {
    const res = await metaGraphUploadMultipart<{
      images?: Record<string, { hash?: string; url?: string; name?: string }>;
    }>(`/${account.meta_ad_account_id}/adimages`, {
      accessToken: active.accessToken,
      formData,
      timeoutMs: 30_000,
    });

    const imagesMap = res.data?.images || {};
    const firstImg = Object.values(imagesMap)[0];
    if (!firstImg?.hash) {
      throw new Error('Meta no devolvió el image_hash esperado al subir la imagen.');
    }

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'upload_ad_image',
      entityType: 'ad_image',
      targetMetaId: firstImg.hash,
      entityName: safeName,
      afterState: { filename: safeName, bytes: params.file.size, mime: params.file.type },
      metaResponse: { hash: firstImg.hash, url: firstImg.url || null },
      status: 'succeeded',
    });

    return {
      success: true,
      imageHash: firstImg.hash,
      imageUrl: firstImg.url || null,
      filename: safeName,
    };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'upload_ad_image',
      entityType: 'ad_image',
      entityName: safeName,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 5B. SUBIR VIDEO CREATIVO A META POR URL (/act_{id}/advideos con file_url)
 * Evita límites de payload de Vercel al permitir que Meta descargue el video directo desde Supabase Storage.
 */
export async function uploadMetaAdVideoByUrlToApi(params: {
  actorUserId: string;
  fileUrl: string;
  title: string;
  adAccountDbId?: string;
}) {
  const { active, guardrails } = await getWriteContext();
  if (!guardrails.allowMetaWrites) {
    return {
      success: false,
      error: 'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.',
    };
  }

  const cleanUrl = params.fileUrl.trim();
  if (!cleanUrl.startsWith('https://')) {
    return { success: false, error: 'La URL pública del video debe usar HTTPS.' };
  }

  const account = await resolveSelectedAdAccount(params.adAccountDbId);

  try {
    const res = await metaGraphRequest<{ id?: string }>(`/${account.meta_ad_account_id}/advideos`, {
      method: 'POST',
      accessToken: active.accessToken,
      body: {
        file_url: cleanUrl,
        title: params.title.trim().slice(0, 120),
      },
      timeoutMs: 45_000,
    });

    const videoId = res.data?.id;
    if (!videoId) {
      throw new Error('Meta no devolvió un video_id confirmado al registrar el video.');
    }

    let thumbnailUrl: string | null = null;
    try {
      const thumbRes = await metaGraphRequest<{
        picture?: string;
        thumbnails?: { data?: Array<{ uri?: string; is_preferred?: boolean }> };
      }>(`/${videoId}`, {
        method: 'GET',
        accessToken: active.accessToken,
        params: { fields: 'picture,thumbnails' },
        timeoutMs: 12_000,
      });
      const preferred = thumbRes.data?.thumbnails?.data?.find((t) => t.is_preferred)?.uri;
      thumbnailUrl = preferred || thumbRes.data?.thumbnails?.data?.[0]?.uri || thumbRes.data?.picture || null;
    } catch {
      // Meta puede tardar unos segundos en transcodificar miniaturas; no bloquear el alta
    }

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'upload_ad_video',
      entityType: 'ad_video',
      targetMetaId: videoId,
      entityName: params.title.trim(),
      afterState: { file_url: cleanUrl },
      metaResponse: { id: videoId, thumbnail_url: thumbnailUrl },
      status: 'succeeded',
    });

    return {
      success: true,
      videoId,
      thumbnailUrl,
    };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'upload_ad_video',
      entityType: 'ad_video',
      entityName: params.title.trim(),
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 6. CREAR CREATIVO + ANUNCIO COMPLETO EN META (siempre PAUSED)
 */
export async function createMetaAdWithCreativeInApi(params: {
  actorUserId: string;
  metaAdSetId: string;
  adName: string;
  imageHash?: string | null;
  videoId?: string | null;
  videoThumbnailUrl?: string | null;
  carouselCards?: CreativeCarouselCardInput[];
  primaryText: string;
  headline: string;
  description?: string | null;
  destinationUrl?: string | null;
  callToActionType: MetaCtaType;
  leadGenFormId?: string | null;
  whatsappWelcomeMessage?: string | null;
  pageId?: string | null;
  instagramActorId?: string | null;
}) {
  const { admin, active, guardrails } = await getWriteContext();
  if (!guardrails.allowMetaWrites) {
    return {
      success: false,
      error: 'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.',
    };
  }

  const cleanAdName = params.adName.trim();
  if (cleanAdName.length < 3 || cleanAdName.length > 180) {
    return { success: false, error: 'El nombre del anuncio debe tener entre 3 y 180 caracteres.' };
  }

  const { data: adSet } = await admin
    .from('meta_ad_sets')
    .select('id, ad_account_id, campaign_id, meta_adset_id, meta_campaign_id, name')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('meta_adset_id', params.metaAdSetId)
    .maybeSingle();

  if (!adSet) {
    return { success: false, error: 'Conjunto de anuncios no encontrado en el CRM.' };
  }

  const account = await resolveSelectedAdAccount(adSet.ad_account_id);

  let pageId = params.pageId?.trim() || null;
  if (!pageId) {
    const { data: page } = await admin
      .from('meta_assets')
      .select('meta_asset_id')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('asset_type', 'page')
      .order('webhook_subscribed', { ascending: false })
      .limit(1)
      .maybeSingle();
    pageId = page?.meta_asset_id || null;
  }
  if (!pageId) {
    return {
      success: false,
      error: 'No hay una Página de Facebook conectada en /advertising/integraciones.',
    };
  }

  const creativePayload = buildMetaAdCreativePayload({
    name: `${cleanAdName} - Creative`,
    pageId,
    instagramActorId: params.instagramActorId,
    imageHash: params.imageHash,
    videoId: params.videoId,
    videoThumbnailUrl: params.videoThumbnailUrl,
    carouselCards: params.carouselCards,
    primaryText: params.primaryText,
    headline: params.headline,
    description: params.description,
    destinationUrl: params.destinationUrl,
    callToActionType: params.callToActionType,
    leadGenFormId: params.leadGenFormId,
    whatsappWelcomeMessage: params.whatsappWelcomeMessage,
  });

  try {
    // Paso 1: Crear AdCreative
    const creativeRes = await metaGraphRequest<{ id?: string }>(
      `/${account.meta_ad_account_id}/adcreatives`,
      {
        method: 'POST',
        accessToken: active.accessToken,
        body: creativePayload,
        timeoutMs: 25_000,
      }
    );

    const creativeId = creativeRes.data?.id;
    if (!creativeId) {
      throw new Error('Meta no devolvió un creative_id confirmado.');
    }

    // Paso 2: Crear Ad en estado PAUSED
    const adPayload = {
      name: cleanAdName,
      adset_id: adSet.meta_adset_id,
      creative: { creative_id: creativeId },
      status: 'PAUSED',
    };

    const adRes = await metaGraphRequest<{ id?: string }>(
      `/${account.meta_ad_account_id}/ads`,
      {
        method: 'POST',
        accessToken: active.accessToken,
        body: adPayload,
        timeoutMs: 25_000,
      }
    );

    const metaAdId = adRes.data?.id;
    if (!metaAdId) {
      throw new Error('Meta no devolvió un ID de anuncio confirmado.');
    }

    const nowIso = new Date().toISOString();
    await admin.from('meta_ads').upsert(
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        ad_account_id: account.id,
        campaign_id: adSet.campaign_id,
        adset_id: adSet.id,
        meta_ad_id: metaAdId,
        meta_adset_id: adSet.meta_adset_id,
        meta_campaign_id: adSet.meta_campaign_id,
        name: cleanAdName,
        status: 'PAUSED',
        effective_status: 'PAUSED',
        creative_id: creativeId,
        creative_summary: {
          headline: params.headline.trim(),
          primary_text: params.primaryText.trim(),
          image_hash: params.imageHash || params.carouselCards?.[0]?.imageHash || null,
          video_id: params.videoId || null,
          format: params.videoId
            ? 'video'
            : params.carouselCards && params.carouselCards.length >= 2
              ? 'carousel'
              : 'single_image',
          carousel_cards_count: params.carouselCards?.length || 0,
          cta: params.callToActionType,
          whatsapp_welcome_message: params.whatsappWelcomeMessage || null,
          destination_url: params.destinationUrl || null,
        },
        meta_form_id: params.leadGenFormId?.trim() || null,
        last_synced_at: nowIso,
      },
      { onConflict: 'workspace_key,meta_ad_id' }
    );

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_ad',
      entityType: 'ad',
      targetMetaId: metaAdId,
      entityName: cleanAdName,
      afterState: { creative_id: creativeId, ad_payload: adPayload },
      metaResponse: { creative: creativeRes.data, ad: adRes.data },
      status: 'succeeded',
    });

    return {
      success: true,
      metaAdId,
      creativeId,
      name: cleanAdName,
    };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: account.id,
      actionType: 'create_ad',
      entityType: 'ad',
      entityName: cleanAdName,
      afterState: { meta_adset_id: params.metaAdSetId, headline: params.headline },
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 7. PAUSAR / ACTIVAR / RENOMBRAR ANUNCIO EN META
 */
export async function updateMetaAdInApi(params: {
  actorUserId: string;
  metaAdId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
  suggestionId?: string | null;
}) {
  const { admin, active, guardrails } = await getWriteContext();
  if (!guardrails.allowMetaWrites) {
    return {
      success: false,
      error: 'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.',
    };
  }

  const { data: existing } = await admin
    .from('meta_ads')
    .select('id, ad_account_id, meta_ad_id, name, status, effective_status')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('meta_ad_id', params.metaAdId)
    .maybeSingle();

  if (!existing) {
    return { success: false, error: 'Anuncio no encontrado en el CRM.' };
  }

  const payload: Record<string, unknown> = {};
  if (params.name !== undefined) {
    const clean = params.name.trim();
    if (clean.length < 3 || clean.length > 180) {
      return { success: false, error: 'El nombre del anuncio debe tener entre 3 y 180 caracteres.' };
    }
    payload.name = clean;
  }
  if (params.status) payload.status = params.status;

  if (Object.keys(payload).length === 0) {
    return { success: false, error: 'No se indicaron cambios válidos para el anuncio.' };
  }

  const beforeState = {
    name: existing.name,
    status: existing.status,
    effective_status: existing.effective_status,
  };

  try {
    const res = await metaGraphRequest<{ success?: boolean }>(`/${params.metaAdId}`, {
      method: 'POST',
      accessToken: active.accessToken,
      body: payload,
      timeoutMs: 20_000,
    });

    if (res.data?.success !== true) {
      throw new Error('Meta no confirmó la actualización del anuncio.');
    }

    const dbUpdate: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
    if (payload.name) dbUpdate.name = payload.name;
    if (params.status) {
      dbUpdate.status = params.status;
      dbUpdate.effective_status = params.status;
    }

    await admin.from('meta_ads').update(dbUpdate).eq('id', existing.id);

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_ad',
      entityType: 'ad',
      targetMetaId: params.metaAdId,
      entityName: String(payload.name || existing.name),
      beforeState,
      afterState: payload,
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return { success: true };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      adAccountId: existing.ad_account_id,
      suggestionId: params.suggestionId ?? null,
      actionType: 'update_ad',
      entityType: 'ad',
      targetMetaId: params.metaAdId,
      entityName: existing.name,
      beforeState,
      afterState: payload,
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}

/**
 * 8. CREAR FORMULARIO INSTANTÁNEO DE LEAD ADS EN LA PÁGINA DE FACEBOOK (/{page_id}/leadgen_forms)
 */
export async function createMetaLeadFormInApi(params: {
  actorUserId: string;
  pageId: string;
  name: string;
  privacyPolicyUrl: string;
  followUpActionUrl?: string | null;
  introTitle?: string;
  introBody?: string;
  customQuestions?: Array<{ key: string; label: string; options: string[] }>;
}) {
  const { admin, guardrails } = await getWriteContext();
  if (!guardrails.allowMetaWrites) {
    return {
      success: false,
      error: 'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.',
    };
  }

  const pageTokenInfo = await getPageAccessToken(params.pageId);
  if (!pageTokenInfo) {
    return {
      success: false,
      error: 'No se encontró un token de acceso válido para la Página seleccionada.',
    };
  }

  const questions: Record<string, unknown>[] = [
    { type: 'FULL_NAME', key: 'full_name' },
    { type: 'PHONE', key: 'phone_number' },
    { type: 'EMAIL', key: 'email' },
  ];

  for (const cq of params.customQuestions || []) {
    if (!cq.label?.trim() || !cq.options?.length) continue;
    questions.push({
      type: 'CUSTOM',
      key: cq.key,
      label: cq.label.trim(),
      options: cq.options.map((opt, idx) => ({
        value: opt.trim(),
        key: `${cq.key}_${idx + 1}`,
      })),
    });
  }

  const payload: Record<string, unknown> = {
    name: params.name.trim(),
    locale: 'ES_LA',
    questions,
    privacy_policy: {
      url: params.privacyPolicyUrl.trim(),
      link_text: 'Política de Privacidad RSD Solutions',
    },
    follow_up_action_url: params.followUpActionUrl?.trim() || params.privacyPolicyUrl.trim(),
    is_optimized_for_quality: true,
  };

  if (params.introTitle?.trim() || params.introBody?.trim()) {
    payload.context_card = {
      title: params.introTitle?.trim() || 'Diagnóstico Gratis + Demo en 48h',
      style: 'PARAGRAPH_STYLE',
      content: [
        params.introBody?.trim() ||
          'Cuéntanos brevemente tu negocio. Te mostramos una demo funcional en 48h y pagas 100% a contraentrega cuando tu sistema esté listo.',
      ],
      button_text: 'Continuar',
    };
  }

  try {
    const res = await metaGraphRequest<{ id?: string }>(`/${params.pageId.trim()}/leadgen_forms`, {
      method: 'POST',
      accessToken: pageTokenInfo.token,
      body: payload,
      timeoutMs: 25_000,
    });

    const formId = res.data?.id;
    if (!formId) {
      throw new Error('Meta no devolvió un ID de formulario confirmado.');
    }

    await admin.from('meta_forms').upsert(
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        meta_form_id: formId,
        meta_page_id: params.pageId.trim(),
        name: params.name.trim(),
        status: 'ACTIVE',
        locale: 'ES_LA',
        questions,
        is_active: true,
      },
      { onConflict: 'workspace_key,meta_form_id' }
    );

    await recordWriteAudit({
      actorUserId: params.actorUserId,
      actionType: 'create_lead_form',
      entityType: 'lead_form',
      targetMetaId: formId,
      entityName: params.name.trim(),
      afterState: { page_id: params.pageId, questions_count: questions.length },
      metaResponse: res.data as Record<string, unknown>,
      status: 'succeeded',
    });

    return { success: true, metaFormId: formId, name: params.name.trim() };
  } catch (err) {
    const msg = formatMetaWriteError(err);
    await recordWriteAudit({
      actorUserId: params.actorUserId,
      actionType: 'create_lead_form',
      entityType: 'lead_form',
      entityName: params.name.trim(),
      status: 'failed',
      errorMessage: msg,
    });
    return { success: false, error: msg };
  }
}
