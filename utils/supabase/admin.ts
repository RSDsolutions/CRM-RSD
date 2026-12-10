import 'server-only';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Cliente administrativo de Supabase (service_role) EXCLUSIVO DE SERVIDOR.
 * Protegido con `server-only` para impedir importación en componentes cliente.
 * Usado por Webhooks, Crons, OAuth, cifrado de tokens y cola CAPI CRM.
 */
export function createAdminClient(): SupabaseClient {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || supabaseUrl.includes('placeholder')) {
    throw new Error(
      'Configuración incompleta: NEXT_PUBLIC_SUPABASE_URL es obligatoria para el cliente administrativo.'
    );
  }

  if (!serviceRoleKey || serviceRoleKey.trim().length < 20) {
    throw new Error(
      'Configuración incompleta: SUPABASE_SERVICE_ROLE_KEY es obligatoria en el servidor para operar RSD Advertising.'
    );
  }

  cachedAdminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return cachedAdminClient;
}
