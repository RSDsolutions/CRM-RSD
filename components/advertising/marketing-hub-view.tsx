'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MarketingHubOverviewData } from '@/lib/marketing/hub-service';
import {
  getVisibleSectionsForRole,
  MARKETING_HUB_DOC_STATUSES,
  type MarketingHubSectionMeta,
} from '@/lib/marketing/hub-schema';
import type {
  MarketingHubDocStatus,
  MarketingHubDocument,
  MarketingHubHighlight,
  MarketingHubSectionKey,
} from '@/types/database.types';
import { updateMarketingHubDocumentStatusAction } from '@/app/actions/marketing-hub';
import { MarketingMarkdown } from '@/components/advertising/marketing-markdown';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Compass,
  Target,
  Users,
  Sparkles,
  FlaskConical,
  BarChart3,
  ShieldCheck,
  Copy,
  Check,
  ArrowRight,
  Clock,
  FileText,
  Layers,
  Terminal,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Upload,
} from 'lucide-react';

const SECTION_ICONS: Record<MarketingHubSectionKey, typeof Compass> = {
  panorama: Compass,
  estrategia: Target,
  mercado: Users,
  creativos: Sparkles,
  experimentos: FlaskConical,
  reportes: BarChart3,
  operaciones: ShieldCheck,
};

const STATUS_META: Record<
  MarketingHubDocStatus,
  { label: string; variant: 'slate' | 'amber' | 'indigo' | 'emerald' | 'purple' }
> = {
  borrador: { label: 'Borrador', variant: 'slate' },
  en_revision: { label: 'En revisión', variant: 'amber' },
  aprobado: { label: 'Aprobado', variant: 'indigo' },
  activo: { label: 'Activo', variant: 'emerald' },
  archivado: { label: 'Archivado', variant: 'purple' },
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Sin registros';
  try {
    return new Intl.DateTimeFormat('es-EC', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback ignored
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800/90 hover:bg-indigo-500/20 text-slate-200 hover:text-indigo-200 border border-slate-700 hover:border-indigo-500/40 transition-colors"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copied ? 'Copiado' : label}</span>
    </button>
  );
}

interface WhatsAppStepItem {
  step: string;
  title: string;
  timing?: string;
  why?: string;
  message: string;
}

interface CreativeCardItem {
  code: string;
  title: string;
  segment: string;
  channel?: string;
  hook: string;
  primary_text: string;
  headline: string;
  description?: string;
  cta?: string;
  format?: string;
  visual_brief?: string;
  hypothesis?: string;
}

interface IcpCardItem {
  tier: string;
  title: string;
  proof?: string;
  pain: string;
  offer: string;
  priority?: string;
}

interface MonthPlanItem {
  month: string;
  budget: string;
  clients_goal: string;
  revenue_est: string;
  cac_target: string;
  focus: string;
}

interface ExperimentCardItem {
  id: string;
  name: string;
  priority?: string;
  status: string;
  metric: string;
  hypothesis: string;
  kill_rule?: string;
}

function StructuredBlocksRenderer({ data }: { data: Record<string, unknown> }) {
  const whatsappSteps = Array.isArray(data.whatsapp_steps)
    ? (data.whatsapp_steps as WhatsAppStepItem[])
    : [];
  const creatives = Array.isArray(data.creatives) ? (data.creatives as CreativeCardItem[]) : [];
  const icps = Array.isArray(data.icps) ? (data.icps as IcpCardItem[]) : [];
  const months = Array.isArray(data.months) ? (data.months as MonthPlanItem[]) : [];
  const experiments = Array.isArray(data.experiments)
    ? (data.experiments as ExperimentCardItem[])
    : [];

  if (
    whatsappSteps.length === 0 &&
    creatives.length === 0 &&
    icps.length === 0 &&
    months.length === 0 &&
    experiments.length === 0
  ) {
    return null;
  }

  return (
    <div className="space-y-5">
      {whatsappSteps.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <MessageSquare className="w-4 h-4" />
            <span>Playbook de WhatsApp Listo para Usar (1 clic para copiar)</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {whatsappSteps.map((st, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      {st.step}
                      {st.timing ? ` · ${st.timing}` : ''}
                    </span>
                    <h4 className="text-sm font-bold text-white mt-0.5">{st.title}</h4>
                  </div>
                  <CopyButton text={st.message} label="Copiar texto" />
                </div>
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {st.message}
                </div>
                {st.why && <p className="text-[11px] text-slate-400">{st.why}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {creatives.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-300">
            <Sparkles className="w-4 h-4" />
            <span>Anuncios Estructurados ({creatives.length} piezas)</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {creatives.map((cr) => (
              <div
                key={cr.code}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="indigo">{cr.code}</Badge>
                      {cr.channel && <Badge variant="slate">{cr.channel}</Badge>}
                      {cr.format && <Badge variant="purple">{cr.format}</Badge>}
                    </div>
                    <h4 className="text-sm font-bold text-white mt-1.5">{cr.title}</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">{cr.segment}</p>
                  </div>
                  <CopyButton
                    text={`${cr.primary_text}\n\nTitular: ${cr.headline}${cr.description ? `\nDescripción: ${cr.description}` : ''}`}
                    label="Copiar copy"
                  />
                </div>
                <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-3 py-2 text-xs text-indigo-100">
                  <span className="font-bold text-indigo-300">Hook: </span>
                  {cr.hook}
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {cr.primary_text}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-900/60 border border-slate-800/80 p-2">
                    <span className="text-slate-500 block">Titular</span>
                    <span className="font-semibold text-white">{cr.headline}</span>
                  </div>
                  <div className="rounded-lg bg-slate-900/60 border border-slate-800/80 p-2">
                    <span className="text-slate-500 block">CTA / Descripción</span>
                    <span className="font-semibold text-slate-200">
                      {cr.cta || cr.description || '—'}
                    </span>
                  </div>
                </div>
                {cr.visual_brief && (
                  <p className="text-[11px] text-slate-400">
                    <strong className="text-slate-300">Brief visual:</strong> {cr.visual_brief}
                  </p>
                )}
                {cr.hypothesis && (
                  <p className="text-[11px] text-slate-400">
                    <strong className="text-emerald-300">Hipótesis:</strong> {cr.hypothesis}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {icps.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-300">
            <Users className="w-4 h-4" />
            <span>Perfiles de Clientes Ideales (ICPs Priorizados)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {icps.map((icp, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={icp.tier.includes('1') ? 'emerald' : 'indigo'}>{icp.tier}</Badge>
                  {icp.priority && <span className="text-[10px] text-slate-400">{icp.priority}</span>}
                </div>
                <h4 className="text-sm font-bold text-white">{icp.title}</h4>
                {icp.proof && (
                  <p className="text-[11px] font-medium text-emerald-300">{icp.proof}</p>
                )}
                <p className="text-xs text-slate-300">
                  <strong className="text-slate-200">Dolor:</strong> {icp.pain}
                </p>
                <p className="text-xs text-indigo-200">
                  <strong className="text-indigo-300">Oferta RSD:</strong> {icp.offer}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {months.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-300">
            <Target className="w-4 h-4" />
            <span>Metas del Plan Trimestral (90 Días)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {months.map((m, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.04] p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 uppercase">{m.month}</span>
                  <Badge variant="emerald">{m.budget}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Meta Clientes</span>
                    <span className="text-sm font-bold text-white">{m.clients_goal}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">CAC Objetivo</span>
                    <span className="text-sm font-bold text-emerald-300">{m.cac_target}</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-300">
                  <strong className="text-white">Ingresos est.:</strong> {m.revenue_est}
                </p>
                <p className="text-[11px] text-slate-400">{m.focus}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {experiments.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <FlaskConical className="w-4 h-4" />
            <span>Experimentos Activos y Planificados</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {experiments.map((exp) => (
              <div
                key={exp.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Badge variant="amber">{exp.id}</Badge>
                    {exp.priority && <Badge variant="slate">{exp.priority}</Badge>}
                  </div>
                  <Badge variant="indigo">{exp.status}</Badge>
                </div>
                <h4 className="text-sm font-bold text-white">{exp.name}</h4>
                <p className="text-xs text-slate-300">{exp.hypothesis}</p>
                <p className="text-[11px] text-emerald-300">
                  <strong>Métrica primaria:</strong> {exp.metric}
                </p>
                {exp.kill_rule && (
                  <p className="text-[11px] text-rose-300">
                    <strong>Regla de parada:</strong> {exp.kill_rule}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DocumentCard({
  doc,
  isAdmin,
  onStatusChange,
  isUpdating,
}: {
  doc: MarketingHubDocument;
  isAdmin: boolean;
  onStatusChange: (id: string, status: MarketingHubDocStatus) => void;
  isUpdating: boolean;
}) {
  const hasStructured =
    doc.structured_data &&
    Object.values(doc.structured_data).some((v) => Array.isArray(v) && v.length > 0);
  const [expandedMarkdown, setExpandedMarkdown] = useState(!hasStructured);
  const statusInfo = STATUS_META[doc.status] || STATUS_META.borrador;

  return (
    <Card className="border-slate-800/90 bg-slate-900/60 overflow-hidden">
      <CardHeader className="border-b border-slate-800/70 bg-slate-950/40 pb-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
              <Badge variant="slate">{doc.version_label}</Badge>
              {doc.owner_agent && <Badge variant="purple">{doc.owner_agent}</Badge>}
              {doc.source_path && (
                <span className="text-[11px] font-mono text-slate-500 truncate">
                  {doc.source_path}
                </span>
              )}
            </div>
            <CardTitle className="text-base sm:text-lg text-white">{doc.title}</CardTitle>
            {doc.subtitle && (
              <CardDescription className="text-slate-400 text-xs sm:text-sm">
                {doc.subtitle}
              </CardDescription>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>Sync: {formatDateTime(doc.last_synced_at)}</span>
            </span>

            {isAdmin && (
              <select
                aria-label={`Estado de ${doc.title}`}
                value={doc.status}
                disabled={isUpdating}
                onChange={(e) => onStatusChange(doc.id, e.target.value as MarketingHubDocStatus)}
                className="text-xs font-semibold rounded-lg bg-slate-900 border border-slate-700 text-slate-200 px-2.5 py-1.5 focus:outline-none focus:border-indigo-500"
              >
                {MARKETING_HUB_DOC_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    Estado: {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {doc.summary && (
          <div className="mt-3 rounded-xl bg-indigo-500/[0.06] border border-indigo-500/20 px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed">
            <span className="font-bold text-indigo-300 mr-1.5">Explicación rápida:</span>
            {doc.summary}
          </div>
        )}
      </CardHeader>

      <CardContent className="pt-5 space-y-5">
        {doc.highlights.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {doc.highlights.map((h: MarketingHubHighlight, idx: number) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1"
              >
                <span className="text-[11px] font-semibold text-slate-400 block">{h.label}</span>
                <span className="text-base font-bold text-white block">{h.value}</span>
                {h.helper && <span className="text-[11px] text-slate-500 block">{h.helper}</span>}
              </div>
            ))}
          </div>
        )}

        <StructuredBlocksRenderer data={doc.structured_data} />

        {doc.content_markdown && (
          <div className="border-t border-slate-800/70 pt-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <button
                type="button"
                onClick={() => setExpandedMarkdown((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-bold text-indigo-300 hover:text-indigo-200 transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                <span>
                  {expandedMarkdown
                    ? 'Ocultar documento completo'
                    : 'Leer documento estratégico completo'}
                </span>
                {expandedMarkdown ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              <CopyButton text={doc.content_markdown} label="Copiar Markdown" />
            </div>

            {expandedMarkdown && (
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 sm:p-5">
                <MarketingMarkdown content={doc.content_markdown} />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MarketingHubView({ data }: { data: MarketingHubOverviewData }) {
  const router = useRouter();
  const isAdmin = data.role === 'admin';
  const visibleSections = useMemo(() => getVisibleSectionsForRole(data.role), [data.role]);
  const [activeSectionKey, setActiveSectionKey] = useState<MarketingHubSectionKey>(
    visibleSections[0]?.key || 'panorama'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const docsBySection = useMemo(() => {
    const map = new Map<MarketingHubSectionKey, MarketingHubDocument[]>();
    for (const sec of visibleSections) map.set(sec.key, []);
    const q = searchQuery.trim().toLowerCase();
    for (const doc of data.documents) {
      if (q) {
        const haystack =
          `${doc.title} ${doc.subtitle || ''} ${doc.summary || ''} ${doc.content_markdown}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      const list = map.get(doc.section_key);
      if (list) list.push(doc);
    }
    return map;
  }, [data.documents, searchQuery, visibleSections]);

  const activeSection: MarketingHubSectionMeta =
    visibleSections.find((s) => s.key === activeSectionKey) || visibleSections[0];
  const activeDocs = docsBySection.get(activeSection.key) || [];
  const lastSyncRun = data.syncRuns[0] || null;

  const handleStatusChange = (id: string, status: MarketingHubDocStatus) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        await updateMarketingHubDocumentStatusAction({ id, status });
        setFeedback({ type: 'ok', text: `Estado actualizado a "${STATUS_META[status].label}".` });
        router.refresh();
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'No se pudo actualizar el estado.',
        });
      }
    });
  };

  const dryRunCmd = 'node RSD-MARKETING-AI/SCRIPTS/sync-marketing-hub.mjs';
  const applyCmd =
    'node RSD-MARKETING-AI/SCRIPTS/sync-marketing-hub.mjs --apply --release "Estrategia v1.0"';
  const snapshotCmd = 'node RSD-MARKETING-AI/SCRIPTS/crm-read-snapshot.mjs';

  return (
    <div className="space-y-6">
      {/* Header Ejecutivo */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="indigo">Centro de Marketing IA</Badge>
            <Badge variant={isAdmin ? 'emerald' : 'purple'}>
              {isAdmin ? 'Vista Dirección (Completa)' : 'Playbook Comercial Aprobado'}
            </Badge>
            {lastSyncRun ? (
              <Badge variant="slate">
                Último sync IDE: {lastSyncRun.release_label || 'Actualización'} ·{' '}
                {formatDateTime(lastSyncRun.created_at)}
              </Badge>
            ) : (
              <Badge variant="amber">Integración lista · Pendiente primer sync desde IDE</Badge>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Estrategia, Mercado, Creativos y Control Marketing IA
          </h1>
          <p className="text-sm text-slate-400 max-w-3xl">
            Todo el conocimiento del departamento <code className="text-indigo-300">RSD-MARKETING-AI</code>{' '}
            organizado y explicado en un solo lugar. Las estrategias se trabajan y aprueban en el IDE y se
            publican aquí de forma controlada sin alterar campañas de Meta sin tu permiso.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <Link href="/advertising/creativos">
              <Button variant="primary" size="sm">
                <Upload className="w-4 h-4 mr-1.5" />
                Subir Creativos
              </Button>
            </Link>
            <Link href="/advertising/estrategias">
              <Button variant="secondary" size="sm">
                <Lightbulb className="w-4 h-4 mr-1.5 text-amber-400" />
                Estrategias & Sugerencias ({data.pulse.openSuggestionsCount})
              </Button>
            </Link>
            <Link href="/advertising/campanas">
              <Button variant="secondary" size="sm">
                Campañas Meta ({data.pulse.activeCampaignsCount})
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
          </div>
        )}
      </div>

      {/* Pulso Real en Vivo Meta ↔ CRM */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">Inversión Meta</span>
            <span className="text-lg font-bold text-white mt-0.5 block">
              ${data.pulse.metaSpendUsd.toFixed(2)}
            </span>
            <span className="text-[10px] text-slate-500">
              {data.pulse.insightsMinDate && data.pulse.insightsMaxDate
                ? `${data.pulse.insightsMinDate} → ${data.pulse.insightsMaxDate}`
                : 'Sin insights aún'}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">Conv. WhatsApp</span>
            <span className="text-lg font-bold text-emerald-300 mt-0.5 block">
              {data.pulse.metaWaConversations}
            </span>
            <span className="text-[10px] text-slate-500">
              CTR {data.pulse.metaCtrPct}% · Form leads: {data.pulse.metaFormLeads}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">Pipeline CRM</span>
            <span className="text-lg font-bold text-white mt-0.5 block">
              {data.pulse.crmLeadsTotal} leads
            </span>
            <span className="text-[10px] text-slate-500">
              Meta atribuidos: {data.pulse.crmMetaLeads} · Demos: {data.pulse.crmDemosTotal}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">Docs en Hub</span>
            <span className="text-lg font-bold text-indigo-300 mt-0.5 block">
              {data.documents.length}
            </span>
            <span className="text-[10px] text-slate-500">
              Estrategias CRM: {data.pulse.strategiesCount}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">CAPI CRM</span>
            <span className="text-sm font-bold text-white mt-1 block truncate">
              {data.pulse.capiDatasetId || 'Sin Dataset'}
            </span>
            <span className="text-[10px] text-amber-300">
              {data.pulse.capiEnabled
                ? data.pulse.capiTestMode
                  ? 'Activo (Modo Prueba)'
                  : 'Activo (Producción)'
                : 'Deshabilitado'}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-800/80 bg-slate-900/50">
          <CardContent className="p-3.5">
            <span className="text-[11px] font-semibold text-slate-400 block">Guardrail Gasto</span>
            <span className="text-lg font-bold text-white mt-0.5 block">
              ${data.pulse.maxDailyBudgetUsd}/día
            </span>
            <span className="text-[10px] text-slate-500">
              CPL meta: ${data.pulse.targetCplUsd} · Tope: ${data.pulse.maxLifetimeBudgetUsd}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Feedback de acciones */}
      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Barra de Navegación por Vistas + Buscador */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {visibleSections.map((sec) => {
            const Icon = SECTION_ICONS[sec.key];
            const active = sec.key === activeSection.key;
            const count = (docsBySection.get(sec.key) || []).length;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => setActiveSectionKey(sec.key)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  active
                    ? 'bg-indigo-500/20 text-white border-indigo-500/50 shadow-sm'
                    : 'bg-slate-900/50 text-slate-400 hover:text-slate-200 hover:bg-slate-900 border-slate-800/70'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-indigo-300' : 'text-slate-500'}`} />
                <span>{sec.shortLabel}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    active ? 'bg-indigo-500/30 text-indigo-100' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar dentro de vistas de marketing..."
          className="w-full lg:w-64 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
        />
      </div>

      {/* Banner Explicativo de la Vista Activa */}
      <div className="rounded-2xl border border-indigo-500/25 bg-gradient-to-r from-indigo-500/10 via-slate-900/80 to-slate-900/60 p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider">
              <Layers className="w-4 h-4" />
              <span>{activeSection.label}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white">{activeSection.headline}</h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {activeSection.description}
            </p>
          </div>
          <div className="md:max-w-xs rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-[11px] text-slate-300 shrink-0">
            <span className="font-bold text-emerald-300 block mb-1">¿Cómo se usa esta vista?</span>
            {activeSection.howToUse}
          </div>
        </div>
      </div>

      {/* Banner de acceso directo a carga de creativos en pestaña Creativos */}
      {activeSection.key === 'creativos' && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-400" />
              ¿Ya tienes tus imágenes o láminas generadas?
            </p>
            <p className="text-xs text-slate-300">
              Sube tus 14 piezas (3 carruseles + 2 estáticos) en el Estudio de Creativos para
              guardarlas en el CRM y sincronizar su <code className="text-emerald-300">image_hash</code>{' '}
              con Meta Ads automáticamente.
            </p>
          </div>
          <Link href="/advertising/creativos" className="shrink-0">
            <Button variant="primary" size="sm">
              <Upload className="w-4 h-4 mr-1.5" />
              Ir a Subir Creativos
            </Button>
          </Link>
        </div>
      )}

      {/* Contenido de la Vista Activa */}
      {activeSection.key === 'operaciones' && isAdmin ? (
        <div className="space-y-6">
          {/* Flujo IDE → CRM explicado */}
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2 text-white">
                <Terminal className="w-4 h-4 text-indigo-400" />
                Flujo de Integración IDE → CRM Web → Meta Ads
              </CardTitle>
              <CardDescription className="text-xs text-slate-400">
                Tu carpeta local <code className="text-indigo-300">RSD-MARKETING-AI/</code> nunca se
                sube a GitHub. Cuando apruebas una estrategia o actualización en el IDE, se sincroniza a
                esta plataforma mediante el endpoint seguro <code className="text-indigo-300">/api/marketing/sync</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
                  <Badge variant="slate">Paso 1 · Lectura Real</Badge>
                  <h4 className="text-sm font-bold text-white">Leer datos reales del CRM</h4>
                  <p className="text-xs text-slate-400">
                    Los agentes consultan el CRM en modo 100% solo lectura antes de recomendar nada.
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-lg p-2 border border-slate-800">
                    <code className="text-[11px] text-indigo-200 truncate">{snapshotCmd}</code>
                    <CopyButton text={snapshotCmd} label="Copiar" />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
                  <Badge variant="amber">Paso 2 · Vista Previa (Sin Escritura)</Badge>
                  <h4 className="text-sm font-bold text-white">Validar paquete en Dry-Run</h4>
                  <p className="text-xs text-slate-400">
                    Verifica todos los documentos, creativos y estrategias antes de tocar la base de datos.
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-lg p-2 border border-slate-800">
                    <code className="text-[11px] text-amber-200 truncate">{dryRunCmd}</code>
                    <CopyButton text={dryRunCmd} label="Copiar" />
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4 space-y-2">
                  <Badge variant="emerald">Paso 3 · Publicar al CRM (Aprobado)</Badge>
                  <h4 className="text-sm font-bold text-white">Sincronizar al Hub Web</h4>
                  <p className="text-xs text-slate-400">
                    Actualiza las 7 vistas y las estrategias del CRM. Jamás activa anuncios ni gasta en Meta.
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-lg p-2 border border-slate-800">
                    <code className="text-[11px] text-emerald-200 truncate">{applyCmd}</code>
                    <CopyButton text={applyCmd} label="Copiar" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Historial de Sincronizaciones */}
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base text-white">
                Historial Inmutable de Sincronizaciones desde el IDE
              </CardTitle>
              <CardDescription className="text-xs text-slate-400">
                Cada publicación desde <code className="text-indigo-300">RSD-MARKETING-AI</code> queda
                auditada con fecha, versión y elementos actualizados.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.syncRuns.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-6 text-center space-y-2">
                  <p className="text-sm font-semibold text-white">
                    Aún no se ha sincronizado ninguna estrategia desde el IDE
                  </p>
                  <p className="text-xs text-slate-400 max-w-lg mx-auto">
                    La integración está lista y verificada. En cuanto apruebes tu Estrategia v1.0 en el IDE,
                    ejecutaremos <code className="text-emerald-300">sync-marketing-hub.mjs --apply</code> y
                    aparecerá aquí el primer registro oficial.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                        <th className="px-3 py-2.5">Fecha</th>
                        <th className="px-3 py-2.5">Versión / Release</th>
                        <th className="px-3 py-2.5">Docs</th>
                        <th className="px-3 py-2.5">Estrategias</th>
                        <th className="px-3 py-2.5">Sugerencias</th>
                        <th className="px-3 py-2.5">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {data.syncRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-slate-900/50">
                          <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">
                            {formatDateTime(run.created_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-white block">
                              {run.release_label || 'Sync IDE'}
                            </span>
                            {run.notes && (
                              <span className="text-[11px] text-slate-400">{run.notes}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-indigo-300 font-semibold">
                            {run.docs_upserted}
                          </td>
                          <td className="px-3 py-2.5 text-emerald-300 font-semibold">
                            {run.strategies_upserted}
                          </td>
                          <td className="px-3 py-2.5 text-amber-300 font-semibold">
                            {run.suggestions_upserted}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant={run.status === 'succeeded' ? 'emerald' : 'rose'}>
                              {run.status === 'succeeded' ? 'Exitoso' : 'Error'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Documentos de Gobernanza si ya fueron sincronizados */}
          {activeDocs.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              isAdmin={isAdmin}
              onStatusChange={handleStatusChange}
              isUpdating={isPending}
            />
          ))}
        </div>
      ) : activeDocs.length === 0 ? (
        <Card className="border-dashed border-slate-700 bg-slate-900/40">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6 text-indigo-400" />
            </div>
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h3 className="text-base font-bold text-white">
                Vista «{activeSection.label}» lista para recibir contenido desde el IDE
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {searchQuery
                  ? `No hay coincidencias para "${searchQuery}" en esta sección.`
                  : 'Esta vista ya está conectada a Supabase y protegida por RLS. Cuando apruebes tu Estrategia v1.0 en el IDE y ejecutemos el sincronizador, aquí aparecerán automáticamente las tarjetas explicadas y los documentos completos.'}
              </p>
            </div>
            {!searchQuery && (
              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                {activeSection.expectedSlugs.map((slug) => (
                  <span
                    key={slug}
                    className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-400"
                  >
                    {slug}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {activeDocs.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              isAdmin={isAdmin}
              onStatusChange={handleStatusChange}
              isUpdating={isPending}
            />
          ))}
        </div>
      )}

      {/* Enlace a Estrategias activas en Meta cuando estamos en la pestaña Estrategia */}
      {activeSection.key === 'estrategia' && isAdmin && data.strategies.length > 0 && (
        <Card className="border-indigo-500/25 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base text-white">
                Estrategias Operativas Vinculadas a Campañas Meta ({data.strategies.length})
              </CardTitle>
              <CardDescription className="text-xs text-slate-400">
                Gestiona presupuestos, estado operativo y sugerencias ejecutables desde Estrategias &
                Sugerencias.
              </CardDescription>
            </div>
            <Link href="/advertising/estrategias">
              <Button variant="secondary" size="sm">
                Administrar en Estrategias
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.strategies.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={s.status === 'Activa' ? 'emerald' : 'indigo'}>{s.status}</Badge>
                  <span className="text-[11px] text-slate-400">{s.service_line}</span>
                </div>
                <h4 className="text-sm font-bold text-white">{s.title}</h4>
                <p className="text-xs text-slate-400 line-clamp-2">
                  {s.value_proposition || s.hypothesis || 'Sin descripción'}
                </p>
                <div className="flex items-center gap-3 text-[11px] text-slate-300 pt-1">
                  {s.monthly_budget_usd != null && (
                    <span>Presupuesto: ${Number(s.monthly_budget_usd).toFixed(0)}/mes</span>
                  )}
                  {s.target_cpl_usd != null && (
                    <span>CPL meta: ${Number(s.target_cpl_usd).toFixed(2)}</span>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
