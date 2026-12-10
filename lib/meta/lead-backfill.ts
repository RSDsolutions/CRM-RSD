import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import { metaGraphPaginate } from './graph-client';
import { getPageAccessToken } from './tokens';
import { MetaGraphLeadNode } from './lead-normalizer';
import { ingestMetaLeadNode, processPendingWebhookEvents } from './lead-capture';
import { sanitizeForLog } from './hashing';

const BACKFILL_FIELDS =
  'id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform';

/**
 * Sincronización de respaldo (Backfill) de leads recientes desde `/{form_id}/leads`
 * más reprocesamiento de webhooks pendientes/fallidos recuperables.
 */
export async function runMetaLeadsBackfill(options?: {
  lookbackDays?: number;
  triggerSource?: 'cron' | 'manual';
  triggeredBy?: string | null;
  workspaceKey?: string;
}): Promise<{
  webhooksReprocessed: Awaited<ReturnType<typeof processPendingWebhookEvents>>;
  formsChecked: number;
  leadsFetched: number;
  leadsIngested: number;
  duplicatesSkipped: number;
  errors: string[];
}> {
  const workspaceKey = options?.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const lookbackDays = options?.lookbackDays ?? 7;
  const admin = createAdminClient();
  const startedAt = Date.now();

  const { data: syncLog } = await admin
    .from('meta_sync_logs')
    .insert([
      {
        workspace_key: workspaceKey,
        job_type: 'lead_backfill',
        trigger_source: options?.triggerSource || 'cron',
        status: 'running',
        triggered_by: options?.triggeredBy || null,
      },
    ])
    .select('id')
    .single();

  const errors: string[] = [];
  let formsChecked = 0;
  let leadsFetched = 0;
  let leadsIngested = 0;
  let duplicatesSkipped = 0;

  try {
    // 1. Reprocesar primero eventos webhook pendientes o en retry_pending
    const webhooksReprocessed = await processPendingWebhookEvents(50);

    // 2. Consultar formularios activos para detectar leads perdidos por caída de webhook
    const { data: forms } = await admin
      .from('meta_forms')
      .select('id, meta_page_id, meta_form_id, last_backfill_at')
      .eq('workspace_key', workspaceKey)
      .eq('is_active', true);

    const defaultSinceUnix = Math.floor((Date.now() - lookbackDays * 86400_000) / 1000);

    for (const form of forms || []) {
      formsChecked += 1;
      try {
        const pageAuth = await getPageAccessToken(form.meta_page_id, workspaceKey);
        if (!pageAuth) {
          errors.push(`Sin Page Access Token para página ${form.meta_page_id} (form ${form.meta_form_id}).`);
          continue;
        }

        // Traslape de 1 hora respecto al último backfill para no perder ningún borde temporal
        const sinceUnix = form.last_backfill_at
          ? Math.max(
              defaultSinceUnix,
              Math.floor(new Date(form.last_backfill_at).getTime() / 1000) - 3600
            )
          : defaultSinceUnix;

        const filtering = JSON.stringify([
          {
            field: 'time_created',
            operator: 'GREATER_THAN',
            value: sinceUnix,
          },
        ]);

        const pageRes = await metaGraphPaginate<MetaGraphLeadNode>(
          `/${encodeURIComponent(form.meta_form_id)}/leads`,
          {
            accessToken: pageAuth.token,
            params: {
              fields: BACKFILL_FIELDS,
              filtering,
              limit: 50,
            },
            maxPages: 10,
          }
        );

        leadsFetched += pageRes.items.length;

        for (const leadNode of pageRes.items) {
          try {
            const res = await ingestMetaLeadNode({
              node: leadNode,
              pageId: form.meta_page_id,
              fallbackFormId: form.meta_form_id,
              workspaceKey,
            });
            if (res.matchType === 'duplicate_leadgen') {
              duplicatesSkipped += 1;
            } else {
              leadsIngested += 1;
            }
          } catch (ingestErr) {
            errors.push(
              sanitizeForLog(
                `Lead ${leadNode.id}: ${ingestErr instanceof Error ? ingestErr.message : 'error'}`
              )
            );
          }
        }

        await admin
          .from('meta_forms')
          .update({ last_backfill_at: new Date().toISOString() })
          .eq('id', form.id);
      } catch (formErr) {
        errors.push(
          sanitizeForLog(
            `Form ${form.meta_form_id}: ${formErr instanceof Error ? formErr.message : 'error'}`
          )
        );
      }
    }

    if (syncLog?.id) {
      await admin
        .from('meta_sync_logs')
        .update({
          status: errors.length > 0 ? 'partial' : 'success',
          records_fetched: leadsFetched + webhooksReprocessed.claimed,
          records_upserted: leadsIngested + webhooksReprocessed.processed,
          error_message: errors.length > 0 ? errors.slice(0, 5).join(' | ') : null,
          finished_at: new Date().toISOString(),
          duration_ms: Date.now() - startedAt,
        })
        .eq('id', syncLog.id);
    }

    return {
      webhooksReprocessed,
      formsChecked,
      leadsFetched,
      leadsIngested,
      duplicatesSkipped,
      errors,
    };
  } catch (err) {
    const safeMsg = sanitizeForLog(err instanceof Error ? err.message : 'Error en backfill de leads');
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
