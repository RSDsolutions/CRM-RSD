import { LeadSource, SoftwareType } from '@/types/database.types';
import { normalizeEmail, normalizePhoneEcuador } from './hashing';

export interface MetaFieldDataEntry {
  name: string;
  values?: string[];
}

export interface MetaGraphLeadNode {
  id: string;
  created_time?: string;
  field_data?: MetaFieldDataEntry[];
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id?: string;
  is_organic?: boolean;
  platform?: string;
}

export interface NormalizedMetaLead {
  metaLeadgenId: string;
  metaCreatedTime: string | null;
  contactName: string;
  firstName: string | null;
  lastName: string | null;
  companyName: string;
  email: string | null;
  normalizedEmail: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  city: string | null;
  province: string | null;
  contactRole: string | null;
  softwareType: SoftwareType;
  mainNeed: string | null;
  referenceBudget: string | null;
  teamSize: string | null;
  sourcePlatform: 'facebook' | 'instagram' | 'meta';
  leadSource: LeadSource;
  attributionStatus: 'meta_direct' | 'meta_organic';
  campaignId: string | null;
  campaignName: string | null;
  adsetId: string | null;
  adsetName: string | null;
  adId: string | null;
  adName: string | null;
  formId: string | null;
  isOrganic: boolean;
  customAnswers: Record<string, string>;
  interactionSummary: string;
}

function cleanKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_');
}

function firstValue(entry?: MetaFieldDataEntry): string | null {
  if (!entry?.values || entry.values.length === 0) return null;
  const joined = entry.values
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(', ');
  return joined || null;
}

function inferSoftwareType(text: string): SoftwareType {
  const lower = text.toLowerCase();
  if (/erp|crm|inventario|facturaci|gestion|administrativ|contab|pos|punto de venta/.test(lower)) {
    return 'ERP/CRM';
  }
  if (/app movil|mobile|android|ios|aplicacion movil/.test(lower)) {
    return 'Mobile App';
  }
  if (/ecommerce|e-commerce|tienda online|tienda virtual|carrito/.test(lower)) {
    return 'E-commerce';
  }
  if (/landing|pagina web|sitio web|website/.test(lower)) {
    return 'Landing Page';
  }
  if (/web|plataforma|portal|sistema|automatiz|software/.test(lower)) {
    return 'Web App';
  }
  return 'Otro';
}

function resolvePlatform(rawPlatform?: string | null): {
  sourcePlatform: 'facebook' | 'instagram' | 'meta';
  leadSource: LeadSource;
} {
  const p = (rawPlatform || '').trim().toLowerCase();
  if (p === 'ig' || p.includes('instagram')) {
    return { sourcePlatform: 'instagram', leadSource: 'Instagram Ads' };
  }
  if (p === 'fb' || p.includes('facebook')) {
    return { sourcePlatform: 'facebook', leadSource: 'Facebook Ads' };
  }
  return { sourcePlatform: 'meta', leadSource: 'Facebook Ads' };
}

/**
 * Normaliza un lead recibido desde Meta Graph API hacia el modelo comercial de RSD Solutions.
 * Tolerante a formularios con campos parciales o preguntas personalizadas en español/inglés.
 */
export function normalizeMetaLeadNode(
  node: MetaGraphLeadNode,
  fallbackMeta?: {
    formId?: string | null;
    adId?: string | null;
  }
): NormalizedMetaLead {
  const fields = Array.isArray(node.field_data) ? node.field_data : [];
  const kv = new Map<string, string>();
  const customAnswers: Record<string, string> = {};

  for (const entry of fields) {
    const val = firstValue(entry);
    if (!val) continue;
    const key = cleanKey(entry.name || '');
    if (!key) continue;
    kv.set(key, val);
  }

  const pick = (candidates: string[]): string | null => {
    for (const c of candidates) {
      const exact = kv.get(c);
      if (exact) return exact;
    }
    for (const [k, v] of Array.from(kv.entries())) {
      if (candidates.some((c) => k.includes(c))) {
        return v;
      }
    }
    return null;
  };

  const firstName = pick(['first_name', 'nombre', 'nombres', 'primer_nombre']);
  const lastName = pick(['last_name', 'apellido', 'apellidos']);
  const fullNameRaw = pick(['full_name', 'nombre_completo', 'name', 'contacto']);
  const contactName =
    fullNameRaw ||
    [firstName, lastName].filter(Boolean).join(' ').trim() ||
    'Prospecto Meta Ads';

  const rawEmail = pick(['email', 'work_email', 'correo', 'correo_electronico', 'mail']);
  const normalizedEmail = normalizeEmail(rawEmail);

  const rawPhone = pick([
    'phone_number',
    'work_phone_number',
    'phone',
    'telefono',
    'whatsapp',
    'celular',
    'movil',
  ]);
  const normalizedPhone = normalizePhoneEcuador(rawPhone);

  const companyRaw = pick([
    'company_name',
    'empresa',
    'nombre_de_la_empresa',
    'nombre_empresa',
    'negocio',
    'business_name',
    'razon_social',
  ]);
  const companyName = companyRaw || `Empresa por confirmar (${contactName})`;

  const city = pick(['city', 'ciudad']);
  const province = pick(['state', 'province', 'provincia', 'region']);
  const contactRole = pick(['job_title', 'cargo', 'puesto', 'rol']);
  const mainNeed = pick([
    'necesidad',
    'servicio',
    'que_necesitas',
    'proyecto',
    'interes',
    'solucion',
    'software',
    'mensaje',
    'comentario',
  ]);
  const referenceBudget = pick(['presupuesto', 'budget', 'inversion']);
  const teamSize = pick(['equipo', 'empleados', 'usuarios', 'tamano', 'company_size']);

  // Recolectar respuestas personalizadas restantes para trazabilidad en bitácora
  const standardKeys = new Set([
    'first_name',
    'last_name',
    'full_name',
    'email',
    'work_email',
    'phone_number',
    'work_phone_number',
    'phone',
    'company_name',
    'city',
    'state',
    'province',
    'job_title',
  ]);

  for (const entry of fields) {
    const val = firstValue(entry);
    if (!val) continue;
    const ck = cleanKey(entry.name || '');
    if (!standardKeys.has(ck)) {
      customAnswers[entry.name] = val;
    }
  }

  const inferenceCorpus = [
    mainNeed,
    node.campaign_name,
    node.adset_name,
    node.ad_name,
    ...Object.values(customAnswers),
  ]
    .filter(Boolean)
    .join(' ');

  const softwareType = inferSoftwareType(inferenceCorpus);
  const { sourcePlatform, leadSource } = resolvePlatform(node.platform);
  const isOrganic = Boolean(node.is_organic);

  const customLines = Object.entries(customAnswers)
    .map(([q, a]) => `- ${q}: ${a}`)
    .join('\n');

  const metaCreatedIso = node.created_time
    ? (() => {
        const parsed = new Date(node.created_time);
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
      })()
    : null;

  const interactionSummary = [
    `Lead captado automáticamente desde ${leadSource} (Meta Leadgen ID: ${node.id}).`,
    node.campaign_name ? `Campaña: ${node.campaign_name}` : null,
    node.adset_name ? `Conjunto: ${node.adset_name}` : null,
    node.ad_name ? `Anuncio: ${node.ad_name}` : null,
    customLines ? `Respuestas del formulario:\n${customLines}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    metaLeadgenId: String(node.id),
    metaCreatedTime: metaCreatedIso,
    contactName,
    firstName,
    lastName,
    companyName,
    email: rawEmail?.trim() || normalizedEmail,
    normalizedEmail,
    phone: normalizedPhone || rawPhone?.trim() || null,
    normalizedPhone,
    city,
    province,
    contactRole,
    softwareType,
    mainNeed,
    referenceBudget,
    teamSize,
    sourcePlatform,
    leadSource,
    attributionStatus: isOrganic ? 'meta_organic' : 'meta_direct',
    campaignId: node.campaign_id ? String(node.campaign_id) : null,
    campaignName: node.campaign_name || null,
    adsetId: node.adset_id ? String(node.adset_id) : null,
    adsetName: node.adset_name || null,
    adId: node.ad_id ? String(node.ad_id) : fallbackMeta?.adId || null,
    adName: node.ad_name || null,
    formId: node.form_id ? String(node.form_id) : fallbackMeta?.formId || null,
    isOrganic,
    customAnswers,
    interactionSummary,
  };
}
