import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Rutas API externas autenticadas criptográficamente (HMAC-SHA256 / CRON_SECRET),
 * nunca mediante sesión de navegador.
 */
function isPublicSignedApiRoute(pathname: string): boolean {
  return (
    pathname === '/api/webhooks/meta' ||
    pathname.startsWith('/api/webhooks/meta/') ||
    pathname.startsWith('/api/cron/meta/') ||
    pathname === '/api/marketing/sync' ||
    pathname === '/privacidad'
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Webhooks de Meta y Cron Jobs autenticados criptográficamente NO deben redirigir a /login
  if (isPublicSignedApiRoute(pathname)) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const isAuthPage = pathname.startsWith('/login');
  const isApiRoute = pathname.startsWith('/api/');

  // Si no hay variables de entorno configuradas aún, permitir ver la UI para configuración
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder') ||
    process.env.NEXT_PUBLIC_SUPABASE_URL.includes('tu-proyecto')
  ) {
    return response;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // APIs internas autenticadas deben responder 401 JSON (salvo OAuth browser redirect)
  if (!user && isApiRoute && !pathname.startsWith('/api/meta/oauth/')) {
    return NextResponse.json(
      { error: 'No autenticado. Inicia sesión para acceder a este recurso.' },
      { status: 401 }
    );
  }

  // Si no está autenticado y no está en /login, redirigir a /login
  if (!user && !isAuthPage) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    return NextResponse.redirect(redirectUrl);
  }

  // Si ya está autenticado e intenta ir a /login, redirigir al Dashboard
  if (user && isAuthPage) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/';
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
