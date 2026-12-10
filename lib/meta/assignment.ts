import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';

export interface AssignedAdvisor {
  profileId: string | null;
  fullName: string;
  email: string | null;
}

/**
 * Asigna el siguiente asesor comercial usando el pool unificado de `public.profiles`
 * mediante la RPC atómica `claim_next_advisor_for_meta_lead` (FOR UPDATE SKIP LOCKED).
 */
export async function assignNextAdvisorForMetaLead(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<AssignedAdvisor> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('claim_next_advisor_for_meta_lead', {
    p_workspace_key: workspaceKey,
  });

  if (!error && Array.isArray(data) && data.length > 0) {
    const row = data[0] as { profile_id: string; full_name: string; email: string | null };
    return {
      profileId: row.profile_id,
      fullName: row.full_name || 'Asesor Comercial',
      email: row.email || null,
    };
  }

  // Fallback seguro si todavía no se ha creado ningún perfil en la BD
  return {
    profileId: null,
    fullName: 'Robinson Solórzano',
    email: null,
  };
}
