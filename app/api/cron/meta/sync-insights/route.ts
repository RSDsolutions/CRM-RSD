import { NextRequest, NextResponse } from 'next/server';
import { verifyCronAuthorization } from '@/lib/meta/cron-auth';
import { syncMetaAdsInsights } from '@/lib/meta/insights';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const unauthorized = verifyCronAuthorization(request);
  if (unauthorized) return unauthorized;

  try {
    const modeParam = request.nextUrl.searchParams.get('mode');
    const mode = modeParam === 'historical' ? 'historical' : 'recent';
    const sinceDate = request.nextUrl.searchParams.get('since') || undefined;
    const untilDate = request.nextUrl.searchParams.get('until') || undefined;

    const result = await syncMetaAdsInsights({
      mode,
      sinceDate,
      untilDate,
      triggerSource: 'cron',
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeForLog(err instanceof Error ? err.message : 'Insights sync error') },
      { status: 500 }
    );
  }
}
