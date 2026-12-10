import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  decryptSecret,
  encryptSecret,
  timingSafeEqualString,
  verifyMetaWebhookSignature,
} from '@/lib/meta/crypto';
import {
  hashEmailForMetaCapi,
  hashPhoneForMetaCapi,
  normalizeEmail,
  normalizePhoneEcuador,
  sanitizeForLog,
} from '@/lib/meta/hashing';

describe('Meta Crypto, Key Rotation & Security', () => {
  const keyV1 = crypto.randomBytes(32).toString('hex');
  const keyV2 = crypto.randomBytes(32).toString('hex');

  it('cifra y descifra tokens con AES-256-GCM generando IV único por ejecución', () => {
    const token = 'EAA_FAKE_TEST_TOKEN_1234567890';
    const enc1 = encryptSecret(token, keyV1);
    const enc2 = encryptSecret(token, keyV1);

    expect(enc1).not.toBe(enc2);
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(enc1).not.toContain(token);

    const dec = decryptSecret(enc1, keyV1);
    expect(dec.plaintext).toBe(token);
    expect(dec.usedPreviousKey).toBe(false);
  });

  it('soporta rotación de claves usando previousKey sin pérdida de acceso', () => {
    const token = 'EAA_ROTATED_TOKEN_987654321';
    const encWithV1 = encryptSecret(token, keyV1);

    const dec = decryptSecret(encWithV1, keyV2, keyV1);
    expect(dec.plaintext).toBe(token);
    expect(dec.usedPreviousKey).toBe(true);
  });

  it('rechaza ciphertext manipulado o clave incorrecta', () => {
    const enc = encryptSecret('secret-token', keyV1);
    const parts = enc.split(':');
    parts[3] = Buffer.from('tampered-payload').toString('base64');

    expect(() => decryptSecret(parts.join(':'), keyV1)).toThrow();
    expect(() => decryptSecret(enc, keyV2)).toThrow();
  });

  it('valida firma X-Hub-Signature-256 sobre cuerpo crudo y rechaza firmas falsas', () => {
    const appSecret = 'test_meta_app_secret_xyz';
    const rawBody = JSON.stringify({ object: 'page', entry: [{ id: '123', changes: [] }] });
    const validSig =
      'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

    expect(verifyMetaWebhookSignature(rawBody, validSig, appSecret)).toBe(true);
    expect(verifyMetaWebhookSignature(rawBody + ' ', validSig, appSecret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, 'sha256=' + '0'.repeat(64), appSecret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, null, appSecret)).toBe(false);
    expect(timingSafeEqualString('abc', 'abc')).toBe(true);
    expect(timingSafeEqualString('abc', 'abcd')).toBe(false);
  });

  it('normaliza y hashea email/teléfono Ecuador según estándar Meta CAPI y sanitiza logs', () => {
    expect(normalizeEmail('  Carlos@Empresa.EC  ')).toBe('carlos@empresa.ec');
    expect(normalizeEmail('no-es-correo')).toBeNull();

    expect(normalizePhoneEcuador('099 123 4567')).toBe('+593991234567');
    expect(normalizePhoneEcuador('991234567')).toBe('+593991234567');
    expect(normalizePhoneEcuador('+593-99-123-4567')).toBe('+593991234567');

    const emailHash = hashEmailForMetaCapi('Carlos@Empresa.EC');
    const phoneHash = hashPhoneForMetaCapi('099 123 4567');
    expect(emailHash).toHaveLength(64);
    expect(phoneHash).toBe(
      crypto.createHash('sha256').update('593991234567').digest('hex')
    );

    const sanitized = sanitizeForLog(
      'Error en https://graph.facebook.com?access_token=EAA12345678901234567890123 para usuario cliente@empresa.ec'
    );
    expect(sanitized).not.toContain('EAA12345678901234567890123');
    expect(sanitized).not.toContain('cliente@empresa.ec');
    expect(sanitized).toContain('[REDACTED]');
    expect(sanitized).toContain('[EMAIL_REDACTED]');
  });
});
