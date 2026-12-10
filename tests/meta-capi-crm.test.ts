import { describe, it, expect } from 'vitest';
import { buildMetaCapiCrmPayload } from '@/lib/meta/capi-crm';

describe('Meta Conversions API for CRM Payload Builder & Validation', () => {
  const nowMs = new Date('2026-12-10T15:00:00.000Z').getTime();

  it('construye un payload válido de Conversions API para CRM (NO Web Pixel)', () => {
    const res = buildMetaCapiCrmPayload(
      {
        eventId: 'rsd_lead-123_qualified',
        eventName: 'QualifiedLead',
        eventTimeIso: '2026-12-10T14:55:00.000Z',
        metaLeadgenId: '1234567890123456',
        email: 'ceo@cliente.ec',
        phone: '0991234567',
        leadEventSource: 'RSD Solutions CRM',
        sendHashedPii: false,
        value: null,
        currency: 'USD',
      },
      nowMs
    );

    expect(res.valid).toBe(true);
    if (!res.valid) return;

    const ev = res.payload.data[0];
    expect(ev.action_source).toBe('system_generated');
    expect(ev.custom_data.event_source).toBe('crm');
    expect(ev.custom_data.lead_event_source).toBe('RSD Solutions CRM');
    expect(ev.user_data.lead_id).toBe('1234567890123456');
    // Sin sendHashedPii no envía em/ph
    expect(ev.user_data.em).toBeUndefined();
    expect(ev.user_data.ph).toBeUndefined();
    // Sin monto real no inventa value
    expect(ev.custom_data.value).toBeUndefined();
    expect(res.payload.test_event_code).toBeUndefined();
  });

  it('incluye valor real USD, hashes SHA-256 opcionales y test_event_code cuando corresponde', () => {
    const res = buildMetaCapiCrmPayload(
      {
        eventId: 'rsd_lead-123_converted',
        eventName: 'ConvertedCustomer',
        eventTimeIso: '2026-12-10T14:00:00.000Z',
        metaLeadgenId: '1234567890123456',
        email: 'ceo@cliente.ec',
        phone: '0991234567',
        leadEventSource: 'RSD Solutions CRM',
        sendHashedPii: true,
        value: 2500.5,
        currency: 'USD',
        testEventCode: 'TEST9988',
      },
      nowMs
    );

    expect(res.valid).toBe(true);
    if (!res.valid) return;

    const ev = res.payload.data[0];
    expect(ev.user_data.em?.[0]).toHaveLength(64);
    expect(ev.user_data.ph?.[0]).toHaveLength(64);
    expect(ev.custom_data.value).toBe(2500.5);
    expect(ev.custom_data.currency).toBe('USD');
    expect(res.payload.test_event_code).toBe('TEST9988');
  });

  it('rechaza eventos inválidos: lead_id no numérico, >7 días de antigüedad o sin identificadores', () => {
    const badLeadId = buildMetaCapiCrmPayload(
      {
        eventId: 'ev-1',
        eventName: 'QualifiedLead',
        eventTimeIso: '2026-12-10T14:00:00.000Z',
        metaLeadgenId: 'not-a-meta-id',
        email: null,
        phone: null,
        leadEventSource: 'RSD Solutions CRM',
        sendHashedPii: false,
      },
      nowMs
    );
    expect(badLeadId.valid).toBe(false);
    if (!badLeadId.valid) expect(badLeadId.code).toBe('INVALID_LEAD_ID');

    const tooOld = buildMetaCapiCrmPayload(
      {
        eventId: 'ev-2',
        eventName: 'QualifiedLead',
        eventTimeIso: '2026-12-01T00:00:00.000Z',
        metaLeadgenId: '1234567890123456',
        email: null,
        phone: null,
        leadEventSource: 'RSD Solutions CRM',
        sendHashedPii: false,
      },
      nowMs
    );
    expect(tooOld.valid).toBe(false);
    if (!tooOld.valid) expect(tooOld.code).toBe('EVENT_TOO_OLD');

    const noIds = buildMetaCapiCrmPayload(
      {
        eventId: 'ev-3',
        eventName: 'QualifiedLead',
        eventTimeIso: '2026-12-10T14:00:00.000Z',
        metaLeadgenId: null,
        email: 'a@b.com',
        phone: null,
        leadEventSource: 'RSD Solutions CRM',
        sendHashedPii: false,
      },
      nowMs
    );
    expect(noIds.valid).toBe(false);
    if (!noIds.valid) expect(noIds.code).toBe('MISSING_MATCH_KEYS');
  });
});
