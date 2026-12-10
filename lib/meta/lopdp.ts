import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';

/**
 * Cumplimiento LOPDP (Ecuador) — Derecho de oposición y supresión de datos publicitarios.
 * 1. Marca `leads.meta_opt_out = true` para bloquear cualquier envío futuro a Meta CAPI.
 * 2. Cancela eventos pendientes en `meta_conversion_events`.
 * 3. Anonimiza PII en `meta_lead_submissions.raw_field_data` y `normalized_data` conservando
 *    únicamente estadísticas agregadas anónimas (campaña, anuncio, fecha).
 */
export async function anonymizeLeadMetaDataForLopdp(leadId: string): Promise<{
  ok: boolean;
  submissionsAnonymized: number;
  eventsCancelled: number;
}> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  await admin.from('leads').update({ meta_opt_out: true }).eq('id', leadId);

  const { data: cancelled } = await admin
    .from('meta_conversion_events')
    .update({
      status: 'skipped_ineligible',
      ineligible_reason: 'LOPDP_DATA_DELETION: Supresión/oposición solicitada por el titular.',
      next_retry_at: null,
    })
    .eq('lead_id', leadId)
    .in('status', ['pending', 'retry_pending', 'internal_recorded'])
    .select('id');

  const { data: anonymized } = await admin
    .from('meta_lead_submissions')
    .update({
      raw_field_data: [],
      normalized_data: { anonymized: true, reason: 'LOPDP_REQUEST' },
      pii_anonymized_at: nowIso,
    })
    .eq('lead_id', leadId)
    .is('pii_anonymized_at', null)
    .select('id');

  return {
    ok: true,
    submissionsAnonymized: anonymized?.length || 0,
    eventsCancelled: cancelled?.length || 0,
  };
}
