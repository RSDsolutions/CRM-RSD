import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { marketingSyncPayloadSchema } from '@/lib/marketing/hub-schema';
import { upsertMarketingHubPayload } from '@/lib/marketing/hub-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function timingSafeBearerMatch(authHeader: string | null, expectedSecret: string | undefined): boolean {
  if (!authHeader || !expectedSecret) return false;
  if (!authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice(7).trim();
  if (!provided || provided.length !== expectedSecret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expectedSecret, 'utf8'));
}

function getConfiguredSyncSecrets(): string[] {
  return [process.env.MARKETING_SYNC_SECRET, process.env.CRON_SECRET].filter(
    (s): s is string => typeof s === 'string' && s.trim().length >= 16
  );
}

function isAuthorizedSyncRequest(request: Request): { ok: boolean; reason?: string } {
  const secrets = getConfiguredSyncSecrets();
  if (secrets.length === 0) {
    return {
      ok: false,
      reason: 'Sincronización no configurada en el servidor (falta MARKETING_SYNC_SECRET o CRON_SECRET).',
    };
  }
  const header = request.headers.get('authorization');
  const matched = secrets.some((secret) => timingSafeBearerMatch(header, secret));
  if (!matched) {
    return { ok: false, reason: 'Token de sincronización inválido o ausente.' };
  }
  return { ok: true };
}

export async function GET(request: Request) {
  const auth = isAuthorizedSyncRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.reason }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    endpoint: '/api/marketing/sync',
    ready: true,
    mode: 'ide_to_crm_hub',
  });
}

export async function POST(request: Request) {
  const auth = isAuthorizedSyncRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.reason }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'El cuerpo de la petición debe ser JSON válido.' },
      { status: 400 }
    );
  }

  const parsed = marketingSyncPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Payload de sincronización inválido.',
        issues: parsed.error.issues.slice(0, 10),
      },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const dryRun = url.searchParams.get('dryRun') === '1' || parsed.data.dry_run === true;

  if (dryRun) {
    return NextResponse.json({
      ok: true,
      dry_run: true,
      release_label: parsed.data.release_label,
      docs_validated: parsed.data.documents.length,
      strategies_validated: parsed.data.strategies.length,
      suggestions_validated: parsed.data.suggestions.length,
      slugs: parsed.data.documents.map((d) => d.slug),
    });
  }

  try {
    const result = await upsertMarketingHubPayload(parsed.data);
    revalidatePath('/advertising/marketing');
    revalidatePath('/advertising/estrategias');
    revalidatePath('/advertising');
    return NextResponse.json({
      ok: true,
      dry_run: false,
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error interno sincronizando Marketing Hub.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
