import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const ENVELOPE_PREFIX = 'v1';

/**
 * Decodifica una clave de cifrado de 32 bytes (64 hex chars o base64 equivalente).
 */
export function parseEncryptionKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  throw new Error(
    'Clave de cifrado inválida: META_TOKEN_ENCRYPTION_KEY debe representar exactamente 32 bytes (64 hex o base64).'
  );
}

/**
 * Cifra un token sensible con AES-256-GCM y IV aleatorio de 96 bits.
 * Formato: v1:<iv_base64>:<tag_base64>:<ciphertext_base64>
 */
export function encryptSecret(plaintext: string, rawKey: string): string {
  if (!plaintext) {
    throw new Error('No se puede cifrar un secreto vacío.');
  }
  const key = parseEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

/**
 * Descifra un sobre AES-256-GCM. Soporta rotación probando `previousRawKey` si falla la clave actual.
 */
export function decryptSecret(
  envelope: string,
  currentRawKey: string,
  previousRawKey?: string | null
): { plaintext: string; usedPreviousKey: boolean } {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_PREFIX) {
    throw new Error('Formato de secreto cifrado inválido o corrupto.');
  }

  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Metadatos criptográficos inválidos en el secreto cifrado.');
  }

  const tryDecrypt = (rawKey: string): string => {
    const key = parseEncryptionKey(rawKey);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  };

  try {
    return { plaintext: tryDecrypt(currentRawKey), usedPreviousKey: false };
  } catch (primaryErr) {
    if (previousRawKey) {
      try {
        return { plaintext: tryDecrypt(previousRawKey), usedPreviousKey: true };
      } catch {
        // continúa al error seguro
      }
    }
    throw new Error(
      `No se pudo descifrar el token de Meta (verifique META_TOKEN_ENCRYPTION_KEY): ${
        primaryErr instanceof Error ? primaryErr.message : 'auth tag mismatch'
      }`
    );
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateSecureRandomHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Ejecuta comparación dummy para minimizar timing leak sobre longitud
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Valida la firma X-Hub-Signature-256 de Meta Webhooks sobre el cuerpo original crudo.
 */
export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader || !appSecret) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;

  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  return timingSafeEqualString(providedHex, expectedHex);
}
