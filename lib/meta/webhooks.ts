import { z } from 'zod';
import { sha256Hex, timingSafeEqualString } from './crypto';

export const metaLeadgenChangeValueSchema = z.object({
  leadgen_id: z.union([z.string(), z.number()]).transform((v) => String(v)),
  page_id: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
  form_id: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
  ad_id: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
  adgroup_id: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
  created_time: z.union([z.number(), z.string()]).optional(),
});

export const metaWebhookPayloadSchema = z.object({
  object: z.string().min(1),
  entry: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform((v) => String(v)),
      time: z.number().optional(),
      changes: z
        .array(
          z.object({
            field: z.string(),
            value: z.record(z.unknown()),
          })
        )
        .default([]),
    })
  ),
});

export interface ExtractedLeadgenWebhookItem {
  eventObject: string;
  field: string;
  pageId: string;
  leadgenId: string;
  formId: string | null;
  adId: string | null;
  createdTime: number | null;
  idempotencyKey: string;
  rawChange: Record<string, unknown>;
}

/**
 * Valida la solicitud GET de verificación inicial de Webhook de Meta.
 */
export function verifyMetaWebhookChallenge(
  params: {
    mode: string | null;
    verifyToken: string | null;
    challenge: string | null;
  },
  expectedVerifyToken: string
): { ok: true; challenge: string } | { ok: false; reason: string } {
  if (params.mode !== 'subscribe') {
    return { ok: false, reason: 'hub.mode inválido' };
  }
  if (!params.challenge || params.challenge.trim().length === 0) {
    return { ok: false, reason: 'hub.challenge ausente' };
  }
  if (!params.verifyToken || !timingSafeEqualString(params.verifyToken, expectedVerifyToken)) {
    return { ok: false, reason: 'hub.verify_token inválido' };
  }
  return { ok: true, challenge: params.challenge };
}

/**
 * Extrae y valida eventos `leadgen` del payload JSON recibido de Meta.
 */
export function extractLeadgenWebhookItems(rawJson: unknown): {
  valid: boolean;
  items: ExtractedLeadgenWebhookItem[];
  error?: string;
} {
  const parsed = metaWebhookPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return {
      valid: false,
      items: [],
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }

  const items: ExtractedLeadgenWebhookItem[] = [];

  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== 'leadgen') continue;

      const valParsed = metaLeadgenChangeValueSchema.safeParse(change.value);
      if (!valParsed.success) continue;

      const pageId = valParsed.data.page_id || entry.id;
      const leadgenId = valParsed.data.leadgen_id;
      const createdTime =
        valParsed.data.created_time !== undefined
          ? Number(valParsed.data.created_time) || entry.time || null
          : entry.time || null;

      const idempotencyKey = sha256Hex(
        `leadgen:${pageId}:${leadgenId}:${valParsed.data.form_id || ''}`
      );

      items.push({
        eventObject: parsed.data.object,
        field: change.field,
        pageId,
        leadgenId,
        formId: valParsed.data.form_id || null,
        adId: valParsed.data.ad_id && valParsed.data.ad_id !== '0' ? valParsed.data.ad_id : null,
        createdTime,
        idempotencyKey,
        rawChange: {
          entry_id: entry.id,
          entry_time: entry.time ?? null,
          field: change.field,
          value: change.value,
        },
      });
    }
  }

  return { valid: true, items };
}
