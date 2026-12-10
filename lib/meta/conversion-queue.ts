import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY, getDefaultLeadEventSource } from './config';
import { metaGraphRequest, MetaGraphApiError } from './graph-client';
import { getActiveConnectionWithToken } from './tokens';
import { buildMetaCapiCrmPayload } from './capi-crm';
import { computeNextRetryIso } from './rate-limit';
import { sanitizeForLog } from './hashing';
import { MetaCapiSettings, MetaConversionEvent } from '@/types/database.types';

interface MetaCapiApiSuccessResponse {
  events_received?: number;
  messages?: string[];
  fbtrace_id?: string;
}

/**
 * Procesa la cola de eventos comerciales (`meta_conversion_events`) usando `claim_meta_conversion_events`
 * con `FOR UPDATE SKIP LOCKED`.
 * - Nunca marca un evento como `accepted` sin confirmación explícita de Meta (`events_received >= 1`).
 * - Registra cada intento en `meta_event_logs` sin exponer PII en claro ni tokens.
 */
export async function processMetaConversionQueue(options?: {
  batchSize?: number;
  workerId?: string;
  triggerSource?: 'cron' | 'manual';
  triggeredBy?: string | null;
  workspaceKey?: string;
}): Promise<{
  claimed: number;
  accepted: number;
  retried: number;
  rejected: number;
  skipped: number;
  errorMessage?: string;
}> {
  const workspaceKey = options?.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const batchSize = options?.batchSize ?? 25;
  const workerId = options?.workerId || `worker-${Date.now()}`;
  const admin = createAdminClient();
  const startedAt = Date.now();

  // 1. Verificar configuración CAPI y conexión activa ANTES de reclamar eventos
  const [{ data: settingsRow }, activeConn] = await Promise.all([
    admin
      .from('meta_capi_settings')
      .select('*')
      .eq('workspace_key', workspaceKey)
      .maybeSingle(),
    getActiveConnectionWithToken(workspaceKey),
  ]);

  const settings = settingsRow as MetaCapiSettings | null;
  if (!settings || !settings.is_enabled || !settings.dataset_id?.trim()) {
    return {
      claimed: 0,
      accepted: 0,
      retried: 0,
      rejected: 0,
      skipped: 0,
      errorMessage: 'Conversions API para CRM no está habilitada o carece de Dataset ID.',
    };
  }

  if (!activeConn) {
    return {
      claimed: 0,
      accepted: 0,
      retried: 0,
      rejected: 0,
      skipped: 0,
      errorMessage: 'No existe conexión Meta activa para despachar eventos CAPI.',
    };
  }

  // 2. Reclamar lote atómicamente con SKIP LOCKED
  const { data: claimedRows, error: claimErr } = await admin.rpc(
    'claim_meta_conversion_events',
    {
      p_batch_size: batchSize,
      p_worker_id: workerId,
    }
  );

  if (claimErr) {
    throw new Error(`Error reclamando cola CAPI: ${claimErr.message}`);
  }

  const events = (claimedRows as MetaConversionEvent[]) || [];
  if (events.length === 0) {
    return { claimed: 0, accepted: 0, retried: 0, rejected: 0, skipped: 0 };
  }

  let accepted = 0;
  let retried = 0;
  let rejected = 0;
  let skipped = 0;

  for (const ev of events) {
    const attemptStart = Date.now();
    const datasetId = (ev.dataset_id || settings.dataset_id || '').trim();

    // Revalidar lead actual (opt-out LOPDP, email, phone) justo antes del envío
    const { data: lead } = await admin
      .from('leads')
      .select('id, email, phone, meta_leadgen_id, meta_opt_out')
      .eq('id', ev.lead_id)
      .maybeSingle();

    if (!lead || lead.meta_opt_out) {
      await admin
        .from('meta_conversion_events')
        .update({
          status: 'skipped_ineligible',
          ineligible_reason: !lead
            ? 'LEAD_DELETED'
            : 'LOPDP_OPT_OUT: Oposición activa del titular al momento del despacho.',
          locked_at: null,
          locked_by: null,
        })
        .eq('id', ev.id);
      skipped += 1;
      continue;
    }

    const built = buildMetaCapiCrmPayload({
      eventId: ev.event_id,
      eventName: ev.meta_event_name,
      eventTimeIso: ev.event_time,
      metaLeadgenId: ev.meta_leadgen_id || lead.meta_leadgen_id || null,
      email: lead.email || null,
      phone: lead.phone || null,
      leadEventSource: settings.lead_event_source || getDefaultLeadEventSource(),
      sendHashedPii: Boolean(settings.send_hashed_pii),
      value: ev.event_value !== null ? Number(ev.event_value) : null,
      currency: ev.event_currency || 'USD',
      testEventCode: settings.test_mode ? settings.test_event_code : null,
    });

    if (!built.valid) {
      await admin
        .from('meta_conversion_events')
        .update({
          status: 'rejected_permanent',
          last_error_code: built.code,
          last_error_message: built.reason,
          locked_at: null,
          locked_by: null,
        })
        .eq('id', ev.id);

      await admin.from('meta_event_logs').insert([
        {
          conversion_event_id: ev.id,
          attempt_number: ev.attempts,
          request_payload_sanitized: { validation_failed: built.code },
          http_status: null,
          is_transient_error: false,
          error_message: built.reason,
          duration_ms: Date.now() - attemptStart,
        },
      ]);

      rejected += 1;
      continue;
    }

    // 3. Enviar a Meta Graph API /{dataset_id}/events
    try {
      const res = await metaGraphRequest<MetaCapiApiSuccessResponse>(
        `/${encodeURIComponent(datasetId)}/events`,
        {
          method: 'POST',
          accessToken: activeConn.accessToken,
          body: built.payload as unknown as Record<string, unknown>,
          timeoutMs: 15_000,
        }
      );

      const eventsReceived = Number(res.data.events_received ?? 0);
      const isConfirmed = res.httpStatus >= 200 && res.httpStatus < 300 && eventsReceived >= 1;

      await admin.from('meta_event_logs').insert([
        {
          conversion_event_id: ev.id,
          attempt_number: ev.attempts,
          request_payload_sanitized: built.payload as unknown as Record<string, unknown>,
          http_status: res.httpStatus,
          response_body: res.data as unknown as Record<string, unknown>,
          fbtrace_id: res.data.fbtrace_id || null,
          is_transient_error: false,
          error_message: isConfirmed ? null : 'Meta respondió 200 pero events_received = 0',
          duration_ms: Date.now() - attemptStart,
        },
      ]);

      if (isConfirmed) {
        await admin
          .from('meta_conversion_events')
          .update({
            status: 'accepted',
            dataset_id: datasetId,
            accepted_at: new Date().toISOString(),
            last_http_status: res.httpStatus,
            last_error_code: null,
            last_error_message: null,
            last_meta_response: res.data as unknown as Record<string, unknown>,
            locked_at: null,
            locked_by: null,
            next_retry_at: null,
          })
          .eq('id', ev.id);
        accepted += 1;
      } else {
        await admin
          .from('meta_conversion_events')
          .update({
            status: 'rejected_permanent',
            last_http_status: res.httpStatus,
            last_error_code: 'ZERO_EVENTS_RECEIVED',
            last_error_message: 'Meta no confirmó la recepción del evento (events_received = 0).',
            last_meta_response: res.data as unknown as Record<string, unknown>,
            locked_at: null,
            locked_by: null,
          })
          .eq('id', ev.id);
        rejected += 1;
      }
    } catch (err) {
      const apiErr = err instanceof MetaGraphApiError ? err : null;
      const isTransient =
        !apiErr ||
        apiErr.category === 'transient' ||
        apiErr.category === 'rate_limit' ||
        apiErr.category === 'auth_revoked';
      const canRetry = isTransient && ev.attempts < ev.max_attempts;
      const safeMsg = sanitizeForLog(
        err instanceof Error ? err.message : 'Error enviando evento a Meta Conversions API'
      );

      if (apiErr?.category === 'auth_revoked') {
        await admin
          .from('meta_connections')
          .update({
            status: 'revoked',
            last_error_code: apiErr.code ? String(apiErr.code) : '190',
            last_error_message: safeMsg,
          })
          .eq('id', activeConn.connection.id);
      }

      await admin.from('meta_event_logs').insert([
        {
          conversion_event_id: ev.id,
          attempt_number: ev.attempts,
          request_payload_sanitized: built.payload as unknown as Record<string, unknown>,
          http_status: apiErr?.httpStatus ?? null,
          response_body: apiErr?.responseBody ?? null,
          fbtrace_id: apiErr?.fbtraceId ?? null,
          is_transient_error: isTransient,
          error_message: safeMsg,
          duration_ms: Date.now() - attemptStart,
        },
      ]);

      await admin
        .from('meta_conversion_events')
        .update({
          status: canRetry ? 'retry_pending' : 'rejected_permanent',
          next_retry_at: canRetry
            ? computeNextRetryIso(ev.attempts, apiErr?.usage?.estimatedWaitSeconds || 0)
            : null,
          last_http_status: apiErr?.httpStatus ?? null,
          last_error_code: apiErr?.code ? String(apiErr.code) : 'SEND_ERROR',
          last_error_message: safeMsg,
          last_meta_response: apiErr?.responseBody ?? null,
          locked_at: null,
          locked_by: null,
        })
        .eq('id', ev.id);

      if (canRetry) retried += 1;
      else rejected += 1;
    }
  }

  await admin.from('meta_sync_logs').insert([
    {
      workspace_key: workspaceKey,
      job_type: 'capi_worker',
      trigger_source: options?.triggerSource || 'cron',
      status: rejected > 0 || retried > 0 ? 'partial' : 'success',
      records_fetched: events.length,
      records_upserted: accepted,
      error_message:
        rejected > 0 ? `${rejected} evento(s) rechazados permanentemente por Meta.` : null,
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      triggered_by: options?.triggeredBy || null,
    },
  ]);

  return { claimed: events.length, accepted, retried, rejected, skipped };
}

/**
 * Reencola manualmente un evento fallido o `internal_recorded` (NUNCA permite reenviar eventos `accepted`).
 */
export async function requeueSingleConversionEvent(eventId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const admin = createAdminClient();
  const { data: ev } = await admin
    .from('meta_conversion_events')
    .select('id, status')
    .eq('id', eventId)
    .maybeSingle();

  if (!ev) return { ok: false, error: 'Evento no encontrado.' };
  if (ev.status === 'accepted' || ev.status === 'sent') {
    return {
      ok: false,
      error: 'No se permite reenviar un evento ya aceptado por Meta (protección contra duplicados).',
    };
  }

  const { error } = await admin
    .from('meta_conversion_events')
    .update({
      status: 'pending',
      attempts: 0,
      next_retry_at: new Date().toISOString(),
      locked_at: null,
      locked_by: null,
      ineligible_reason: null,
    })
    .eq('id', eventId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
