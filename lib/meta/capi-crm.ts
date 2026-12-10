import { hashEmailForMetaCapi, hashPhoneForMetaCapi } from './hashing';

export interface CapiCrmEventInput {
  eventId: string;
  eventName: string;
  eventTimeIso: string;
  metaLeadgenId: string | null;
  email: string | null;
  phone: string | null;
  leadEventSource: string;
  sendHashedPii: boolean;
  value?: number | null;
  currency?: string | null;
  testEventCode?: string | null;
}

export interface MetaCapiCrmPayload {
  data: Array<{
    event_name: string;
    event_time: number;
    event_id: string;
    action_source: 'system_generated';
    user_data: {
      lead_id?: string;
      em?: string[];
      ph?: string[];
    };
    custom_data: {
      event_source: 'crm';
      lead_event_source: string;
      value?: number;
      currency?: string;
    };
  }>;
  test_event_code?: string;
}

export type CapiValidationResult =
  | { valid: true; payload: MetaCapiCrmPayload }
  | { valid: false; reason: string; code: string };

const MAX_EVENT_AGE_SECONDS = 7 * 24 * 60 * 60; // Meta CAPI rechaza eventos con event_time > 7 días
const META_LEAD_ID_REGEX = /^\d{10,22}$/;

/**
 * Construye y valida un payload oficial de Meta Conversions API para CRM.
 * - action_source = "system_generated"
 * - custom_data.event_source = "crm"
 * - user_data.lead_id sin hash (15-17+ dígitos como string numérico)
 * - No incluye event_source_url ni parámetros inventados de Pixel web.
 */
export function buildMetaCapiCrmPayload(
  input: CapiCrmEventInput,
  nowMs = Date.now()
): CapiValidationResult {
  const eventName = input.eventName.trim();
  if (!eventName || !/^[A-Za-z0-9_ -]{2,64}$/.test(eventName)) {
    return {
      valid: false,
      code: 'INVALID_EVENT_NAME',
      reason: 'Nombre de evento CAPI inválido o vacío.',
    };
  }

  const parsedTimeMs = new Date(input.eventTimeIso).getTime();
  if (Number.isNaN(parsedTimeMs)) {
    return {
      valid: false,
      code: 'INVALID_EVENT_TIME',
      reason: 'event_time no es una fecha ISO válida.',
    };
  }

  const nowSec = Math.floor(nowMs / 1000);
  let eventTimeSec = Math.floor(parsedTimeMs / 1000);
  if (eventTimeSec > nowSec) {
    eventTimeSec = nowSec;
  }

  if (nowSec - eventTimeSec > MAX_EVENT_AGE_SECONDS) {
    return {
      valid: false,
      code: 'EVENT_TOO_OLD',
      reason: 'event_time supera el límite de 7 días exigido por Meta Conversions API.',
    };
  }

  const userData: MetaCapiCrmPayload['data'][number]['user_data'] = {};

  if (input.metaLeadgenId) {
    const cleanLeadId = input.metaLeadgenId.trim();
    if (!META_LEAD_ID_REGEX.test(cleanLeadId)) {
      return {
        valid: false,
        code: 'INVALID_LEAD_ID',
        reason: `meta_leadgen_id "${cleanLeadId}" no tiene formato numérico válido de Meta.`,
      };
    }
    userData.lead_id = cleanLeadId;
  }

  if (input.sendHashedPii) {
    const emHash = hashEmailForMetaCapi(input.email);
    const phHash = hashPhoneForMetaCapi(input.phone);
    if (emHash) userData.em = [emHash];
    if (phHash) userData.ph = [phHash];
  }

  if (!userData.lead_id && !userData.em && !userData.ph) {
    return {
      valid: false,
      code: 'MISSING_MATCH_KEYS',
      reason:
        'El evento no cuenta con lead_id de Meta ni identificadores hasheados permitidos (em/ph).',
    };
  }

  const customData: MetaCapiCrmPayload['data'][number]['custom_data'] = {
    event_source: 'crm',
    lead_event_source: input.leadEventSource.trim() || 'RSD Solutions CRM',
  };

  if (typeof input.value === 'number' && Number.isFinite(input.value) && input.value > 0) {
    customData.value = Math.round(input.value * 100) / 100;
    customData.currency = (input.currency || 'USD').trim().toUpperCase();
  }

  const payload: MetaCapiCrmPayload = {
    data: [
      {
        event_name: eventName,
        event_time: eventTimeSec,
        event_id: input.eventId,
        action_source: 'system_generated',
        user_data: userData,
        custom_data: customData,
      },
    ],
  };

  if (input.testEventCode && input.testEventCode.trim().length > 0) {
    payload.test_event_code = input.testEventCode.trim();
  }

  return { valid: true, payload };
}
