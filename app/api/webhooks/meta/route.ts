import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY, getMetaWebhookConfig } from '@/lib/meta/config';
import { verifyMetaWebhookSignature } from '@/lib/meta/crypto';
import {
  extractLeadgenWebhookItems,
  verifyMetaWebhookChallenge,
} from '@/lib/meta/webhooks';
import { processPendingWebhookEvents } from '@/lib/meta/lead-capture';
import { ingestWhatsAppWebhookPayload } from '@/lib/whatsapp/service';
import { checkSlidingRateLimit } from '@/lib/meta/rate-limit';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/webhooks/meta — Verificación oficial del Webhook de Meta.
 */
export async function GET(request: NextRequest) {
  try {
    const { verifyToken } = getMetaWebhookConfig();
    const result = verifyMetaWebhookChallenge(
      {
        mode: request.nextUrl.searchParams.get('hub.mode'),
        verifyToken: request.nextUrl.searchParams.get('hub.verify_token'),
        challenge: request.nextUrl.searchParams.get('hub.challenge'),
      },
      verifyToken
    );

    if (!result.ok) {
      return new NextResponse('Forbidden', { status: 403 });
    }

    return new NextResponse(result.challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  } catch (err) {
    console.error('[Meta Webhook GET] Error de configuración:', sanitizeForLog(String(err)));
    return NextResponse.json(
      { error: 'Webhook verification not configured' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/webhooks/meta — Recepción segura de eventos Meta Lead Ads (`leadgen`).
 * 1. Rate limiting defensivo.
 * 2. Lectura del cuerpo crudo original y validación obligatoria de X-Hub-Signature-256.
 * 3. Validación estructural Zod.
 * 4. Persistencia durable e idempotente en `meta_webhook_events`.
 * 5. Procesamiento asíncrono con timeout acotado (garantizando ACK 200 rápido a Meta).
 */
export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const rl = checkSlidingRateLimit(`meta_webhook:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  let appSecret: string;
  try {
    appSecret = getMetaWebhookConfig().appSecret;
  } catch (err) {
    console.error('[Meta Webhook POST] Config faltante:', sanitizeForLog(String(err)));
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  // Leer cuerpo original sin alterar antes de JSON.parse
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const signatureValid = verifyMetaWebhookSignature(rawBody, signature, appSecret);

  if (!signatureValid) {
    return NextResponse.json({ error: 'Invalid X-Hub-Signature-256' }, { status: 401 });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 });
  }

  // Enrutar webhooks oficiales de WhatsApp Business Cloud API / Coexistencia
  if (
    parsedBody &&
    typeof parsedBody === 'object' &&
    (parsedBody as { object?: string }).object === 'whatsapp_business_account'
  ) {
    try {
      const waResult = await ingestWhatsAppWebhookPayload(parsedBody);
      return NextResponse.json({ received: true, channel: 'whatsapp', ...waResult }, { status: 200 });
    } catch (err) {
      console.error('[Meta Webhook WhatsApp] Error:', sanitizeForLog(String(err)));
      return NextResponse.json({ received: true, channel: 'whatsapp', error: 'logged' }, { status: 200 });
    }
  }

  const extracted = extractLeadgenWebhookItems(parsedBody);
  if (!extracted.valid) {
    return NextResponse.json(
      { error: 'Invalid webhook payload structure', details: extracted.error },
      { status: 400 }
    );
  }

  if (extracted.items.length === 0) {
    return NextResponse.json({ received: true, events: 0 }, { status: 200 });
  }

  try {
    const admin = createAdminClient();
    const rowsToInsert = extracted.items.map((item) => ({
      workspace_key: DEFAULT_WORKSPACE_KEY,
      event_object: item.eventObject,
      field: item.field,
      meta_page_id: item.pageId,
      meta_leadgen_id: item.leadgenId,
      meta_form_id: item.formId,
      meta_ad_id: item.adId,
      idempotency_key: item.idempotencyKey,
      signature_valid: true,
      raw_payload: item.rawChange,
      status: 'received',
    }));

    // Idempotencia estricta por idempotency_key
    const { error: insertErr } = await admin
      .from('meta_webhook_events')
      .upsert(rowsToInsert, { onConflict: 'idempotency_key', ignoreDuplicates: true });

    if (insertErr) {
      console.error('[Meta Webhook POST] Error persistiendo evento:', insertErr.message);
      return NextResponse.json({ error: 'Persistence failed' }, { status: 500 });
    }

    // Procesamiento rápido acotado (máx 3.5s) para disponibilidad inmediata sin arriesgar timeout de Meta;
    // cualquier evento pendiente o fallido será retomado por /api/cron/meta/backfill-leads.
    await Promise.race([
      processPendingWebhookEvents(Math.min(extracted.items.length, 10)).catch((e) => {
        console.warn('[Meta Webhook POST] Procesamiento diferido al cron:', sanitizeForLog(String(e)));
      }),
      new Promise((resolve) => setTimeout(resolve, 3500)),
    ]);

    return NextResponse.json(
      { received: true, queued: extracted.items.length },
      { status: 200 }
    );
  } catch (err) {
    console.error('[Meta Webhook POST] Error inesperado:', sanitizeForLog(String(err)));
    return NextResponse.json({ error: 'Internal processing error' }, { status: 500 });
  }
}
