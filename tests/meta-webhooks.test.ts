import { describe, it, expect } from 'vitest';
import {
  extractLeadgenWebhookItems,
  verifyMetaWebhookChallenge,
} from '@/lib/meta/webhooks';

describe('Meta Webhooks Verification & Payload Extraction', () => {
  it('verifica correctamente el reto GET de Meta Webhooks', () => {
    const ok = verifyMetaWebhookChallenge(
      { mode: 'subscribe', verifyToken: 'rsd_verify_secret_123', challenge: '99887766' },
      'rsd_verify_secret_123'
    );
    expect(ok).toEqual({ ok: true, challenge: '99887766' });

    const wrongToken = verifyMetaWebhookChallenge(
      { mode: 'subscribe', verifyToken: 'wrong', challenge: '99887766' },
      'rsd_verify_secret_123'
    );
    expect(wrongToken.ok).toBe(false);

    const wrongMode = verifyMetaWebhookChallenge(
      { mode: 'unsubscribe', verifyToken: 'rsd_verify_secret_123', challenge: '99887766' },
      'rsd_verify_secret_123'
    );
    expect(wrongMode.ok).toBe(false);
  });

  it('extrae notificaciones leadgen válidas con idempotency_key determinista', () => {
    const payload = {
      object: 'page',
      entry: [
        {
          id: '516540199134611',
          time: 1733800000,
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: '55459717045641545',
                page_id: '516540199134611',
                form_id: '551111744595541',
                ad_id: '987654321098765',
                created_time: 1733799995,
              },
            },
            {
              field: 'feed',
              value: { post_id: 'ignored' },
            },
          ],
        },
      ],
    };

    const first = extractLeadgenWebhookItems(payload);
    const second = extractLeadgenWebhookItems(payload);

    expect(first.valid).toBe(true);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].leadgenId).toBe('55459717045641545');
    expect(first.items[0].pageId).toBe('516540199134611');
    expect(first.items[0].formId).toBe('551111744595541');
    expect(first.items[0].adId).toBe('987654321098765');
    expect(first.items[0].idempotencyKey).toBe(second.items[0].idempotencyKey);
  });

  it('rechaza payloads malformados y normaliza ad_id = 0 a null', () => {
    const invalid = extractLeadgenWebhookItems({ invalid: true });
    expect(invalid.valid).toBe(false);

    const organic = extractLeadgenWebhookItems({
      object: 'page',
      entry: [
        {
          id: '111',
          changes: [
            {
              field: 'leadgen',
              value: { leadgen_id: '222333444555666', ad_id: '0' },
            },
          ],
        },
      ],
    });
    expect(organic.valid).toBe(true);
    expect(organic.items[0].adId).toBeNull();
  });
});
