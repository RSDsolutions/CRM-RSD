import { NextRequest, NextResponse } from 'next/server';
import { verifyCronAuthorization } from '@/lib/meta/cron-auth';
import { runMetaHealthCheckJob } from '@/lib/meta/monitoring';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const unauthorized = verifyCronAuthorization(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await runMetaHealthCheckJob();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeForLog(err instanceof Error ? err.message : 'Health check error') },
      { status: 500 }
    );
  }
}
