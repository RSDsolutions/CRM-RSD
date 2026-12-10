import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import { metaGraphPaginate, MetaGraphApiError } from './graph-client';
import { getActiveConnectionWithToken } from './tokens';
import { sanitizeForLog } from './hashing';

interface MetaActionEntry {
  action_type: string;
  value: string;
}

interface MetaInsightRowApi {
  campaign_id?: string;
  adset_id?: string;
  ad_id?: string;
  date_start: string;
  date_stop: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  spend?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
  actions?: MetaActionEntry[];
  cost_per_action_type?: MetaActionEntry[];
}

const INSIGHTS_FIELDS = [
  'campaign_id',
  'adset_id',
  'ad_id',
  'impressions',
  'reach',
  'frequency',
  'spend',
  'clicks',
  'inline_link_clicks',
  'ctr',
  'cpc',
  'cpm',
  'actions',
  'cost_per_action_type',
].join(',');

/**
 * Extrae el conteo de leads reportado por Meta sin asumir que existe en todos los objetivos.
 * Prioriza `lead` (estándar consolidado) y luego `onsite_conversion.lead_grouped` (Instant Forms).
 */
export function extractMetaLeadsFromActions(actions?: MetaActionEntry[]): {
  leadsCount: number;
  formSubmissionsCount: number;
} {
  if (!Array.isArray(actions) || actions.length === 0) {
    return { leadsCount: 0, formSubmissionsCount: 0 };
  }

  const byType = new Map<string, number>();
  for (const a of actions) {
    if (!a?.action_type) continue;
    const val = Math.round(Number(a.value || 0));
    if (Number.isFinite(val)) {
      byType.set(a.action_type, val);
    }
  }

  const formSubmissionsCount =
    byType.get('onsite_conversion.lead_grouped') ??
    byType.get('leadgen_grouped') ??
    0;

  const leadsCount =
    byType.get('lead') ??
    formSubmissionsCount ??
    byType.get('offsite_conversion.fb_pixel_lead') ??
    0;

  return { leadsCount, formSubmissionsCount };
}

function formatDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Sincroniza métricas diarias de Meta Ads Insights para los niveles campaign, adset y ad.
 */
export async function syncMetaAdsInsights(options?: {
  mode?: 'recent' | 'historical';
  sinceDate?: string;
  untilDate?: string;
  triggerSource?: 'cron' | 'manual';
  triggeredBy?: string | null;
  workspaceKey?: string;
}): Promise<{
  accountsProcessed: number;
  rowsFetched: number;
  rowsUpserted: number;
  dateRange: { since: string; until: string };
  rateLimited: boolean;
  errors: string[];
}> {
  const workspaceKey = options?.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const mode = options?.mode || 'recent';
  const admin = createAdminClient();
  const startedAt = Date.now();

  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    throw new Error('No hay una conexión Meta activa para sincronizar Ads Insights.');
  }

  const until = options?.untilDate || formatDateYmd(new Date());
  const lookbackDays = mode === 'historical' ? 30 : 3;
  const since =
    options?.sinceDate || formatDateYmd(new Date(Date.now() - lookbackDays * 86400_000));

  const { data: accounts } = await admin
    .from('meta_ad_accounts')
    .select('id, meta_ad_account_id, currency')
    .eq('workspace_key', workspaceKey)
    .eq('is_selected', true);

  const selectedAccounts = accounts || [];
  if (selectedAccounts.length === 0) {
    return {
      accountsProcessed: 0,
      rowsFetched: 0,
      rowsUpserted: 0,
      dateRange: { since, until },
      rateLimited: false,
      errors: ['No hay cuentas publicitarias seleccionadas.'],
    };
  }

  const { data: syncLog } = await admin
    .from('meta_sync_logs')
    .insert([
      {
        workspace_key: workspaceKey,
        job_type: mode === 'historical' ? 'insights_historical' : 'insights_recent',
        trigger_source: options?.triggerSource || 'cron',
        status: 'running',
        triggered_by: options?.triggeredBy || null,
      },
    ])
    .select('id')
    .single();

  let rowsFetched = 0;
  let rowsUpserted = 0;
  let rateLimited = false;
  let lastUsageRaw: Record<string, unknown> | null = null;
  const errors: string[] = [];
  const levels: Array<'campaign' | 'adset' | 'ad'> = ['campaign', 'adset', 'ad'];
  const nowIso = new Date().toISOString();

  try {
    for (const account of selectedAccounts) {
      for (const level of levels) {
        if (rateLimited) break;

        try {
          const res = await metaGraphPaginate<MetaInsightRowApi>(
            `/${encodeURIComponent(account.meta_ad_account_id)}/insights`,
            {
              accessToken: active.accessToken,
              params: {
                level,
                fields: INSIGHTS_FIELDS,
                time_increment: 1,
                time_range: JSON.stringify({ since, until }),
                limit: 200,
              },
              maxPages: 15,
            }
          );

          if (res.lastUsage) lastUsageRaw = res.lastUsage.raw;
          if (res.throttledEarly) rateLimited = true;
          rowsFetched += res.items.length;

          const batch = res.items
            .map((row) => {
              const entityId =
                level === 'campaign'
                  ? row.campaign_id
                  : level === 'adset'
                  ? row.adset_id
                  : row.ad_id;
              if (!entityId) return null;

              const { leadsCount, formSubmissionsCount } = extractMetaLeadsFromActions(
                row.actions
              );

              return {
                workspace_key: workspaceKey,
                ad_account_id: account.id,
                entity_level: level,
                meta_entity_id: String(entityId),
                meta_campaign_id: row.campaign_id ? String(row.campaign_id) : null,
                meta_adset_id: row.adset_id ? String(row.adset_id) : null,
                meta_ad_id: row.ad_id ? String(row.ad_id) : null,
                date_start: row.date_start,
                date_stop: row.date_stop,
                currency: account.currency || 'USD',
                impressions: Math.round(Number(row.impressions || 0)),
                reach: Math.round(Number(row.reach || 0)),
                frequency: Number(row.frequency || 0),
                spend: Number(row.spend || 0),
                clicks: Math.round(Number(row.clicks || 0)),
                inline_link_clicks: Math.round(Number(row.inline_link_clicks || 0)),
                ctr: Number(row.ctr || 0),
                cpc: Number(row.cpc || 0),
                cpm: Number(row.cpm || 0),
                meta_leads_count: leadsCount,
                meta_form_submissions_count: formSubmissionsCount,
                actions: Array.isArray(row.actions) ? row.actions : [],
                cost_per_action_type: Array.isArray(row.cost_per_action_type)
                  ? row.cost_per_action_type
                  : [],
                last_synced_at: nowIso,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

          if (batch.length > 0) {
            const { error: upsertErr } = await admin
              .from('meta_insights_daily')
              .upsert(batch, {
                onConflict: 'workspace_key,entity_level,meta_entity_id,date_start',
              });

            if (upsertErr) {
              errors.push(`Upsert ${level} (${account.meta_ad_account_id}): ${upsertErr.message}`);
            } else {
              rowsUpserted += batch.length;
            }
          }
        } catch (levelErr) {
          if (levelErr instanceof MetaGraphApiError && levelErr.category === 'rate_limit') {
            rateLimited = true;
          }
          errors.push(
            sanitizeForLog(
              `${account.meta_ad_account_id}/${level}: ${
                levelErr instanceof Error ? levelErr.message : 'error'
              }`
            )
          );
        }
      }
    }

    if (syncLog?.id) {
      await admin
        .from('meta_sync_logs')
        .update({
          status: rateLimited ? 'rate_limited' : errors.length > 0 ? 'partial' : 'success',
          records_fetched: rowsFetched,
          records_upserted: rowsUpserted,
          buc_usage: lastUsageRaw,
          error_message: errors.length > 0 ? errors.slice(0, 5).join(' | ') : null,
          finished_at: new Date().toISOString(),
          duration_ms: Date.now() - startedAt,
        })
        .eq('id', syncLog.id);
    }

    return {
      accountsProcessed: selectedAccounts.length,
      rowsFetched,
      rowsUpserted,
      dateRange: { since, until },
      rateLimited,
      errors,
    };
  } catch (err) {
    const safeMsg = sanitizeForLog(err instanceof Error ? err.message : 'Error sincronizando insights');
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
