export interface ParsedWhatsAppReferral {
  sourceUrl: string | null;
  sourceId: string | null;
  sourceType: string | null;
  headline: string | null;
  body: string | null;
  ctwaClid: string | null;
  raw: Record<string, unknown>;
}

export interface ParsedWhatsAppMessageEvent {
  kind: 'message' | 'echo';
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  waMessageId: string;
  customerWaId: string;
  profileName: string | null;
  timestampIso: string;
  messageType: string;
  bodyText: string;
  mediaId: string | null;
  mediaMimeType: string | null;
  mediaCaption: string | null;
  referral: ParsedWhatsAppReferral | null;
  raw: Record<string, unknown>;
}

export interface ParsedWhatsAppStatusEvent {
  kind: 'status';
  wabaId: string;
  phoneNumberId: string;
  waMessageId: string;
  recipientId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  errorMessage: string | null;
  timestampIso: string;
}

export type ParsedWhatsAppEvent = ParsedWhatsAppMessageEvent | ParsedWhatsAppStatusEvent;

export function normalizeWhatsAppDigits(raw: string): string {
  return (raw || '').replace(/[^\d]/g, '');
}

export function extractMessageContent(msg: Record<string, unknown>): {
  messageType: string;
  bodyText: string;
  mediaId: string | null;
  mediaMimeType: string | null;
  mediaCaption: string | null;
} {
  const type = typeof msg.type === 'string' ? msg.type : 'unsupported';

  if (type === 'text') {
    const t = msg.text as { body?: string } | undefined;
    return {
      messageType: 'text',
      bodyText: t?.body || '',
      mediaId: null,
      mediaMimeType: null,
      mediaCaption: null,
    };
  }

  if (type === 'button') {
    const b = msg.button as { text?: string; payload?: string } | undefined;
    return {
      messageType: 'interactive',
      bodyText: b?.text || b?.payload || '[Botón]',
      mediaId: null,
      mediaMimeType: null,
      mediaCaption: null,
    };
  }

  if (type === 'interactive') {
    const inter = msg.interactive as {
      button_reply?: { title?: string };
      list_reply?: { title?: string; description?: string };
    } | undefined;
    const text =
      inter?.button_reply?.title ||
      inter?.list_reply?.title ||
      inter?.list_reply?.description ||
      '[Respuesta interactiva]';
    return {
      messageType: 'interactive',
      bodyText: text,
      mediaId: null,
      mediaMimeType: null,
      mediaCaption: null,
    };
  }

  if (type === 'image' || type === 'video' || type === 'audio' || type === 'document' || type === 'sticker') {
    const m = msg[type] as {
      id?: string;
      mime_type?: string;
      caption?: string;
      filename?: string;
    } | undefined;
    const labels: Record<string, string> = {
      image: '📷 Imagen',
      video: '🎥 Video',
      audio: '🎵 Audio / Nota de voz',
      document: `📄 Documento${m?.filename ? `: ${m.filename}` : ''}`,
      sticker: '🏷️ Sticker',
    };
    return {
      messageType: type,
      bodyText: m?.caption || labels[type] || `[${type}]`,
      mediaId: m?.id || null,
      mediaMimeType: m?.mime_type || null,
      mediaCaption: m?.caption || null,
    };
  }

  if (type === 'location') {
    const loc = msg.location as { name?: string; address?: string; latitude?: number; longitude?: number } | undefined;
    return {
      messageType: 'location',
      bodyText: loc?.name || loc?.address || `📍 Ubicación (${loc?.latitude ?? ''}, ${loc?.longitude ?? ''})`,
      mediaId: null,
      mediaMimeType: null,
      mediaCaption: null,
    };
  }

  return {
    messageType: type,
    bodyText: `[Mensaje ${type}]`,
    mediaId: null,
    mediaMimeType: null,
    mediaCaption: null,
  };
}

function unixSecToIso(raw: unknown): string {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 1_000_000_000) {
    return new Date(n * 1000).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Extrae eventos de un webhook `whatsapp_business_account` de Meta:
 * - `messages` (entrantes del cliente + `referral` de anuncios Click-to-WhatsApp)
 * - `smb_message_echoes` (Coexistencia: respuestas enviadas desde la app WhatsApp Business del celular)
 * - `statuses` (sent / delivered / read / failed)
 */
export function extractWhatsAppWebhookEvents(payload: unknown): ParsedWhatsAppEvent[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as { object?: string; entry?: Array<Record<string, unknown>> };
  if (root.object !== 'whatsapp_business_account' || !Array.isArray(root.entry)) {
    return [];
  }

  const events: ParsedWhatsAppEvent[] = [];

  for (let i = 0; i < root.entry.length; i++) {
    const entry = root.entry[i];
    const wabaId = String(entry.id || '');
    const changes = Array.isArray(entry.changes) ? (entry.changes as Array<Record<string, unknown>>) : [];

    for (let j = 0; j < changes.length; j++) {
      const change = changes[j];
      const field = String(change.field || '');
      const value = (change.value || {}) as Record<string, unknown>;
      const metadata = (value.metadata || {}) as {
        phone_number_id?: string;
        display_phone_number?: string;
      };
      const phoneNumberId = String(metadata.phone_number_id || '');
      const displayPhoneNumber = metadata.display_phone_number || null;

      if (!phoneNumberId) continue;

      // Mapa wa_id -> profile.name
      const contactNames = new Map<string, string>();
      const contacts = Array.isArray(value.contacts) ? (value.contacts as Array<Record<string, unknown>>) : [];
      for (let c = 0; c < contacts.length; c++) {
        const waId = normalizeWhatsAppDigits(String(contacts[c].wa_id || ''));
        const prof = contacts[c].profile as { name?: string } | undefined;
        if (waId && prof?.name) contactNames.set(waId, prof.name);
      }

      // 1. Mensajes entrantes (`messages`)
      if (field === 'messages' && Array.isArray(value.messages)) {
        const msgs = value.messages as Array<Record<string, unknown>>;
        for (let m = 0; m < msgs.length; m++) {
          const msg = msgs[m];
          const waMessageId = String(msg.id || '');
          const customerWaId = normalizeWhatsAppDigits(String(msg.from || ''));
          if (!waMessageId || !customerWaId) continue;

          const content = extractMessageContent(msg);
          const rawRef = msg.referral as Record<string, unknown> | undefined;
          const referral: ParsedWhatsAppReferral | null =
            rawRef && typeof rawRef === 'object'
              ? {
                  sourceUrl: typeof rawRef.source_url === 'string' ? rawRef.source_url : null,
                  sourceId: typeof rawRef.source_id === 'string' ? rawRef.source_id : null,
                  sourceType: typeof rawRef.source_type === 'string' ? rawRef.source_type : null,
                  headline: typeof rawRef.headline === 'string' ? rawRef.headline : null,
                  body: typeof rawRef.body === 'string' ? rawRef.body : null,
                  ctwaClid: typeof rawRef.ctwa_clid === 'string' ? rawRef.ctwa_clid : null,
                  raw: rawRef,
                }
              : null;

          events.push({
            kind: 'message',
            wabaId,
            phoneNumberId,
            displayPhoneNumber,
            waMessageId,
            customerWaId,
            profileName: contactNames.get(customerWaId) || null,
            timestampIso: unixSecToIso(msg.timestamp),
            ...content,
            referral,
            raw: msg,
          });
        }
      }

      // 2. Ecos del celular en modo Coexistencia (`smb_message_echoes` o `message_echoes`)
      const echoList = Array.isArray(value.message_echoes)
        ? (value.message_echoes as Array<Record<string, unknown>>)
        : field === 'smb_message_echoes' && Array.isArray(value.messages)
          ? (value.messages as Array<Record<string, unknown>>)
          : [];

      for (let e = 0; e < echoList.length; e++) {
        const msg = echoList[e];
        const waMessageId = String(msg.id || '');
        const customerWaId = normalizeWhatsAppDigits(String(msg.to || msg.recipient_id || ''));
        if (!waMessageId || !customerWaId) continue;

        const content = extractMessageContent(msg);
        events.push({
          kind: 'echo',
          wabaId,
          phoneNumberId,
          displayPhoneNumber,
          waMessageId,
          customerWaId,
          profileName: contactNames.get(customerWaId) || null,
          timestampIso: unixSecToIso(msg.timestamp),
          ...content,
          referral: null,
          raw: msg,
        });
      }

      // 3. Estados de entrega (`statuses`)
      if (field === 'messages' && Array.isArray(value.statuses)) {
        const statuses = value.statuses as Array<Record<string, unknown>>;
        for (let s = 0; s < statuses.length; s++) {
          const st = statuses[s];
          const waMessageId = String(st.id || '');
          const statusRaw = String(st.status || '');
          if (
            !waMessageId ||
            (statusRaw !== 'sent' &&
              statusRaw !== 'delivered' &&
              statusRaw !== 'read' &&
              statusRaw !== 'failed')
          ) {
            continue;
          }
          const errs = Array.isArray(st.errors) ? (st.errors as Array<{ title?: string; message?: string; code?: number }>) : [];
          const errMsg =
            errs.length > 0
              ? `${errs[0].title || errs[0].message || 'Error de entrega'}${errs[0].code ? ` (${errs[0].code})` : ''}`
              : null;

          events.push({
            kind: 'status',
            wabaId,
            phoneNumberId,
            waMessageId,
            recipientId: normalizeWhatsAppDigits(String(st.recipient_id || '')),
            status: statusRaw,
            errorMessage: errMsg,
            timestampIso: unixSecToIso(st.timestamp),
          });
        }
      }
    }
  }

  return events;
}

/**
 * Construye el payload oficial de Meta Conversions API for Business Messaging (Click-to-WhatsApp).
 */
export function buildWhatsAppCapiPayload(input: {
  eventId: string;
  eventName: 'LeadSubmitted' | 'QualifiedLead' | 'Schedule' | 'Purchase' | 'OrderCreated';
  ctwaClid: string;
  pageId: string;
  eventTimeSec?: number;
  valueUsd?: number | null;
  currency?: string;
  testEventCode?: string | null;
}): Record<string, unknown> {
  const mappedName = input.eventName === 'QualifiedLead' ? 'LeadSubmitted' : input.eventName;
  const event: Record<string, unknown> = {
    event_name: mappedName,
    event_time: input.eventTimeSec ?? Math.floor(Date.now() / 1000),
    event_id: input.eventId,
    action_source: 'business_messaging',
    messaging_channel: 'whatsapp',
    user_data: {
      page_id: input.pageId,
      ctwa_clid: input.ctwaClid.trim(),
    },
    custom_data: {
      lead_stage: input.eventName,
      currency: input.currency || 'USD',
      ...(typeof input.valueUsd === 'number' && input.valueUsd > 0
        ? { value: Number(input.valueUsd.toFixed(2)) }
        : {}),
    },
  };

  const payload: Record<string, unknown> = { data: [event] };
  if (input.testEventCode?.trim()) {
    payload.test_event_code = input.testEventCode.trim();
  }
  return payload;
}

export const WHATSAPP_QUICK_REPLIES = [
  {
    id: 'exp04_step1',
    label: 'EXP-04 · Apertura 2 líneas',
    text: '¡Hola! Qué gusto saludarte 👋 Para mostrarte justo lo que necesitas sin hacerte perder tiempo: ¿de qué rubro es tu negocio y qué es lo que más te quita tiempo hoy (citas, seguimiento de clientes o pedidos)?',
  },
  {
    id: 'exp04_step2',
    label: 'Paso 2 · Oferta 48h/72h Contraentrega',
    text: 'Perfecto, justo hemos hecho sistemas a medida para ese tipo de negocio. Te cuento rápido cómo trabajamos para que no arriesgues nada:\n1️⃣ En 48 horas te armamos una demo funcional pensada para tu negocio (sin costo).\n2️⃣ Si te gusta y la aceptas, te entregamos el sistema listo en 72 horas.\n3️⃣ Pagas 100% a contraentrega cuando esté funcionando (sistemas de citas/CRM básicos desde $175 con 2 meses de soporte incluidos).\n\n¿Prefieres contarme por aquí en 3 audios/mensajes cómo trabajas hoy, o hacemos un diagnóstico rápido de 15 min por llamada hoy/mañana para diseñarte tu demo?',
  },
  {
    id: 'exp04_24h',
    label: 'Rescate 24h (suave)',
    text: 'Hola, paso rápido por si te quedó pendiente 😊 Si quieres te envío un ejemplo corto de cómo se ve el sistema antes de hablar de nada. ¿Te lo paso?',
  },
  {
    id: 'exp04_72h',
    label: 'Cierre limpio 72h',
    text: 'Hola, cierro tu consulta por ahora para no molestarte. Si más adelante quieres probar una demo gratis en 48h (y pagar solo contraentrega si te sirve), me escribes por aquí y lo retomamos 👍',
  },
];
