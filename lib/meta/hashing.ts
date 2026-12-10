import { sha256Hex } from './crypto';

/**
 * Normaliza un correo electrónico según estándar Meta CAPI y deduplicación CRM.
 */
export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const cleaned = email.trim().toLowerCase();
  if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Normaliza teléfonos a formato E.164 priorizando numeración de Ecuador (+593).
 * Ej: "099 123 4567" -> "+593991234567", "991234567" -> "+593991234567", "+593 99-123-4567" -> "+593991234567"
 */
export function normalizePhoneEcuador(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;

  if (digits.length === 10 && digits.startsWith('0')) {
    return `+593${digits.slice(1)}`;
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return `+593${digits}`;
  }
  if (digits.startsWith('593') && digits.length >= 11 && digits.length <= 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('00') && digits.length >= 10) {
    return `+${digits.slice(2)}`;
  }
  return `+${digits}`;
}

/**
 * Meta CAPI exige teléfono solo con dígitos incluyendo código de país (sin '+' ni espacios) antes de SHA-256.
 */
export function hashPhoneForMetaCapi(phone?: string | null): string | null {
  const e164 = normalizePhoneEcuador(phone);
  if (!e164) return null;
  const digitsOnly = e164.replace(/\D/g, '');
  if (digitsOnly.length < 8) return null;
  return sha256Hex(digitsOnly);
}

/**
 * Meta CAPI exige email en minúsculas sin espacios antes de SHA-256.
 */
export function hashEmailForMetaCapi(email?: string | null): string | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return sha256Hex(normalized);
}

/**
 * Normaliza texto de nombre/ciudad para hash CAPI (minúsculas, sin acentos ni signos).
 */
export function hashTextForMetaCapi(value?: string | null): string | null {
  if (!value) return null;
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!normalized) return null;
  return sha256Hex(normalized);
}

/**
 * Sanitiza un mensaje o cadena para logs estructurados eliminando posibles tokens y correos.
 */
export function sanitizeForLog(input: string): string {
  return input
    .replace(/access_token=[^&\s"']+/gi, 'access_token=[REDACTED]')
    .replace(/EAA[A-Za-z0-9_-]{20,}/g, '[META_TOKEN_REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]');
}
