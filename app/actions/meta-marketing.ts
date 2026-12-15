'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireVerifiedAdmin } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import {
  CreativeCarouselCardInput,
  DEFAULT_MAX_DAILY_BUDGET_USD,
  DEFAULT_MAX_LIFETIME_BUDGET_USD,
  DEFAULT_TARGET_CPL_USD,
  MetaCampaignObjective,
  MetaCtaType,
  MetaDestinationType,
  MetaOptimizationGoal,
  MetaSpecialAdCategory,
} from '@/lib/meta/marketing-guardrails';
import {
  createMetaAdSetInApi,
  createMetaAdWithCreativeInApi,
  createMetaCampaignInApi,
  createMetaLeadFormInApi,
  updateMetaAdInApi,
  updateMetaAdSetInApi,
  updateMetaCampaignInApi,
  uploadMetaAdImageToApi,
} from '@/lib/meta/marketing-write';
import {
  applyMarketingSuggestionInMeta,
  buildStrategicMarkdownBrief,
  generateAndPersistMarketingSuggestions,
} from '@/lib/meta/suggestions-engine';
import type {
  MetaAdAccount,
  MetaCampaignAttributionRow,
  MetaForm,
  MetaMarketingStrategy,
  MetaMarketingStrategyStatus,
  MetaMarketingSuggestion,
  MetaSuggestionActionType,
  MetaSuggestionCategory,
  MetaSuggestionSeverity,
  MetaSuggestionStatus,
  MetaWriteAuditLog,
} from '@/types/database.types';

function revalidateAdvertisingPaths() {
  revalidatePath('/advertising');
  revalidatePath('/advertising/campanas');
  revalidatePath('/advertising/conjuntos');
  revalidatePath('/advertising/anuncios');
  revalidatePath('/advertising/estrategias');
  revalidatePath('/advertising/integraciones');
}

export interface MarketingWriteContextData {
  allowMetaWrites: boolean;
  maxDailyBudgetUsd: number;
  maxLifetimeBudgetUsd: number;
  targetCplUsd: number;
  adAccounts: Pick<MetaAdAccount, 'id' | 'meta_ad_account_id' | 'name' | 'currency' | 'is_selected'>[];
  pages: Array<{ meta_asset_id: string; name: string; webhook_subscribed: boolean }>;
  instagramAccounts: Array<{ meta_asset_id: string; name: string }>;
  forms: Pick<MetaForm, 'id' | 'meta_form_id' | 'name' | 'status' | 'meta_page_id'>[];
  campaigns: Array<{
    id: string;
    meta_campaign_id: string;
    name: string;
    objective: string | null;
    status: string | null;
    effective_status: string | null;
    daily_budget: number | null;
    lifetime_budget: number | null;
  }>;
  adSets: Array<{
    id: string;
    meta_adset_id: string;
    meta_campaign_id: string;
    name: string;
    status: string | null;
    effective_status: string | null;
    daily_budget: number | null;
    lifetime_budget: number | null;
  }>;
}

export async function getMarketingWriteContextAction(): Promise<MarketingWriteContextData> {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const [
    { data: settings },
    { data: accounts },
    { data: assets },
    { data: forms },
    { data: campaigns },
    { data: adSets },
  ] = await Promise.all([
    admin
      .from('meta_capi_settings')
      .select('max_daily_budget_usd, max_lifetime_budget_usd, target_cpl_usd, allow_meta_writes')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .maybeSingle(),
    admin
      .from('meta_ad_accounts')
      .select('id, meta_ad_account_id, name, currency, is_selected')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('is_selected', { ascending: false }),
    admin
      .from('meta_assets')
      .select('meta_asset_id, name, asset_type, webhook_subscribed')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .in('asset_type', ['page', 'instagram_account']),
    admin
      .from('meta_forms')
      .select('id, meta_form_id, name, status, meta_page_id')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('created_at', { ascending: false }),
    admin
      .from('meta_campaigns')
      .select('id, meta_campaign_id, name, objective, status, effective_status, daily_budget, lifetime_budget')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('updated_at', { ascending: false }),
    admin
      .from('meta_ad_sets')
      .select('id, meta_adset_id, meta_campaign_id, name, status, effective_status, daily_budget, lifetime_budget')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('updated_at', { ascending: false }),
  ]);

  const assetRows = (assets || []) as Array<{
    meta_asset_id: string;
    name: string;
    asset_type: string;
    webhook_subscribed: boolean;
  }>;

  return {
    allowMetaWrites: settings?.allow_meta_writes !== false,
    maxDailyBudgetUsd: Number(settings?.max_daily_budget_usd ?? DEFAULT_MAX_DAILY_BUDGET_USD),
    maxLifetimeBudgetUsd: Number(
      settings?.max_lifetime_budget_usd ?? DEFAULT_MAX_LIFETIME_BUDGET_USD
    ),
    targetCplUsd: Number(settings?.target_cpl_usd ?? DEFAULT_TARGET_CPL_USD),
    adAccounts: (accounts || []) as MarketingWriteContextData['adAccounts'],
    pages: assetRows
      .filter((a) => a.asset_type === 'page')
      .map((a) => ({
        meta_asset_id: a.meta_asset_id,
        name: a.name,
        webhook_subscribed: a.webhook_subscribed,
      })),
    instagramAccounts: assetRows
      .filter((a) => a.asset_type === 'instagram_account')
      .map((a) => ({ meta_asset_id: a.meta_asset_id, name: a.name })),
    forms: (forms || []) as MarketingWriteContextData['forms'],
    campaigns: (campaigns || []) as MarketingWriteContextData['campaigns'],
    adSets: (adSets || []) as MarketingWriteContextData['adSets'],
  };
}

/**
 * CAMPAÑAS — Crear y Editar en Meta Marketing API v26.0
 */
export async function createMetaCampaignAction(input: {
  adAccountDbId?: string;
  name: string;
  objective: MetaCampaignObjective;
  specialAdCategories?: MetaSpecialAdCategory[];
  budgetMode: 'CBO' | 'ABO';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  enableAdsetBudgetSharing?: boolean;
}) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await createMetaCampaignInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo crear la campaña en Meta.',
    };
  }
}

export async function updateMetaCampaignAction(input: {
  metaCampaignId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
}) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await updateMetaCampaignInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo modificar la campaña en Meta.',
    };
  }
}

/**
 * CONJUNTOS DE ANUNCIOS (AD SETS) — Crear y Editar en Meta
 */
export async function createMetaAdSetAction(input: {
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
  const auth = await requireVerifiedAdmin();
  try {
    const res = await createMetaAdSetInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo crear el conjunto de anuncios.',
    };
  }
}

export async function updateMetaAdSetAction(input: {
  metaAdSetId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
}) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await updateMetaAdSetInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo actualizar el conjunto de anuncios.',
    };
  }
}

/**
 * IMÁGENES, CREATIVOS Y ANUNCIOS — Subir imagen y Crear/Editar Anuncios en Meta
 */
export async function uploadMetaAdImageAction(formData: FormData) {
  const auth = await requireVerifiedAdmin();
  const file = formData.get('file');
  const adAccountDbId = (formData.get('adAccountDbId') as string | null) || undefined;

  if (!(file instanceof File)) {
    return { success: false, error: 'No se recibió ningún archivo de imagen.' };
  }

  try {
    return await uploadMetaAdImageToApi({
      actorUserId: auth.user.id,
      file,
      adAccountDbId,
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error subiendo imagen creativa a Meta.',
    };
  }
}

export async function createMetaAdWithCreativeAction(input: {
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
  const auth = await requireVerifiedAdmin();
  try {
    const res = await createMetaAdWithCreativeInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo crear el anuncio en Meta.',
    };
  }
}

export async function createMetaLeadFormAction(input: {
  pageId: string;
  name: string;
  privacyPolicyUrl: string;
  followUpActionUrl?: string | null;
  introTitle?: string;
  introBody?: string;
  customQuestions?: Array<{ key: string; label: string; options: string[] }>;
}) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await createMetaLeadFormInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo crear el formulario Lead Ads en Meta.',
    };
  }
}

export async function updateMetaAdAction(input: {
  metaAdId: string;
  name?: string;
  status?: 'ACTIVE' | 'PAUSED';
}) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await updateMetaAdInApi({
      ...input,
      actorUserId: auth.user.id,
    });
    if (res.success) revalidateAdvertisingPaths();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo actualizar el anuncio en Meta.',
    };
  }
}

/**
 * CENTRO DE ESTRATEGIAS, SUGERENCIAS Y AUDITORÍA (/advertising/estrategias)
 */
export async function getStrategiesHubDataAction(): Promise<{
  strategies: MetaMarketingStrategy[];
  suggestions: MetaMarketingSuggestion[];
  campaigns: MetaCampaignAttributionRow[];
  auditLogs: MetaWriteAuditLog[];
  guardrails: {
    allowMetaWrites: boolean;
    maxDailyBudgetUsd: number;
    maxLifetimeBudgetUsd: number;
    targetCplUsd: number;
  };
  markdownBrief: string;
}> {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const [
    { data: strategies },
    { data: suggestions },
    { data: campaigns },
    { data: auditLogs },
    { data: settings },
  ] = await Promise.all([
    admin
      .from('meta_marketing_strategies')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('updated_at', { ascending: false }),
    admin
      .from('meta_marketing_suggestions')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('created_at', { ascending: false })
      .limit(100),
    admin.from('v_meta_campaign_attribution').select('*'),
    admin
      .from('meta_write_audit_logs')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('created_at', { ascending: false })
      .limit(50),
    admin
      .from('meta_capi_settings')
      .select('allow_meta_writes, max_daily_budget_usd, max_lifetime_budget_usd, target_cpl_usd')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .maybeSingle(),
  ]);

  const strategiesList = (strategies as MetaMarketingStrategy[]) || [];
  const suggestionsList = (suggestions as MetaMarketingSuggestion[]) || [];
  const campaignsList = (campaigns as MetaCampaignAttributionRow[]) || [];
  const guardrails = {
    allowMetaWrites: settings?.allow_meta_writes !== false,
    maxDailyBudgetUsd: Number(settings?.max_daily_budget_usd ?? DEFAULT_MAX_DAILY_BUDGET_USD),
    maxLifetimeBudgetUsd: Number(
      settings?.max_lifetime_budget_usd ?? DEFAULT_MAX_LIFETIME_BUDGET_USD
    ),
    targetCplUsd: Number(settings?.target_cpl_usd ?? DEFAULT_TARGET_CPL_USD),
  };

  const markdownBrief = buildStrategicMarkdownBrief({
    strategies: strategiesList,
    campaigns: campaignsList,
    suggestions: suggestionsList,
    targetCplUsd: guardrails.targetCplUsd,
    maxDailyBudgetUsd: guardrails.maxDailyBudgetUsd,
  });

  return {
    strategies: strategiesList,
    suggestions: suggestionsList,
    campaigns: campaignsList,
    auditLogs: (auditLogs as MetaWriteAuditLog[]) || [],
    guardrails,
    markdownBrief,
  };
}

export async function saveMarketingStrategyAction(input: {
  id?: string;
  title: string;
  service_line: string;
  status: MetaMarketingStrategyStatus;
  objective: string;
  priority: 'Alta' | 'Media' | 'Baja';
  target_audience?: string | null;
  value_proposition?: string | null;
  hooks_and_copies?: string | null;
  hypothesis?: string | null;
  learnings?: string | null;
  monthly_budget_usd?: number | null;
  target_cpl_usd?: number | null;
  linked_meta_campaign_ids?: string[];
}) {
  const auth = await requireVerifiedAdmin();
  const title = input.title.trim();
  if (title.length < 3) {
    return { success: false, error: 'El título de la estrategia debe tener al menos 3 caracteres.' };
  }

  const admin = createAdminClient();
  const row = {
    workspace_key: DEFAULT_WORKSPACE_KEY,
    title,
    service_line: input.service_line.trim() || 'Software a Medida',
    status: input.status,
    objective: input.objective.trim() || 'OUTCOME_LEADS',
    priority: input.priority,
    target_audience: input.target_audience?.trim() || null,
    value_proposition: input.value_proposition?.trim() || null,
    hooks_and_copies: input.hooks_and_copies?.trim() || null,
    hypothesis: input.hypothesis?.trim() || null,
    learnings: input.learnings?.trim() || null,
    monthly_budget_usd:
      input.monthly_budget_usd !== undefined && input.monthly_budget_usd !== null && Number.isFinite(Number(input.monthly_budget_usd))
        ? Number(input.monthly_budget_usd)
        : null,
    target_cpl_usd:
      input.target_cpl_usd !== undefined && input.target_cpl_usd !== null && Number.isFinite(Number(input.target_cpl_usd))
        ? Number(input.target_cpl_usd)
        : null,
    linked_meta_campaign_ids: Array.isArray(input.linked_meta_campaign_ids)
      ? input.linked_meta_campaign_ids.filter(Boolean)
      : [],
  };

  if (input.id) {
    const { error } = await admin
      .from('meta_marketing_strategies')
      .update(row)
      .eq('id', input.id);
    if (error) return { success: false, error: error.message };
  } else {
    const { error } = await admin.from('meta_marketing_strategies').insert([
      {
        ...row,
        owner_id: auth.user.id,
        created_by: auth.user.id,
      },
    ]);
    if (error) return { success: false, error: error.message };
  }

  revalidatePath('/advertising/estrategias');
  return { success: true };
}

export async function deleteMarketingStrategyAction(strategyId: string) {
  await requireVerifiedAdmin();
  const admin = createAdminClient();
  const { error } = await admin
    .from('meta_marketing_strategies')
    .delete()
    .eq('id', strategyId);
  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/estrategias');
  return { success: true };
}

export async function runSuggestionsEngineAction() {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await generateAndPersistMarketingSuggestions({
      actorUserId: auth.user.id,
    });
    revalidatePath('/advertising/estrategias');
    return { success: true, ...res };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error ejecutando el motor de sugerencias.',
    };
  }
}

export async function createManualSuggestionAction(input: {
  strategy_id?: string | null;
  category: MetaSuggestionCategory;
  severity: MetaSuggestionSeverity;
  title: string;
  rationale: string;
  recommended_action_type: MetaSuggestionActionType;
  target_entity_type?: 'campaign' | 'adset' | 'ad' | 'strategy' | 'account' | null;
  target_meta_id?: string | null;
  target_entity_name?: string | null;
  new_daily_budget?: number | null;
}) {
  const auth = await requireVerifiedAdmin();
  const title = input.title.trim();
  const rationale = input.rationale.trim();
  if (title.length < 3 || rationale.length < 5) {
    return {
      success: false,
      error: 'Completa el título (mín. 3 chars) y la justificación (mín. 5 chars) de la sugerencia.',
    };
  }

  const actionPayload: Record<string, unknown> = {};
  if (
    (input.recommended_action_type === 'update_campaign_budget' ||
      input.recommended_action_type === 'update_adset_budget') &&
    input.new_daily_budget &&
    Number(input.new_daily_budget) >= 1
  ) {
    actionPayload.new_daily_budget = Number(input.new_daily_budget);
  }

  const admin = createAdminClient();
  const { error } = await admin.from('meta_marketing_suggestions').insert([
    {
      workspace_key: DEFAULT_WORKSPACE_KEY,
      strategy_id: input.strategy_id || null,
      source: 'manual',
      category: input.category,
      severity: input.severity,
      title,
      rationale,
      recommended_action_type: input.recommended_action_type,
      target_entity_type: input.target_entity_type || null,
      target_meta_id: input.target_meta_id?.trim() || null,
      target_entity_name: input.target_entity_name?.trim() || null,
      action_payload: actionPayload,
      status: 'pending',
      created_by: auth.user.id,
    },
  ]);

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/estrategias');
  return { success: true };
}

export async function updateSuggestionStatusAction(
  suggestionId: string,
  status: MetaSuggestionStatus,
  decisionNotes?: string
) {
  const auth = await requireVerifiedAdmin();
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from('meta_marketing_suggestions')
    .update({
      status,
      decision_notes: decisionNotes?.trim() || null,
      decided_by: auth.user.id,
      decided_at: nowIso,
      ...(status === 'applied' ? { applied_at: nowIso } : {}),
    })
    .eq('id', suggestionId);

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/estrategias');
  return { success: true };
}

export async function applySuggestionInMetaAction(suggestionId: string) {
  const auth = await requireVerifiedAdmin();
  const res = await applyMarketingSuggestionInMeta({
    suggestionId,
    actorUserId: auth.user.id,
  });
  if (res.success) revalidateAdvertisingPaths();
  return res;
}
