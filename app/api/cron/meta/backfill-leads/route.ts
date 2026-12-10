import { NextRequest, NextResponse } from 'next/server';
import { verifyCronAuthorization } from '@/lib/meta/cron-auth';
import { runMetaLeadsBackfill } from '@/lib/meta/lead-backfill';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const unauthorized = verifyCronAuthorization(request);
  if (unauthorized) return unauthorized;

  try {
    const daysParam = Number(request.nextUrl.searchParams.get('days') || '7');
    const lookbackDays = Number.isFinite(daysParam) ? Math.max(1, Math.min(daysParam, 90)) : 7;

    const result = await runMetaLeadsBackfill({
      lookbackDays,
      triggerSource: 'cron',
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeForLog(err instanceof Error ? err.message : 'Backfill error') },
      { status: 500 }
    );
  }
}
