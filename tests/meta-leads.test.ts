import { describe, it, expect } from 'vitest';
import { normalizeMetaLeadNode } from '@/lib/meta/lead-normalizer';
import { buildNonDestructiveLeadEnrichment } from '@/lib/meta/deduplication';
import { Lead } from '@/types/database.types';

describe('Meta Lead Normalizer & Non-Destructive Deduplication Enrichment', () => {
  it('normaliza un lead completo de Instagram Ads con preguntas personalizadas', () => {
    const normalized = normalizeMetaLeadNode({
      id: '1234567890123456',
      created_time: '2026-12-10T14:30:00+0000',
      platform: 'ig',
      is_organic: false,
      campaign_id: '900111222',
      campaign_name: 'Campaña ERP Distribuidoras EC',
      adset_id: '800111222',
      adset_name: 'Gerentes Guayas',
      ad_id: '700111222',
      ad_name: 'Video Demo Inventario',
      form_id: '600111222',
      field_data: [
        { name: 'full_name', values: ['María Fernanda Gómez'] },
        { name: 'email', values: ['  Maria.Gomez@DistribuidoraEC.com '] },
        { name: 'phone_number', values: ['098 765 4321'] },
        { name: 'empresa', values: ['Distribuidora Costa Sur'] },
        { name: 'ciudad', values: ['Guayaquil'] },
        { name: 'que_necesitas', values: ['Sistema ERP de inventario y facturación'] },
      ],
    });

    expect(normalized.contactName).toBe('María Fernanda Gómez');
    expect(normalized.companyName).toBe('Distribuidora Costa Sur');
    expect(normalized.normalizedEmail).toBe('maria.gomez@distribuidoraec.com');
    expect(normalized.normalizedPhone).toBe('+593987654321');
    expect(normalized.sourcePlatform).toBe('instagram');
    expect(normalized.leadSource).toBe('Instagram Ads');
    expect(normalized.softwareType).toBe('ERP/CRM');
    expect(normalized.attributionStatus).toBe('meta_direct');
    expect(normalized.campaignId).toBe('900111222');
  });

  it('no falla cuando faltan campos opcionales en un formulario mínimo', () => {
    const normalized = normalizeMetaLeadNode({
      id: '999888777666555',
      field_data: [{ name: 'first_name', values: ['Carlos'] }],
    });

    expect(normalized.contactName).toBe('Carlos');
    expect(normalized.companyName).toContain('Carlos');
    expect(normalized.normalizedEmail).toBeNull();
    expect(normalized.normalizedPhone).toBeNull();
    expect(normalized.softwareType).toBe('Otro');
  });

  it('enriquece solo campos vacíos sin sobrescribir información comercial existente', () => {
    const existingLead = {
      id: 'lead-1',
      company_name: 'Empresa Real S.A.',
      contact_name: 'Juan Pérez',
      software_type: 'ERP/CRM',
      interaction_log: 'Historial previo',
      appointment_scheduled: false,
      appointment_date: null,
      status: 'Diagnóstico',
      assigned_to: 'Robinson Solórzano',
      phone: '+593991112222',
      email: null,
      city: 'Quito',
      province: null,
      contact_role: null,
      main_need: 'ERP contable',
      reference_budget: null,
      team_size: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    } as Lead;

    const patch = buildNonDestructiveLeadEnrichment(existingLead, {
      phone: '+593999999999', // ya tiene phone -> NO debe sobrescribir
      normalizedPhone: '+593999999999',
      email: 'juan@empresa.ec', // estaba vacío -> SÍ enriquece
      city: 'Cuenca', // ya tiene city -> NO sobrescribe
      province: 'Pichincha', // estaba vacío -> SÍ enriquece
      contactRole: 'Gerente',
      mainNeed: 'Otro texto', // ya tiene main_need -> NO sobrescribe
      referenceBudget: '$3,000',
      teamSize: '15 personas',
    });

    expect(patch.phone).toBeUndefined();
    expect(patch.city).toBeUndefined();
    expect(patch.main_need).toBeUndefined();
    expect(patch.email).toBe('juan@empresa.ec');
    expect(patch.province).toBe('Pichincha');
    expect(patch.contact_role).toBe('Gerente');
    expect(patch.reference_budget).toBe('$3,000');
  });
});
