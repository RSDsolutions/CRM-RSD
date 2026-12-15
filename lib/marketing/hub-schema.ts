import { z } from 'zod';
import type {
  MarketingHubDocStatus,
  MarketingHubDocument,
  MarketingHubSectionKey,
  UserRole,
} from '@/types/database.types';

export interface MarketingHubSectionMeta {
  key: MarketingHubSectionKey;
  label: string;
  shortLabel: string;
  headline: string;
  description: string;
  howToUse: string;
  comercialVisible: boolean;
  expectedSlugs: string[];
}

export const MARKETING_HUB_SECTIONS: MarketingHubSectionMeta[] = [
  {
    key: 'panorama',
    label: 'Panorama & Oferta',
    shortLabel: 'Panorama',
    headline: 'Identidad comercial, oferta irresistible y unidad económica de RSD',
    description:
      'Resume quién es RSD Solutions, su modelo de entrega, estructura de precios, capacidad comercial y el pulso real entre Meta Ads y el CRM.',
    howToUse:
      'Revísalo antes de tomar cualquier decisión de pauta o ventas para alinear promesas, precios y capacidad operativa.',
    comercialVisible: true,
    expectedSlugs: ['context-overview', 'services-pricing'],
  },
  {
    key: 'estrategia',
    label: 'Estrategia & Plan 90 Días',
    shortLabel: 'Estrategia',
    headline: 'Estrategia maestra, plan trimestral y roadmap priorizado de campañas',
    description:
      'Define qué servicios promocionar, cómo dividir el presupuesto mensual, el embudo WhatsApp + Formularios Instantáneos y los hitos de 30, 60 y 90 días.',
    howToUse:
      'Aquí validas el rumbo estratégico creado en el IDE antes de habilitar cambios o presupuestos en Meta Ads.',
    comercialVisible: false,
    expectedSlugs: ['marketing-strategy', 'quarterly-plan', 'campaign-roadmap'],
  },
  {
    key: 'mercado',
    label: 'Mercado, ICPs & Competencia',
    shortLabel: 'Mercado e ICPs',
    headline: 'Radiografía B2B en Ecuador, perfiles de clientes ideales y mapa competitivo',
    description:
      'Separa datos verificados de mercado, señales reales de cierres en CRM e hipótesis por validar, junto a tus ventajas frente a enlatados y agencias locales.',
    howToUse:
      'Úsalo para calificar prospectos en diagnóstico y responder objeciones frente a Contífico, Alegra, Odoo o Excel.',
    comercialVisible: true,
    expectedSlugs: ['ideal-customers', 'market-research', 'competitor-analysis'],
  },
  {
    key: 'creativos',
    label: 'Creativos & Playbook WhatsApp',
    shortLabel: 'Creativos y WA',
    headline: 'Biblioteca de anuncios (13 campos) y guiones conversacionales de WhatsApp',
    description:
      'Centraliza los copys, hooks, guiones de video, briefs visuales y el flujo de respuesta en WhatsApp listo para copiar con 1 clic.',
    howToUse:
      'Dirección aprueba las piezas publicitarias y el equipo comercial copia directamente los guiones de apertura y seguimiento.',
    comercialVisible: true,
    expectedSlugs: ['creative-library'],
  },
  {
    key: 'experimentos',
    label: 'Experimentos A/B & Campañas',
    shortLabel: 'Experimentos',
    headline: 'Registro disciplinado de pruebas A/B e inventario real de la cuenta publicitaria',
    description:
      'Documenta cada hipótesis, métrica primaria comercial, duración mínima, regla de parada (kill rule) y estado real de las campañas activas.',
    howToUse:
      'Evita cambios impulsivos: cada ajuste de campaña o guion se mide contra criterios definidos antes de escalar.',
    comercialVisible: false,
    expectedSlugs: ['experiment-log', 'active-campaigns', 'campaign-history'],
  },
  {
    key: 'reportes',
    label: 'Reportes & Analítica IA',
    shortLabel: 'Reportes IA',
    headline: 'Informes semanales y mensuales conectando gasto Meta con resultados del CRM',
    description:
      'Separa métricas oficiales de Meta (CPM, CTR, conversaciones) de indicadores reales de negocio (diagnósticos, demos, CAC y ROAS interno).',
    howToUse:
      'Consulta qué funcionó, qué no funcionó y qué decisiones se recomiendan cada semana con evidencia real.',
    comercialVisible: false,
    expectedSlugs: ['weekly-reports', 'monthly-reports'],
  },
  {
    key: 'operaciones',
    label: 'Sincronización IDE & Reglas',
    shortLabel: 'Sync IDE',
    headline: 'Gobernanza del departamento IA, permisos de gasto e historial de sincronización',
    description:
      'Muestra las reglas estrictas de seguridad anti-gasto, los guardrails del CRM y el registro inmutable de cada actualización enviada desde el IDE.',
    howToUse:
      'Audita cuándo se sincronizó la última estrategia aprobada y verifica que ninguna acción de pago ocurra sin autorización.',
    comercialVisible: false,
    expectedSlugs: ['permissions-rules', 'crm-integration'],
  },
];

export const MARKETING_HUB_SECTION_KEYS = [
  'panorama',
  'estrategia',
  'mercado',
  'creativos',
  'experimentos',
  'reportes',
  'operaciones',
] as const;

export const MARKETING_HUB_DOC_STATUSES = [
  'borrador',
  'en_revision',
  'aprobado',
  'activo',
  'archivado',
] as const;

export const highlightSchema = z.object({
  label: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(160),
  helper: z.string().trim().max(240).optional(),
  tone: z.enum(['indigo', 'emerald', 'amber', 'rose', 'purple', 'slate']).optional(),
});

export const hubDocumentInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'slug debe usar solo minúsculas, números y guiones'),
  section_key: z.enum(MARKETING_HUB_SECTION_KEYS),
  title: z.string().trim().min(3).max(200),
  subtitle: z.string().trim().max(300).nullable().optional(),
  summary: z.string().trim().max(600).nullable().optional(),
  source_path: z.string().trim().max(260).nullable().optional(),
  version_label: z.string().trim().min(1).max(40).default('v1.0'),
  status: z.enum(MARKETING_HUB_DOC_STATUSES).default('borrador'),
  owner_agent: z.string().trim().max(120).nullable().optional(),
  highlights: z.array(highlightSchema).max(12).default([]),
  structured_data: z.record(z.unknown()).default({}),
  content_markdown: z.string().max(180000).default(''),
  content_hash: z.string().trim().max(128).nullable().optional(),
  display_order: z.number().int().min(0).max(1000).default(100),
});

export const strategySyncInputSchema = z.object({
  ide_slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(3).max(200),
  service_line: z.string().trim().min(2).max(120).default('Software a Medida'),
  status: z
    .enum(['Borrador', 'Activa', 'En prueba', 'Pausada', 'Completada', 'Archivada'])
    .default('Borrador'),
  objective: z.string().trim().min(2).max(80).default('OUTCOME_LEADS'),
  priority: z.enum(['Alta', 'Media', 'Baja']).default('Alta'),
  target_audience: z.string().max(4000).nullable().optional(),
  value_proposition: z.string().max(4000).nullable().optional(),
  hooks_and_copies: z.string().max(8000).nullable().optional(),
  hypothesis: z.string().max(4000).nullable().optional(),
  learnings: z.string().max(4000).nullable().optional(),
  monthly_budget_usd: z.number().min(0).max(100000).nullable().optional(),
  target_cpl_usd: z.number().min(0).max(10000).nullable().optional(),
  linked_meta_campaign_ids: z.array(z.string().trim().min(1)).max(30).default([]),
});

export const suggestionSyncInputSchema = z.object({
  dedupe_key: z.string().trim().min(2).max(140).nullable().optional(),
  category: z
    .enum(['presupuesto', 'pausa', 'activacion', 'creativo', 'segmentacion', 'embudo', 'estrategia'])
    .default('estrategia'),
  severity: z.enum(['critica', 'alta', 'media', 'info']).default('media'),
  title: z.string().trim().min(3).max(220),
  rationale: z.string().trim().min(5).max(3000),
  recommended_action_type: z
    .enum([
      'pause_campaign',
      'activate_campaign',
      'update_campaign_budget',
      'pause_adset',
      'activate_adset',
      'update_adset_budget',
      'pause_ad',
      'activate_ad',
      'create_campaign_draft',
      'manual_note',
    ])
    .default('manual_note'),
  target_entity_type: z.enum(['campaign', 'adset', 'ad', 'strategy', 'account']).nullable().optional(),
  target_meta_id: z.string().trim().max(120).nullable().optional(),
  target_entity_name: z.string().trim().max(200).nullable().optional(),
  action_payload: z.record(z.unknown()).default({}),
  metrics_snapshot: z.record(z.unknown()).default({}),
});

export const marketingSyncPayloadSchema = z
  .object({
    release_label: z.string().trim().min(2).max(140).default('Sincronización IDE'),
    notes: z.string().trim().max(1000).nullable().optional(),
    sync_source: z.string().trim().min(2).max(80).default('ide_script'),
    dry_run: z.boolean().optional(),
    documents: z.array(hubDocumentInputSchema).max(40).default([]),
    strategies: z.array(strategySyncInputSchema).max(20).default([]),
    suggestions: z.array(suggestionSyncInputSchema).max(40).default([]),
  })
  .refine(
    (data) =>
      data.documents.length > 0 || data.strategies.length > 0 || data.suggestions.length > 0,
    { message: 'Debes incluir al menos un documento, estrategia o sugerencia para sincronizar.' }
  );

export type MarketingSyncPayload = z.infer<typeof marketingSyncPayloadSchema>;

const COMERCIAL_ALLOWED_SECTIONS = new Set<MarketingHubSectionKey>([
  'panorama',
  'creativos',
  'mercado',
]);

const COMERCIAL_ALLOWED_STATUSES = new Set<MarketingHubDocStatus>(['aprobado', 'activo']);

export function getVisibleSectionsForRole(role: UserRole): MarketingHubSectionMeta[] {
  if (role === 'admin') return MARKETING_HUB_SECTIONS;
  if (role === 'comercial') {
    return MARKETING_HUB_SECTIONS.filter((s) => s.comercialVisible);
  }
  return [];
}

export function filterDocumentsForRole(
  docs: MarketingHubDocument[],
  role: UserRole
): MarketingHubDocument[] {
  if (role === 'admin') return docs;
  if (role === 'comercial') {
    return docs.filter(
      (doc) =>
        COMERCIAL_ALLOWED_SECTIONS.has(doc.section_key) &&
        COMERCIAL_ALLOWED_STATUSES.has(doc.status)
    );
  }
  return [];
}
