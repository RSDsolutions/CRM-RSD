import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/utils/auth/server-role';
import { completeMetaOAuthCallback } from '@/lib/meta/oauth';
import { sanitizeForLog } from '@/lib/meta/hashing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Callback oficial de Meta OAuth 2.0.
 * Valida sesión admin, valida state anti-CSRF de un solo uso e intercambia el código por token cifrado.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const fallbackUrl = new URL('/advertising/integraciones', origin);

  try {
    await requireVerifiedAdmin();

    const oauthError = request.nextUrl.searchParams.get('error');
    const oauthErrorDesc = request.nextUrl.searchParams.get('error_description');
    if (oauthError) {
      fallbackUrl.searchParams.set(
        'oauth_error',
        sanitizeForLog(oauthErrorDesc || `Autorización cancelada o denegada (${oauthError})`)
      );
      return NextResponse.redirect(fallbackUrl);
    }

    const code = request.nextUrl.searchParams.get('code');
    const state = request.nextUrl.searchParams.get('state');

    if (!code || !state) {
      fallbackUrl.searchParams.set(
        'oauth_error',
        'Faltan parámetros obligatorios (code o state) en la respuesta de Meta.'
      );
      return NextResponse.redirect(fallbackUrl);
    }

    const result = await completeMetaOAuthCallback({ code, state });

    const successUrl = new URL(result.redirectAfter, origin);
    successUrl.searchParams.set('oauth_success', '1');
    successUrl.searchParams.set('pages', String(result.assetsSummary.pages));
    successUrl.searchParams.set('ad_accounts', String(result.assetsSummary.adAccounts));
    return NextResponse.redirect(successUrl);
  } catch (err) {
    const safeMsg = sanitizeForLog(
      err instanceof Error ? err.message : 'No se pudo completar la conexión con Meta.'
    );
    fallbackUrl.searchParams.set('oauth_error', safeMsg);
    return NextResponse.redirect(fallbackUrl);
  }
}
