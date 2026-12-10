import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { Lead, MetaLeadMatchType } from '@/types/database.types';
import { normalizePhoneEcuador } from './hashing';

export interface DeduplicationOutcome {
  matchType: MetaLeadMatchType;
  isDuplicate: boolean;
  existingLead: Lead | null;
  existingClientId: string | null;
  existingSubmissionId: string | null;
}

/**
 * Motor de deduplicación en 4 prioridades estrictas:
 * 1. meta_leadgen_id (idempotencia exacta)
 * 2. Contacto/Cliente existente en `clients` o `client_contacts`
 * 3. Correo normalizado en `leads`
 * 4. Teléfono normalizado en `leads`
 */
export async function findDuplicateContactForMetaLead(params: {
  metaLeadgenId: string;
  normalizedEmail: string | null;
  normalizedPhone: string | null;
}): Promise<DeduplicationOutcome> {
  const admin = createAdminClient();

  // Prioridad 1: Identificador de lead de Meta exacto
  const { data: existingSubmission } = await admin
    .from('meta_lead_submissions')
    .select('id, lead_id, client_id')
    .eq('meta_leadgen_id', params.metaLeadgenId)
    .maybeSingle();

  if (existingSubmission) {
    let existingLead: Lead | null = null;
    if (existingSubmission.lead_id) {
      const { data } = await admin
        .from('leads')
        .select('*')
        .eq('id', existingSubmission.lead_id)
        .maybeSingle();
      existingLead = (data as Lead | null) ?? null;
    }

    return {
      matchType: 'duplicate_leadgen',
      isDuplicate: true,
      existingLead,
      existingClientId: existingSubmission.client_id ?? existingLead?.client_id ?? null,
      existingSubmissionId: existingSubmission.id,
    };
  }

  // También comprobar directamente leads.meta_leadgen_id por consistencia
  const { data: leadByMetaId } = await admin
    .from('leads')
    .select('*')
    .eq('meta_leadgen_id', params.metaLeadgenId)
    .maybeSingle();

  if (leadByMetaId) {
    return {
      matchType: 'duplicate_leadgen',
      isDuplicate: true,
      existingLead: leadByMetaId as Lead,
      existingClientId: leadByMetaId.client_id || null,
      existingSubmissionId: null,
    };
  }

  // Prioridad 2: Contacto / Cliente existente en clients o client_contacts
  const existingClient = await findExistingClientByContact(
    params.normalizedEmail,
    params.normalizedPhone
  );

  if (existingClient) {
    let linkedLead: Lead | null = null;
    if (existingClient.lead_id) {
      const { data } = await admin
        .from('leads')
        .select('*')
        .eq('id', existingClient.lead_id)
        .maybeSingle();
      linkedLead = (data as Lead | null) ?? null;
    } else {
      const { data } = await admin
        .from('leads')
        .select('*')
        .eq('client_id', existingClient.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      linkedLead = (data as Lead | null) ?? null;
    }

    return {
      matchType: 'existing_client',
      isDuplicate: true,
      existingLead: linkedLead,
      existingClientId: existingClient.id,
      existingSubmissionId: null,
    };
  }

  // Prioridad 3: Correo normalizado en leads
  if (params.normalizedEmail) {
    const { data: leadByEmail } = await admin
      .from('leads')
      .select('*')
      .eq('normalized_email', params.normalizedEmail)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (leadByEmail) {
      return {
        matchType: 'existing_lead_email',
        isDuplicate: true,
        existingLead: leadByEmail as Lead,
        existingClientId: leadByEmail.client_id || null,
        existingSubmissionId: null,
      };
    }
  }

  // Prioridad 4: Teléfono normalizado en leads
  if (params.normalizedPhone) {
    const { data: leadByPhone } = await admin
      .from('leads')
      .select('*')
      .eq('normalized_phone', params.normalizedPhone)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (leadByPhone) {
      return {
        matchType: 'existing_lead_phone',
        isDuplicate: true,
        existingLead: leadByPhone as Lead,
        existingClientId: leadByPhone.client_id || null,
        existingSubmissionId: null,
      };
    }
  }

  return {
    matchType: 'new_lead',
    isDuplicate: false,
    existingLead: null,
    existingClientId: null,
    existingSubmissionId: null,
  };
}

async function findExistingClientByContact(
  normalizedEmail: string | null,
  normalizedPhone: string | null
): Promise<{ id: string; lead_id: string | null } | null> {
  const admin = createAdminClient();

  if (normalizedEmail) {
    const { data: directClient } = await admin
      .from('clients')
      .select('id, lead_id')
      .ilike('email', normalizedEmail)
      .limit(1)
      .maybeSingle();
    if (directClient) return directClient;

    const { data: contactMatch } = await admin
      .from('client_contacts')
      .select('client_id')
      .ilike('email', normalizedEmail)
      .limit(1)
      .maybeSingle();
    if (contactMatch?.client_id) {
      const { data: client } = await admin
        .from('clients')
        .select('id, lead_id')
        .eq('id', contactMatch.client_id)
        .maybeSingle();
      if (client) return client;
    }
  }

  if (normalizedPhone) {
    const tailDigits = normalizedPhone.replace(/\D/g, '').slice(-9);
    if (tailDigits.length >= 7) {
      const { data: clientsCand } = await admin
        .from('clients')
        .select('id, lead_id, phone, whatsapp')
        .or(`phone.ilike.%${tailDigits}%,whatsapp.ilike.%${tailDigits}%`)
        .limit(10);

      for (const c of clientsCand || []) {
        if (
          normalizePhoneEcuador(c.phone) === normalizedPhone ||
          normalizePhoneEcuador(c.whatsapp) === normalizedPhone
        ) {
          return { id: c.id, lead_id: c.lead_id };
        }
      }

      const { data: contactsCand } = await admin
        .from('client_contacts')
        .select('client_id, phone, whatsapp')
        .or(`phone.ilike.%${tailDigits}%,whatsapp.ilike.%${tailDigits}%`)
        .limit(10);

      for (const cc of contactsCand || []) {
        if (
          normalizePhoneEcuador(cc.phone) === normalizedPhone ||
          normalizePhoneEcuador(cc.whatsapp) === normalizedPhone
        ) {
          const { data: client } = await admin
            .from('clients')
            .select('id, lead_id')
            .eq('id', cc.client_id)
            .maybeSingle();
          if (client) return client;
        }
      }
    }
  }

  return null;
}

/**
 * Construye solo los campos vacíos que se pueden enriquecer de forma segura en un lead existente
 * SIN sobrescribir nunca datos comerciales útiles ya registrados.
 */
export function buildNonDestructiveLeadEnrichment(
  existing: Lead,
  incoming: {
    phone: string | null;
    normalizedPhone: string | null;
    email: string | null;
    city: string | null;
    province: string | null;
    contactRole: string | null;
    mainNeed: string | null;
    referenceBudget: string | null;
    teamSize: string | null;
  }
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};

  if (!existing.phone && incoming.phone) {
    updates.phone = incoming.phone;
    updates.normalized_phone = incoming.normalizedPhone;
  }
  if (!existing.email && incoming.email) {
    updates.email = incoming.email;
  }
  if (!existing.city && incoming.city) {
    updates.city = incoming.city;
  }
  if (!existing.province && incoming.province) {
    updates.province = incoming.province;
  }
  if (!existing.contact_role && incoming.contactRole) {
    updates.contact_role = incoming.contactRole;
  }
  if (!existing.main_need && incoming.mainNeed) {
    updates.main_need = incoming.mainNeed;
  }
  if (!existing.reference_budget && incoming.referenceBudget) {
    updates.reference_budget = incoming.referenceBudget;
  }
  if (!existing.team_size && incoming.teamSize) {
    updates.team_size = incoming.teamSize;
  }

  return updates;
}
