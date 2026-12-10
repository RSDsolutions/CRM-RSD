import { NextRequest, NextResponse } from 'next/server';
import { verifyCronAuthorization } from '@/lib/meta/cron-auth';
import { syncMetaCampaignHierarchy } from '@/lib/meta/campaigns';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const unauthorized = verifyCronAuthorization(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await syncMetaCampaignHierarchy({ triggerSource: 'cron' });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeForLog(err instanceof Error ? err.message : 'Campaign sync error') },
      { status: 500 }
    );
  }
}
