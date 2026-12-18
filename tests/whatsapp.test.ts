import { describe, it, expect } from 'vitest';
import {
  buildWhatsAppCapiPayload,
  extractWhatsAppWebhookEvents,
  normalizeWhatsAppDigits,
} from '@/lib/whatsapp/helpers';

describe('WhatsApp Cloud API & Coexistence Helpers', () => {
  it('normalizes Ecuador and international phone numbers to digits only', () => {
    expect(normalizeWhatsAppDigits('+593 99 934-0807')).toBe('593999340807');
    expect(normalizeWhatsAppDigits('+1 (555) 633-3866')).toBe('15556333866');
  });

  it('extracts inbound CTWA referral message, Coexistence echo, and delivery status', () => {
    const sample = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '1497546098370111',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '1591937717329517', display_phone_number: '15556333866' },
                contacts: [{ wa_id: '593987654321', profile: { name: 'Carlos Pérez' } }],
                messages: [
                  {
                    id: 'wamid.inbound1',
                    from: '593987654321',
                    timestamp: '1766000000',
                    type: 'text',
                    text: { body: 'Hola, quiero info del sistema de citas' },
                    referral: {
                      source_id: '120253626222730736',
                      source_type: 'ad',
                      headline: 'Sistema de Citas $175',
                      ctwa_clid: 'ctwa_abc_123',
                    },
                  },
                ],
                statuses: [
                  {
                    id: 'wamid.out1',
                    recipient_id: '593987654321',
                    status: 'read',
                    timestamp: '1766000010',
                  },
                ],
              },
            },
            {
              field: 'smb_message_echoes',
              value: {
                metadata: { phone_number_id: '1591937717329517' },
                message_echoes: [
                  {
                    id: 'wamid.echo1',
                    to: '593987654321',
                    timestamp: '1766000020',
                    type: 'text',
                    text: { body: '¡Hola Carlos! Te respondo desde el celular' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const events = extractWhatsAppWebhookEvents(sample);
    expect(events).toHaveLength(3);

    const inbound = events[0];
    expect(inbound.kind).toBe('message');
    if (inbound.kind === 'message') {
      expect(inbound.customerWaId).toBe('593987654321');
      expect(inbound.profileName).toBe('Carlos Pérez');
      expect(inbound.referral?.ctwaClid).toBe('ctwa_abc_123');
      expect(inbound.referral?.sourceId).toBe('120253626222730736');
    }

    expect(events[1].kind).toBe('status');
    expect(events[2].kind).toBe('echo');
  });

  it('builds official CAPI for Business Messaging payload with ctwa_clid', () => {
    const payload = buildWhatsAppCapiPayload({
      eventId: 'wa_ev_1',
      eventName: 'Purchase',
      ctwaClid: 'ctwa_xyz_789',
      pageId: '1158085834062627',
      valueUsd: 175,
      testEventCode: 'TEST32180',
    }) as { data: Array<Record<string, unknown>>; test_event_code?: string };

    expect(payload.test_event_code).toBe('TEST32180');
    expect(payload.data[0].action_source).toBe('business_messaging');
    expect(payload.data[0].messaging_channel).toBe('whatsapp');
    expect((payload.data[0].user_data as { ctwa_clid: string }).ctwa_clid).toBe('ctwa_xyz_789');
  });
});
