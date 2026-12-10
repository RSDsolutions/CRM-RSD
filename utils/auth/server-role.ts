import 'server-only';
import { createClient } from '@/utils/supabase/server';
import { UserRole } from '@/types/database.types';
import type { User } from '@supabase/supabase-js';

export interface VerifiedAuthContext {
  user: User;
  role: UserRole;
  fullName: string;
}

/**
 * Obtiene el rol real verificado desde public.profiles (NO desde user_metadata editable).
 * Evita vulnerabilidad de escalada de privilegios vía supabase.auth.updateUser().
 */
export async function getVerifiedAuthContext(): Promise<VerifiedAuthContext | null> {
  const supabase = createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .maybeSingle();

  const dbRole = profile?.role as UserRole | undefined;
  const role: UserRole =
    dbRole === 'admin' || dbRole === 'comercial' || dbRole === 'tecnico' || dbRole === 'soporte'
      ? dbRole
      : 'comercial';

  const fullName =
    profile?.full_name?.trim() || user.email?.split('@')[0] || 'Usuario RSD';

  return { user, role, fullName };
}

/**
 * Exige que la sesión pertenezca a un administrador verificado en public.profiles.
 */
export async function requireVerifiedAdmin(): Promise<VerifiedAuthContext> {
  const ctx = await getVerifiedAuthContext();
  if (!ctx) {
    throw new Error('UNAUTHORIZED: Sesión no autenticada.');
  }
  if (ctx.role !== 'admin') {
    throw new Error('FORBIDDEN: Esta operación requiere permisos de Administrador.');
  }
  return ctx;
}

/**
 * Exige permisos de administrador o asesor comercial verificado en public.profiles.
 */
export async function requireVerifiedAdvertisingReader(): Promise<VerifiedAuthContext> {
  const ctx = await getVerifiedAuthContext();
  if (!ctx) {
    throw new Error('UNAUTHORIZED: Sesión no autenticada.');
  }
  if (ctx.role !== 'admin' && ctx.role !== 'comercial') {
    throw new Error('FORBIDDEN: No tienes acceso al módulo RSD Advertising.');
  }
  return ctx;
}
