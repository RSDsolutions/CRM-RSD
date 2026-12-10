import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import { metaGraphPaginate, MetaGraphApiError } from './graph-client';
import { getActiveConnectionWithToken } from './tokens';
import { sanitizeForLog } from './hashing';

interface MetaCampaignNode {
  id: string;
  name?: string;
  objective?: string;
  status?: string;
  effective_status?: string;
  buying_type?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  budget_remaining?: string;
  created_time?: string;
  updated_time?: string;
  start_time?: string;
  stop_time?: string;
}

interface MetaAdSetNode {
  id: string;
  campaign_id: string;
  name?: string;
  status?: string;
  effective_status?: string;
  optimization_goal?: string;
  billing_event?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  targeting?: Record<string, unknown>;
  start_time?: string;
  end_time?: string;
}

interface MetaAdNode {
  id: string;
  adset_id: string;
  campaign_id: string;
  name?: string;
  status?: string;
  effective_status?: string;
  creative?: {
    id?: string;
    name?: string;
    title?: string;
    body?: string;
    thumbnail_url?: string;
    object_story_spec?: {
      link_data?: { call_to_action?: { value?: { lead_gen_form_id?: string } } };
      video_data?: { call_to_action?: { value?: { lead_gen_form_id?: string } } };
    };
  };
}

/** Meta devuelve presupuestos en subunidades (centavos para USD). */
function parseMinorBudget(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return Math.round(num) / 100;
}

function extractFormIdFromCreative(creative?: MetaAdNode['creative']): string | null {
  const fromLink = creative?.object_story_spec?.link_data?.call_to_action?.value?.lead_gen_form_id;
  if (fromLink) return String(fromLink);
  const fromVideo =
    creative?.object_story_spec?.video_data?.call_to_action?.value?.lead_gen_form_id;
  if (fromVideo) return String(fromVideo);
  return null;
}

/**
 * Sincronización de solo lectura de la jerarquía publicitaria de Meta:
 * Cuenta Publicitaria -> Campañas -> Conjuntos de Anuncios -> Anuncios.
 */
export async function syncMetaCampaignHierarchy(options?: {
  triggerSource?: 'cron' | 'manual';
  triggeredBy?: string | null;
  workspaceKey?: string;
}): Promise<{
  accountsProcessed: number;
  campaignsUpserted: number;
  adSetsUpserted: number;
  adsUpserted: number;
  rateLimited: boolean;
  errors: string[];
}> {
  const workspaceKey = options?.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const admin = createAdminClient();
  const startedAt = Date.now();

  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    throw new Error('No hay una conexión Meta activa para sincronizar campañas.');
  }

  const { data: accounts } = await admin
    .from('meta_ad_accounts')
    .select('id, meta_ad_account_id, name')
    .eq('workspace_key', workspaceKey)
    .eq('is_selected', true);

  const selectedAccounts = accounts || [];
  if (selectedAccounts.length === 0) {
    return {
      accountsProcessed: 0,
      campaignsUpserted: 0,
      adSetsUpserted: 0,
      adsUpserted: 0,
      rateLimited: false,
      errors: ['No hay cuentas publicitarias seleccionadas en Integraciones.'],
    };
  }

  const { data: syncLog } = await admin
    .from('meta_sync_logs')
    .insert([
      {
        workspace_key: workspaceKey,
        job_type: 'campaigns',
        trigger_source: options?.triggerSource || 'cron',
        status: 'running',
        triggered_by: options?.triggeredBy || null,
      },
    ])
    .select('id')
    .single();

  let campaignsUpserted = 0;
  let adSetsUpserted = 0;
  let adsUpserted = 0;
  let rateLimited = false;
  let lastUsageRaw: Record<string, unknown> | null = null;
  const errors: string[] = [];
  const nowIso = new Date().toISOString();

  try {
    for (const account of selectedAccounts) {
      try {
        // 1. Campañas
        const campRes = await metaGraphPaginate<MetaCampaignNode>(
          `/${encodeURIComponent(account.meta_ad_account_id)}/campaigns`,
          {
            accessToken: active.accessToken,
            params: {
              fields:
                'id,name,objective,status,effective_status,buying_type,daily_budget,lifetime_budget,budget_remaining,created_time,updated_time,start_time,stop_time',
              limit: 100,
            },
            maxPages: 10,
          }
        );
        if (campRes.lastUsage) lastUsageRaw = campRes.lastUsage.raw;
        if (campRes.throttledEarly) rateLimited = true;

        const campaignIdMap = new Map<string, string>();
        for (const c of campRes.items) {
          const { data: upserted } = await admin
            .from('meta_campaigns')
            .upsert(
              {
                workspace_key: workspaceKey,
                ad_account_id: account.id,
                meta_campaign_id: String(c.id),
                name: c.name || `Campaña ${c.id}`,
                objective: c.objective || null,
                status: c.status || null,
                effective_status: c.effective_status || c.status || null,
                buying_type: c.buying_type || null,
                daily_budget: parseMinorBudget(c.daily_budget),
                lifetime_budget: parseMinorBudget(c.lifetime_budget),
                budget_remaining: parseMinorBudget(c.budget_remaining),
                meta_created_time: c.created_time || null,
                meta_updated_time: c.updated_time || null,
                start_time: c.start_time || null,
                stop_time: c.stop_time || null,
                last_synced_at: nowIso,
              },
              { onConflict: 'workspace_key,meta_campaign_id' }
            )
            .select('id, meta_campaign_id')
            .single();

          if (upserted) {
            campaignIdMap.set(upserted.meta_campaign_id, upserted.id);
            campaignsUpserted += 1;
          }
        }

        if (rateLimited) break;

        // 2. Conjuntos de anuncios (Ad Sets)
        const adsetRes = await metaGraphPaginate<MetaAdSetNode>(
          `/${encodeURIComponent(account.meta_ad_account_id)}/adsets`,
          {
            accessToken: active.accessToken,
            params: {
              fields:
                'id,campaign_id,name,status,effective_status,optimization_goal,billing_event,daily_budget,lifetime_budget,targeting,start_time,end_time',
              limit: 100,
            },
            maxPages: 10,
          }
        );
        if (adsetRes.lastUsage) lastUsageRaw = adsetRes.lastUsage.raw;
        if (adsetRes.throttledEarly) rateLimited = true;

        const adSetIdMap = new Map<string, string>();
        for (const s of adsetRes.items) {
          const metaCampId = String(s.campaign_id);
          const { data: upserted } = await admin
            .from('meta_ad_sets')
            .upsert(
              {
                workspace_key: workspaceKey,
                ad_account_id: account.id,
                campaign_id: campaignIdMap.get(metaCampId) || null,
                meta_adset_id: String(s.id),
                meta_campaign_id: metaCampId,
                name: s.name || `Conjunto ${s.id}`,
                status: s.status || null,
                effective_status: s.effective_status || s.status || null,
                optimization_goal: s.optimization_goal || null,
                billing_event: s.billing_event || null,
                daily_budget: parseMinorBudget(s.daily_budget),
                lifetime_budget: parseMinorBudget(s.lifetime_budget),
                targeting_summary: s.targeting
                  ? {
                      age_min: s.targeting.age_min ?? null,
                      age_max: s.targeting.age_max ?? null,
                      geo_locations: s.targeting.geo_locations ?? null,
                    }
                  : {},
                start_time: s.start_time || null,
                end_time: s.end_time || null,
                last_synced_at: nowIso,
              },
              { onConflict: 'workspace_key,meta_adset_id' }
            )
            .select('id, meta_adset_id')
            .single();

          if (upserted) {
            adSetIdMap.set(upserted.meta_adset_id, upserted.id);
            adSetsUpserted += 1;
          }
        }

        if (rateLimited) break;

        // 3. Anuncios (Ads)
        const adsRes = await metaGraphPaginate<MetaAdNode>(
          `/${encodeURIComponent(account.meta_ad_account_id)}/ads`,
          {
            accessToken: active.accessToken,
            params: {
              fields:
                'id,adset_id,campaign_id,name,status,effective_status,creative{id,name,title,body,thumbnail_url,object_story_spec}',
              limit: 100,
            },
            maxPages: 10,
          }
        );
        if (adsRes.lastUsage) lastUsageRaw = adsRes.lastUsage.raw;
        if (adsRes.throttledEarly) rateLimited = true;

        for (const a of adsRes.items) {
          const metaCampId = String(a.campaign_id);
          const metaAdsetId = String(a.adset_id);

          const { error: adErr } = await admin.from('meta_ads').upsert(
            {
              workspace_key: workspaceKey,
              ad_account_id: account.id,
              campaign_id: campaignIdMap.get(metaCampId) || null,
              adset_id: adSetIdMap.get(metaAdsetId) || null,
              meta_ad_id: String(a.id),
              meta_adset_id: metaAdsetId,
              meta_campaign_id: metaCampId,
              name: a.name || `Anuncio ${a.id}`,
              status: a.status || null,
              effective_status: a.effective_status || a.status || null,
              creative_id: a.creative?.id ? String(a.creative.id) : null,
              creative_summary: a.creative
                ? {
                    name: a.creative.name ?? null,
                    title: a.creative.title ?? null,
                    body: a.creative.body ? a.creative.body.slice(0, 300) : null,
                    thumbnail_url: a.creative.thumbnail_url ?? null,
                  }
                : {},
              meta_form_id: extractFormIdFromCreative(a.creative),
              last_synced_at: nowIso,
            },
            { onConflict: 'workspace_key,meta_ad_id' }
          );

          if (!adErr) adsUpserted += 1;
        }

        await admin
          .from('meta_ad_accounts')
          .update({ last_synced_at: nowIso })
          .eq('id', account.id);
      } catch (accErr) {
        if (accErr instanceof MetaGraphApiError && accErr.category === 'rate_limit') {
          rateLimited = true;
        }
        errors.push(
          sanitizeForLog(
            `Cuenta ${account.meta_ad_account_id}: ${
              accErr instanceof Error ? accErr.message : 'error'
            }`
          )
        );
      }
    }

    const totalUpserted = campaignsUpserted + adSetsUpserted + adsUpserted;
    if (syncLog?.id) {
      await admin
        .from('meta_sync_logs')
        .update({
          status: rateLimited ? 'rate_limited' : errors.length > 0 ? 'partial' : 'success',
          records_fetched: totalUpserted,
          records_upserted: totalUpserted,
          buc_usage: lastUsageRaw,
          error_message: errors.length > 0 ? errors.slice(0, 5).join(' | ') : null,
          finished_at: new Date().toISOString(),
          duration_ms: Date.now() - startedAt,
        })
        .eq('id', syncLog.id);
    }

    return {
      accountsProcessed: selectedAccounts.length,
      campaignsUpserted,
      adSetsUpserted,
      adsUpserted,
      rateLimited,
      errors,
    };
  } catch (err) {
    const safeMsg = sanitizeForLog(err instanceof Error ? err.message : 'Error sincronizando campañas');
    if (syncLog?.id) {
      await admin
        .from('meta_sync_logs')
        .update({
          status: 'failed',
          error_message: safeMsg,
          finished_at: new Date().toISOString(),
          duration_ms: Date.now() - startedAt,
        })
        .eq('id', syncLog.id);
    }
    throw err;
  }
}
