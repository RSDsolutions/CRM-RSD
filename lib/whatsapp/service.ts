import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY, getMetaEncryptionKeyMaterial } from '@/lib/meta/config';
import { decryptSecret, encryptSecret } from '@/lib/meta/crypto';
import { metaGraphRequest, MetaGraphApiError } from '@/lib/meta/graph-client';
import { getActiveConnectionWithToken } from '@/lib/meta/tokens';
import { sanitizeForLog } from '@/lib/meta/hashing';
import {
  buildWhatsAppCapiPayload,
  extractWhatsAppWebhookEvents,
  normalizeWhatsAppDigits,
} from './helpers';
import type { WhatsAppAccountMode } from '@/types/database.types';

const HOURS_24_MS = 24 * 60 * 60 * 1000;
const HOURS_72_MS = 72 * 60 * 60 * 1000;

interface WhatsAppAccountRow {
  id: string;
  workspace_key: string;
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string;
  verified_name: string | null;
  mode: WhatsAppAccountMode;
  capi_dataset_id: string | null;
  access_token_encrypted: string | null;
  embedded_config_id: string | null;
  is_default: boolean;
  is_active: boolean;
  webhook_subscribed: boolean;
}

function formatWaError(err: unknown): string {
  if (err instanceof MetaGraphApiError) {
    const codePart = err.code ? ` (Meta ${err.code}${err.subcode ? `/${err.subcode}` : ''})` : '';
    return sanitizeForLog(`${err.message}${codePart}`);
  }
  return sanitizeForLog(err instanceof Error ? err.message : 'Error en WhatsApp Cloud API.');
}

async function resolveAccountToken(account: WhatsAppAccountRow): Promise<string> {
  if (account.access_token_encrypted) {
    const { currentKey, previousKey } = getMetaEncryptionKeyMaterial();
    return decryptSecret(account.access_token_encrypted, currentKey, previousKey).plaintext;
  }
  const active = await getActiveConnectionWithToken(account.workspace_key || DEFAULT_WORKSPACE_KEY);
  if (!active) {
    throw new Error('No hay token activo para esta cuenta de WhatsApp ni conexión Meta activa.');
  }
  return active.accessToken;
}

async function getDefaultAccount(accountId?: string): Promise<WhatsAppAccountRow | null> {
  const admin = createAdminClient();
  let q = admin
    .from('whatsapp_accounts')
    .select('*')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('is_active', true);

  if (accountId) {
    q = q.eq('id', accountId);
  } else {
    q = q.order('is_default', { ascending: false }).order('created_at', { ascending: true });
  }
  const { data } = await q.limit(1).maybeSingle();
  return (data as unknown as WhatsAppAccountRow | null) || null;
}

/**
 * Busca o crea automáticamente un Lead en `public.leads` a partir de un mensaje entrante de WhatsApp.
 * Deduplica por `normalized_phone` para no crear duplicados.
 */
async function findOrCreateLeadFromWhatsApp(params: {
  waId: string;
  profileName: string | null;
  bodyText: string;
  ctwaClid: string | null;
  referralAdId: string | null;
  referralHeadline: string | null;
}): Promise<string | null> {
  const admin = createAdminClient();
  const digits = normalizeWhatsAppDigits(params.waId);
  if (!digits) return null;

  const { data: existing } = await admin
    .from('leads')
    .select('id, ctwa_clid, source_ad_id')
    .eq('normalized_phone', digits)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    const patch: Record<string, unknown> = {};
    if (params.ctwaClid && !existing.ctwa_clid) patch.ctwa_clid = params.ctwaClid;
    if (params.referralAdId && !existing.source_ad_id) patch.source_ad_id = params.referralAdId;
    if (Object.keys(patch).length > 0) {
      await admin.from('leads').update(patch).eq('id', existing.id);
    }
    return existing.id as string;
  }

  // Buscar un asesor/admin por defecto para asignación inicial
  const { data: assignee } = await admin
    .from('profiles')
    .select('id, full_name, email')
    .in('role', ['comercial', 'admin'])
    .order('role', { ascending: true })
    .limit(1)
    .maybeSingle();

  const isFromAd = Boolean(params.ctwaClid || params.referralAdId);
  const displayName = params.profileName?.trim() || `WhatsApp +${digits}`;
  const formattedPhone = `+${digits}`;

  const combinedHint = `${params.referralHeadline || ''} ${params.bodyText || ''}`.toLowerCase();
  const inferredSoftwareType =
    combinedHint.includes('crm') || combinedHint.includes('cita') || combinedHint.includes('erp')
      ? 'ERP/CRM'
      : combinedHint.includes('tienda') || combinedHint.includes('ecommerce')
        ? 'E-commerce'
        : combinedHint.includes('página') || combinedHint.includes('pagina') || combinedHint.includes('web')
          ? 'Landing Page'
          : combinedHint.includes('app') || combinedHint.includes('móvil')
            ? 'Mobile App'
            : 'Otro';

  const { data: created, error } = await admin
    .from('leads')
    .insert([
      {
        company_name: displayName,
        contact_name: displayName,
        software_type: inferredSoftwareType,
        interaction_log: `Primer mensaje por WhatsApp${isFromAd ? ' (Anuncio Meta Ads)' : ''}: "${params.bodyText.slice(0, 300)}"`,
        appointment_scheduled: false,
        status: 'Nuevo',
        assigned_to: assignee?.full_name || assignee?.email || 'Sin asignar',
        assigned_to_user_id: assignee?.id || null,
        phone: formattedPhone,
        normalized_phone: digits,
        lead_source: isFromAd ? 'Meta Ads · WhatsApp' : 'WhatsApp Orgánico',
        priority: isFromAd ? 'Alta' : 'Media',
        main_need: params.referralHeadline || params.bodyText.slice(0, 180),
        next_action: 'Responder con guion corto EXP-04 (2 líneas)',
        next_followup_date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        contact_preference: 'WhatsApp',
        source_platform: 'whatsapp',
        source_ad_id: params.referralAdId,
        ctwa_clid: params.ctwaClid,
        attribution_status: isFromAd ? 'attributed' : 'organic',
      },
    ])
    .select('id')
    .single();

  if (error) {
    console.error('[whatsapp] failed creating lead:', sanitizeForLog(error.message));
    return null;
  }
  return (created?.id as string) || null;
}

/**
 * Procesa un payload de webhook `whatsapp_business_account` (entrantes, ecos del celular y estados).
 */
export async function ingestWhatsAppWebhookPayload(payload: unknown): Promise<{
  processedMessages: number;
  processedEchoes: number;
  processedStatuses: number;
}> {
  const events = extractWhatsAppWebhookEvents(payload);
  if (events.length === 0) {
    return { processedMessages: 0, processedEchoes: 0, processedStatuses: 0 };
  }

  const admin = createAdminClient();
  let processedMessages = 0;
  let processedEchoes = 0;
  let processedStatuses = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];

    if (ev.kind === 'status') {
      const { error } = await admin
        .from('whatsapp_messages')
        .update({
          status: ev.status,
          error_message: ev.errorMessage,
        })
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .eq('wa_message_id', ev.waMessageId);
      if (!error) processedStatuses++;
      continue;
    }

    // Buscar cuenta de WhatsApp registrada por phone_number_id (o auto-registrar en modo sandbox si coincide WABA)
    let { data: account } = await admin
      .from('whatsapp_accounts')
      .select('id')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('phone_number_id', ev.phoneNumberId)
      .maybeSingle();

    if (!account) {
      const { data: createdAcc } = await admin
        .from('whatsapp_accounts')
        .insert([
          {
            workspace_key: DEFAULT_WORKSPACE_KEY,
            waba_id: ev.wabaId || 'unknown',
            phone_number_id: ev.phoneNumberId,
            display_phone_number: ev.displayPhoneNumber || ev.phoneNumberId,
            mode: 'coexistence',
            is_active: true,
            webhook_subscribed: true,
          },
        ])
        .select('id')
        .single();
      account = createdAcc;
    }
    if (!account?.id) continue;

    // Buscar o crear conversación
    const { data: existingConv } = await admin
      .from('whatsapp_conversations')
      .select('id, lead_id, unread_count, ctwa_clid, referral_ad_id, profile_name')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('account_id', account.id)
      .eq('wa_id', ev.customerWaId)
      .maybeSingle();

    const msgTimeMs = new Date(ev.timestampIso).getTime() || Date.now();
    const isInbound = ev.kind === 'message';
    const isCtwa = Boolean(ev.referral?.ctwaClid || ev.referral?.sourceId);

    let leadId = existingConv?.lead_id || null;
    if (isInbound && !leadId) {
      leadId = await findOrCreateLeadFromWhatsApp({
        waId: ev.customerWaId,
        profileName: ev.profileName,
        bodyText: ev.bodyText,
        ctwaClid: ev.referral?.ctwaClid || null,
        referralAdId: ev.referral?.sourceId || null,
        referralHeadline: ev.referral?.headline || null,
      });
    }

    let conversationId = existingConv?.id || null;
    if (conversationId) {
      const convUpdate: Record<string, unknown> = {
        last_message_preview: ev.bodyText.slice(0, 200),
        last_message_at: ev.timestampIso,
      };
      if (ev.profileName && !existingConv?.profile_name) convUpdate.profile_name = ev.profileName;
      if (leadId && !existingConv?.lead_id) convUpdate.lead_id = leadId;
      if (isInbound) {
        convUpdate.last_inbound_at = ev.timestampIso;
        convUpdate.unread_count = (existingConv?.unread_count || 0) + 1;
        convUpdate.status = 'abierta';
        convUpdate.service_window_until = new Date(msgTimeMs + HOURS_24_MS).toISOString();
      } else {
        convUpdate.last_outbound_at = ev.timestampIso;
      }
      if (isCtwa) {
        convUpdate.is_from_ctwa_ad = true;
        if (ev.referral?.ctwaClid) convUpdate.ctwa_clid = ev.referral.ctwaClid;
        if (ev.referral?.sourceId) convUpdate.referral_ad_id = ev.referral.sourceId;
        if (ev.referral?.sourceId) convUpdate.referral_source_id = ev.referral.sourceId;
        if (ev.referral?.headline) convUpdate.referral_headline = ev.referral.headline;
        if (ev.referral?.sourceUrl) convUpdate.referral_source_url = ev.referral.sourceUrl;
        convUpdate.referral_raw = ev.referral?.raw || null;
        convUpdate.free_entry_window_until = new Date(msgTimeMs + HOURS_72_MS).toISOString();
      }
      await admin.from('whatsapp_conversations').update(convUpdate).eq('id', conversationId);
    } else {
      const { data: createdConv } = await admin
        .from('whatsapp_conversations')
        .insert([
          {
            workspace_key: DEFAULT_WORKSPACE_KEY,
            account_id: account.id,
            lead_id: leadId,
            wa_id: ev.customerWaId,
            profile_name: ev.profileName || `+${ev.customerWaId}`,
            last_message_preview: ev.bodyText.slice(0, 200),
            last_message_at: ev.timestampIso,
            last_inbound_at: isInbound ? ev.timestampIso : null,
            last_outbound_at: isInbound ? null : ev.timestampIso,
            unread_count: isInbound ? 1 : 0,
            status: 'abierta',
            is_from_ctwa_ad: isCtwa,
            ctwa_clid: ev.referral?.ctwaClid || null,
            referral_ad_id: ev.referral?.sourceId || null,
            referral_source_id: ev.referral?.sourceId || null,
            referral_headline: ev.referral?.headline || null,
            referral_source_url: ev.referral?.sourceUrl || null,
            referral_raw: ev.referral?.raw || null,
            service_window_until: isInbound ? new Date(msgTimeMs + HOURS_24_MS).toISOString() : null,
            free_entry_window_until: isCtwa ? new Date(msgTimeMs + HOURS_72_MS).toISOString() : null,
          },
        ])
        .select('id')
        .single();
      conversationId = createdConv?.id || null;
    }

    if (!conversationId) continue;

    // Insertar mensaje con idempotencia estricta por wa_message_id
    const { error: msgErr } = await admin.from('whatsapp_messages').upsert(
      [
        {
          workspace_key: DEFAULT_WORKSPACE_KEY,
          conversation_id: conversationId,
          account_id: account.id,
          wa_message_id: ev.waMessageId,
          direction: isInbound ? 'inbound' : 'outbound_echo',
          source: isInbound ? 'customer' : 'mobile_app_echo',
          message_type: ev.messageType,
          body_text: ev.bodyText,
          media_id: ev.mediaId,
          media_mime_type: ev.mediaMimeType,
          media_caption: ev.mediaCaption,
          status: isInbound ? 'received' : 'sent',
          wa_timestamp: ev.timestampIso,
          raw_payload: ev.raw,
        },
      ],
      { onConflict: 'workspace_key,wa_message_id', ignoreDuplicates: true }
    );

    if (!msgErr) {
      if (isInbound) processedMessages++;
      else processedEchoes++;
    }
  }

  return { processedMessages, processedEchoes, processedStatuses };
}

/**
 * Envía un mensaje de texto libre desde el CRM (dentro de la ventana de 24h / 72h CTWA).
 */
export async function sendWhatsAppTextMessage(params: {
  actorUserId: string;
  conversationId: string;
  text: string;
}) {
  const cleanText = params.text.trim();
  if (!cleanText) return { success: false, error: 'Escribe un mensaje antes de enviar.' };

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('whatsapp_conversations')
    .select('*')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('id', params.conversationId)
    .maybeSingle();

  if (!conv) return { success: false, error: 'Conversación no encontrada.' };

  const account = await getDefaultAccount(conv.account_id as string);
  if (!account) return { success: false, error: 'Cuenta de WhatsApp no encontrada o inactiva.' };

  try {
    const token = await resolveAccountToken(account);
    const res = await metaGraphRequest<{ messages?: Array<{ id?: string }> }>(
      `/${account.phone_number_id}/messages`,
      {
        method: 'POST',
        accessToken: token,
        body: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: conv.wa_id,
          type: 'text',
          text: { preview_url: false, body: cleanText },
        },
        timeoutMs: 20_000,
      }
    );

    const waMessageId = res.data?.messages?.[0]?.id;
    if (!waMessageId) {
      throw new Error('Meta no devolvió un ID de mensaje confirmado.');
    }

    const nowIso = new Date().toISOString();
    await admin.from('whatsapp_messages').insert([
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        conversation_id: conv.id,
        account_id: account.id,
        wa_message_id: waMessageId,
        direction: 'outbound',
        source: 'crm',
        message_type: 'text',
        body_text: cleanText,
        status: 'sent',
        sent_by: params.actorUserId,
        wa_timestamp: nowIso,
        raw_payload: res.data || {},
      },
    ]);

    await admin
      .from('whatsapp_conversations')
      .update({
        last_message_preview: cleanText.slice(0, 200),
        last_message_at: nowIso,
        last_outbound_at: nowIso,
        unread_count: 0,
      })
      .eq('id', conv.id);

    return { success: true, waMessageId };
  } catch (err) {
    return { success: false, error: formatWaError(err) };
  }
}

/**
 * Envía una plantilla aprobada (ej. `hello_world` en modo prueba) para iniciar o reactivar un chat.
 */
export async function sendWhatsAppTemplateMessage(params: {
  actorUserId: string;
  toPhone: string;
  templateName: string;
  languageCode?: string;
  accountId?: string;
}) {
  const digits = normalizeWhatsAppDigits(params.toPhone);
  if (digits.length < 10) {
    return { success: false, error: 'Ingresa un número válido con código de país (ej. 593999340807).' };
  }

  const account = await getDefaultAccount(params.accountId);
  if (!account) return { success: false, error: 'No hay ninguna cuenta de WhatsApp configurada.' };

  try {
    const token = await resolveAccountToken(account);
    const tplName = params.templateName.trim();
    const lang = params.languageCode?.trim() || 'en_US';
    const res = await metaGraphRequest<{ messages?: Array<{ id?: string }> }>(
      `/${account.phone_number_id}/messages`,
      {
        method: 'POST',
        accessToken: token,
        body: {
          messaging_product: 'whatsapp',
          to: digits,
          type: 'template',
          template: {
            name: tplName,
            language: { code: lang },
          },
        },
        timeoutMs: 20_000,
      }
    );

    const waMessageId = res.data?.messages?.[0]?.id;
    if (!waMessageId) throw new Error('Meta no devolvió confirmación del envío.');

    const admin = createAdminClient();
    const nowIso = new Date().toISOString();
    const { data: conv } = await admin
      .from('whatsapp_conversations')
      .upsert(
        [
          {
            workspace_key: DEFAULT_WORKSPACE_KEY,
            account_id: account.id,
            wa_id: digits,
            profile_name: `+${digits}`,
            last_message_preview: `[Plantilla] ${tplName}`,
            last_message_at: nowIso,
            last_outbound_at: nowIso,
            status: 'abierta',
          },
        ],
        { onConflict: 'workspace_key,account_id,wa_id' }
      )
      .select('id')
      .single();

    if (conv?.id) {
      await admin.from('whatsapp_messages').upsert(
        [
          {
            workspace_key: DEFAULT_WORKSPACE_KEY,
            conversation_id: conv.id,
            account_id: account.id,
            wa_message_id: waMessageId,
            direction: 'outbound',
            source: 'crm',
            message_type: 'template',
            body_text: `[Plantilla enviada: ${tplName}]`,
            status: 'sent',
            sent_by: params.actorUserId,
            wa_timestamp: nowIso,
            raw_payload: res.data || {},
          },
        ],
        { onConflict: 'workspace_key,wa_message_id', ignoreDuplicates: true }
      );
    }

    return { success: true, waMessageId, conversationId: conv?.id || null };
  } catch (err) {
    return { success: false, error: formatWaError(err) };
  }
}

/**
 * Envía señal de conversión a Meta Conversions API for Business Messaging usando `ctwa_clid`.
 */
export async function sendWhatsAppCapiConversion(params: {
  actorUserId: string;
  conversationId: string;
  eventName: 'LeadSubmitted' | 'QualifiedLead' | 'Schedule' | 'Purchase';
  valueUsd?: number | null;
}) {
  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('whatsapp_conversations')
    .select('id, account_id, lead_id, ctwa_clid, wa_id')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('id', params.conversationId)
    .maybeSingle();

  if (!conv) return { success: false, error: 'Conversación no encontrada.' };
  if (!conv.ctwa_clid) {
    return {
      success: false,
      error:
        'Esta conversación no tiene ctwa_clid (no llegó desde un anuncio Click-to-WhatsApp). Meta solo acepta señales CAPI de Mensajes con ctwa_clid real.',
    };
  }

  const [account, { data: settings }, { data: pageAsset }] = await Promise.all([
    getDefaultAccount(conv.account_id as string),
    admin
      .from('meta_capi_settings')
      .select('test_mode, test_event_code')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .maybeSingle(),
    admin
      .from('meta_assets')
      .select('meta_asset_id')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('asset_type', 'page')
      .limit(1)
      .maybeSingle(),
  ]);

  if (!account) return { success: false, error: 'Cuenta de WhatsApp no encontrada.' };
  const datasetId = account.capi_dataset_id || '931837959574062';
  const pageId = pageAsset?.meta_asset_id || '1158085834062627';
  const eventId = `wa_${conv.id}_${params.eventName}_${Date.now()}`;

  const payload = buildWhatsAppCapiPayload({
    eventId,
    eventName: params.eventName,
    ctwaClid: conv.ctwa_clid as string,
    pageId,
    valueUsd: params.valueUsd ?? null,
    currency: 'USD',
    testEventCode: settings?.test_mode ? (settings.test_event_code as string | null) : null,
  });

  try {
    const token = await resolveAccountToken(account);
    const res = await metaGraphRequest<Record<string, unknown>>(`/${datasetId}/events`, {
      method: 'POST',
      accessToken: token,
      body: payload,
      timeoutMs: 20_000,
    });

    await admin.from('whatsapp_capi_events').insert([
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        conversation_id: conv.id,
        lead_id: conv.lead_id,
        event_id: eventId,
        event_name: params.eventName,
        ctwa_clid: conv.ctwa_clid,
        dataset_id: datasetId,
        value_usd: params.valueUsd ?? null,
        currency: 'USD',
        status: 'sent',
        meta_response: res.data || {},
        sent_at: new Date().toISOString(),
        created_by: params.actorUserId,
      },
    ]);

    return { success: true, eventId, datasetId };
  } catch (err) {
    const msg = formatWaError(err);
    await admin.from('whatsapp_capi_events').insert([
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        conversation_id: conv.id,
        lead_id: conv.lead_id,
        event_id: eventId,
        event_name: params.eventName,
        ctwa_clid: conv.ctwa_clid,
        dataset_id: datasetId,
        value_usd: params.valueUsd ?? null,
        currency: 'USD',
        status: 'failed',
        error_message: msg,
        created_by: params.actorUserId,
      },
    ]);
    return { success: false, error: msg };
  }
}

export async function saveWhatsAppAccount(input: {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  mode: WhatsAppAccountMode;
  capiDatasetId?: string | null;
  accessTokenPlain?: string | null;
  embeddedConfigId?: string | null;
  isDefault?: boolean;
}) {
  const admin = createAdminClient();
  const payload: Record<string, unknown> = {
    workspace_key: DEFAULT_WORKSPACE_KEY,
    waba_id: input.wabaId.trim(),
    phone_number_id: input.phoneNumberId.trim(),
    display_phone_number: input.displayPhoneNumber.trim(),
    mode: input.mode,
    capi_dataset_id: input.capiDatasetId?.trim() || '931837959574062',
    embedded_config_id: input.embeddedConfigId?.trim() || null,
    is_default: input.isDefault !== false,
    is_active: true,
    last_synced_at: new Date().toISOString(),
  };

  if (input.accessTokenPlain?.trim()) {
    const { currentKey } = getMetaEncryptionKeyMaterial();
    payload.access_token_encrypted = encryptSecret(input.accessTokenPlain.trim(), currentKey);
  }

  const { data, error } = await admin
    .from('whatsapp_accounts')
    .upsert([payload], { onConflict: 'workspace_key,phone_number_id' })
    .select('id, waba_id, phone_number_id')
    .single();

  if (error) return { success: false, error: error.message };
  return { success: true, account: data };
}

export async function subscribeWabaToAppWebhook(accountId?: string) {
  const account = await getDefaultAccount(accountId);
  if (!account) return { success: false, error: 'Cuenta de WhatsApp no encontrada.' };

  try {
    const token = await resolveAccountToken(account);
    const res = await metaGraphRequest<{ success?: boolean }>(`/${account.waba_id}/subscribed_apps`, {
      method: 'POST',
      accessToken: token,
      timeoutMs: 15_000,
    });
    if (res.data?.success !== true) {
      throw new Error('Meta no confirmó la suscripción de la WABA al webhook.');
    }
    const admin = createAdminClient();
    await admin
      .from('whatsapp_accounts')
      .update({ webhook_subscribed: true, last_synced_at: new Date().toISOString() })
      .eq('id', account.id);
    return { success: true };
  } catch (err) {
    return { success: false, error: formatWaError(err) };
  }
}
