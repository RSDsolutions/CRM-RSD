import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { getCronSecret } from './config';
import { timingSafeEqualString } from './crypto';

/**
 * Verifica que el Cron Job externo (Vercel Cron / Supabase pg_cron) envíe
 * la cabecera Authorization: Bearer <CRON_SECRET> en tiempo constante.
 */
export function verifyCronAuthorization(request: NextRequest): NextResponse | null {
  let expectedSecret: string;
  try {
    expectedSecret = getCronSecret();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'CRON_SECRET no configurado' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) {
    return NextResponse.json({ error: 'Unauthorized cron call' }, { status: 401 });
  }

  const provided = authHeader.slice(prefix.length).trim();
  if (!timingSafeEqualString(provided, expectedSecret)) {
    return NextResponse.json({ error: 'Invalid cron credentials' }, { status: 401 });
  }

  return null;
}
