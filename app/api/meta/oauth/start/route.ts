import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/utils/auth/server-role';
import { createMetaOAuthAuthorizationUrl } from '@/lib/meta/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Inicia el flujo OAuth con Meta. Exclusivo para administradores verificados en public.profiles.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireVerifiedAdmin();
    const redirectAfter =
      request.nextUrl.searchParams.get('next') || '/advertising/integraciones';

    // Evitar open redirect interno
    const safeRedirectAfter = redirectAfter.startsWith('/advertising')
      ? redirectAfter
      : '/advertising/integraciones';

    const { authorizationUrl } = await createMetaOAuthAuthorizationUrl({
      userId: auth.user.id,
      redirectAfter: safeRedirectAfter,
    });

    return NextResponse.redirect(authorizationUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error iniciando OAuth con Meta';
    const isAuthErr = message.startsWith('UNAUTHORIZED') || message.startsWith('FORBIDDEN');

    if (isAuthErr) {
      return NextResponse.json({ error: message }, { status: message.startsWith('UNAUTHORIZED') ? 401 : 403 });
    }

    const fallback = new URL('/advertising/integraciones', request.nextUrl.origin);
    fallback.searchParams.set('oauth_error', message);
    return NextResponse.redirect(fallback);
  }
}
