import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import { metaGraphRequest, MetaGraphApiError } from './graph-client';
import { getActiveConnectionWithToken, getPageAccessToken } from './tokens';
import { MetaGraphLeadNode, normalizeMetaLeadNode } from './lead-normalizer';
import {
  buildNonDestructiveLeadEnrichment,
  findDuplicateContactForMetaLead,
} from './deduplication';
import { assignNextAdvisorForMetaLead } from './assignment';
import { computeNextRetryIso } from './rate-limit';
import { sanitizeForLog } from './hashing';
import { MetaLeadMatchType, MetaWebhookEvent } from '@/types/database.types';

const LEAD_GRAPH_FIELDS =
  'id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform';

export interface LeadIngestionResult {
  leadgenId: string;
  matchType: MetaLeadMatchType;
  leadId: string | null;
  clientId: string | null;
  submissionId: string | null;
  assignedTo: string | null;
}

/**
 * Consulta Meta Graph API por un `leadgen_id` y ejecuta el pipeline completo de captación:
 * Graph API -> Normalización -> Deduplicación -> Creación/Vinculación CRM -> Asignación -> Actividad + Tarea + Notificación.
 */
export async function fetchAndIngestMetaLead(params: {
  leadgenId: string;
  pageId: string | null;
  formId?: string | null;
  adId?: string | null;
  webhookEventId?: string | null;
  workspaceKey?: string;
}): Promise<LeadIngestionResult> {
  const workspaceKey = params.workspaceKey || DEFAULT_WORKSPACE_KEY;

  // Obtener Page Access Token (o System User Token)
  let token: string | null = null;
  if (params.pageId) {
    const pageAuth = await getPageAccessToken(params.pageId, workspaceKey);
    token = pageAuth?.token || null;
  }
  if (!token) {
    const active = await getActiveConnectionWithToken(workspaceKey);
    token = active?.accessToken || null;
  }
  if (!token) {
    throw new Error(
      `No existe token activo de Meta para consultar el lead ${params.leadgenId}.`
    );
  }

  const res = await metaGraphRequest<MetaGraphLeadNode>(
    `/${encodeURIComponent(params.leadgenId)}`,
    {
      method: 'GET',
      accessToken: token,
      params: { fields: LEAD_GRAPH_FIELDS },
    }
  );

  return ingestMetaLeadNode({
    node: res.data,
    pageId: params.pageId,
    fallbackFormId: params.formId ?? null,
    fallbackAdId: params.adId ?? null,
    webhookEventId: params.webhookEventId ?? null,
    workspaceKey,
  });
}

/**
 * Ingresa un nodo de lead ya recuperado de Meta Graph API (usado tanto por Webhooks como por Backfill).
 */
export async function ingestMetaLeadNode(params: {
  node: MetaGraphLeadNode;
  pageId: string | null;
  fallbackFormId?: string | null;
  fallbackAdId?: string | null;
  webhookEventId?: string | null;
  workspaceKey?: string;
}): Promise<LeadIngestionResult> {
  const workspaceKey = params.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const admin = createAdminClient();

  const normalized = normalizeMetaLeadNode(params.node, {
    formId: params.fallbackFormId,
    adId: params.fallbackAdId,
  });

  // 1. Deduplicación en 4 niveles
  const dedup = await findDuplicateContactForMetaLead({
    metaLeadgenId: normalized.metaLeadgenId,
    normalizedEmail: normalized.normalizedEmail,
    normalizedPhone: normalized.normalizedPhone,
  });

  if (dedup.matchType === 'duplicate_leadgen') {
    return {
      leadgenId: normalized.metaLeadgenId,
      matchType: 'duplicate_leadgen',
      leadId: dedup.existingLead?.id || null,
      clientId: dedup.existingClientId,
      submissionId: dedup.existingSubmissionId,
      assignedTo: dedup.existingLead?.assigned_to || null,
    };
  }

  let targetLeadId: string | null = dedup.existingLead?.id || null;
  let targetClientId: string | null = dedup.existingClientId;
  let assignedUserId: string | null = dedup.existingLead?.assigned_to_user_id || null;
  let assignedName: string = dedup.existingLead?.assigned_to || '';

  // 2A. Caso: Lead Nuevo -> Asignación por turnos sobre profiles + creación en public.leads
  if (dedup.matchType === 'new_lead') {
    const advisor = await assignNextAdvisorForMetaLead(workspaceKey);
    assignedUserId = advisor.profileId;
    assignedName = advisor.fullName;

    const { data: createdLead, error: createLeadErr } = await admin
      .from('leads')
      .insert([
        {
          company_name: normalized.companyName,
          contact_name: normalized.contactName,
          contact_role: normalized.contactRole,
          software_type: normalized.softwareType,
          interaction_log: normalized.interactionSummary,
          appointment_scheduled: false,
          status: 'Nuevo',
          assigned_to: assignedName,
          assigned_to_user_id: assignedUserId,
          phone: normalized.phone,
          normalized_phone: normalized.normalizedPhone,
          email: normalized.email,
          lead_source: normalized.leadSource,
          campaign: normalized.campaignName || normalized.campaignId,
          priority: 'Alta',
          city: normalized.city,
          province: normalized.province,
          main_need: normalized.mainNeed,
          reference_budget: normalized.referenceBudget,
          team_size: normalized.teamSize,
          next_action: 'Primer contacto inmediato (Lead Meta Ads)',
          next_followup_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          contact_preference: normalized.phone ? 'WhatsApp' : 'Correo',
          source_platform: normalized.sourcePlatform,
          source_campaign_id: normalized.campaignId,
          source_adset_id: normalized.adsetId,
          source_ad_id: normalized.adId,
          source_form_id: normalized.formId,
          meta_leadgen_id: normalized.metaLeadgenId,
          meta_page_id: params.pageId,
          meta_created_time: normalized.metaCreatedTime,
          attribution_status: normalized.attributionStatus,
        },
      ])
      .select('id, assigned_to, assigned_to_user_id')
      .single();

    if (createLeadErr || !createdLead) {
      throw new Error(`No se pudo crear el lead en CRM: ${createLeadErr?.message}`);
    }

    targetLeadId = createdLead.id;
  } else if (dedup.existingLead) {
    // 2B. Caso: Contacto existente -> NO crear cliente duplicado ni sobrescribir datos útiles
    const enrichment = buildNonDestructiveLeadEnrichment(dedup.existingLead, {
      phone: normalized.phone,
      normalizedPhone: normalized.normalizedPhone,
      email: normalized.email,
      city: normalized.city,
      province: normalized.province,
      contactRole: normalized.contactRole,
      mainNeed: normalized.mainNeed,
      referenceBudget: normalized.referenceBudget,
      teamSize: normalized.teamSize,
    });

    if (Object.keys(enrichment).length > 0) {
      await admin.from('leads').update(enrichment).eq('id', dedup.existingLead.id);
    }
  }

  // 3. Registrar envío inmutable en meta_lead_submissions
  const { data: submission, error: subErr } = await admin
    .from('meta_lead_submissions')
    .insert([
      {
        workspace_key: workspaceKey,
        webhook_event_id: params.webhookEventId || null,
        lead_id: targetLeadId,
        client_id: targetClientId,
        meta_leadgen_id: normalized.metaLeadgenId,
        meta_page_id: params.pageId,
        meta_form_id: normalized.formId,
        meta_campaign_id: normalized.campaignId,
        meta_campaign_name: normalized.campaignName,
        meta_adset_id: normalized.adsetId,
        meta_adset_name: normalized.adsetName,
        meta_ad_id: normalized.adId,
        meta_ad_name: normalized.adName,
        platform: normalized.sourcePlatform,
        is_organic: normalized.isOrganic,
        meta_created_time: normalized.metaCreatedTime,
        raw_field_data: Array.isArray(params.node.field_data) ? params.node.field_data : [],
        normalized_data: {
          contact_name: normalized.contactName,
          company_name: normalized.companyName,
          software_type: normalized.softwareType,
          custom_answers: normalized.customAnswers,
        },
        match_type: dedup.matchType,
        is_duplicate: dedup.isDuplicate,
      },
    ])
    .select('id')
    .single();

  if (subErr) {
    // Si otro worker insertó exactamente el mismo meta_leadgen_id concurrentemente, es idempotente
    if (subErr.code === '23505') {
      return {
        leadgenId: normalized.metaLeadgenId,
        matchType: 'duplicate_leadgen',
        leadId: targetLeadId,
        clientId: targetClientId,
        submissionId: null,
        assignedTo: assignedName || null,
      };
    }
    throw new Error(`Error registrando meta_lead_submissions: ${subErr.message}`);
  }

  // 4. Registrar actividad comercial en public.activities
  const activitySummary =
    dedup.matchType === 'new_lead'
      ? `Nuevo prospecto captado automáticamente desde ${normalized.leadSource}${
          normalized.campaignName ? ` (${normalized.campaignName})` : ''
        }.`
      : dedup.matchType === 'existing_client'
      ? `Cliente existente completó un nuevo formulario en ${normalized.leadSource}${
          normalized.campaignName ? ` (${normalized.campaignName})` : ''
        }. No se creó cliente duplicado.`
      : `Contacto existente re-ingresó vía formulario de ${normalized.leadSource}${
          normalized.campaignName ? ` (${normalized.campaignName})` : ''
        }. Historial conservado.`;

  await admin.from('activities').insert([
    {
      lead_id: targetLeadId,
      client_id: targetClientId,
      activity_type: 'Nota interna',
      user_id: assignedUserId,
      summary: activitySummary,
      result:
        dedup.matchType === 'new_lead'
          ? 'Pendiente de primer contacto'
          : 'Re-captación publicitaria registrada',
      next_step: 'Contactar al prospecto y validar requerimiento de software',
      next_followup_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      visibility: 'Interno',
      status: 'Realizada',
    },
  ]);

  // 5. Crear tarea automática de seguimiento inmediato en public.tasks
  await admin.from('tasks').insert([
    {
      title:
        dedup.matchType === 'new_lead'
          ? `Contactar lead Meta Ads: ${normalized.contactName}`
          : `Atender nueva solicitud Meta Ads de contacto existente: ${normalized.contactName}`,
      description: normalized.interactionSummary,
      category: 'Comercial',
      priority: 'Alta',
      status: 'Pendiente',
      assigned_to: assignedUserId,
      due_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      lead_id: targetLeadId,
      client_id: targetClientId,
    },
  ]);

  // 6. Enviar notificación interna al asesor responsable en public.notifications
  if (assignedUserId) {
    await admin.from('notifications').insert([
      {
        user_id: assignedUserId,
        title:
          dedup.matchType === 'new_lead'
            ? `Nuevo lead de ${normalized.leadSource}`
            : `Nueva captación Meta de contacto existente`,
        message: `${normalized.contactName} (${normalized.companyName})${
          normalized.campaignName ? ` — Campaña: ${normalized.campaignName}` : ''
        }`,
        type: 'meta_lead',
        link_url: '/advertising/leads',
      },
    ]);
  }

  return {
    leadgenId: normalized.metaLeadgenId,
    matchType: dedup.matchType,
    leadId: targetLeadId,
    clientId: targetClientId,
    submissionId: submission.id,
    assignedTo: assignedName || null,
  };
}

/**
 * Procesa un lote de eventos webhook pendientes usando la RPC atómica `claim_meta_webhook_events`.
 */
export async function processPendingWebhookEvents(batchSize = 20): Promise<{
  claimed: number;
  processed: number;
  duplicates: number;
  retried: number;
  failed: number;
}> {
  const admin = createAdminClient();
  const { data: claimedRows, error } = await admin.rpc('claim_meta_webhook_events', {
    p_batch_size: batchSize,
  });

  if (error || !Array.isArray(claimedRows) || claimedRows.length === 0) {
    return { claimed: 0, processed: 0, duplicates: 0, retried: 0, failed: 0 };
  }

  let processed = 0;
  let duplicates = 0;
  let retried = 0;
  let failed = 0;

  for (const row of claimedRows as MetaWebhookEvent[]) {
    if (!row.meta_leadgen_id) {
      await admin
        .from('meta_webhook_events')
        .update({
          status: 'failed',
          last_error: 'Evento webhook sin meta_leadgen_id.',
          processed_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      failed += 1;
      continue;
    }

    try {
      const result = await fetchAndIngestMetaLead({
        leadgenId: row.meta_leadgen_id,
        pageId: row.meta_page_id,
        formId: row.meta_form_id,
        adId: row.meta_ad_id,
        webhookEventId: row.id,
        workspaceKey: row.workspace_key,
      });

      const nextStatus = result.matchType === 'duplicate_leadgen' ? 'duplicate' : 'processed';
      await admin
        .from('meta_webhook_events')
        .update({
          status: nextStatus,
          last_error: null,
          processed_at: new Date().toISOString(),
        })
        .eq('id', row.id);

      if (nextStatus === 'duplicate') duplicates += 1;
      else processed += 1;
    } catch (err) {
      const safeError = sanitizeForLog(
        err instanceof Error ? err.message : 'Error procesando webhook de lead'
      );
      const isTransient =
        !(err instanceof MetaGraphApiError) ||
        err.category === 'transient' ||
        err.category === 'rate_limit';

      const canRetry = isTransient && row.attempts < 5;

      await admin
        .from('meta_webhook_events')
        .update({
          status: canRetry ? 'retry_pending' : 'failed',
          next_retry_at: canRetry ? computeNextRetryIso(row.attempts) : null,
          last_error: safeError,
        })
        .eq('id', row.id);

      if (canRetry) retried += 1;
      else failed += 1;
    }
  }

  return {
    claimed: claimedRows.length,
    processed,
    duplicates,
    retried,
    failed,
  };
}
