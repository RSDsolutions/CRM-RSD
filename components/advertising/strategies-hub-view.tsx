'use client';

import { useState, useTransition, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  MetaCampaignAttributionRow,
  MetaMarketingStrategy,
  MetaMarketingStrategyStatus,
  MetaMarketingSuggestion,
  MetaSuggestionActionType,
  MetaSuggestionCategory,
  MetaSuggestionSeverity,
  MetaWriteAuditLog,
} from '@/types/database.types';
import {
  applySuggestionInMetaAction,
  createManualSuggestionAction,
  deleteMarketingStrategyAction,
  runSuggestionsEngineAction,
  saveMarketingStrategyAction,
  updateSuggestionStatusAction,
} from '@/app/actions/meta-marketing';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Lightbulb,
  Sparkles,
  Plus,
  Copy,
  Check,
  Play,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  AlertTriangle,
  History,
  Target,
  X,
  Compass,
} from 'lucide-react';

const EXECUTABLE_ACTIONS = new Set<MetaSuggestionActionType>([
  'pause_campaign',
  'activate_campaign',
  'update_campaign_budget',
  'pause_adset',
  'activate_adset',
  'update_adset_budget',
  'pause_ad',
  'activate_ad',
]);

function severityBadge(sev: MetaSuggestionSeverity) {
  switch (sev) {
    case 'critica':
      return 'rose' as const;
    case 'alta':
      return 'amber' as const;
    case 'media':
      return 'indigo' as const;
    default:
      return 'slate' as const;
  }
}

function strategyStatusBadge(st: MetaMarketingStrategyStatus) {
  switch (st) {
    case 'Activa':
      return 'emerald' as const;
    case 'En prueba':
      return 'indigo' as const;
    case 'Pausada':
      return 'amber' as const;
    case 'Completada':
      return 'purple' as const;
    default:
      return 'slate' as const;
  }
}

export function StrategiesHubView({
  strategies,
  suggestions,
  campaigns,
  auditLogs,
  guardrails,
  markdownBrief,
}: {
  strategies: MetaMarketingStrategy[];
  suggestions: MetaMarketingSuggestion[];
  campaigns: MetaCampaignAttributionRow[];
  auditLogs: MetaWriteAuditLog[];
  guardrails: {
    allowMetaWrites: boolean;
    maxDailyBudgetUsd: number;
    maxLifetimeBudgetUsd: number;
    targetCplUsd: number;
  };
  markdownBrief: string;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'suggestions' | 'strategies' | 'audit'>('suggestions');
  const [suggestionFilter, setSuggestionFilter] = useState<'open' | 'applied' | 'dismissed' | 'all'>('open');
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Modal estrategia
  const [showStrategyModal, setShowStrategyModal] = useState(false);
  const [strategyForm, setStrategyForm] = useState({
    id: '' as string,
    title: '',
    service_line: 'Software a Medida',
    status: 'Borrador' as MetaMarketingStrategyStatus,
    objective: 'OUTCOME_LEADS',
    priority: 'Alta' as 'Alta' | 'Media' | 'Baja',
    target_audience: '',
    value_proposition: '',
    hooks_and_copies: '',
    hypothesis: '',
    learnings: '',
    monthly_budget_usd: '150',
    target_cpl_usd: String(guardrails.targetCplUsd),
    linked_meta_campaign_ids: [] as string[],
  });

  // Modal sugerencia manual
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [suggestionForm, setSuggestionForm] = useState({
    strategy_id: '',
    category: 'estrategia' as MetaSuggestionCategory,
    severity: 'media' as MetaSuggestionSeverity,
    title: '',
    rationale: '',
    recommended_action_type: 'manual_note' as MetaSuggestionActionType,
    target_meta_id: '',
    new_daily_budget: '',
  });

  // Modal confirmación para ejecutar sugerencia en Meta
  const [confirmApply, setConfirmApply] = useState<MetaMarketingSuggestion | null>(null);

  const campaignByMetaId = useMemo(
    () => new Map(campaigns.map((c) => [c.meta_campaign_id, c])),
    [campaigns]
  );

  const openCount = useMemo(
    () => suggestions.filter((s) => s.status === 'pending' || s.status === 'approved').length,
    [suggestions]
  );

  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) => {
      if (suggestionFilter === 'open') return s.status === 'pending' || s.status === 'approved';
      if (suggestionFilter === 'applied') return s.status === 'applied';
      if (suggestionFilter === 'dismissed') return s.status === 'dismissed';
      return true;
    });
  }, [suggestions, suggestionFilter]);

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(markdownBrief);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2500);
    } catch {
      setFeedback({ type: 'err', text: 'No se pudo copiar al portapapeles del navegador.' });
    }
  };

  const handleRunEngine = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await runSuggestionsEngineAction();
      if (res.success && 'inserted' in res) {
        setFeedback({
          type: 'ok',
          text: `Análisis completado sobre datos reales de Meta + CRM: ${res.inserted} sugerencia(s) nueva(s) generada(s) (${res.skippedDuplicates} ya abiertas).`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: 'err',
          text: ('error' in res && res.error) || 'Error analizando campañas.',
        });
      }
    });
  };

  const openNewStrategy = () => {
    setStrategyForm({
      id: '',
      title: '',
      service_line: 'Software a Medida',
      status: 'Borrador',
      objective: 'OUTCOME_LEADS',
      priority: 'Alta',
      target_audience: '',
      value_proposition: '',
      hooks_and_copies: '',
      hypothesis: '',
      learnings: '',
      monthly_budget_usd: '150',
      target_cpl_usd: String(guardrails.targetCplUsd),
      linked_meta_campaign_ids: [],
    });
    setShowStrategyModal(true);
  };

  const openEditStrategy = (st: MetaMarketingStrategy) => {
    setStrategyForm({
      id: st.id,
      title: st.title,
      service_line: st.service_line,
      status: st.status,
      objective: st.objective,
      priority: st.priority,
      target_audience: st.target_audience || '',
      value_proposition: st.value_proposition || '',
      hooks_and_copies: st.hooks_and_copies || '',
      hypothesis: st.hypothesis || '',
      learnings: st.learnings || '',
      monthly_budget_usd: st.monthly_budget_usd ? String(st.monthly_budget_usd) : '',
      target_cpl_usd: st.target_cpl_usd ? String(st.target_cpl_usd) : '',
      linked_meta_campaign_ids: st.linked_meta_campaign_ids || [],
    });
    setShowStrategyModal(true);
  };

  const toggleLinkedCampaign = (metaCampaignId: string) => {
    setStrategyForm((prev) => ({
      ...prev,
      linked_meta_campaign_ids: prev.linked_meta_campaign_ids.includes(metaCampaignId)
        ? prev.linked_meta_campaign_ids.filter((id) => id !== metaCampaignId)
        : [...prev.linked_meta_campaign_ids, metaCampaignId],
    }));
  };

  const handleSaveStrategy = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveMarketingStrategyAction({
        id: strategyForm.id || undefined,
        title: strategyForm.title,
        service_line: strategyForm.service_line,
        status: strategyForm.status,
        objective: strategyForm.objective,
        priority: strategyForm.priority,
        target_audience: strategyForm.target_audience || null,
        value_proposition: strategyForm.value_proposition || null,
        hooks_and_copies: strategyForm.hooks_and_copies || null,
        hypothesis: strategyForm.hypothesis || null,
        learnings: strategyForm.learnings || null,
        monthly_budget_usd: strategyForm.monthly_budget_usd
          ? Number(strategyForm.monthly_budget_usd)
          : null,
        target_cpl_usd: strategyForm.target_cpl_usd ? Number(strategyForm.target_cpl_usd) : null,
        linked_meta_campaign_ids: strategyForm.linked_meta_campaign_ids,
      });
      if (res.success) {
        setShowStrategyModal(false);
        setFeedback({ type: 'ok', text: 'Estrategia guardada correctamente.' });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo guardar la estrategia.' });
      }
    });
  };

  const handleDeleteStrategy = (id: string, title: string) => {
    if (!window.confirm(`¿Eliminar la estrategia "${title}"?`)) return;
    startTransition(async () => {
      const res = await deleteMarketingStrategyAction(id);
      if (res.success) {
        setFeedback({ type: 'ok', text: `Estrategia "${title}" eliminada.` });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo eliminar.' });
      }
    });
  };

  const handleCreateManualSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const targetCamp = suggestionForm.target_meta_id
      ? campaignByMetaId.get(suggestionForm.target_meta_id)
      : null;

    startTransition(async () => {
      const res = await createManualSuggestionAction({
        strategy_id: suggestionForm.strategy_id || null,
        category: suggestionForm.category,
        severity: suggestionForm.severity,
        title: suggestionForm.title,
        rationale: suggestionForm.rationale,
        recommended_action_type: suggestionForm.recommended_action_type,
        target_entity_type: targetCamp ? 'campaign' : 'strategy',
        target_meta_id: targetCamp?.meta_campaign_id || null,
        target_entity_name: targetCamp?.name || null,
        new_daily_budget: suggestionForm.new_daily_budget
          ? Number(suggestionForm.new_daily_budget)
          : null,
      });
      if (res.success) {
        setShowSuggestionModal(false);
        setSuggestionForm({
          strategy_id: '',
          category: 'estrategia',
          severity: 'media',
          title: '',
          rationale: '',
          recommended_action_type: 'manual_note',
          target_meta_id: '',
          new_daily_budget: '',
        });
        setFeedback({ type: 'ok', text: 'Sugerencia registrada en el tablero.' });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Error guardando sugerencia.' });
      }
    });
  };

  const handleUpdateSuggestionStatus = (
    id: string,
    status: 'approved' | 'applied' | 'dismissed'
  ) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateSuggestionStatusAction(id, status);
      if (res.success) {
        setFeedback({ type: 'ok', text: `Sugerencia marcada como "${status}".` });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Error actualizando sugerencia.' });
      }
    });
  };

  const handleConfirmApplyInMeta = () => {
    if (!confirmApply) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await applySuggestionInMetaAction(confirmApply.id);
      if (res.success) {
        setFeedback({
          type: 'ok',
          text: `Sugerencia "${confirmApply.title}" aplicada y confirmada en Meta Ads.`,
        });
        setConfirmApply(null);
        router.refresh();
      } else {
        setFeedback({
          type: 'err',
          text: res.error || 'Meta rechazó la aplicación de la sugerencia.',
        });
        setConfirmApply(null);
      }
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <Lightbulb className="w-6 h-6 text-amber-400" />
            Centro de Estrategias & Sugerencias
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Diseña estrategias comerciales de RSD, recibe sugerencias automáticas basadas en datos reales de Meta + CRM (CPL meta ${guardrails.targetCplUsd} · tope ${guardrails.maxDailyBudgetUsd}/día) y ejecuta cambios con auditoría.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/advertising/marketing">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Compass className="w-3.5 h-3.5 text-indigo-400" />}
            >
              Centro Marketing IA
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={copiedBrief ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            onClick={handleCopyBrief}
          >
            {copiedBrief ? 'Brief Markdown copiado' : 'Copiar Contexto Estratégico'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isLoading={isPending}
            leftIcon={<Sparkles className="w-3.5 h-3.5 text-indigo-400" />}
            onClick={handleRunEngine}
          >
            Analizar Rendimiento Real
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={activeTab === 'strategies' ? openNewStrategy : () => setShowSuggestionModal(true)}
          >
            {activeTab === 'strategies' ? 'Nueva Estrategia' : 'Nueva Sugerencia'}
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Selector de pestañas */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('suggestions')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === 'suggestions'
              ? 'bg-indigo-500/15 text-white border border-indigo-500/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          Sugerencias & Optimización
          <Badge variant={openCount > 0 ? 'amber' : 'slate'} size="sm">
            {openCount}
          </Badge>
        </button>

        <button
          onClick={() => setActiveTab('strategies')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === 'strategies'
              ? 'bg-indigo-500/15 text-white border border-indigo-500/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Target className="w-3.5 h-3.5 text-emerald-400" />
          Estrategias RSD
          <Badge variant="slate" size="sm">
            {strategies.length}
          </Badge>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === 'audit'
              ? 'bg-indigo-500/15 text-white border border-indigo-500/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5 text-slate-400" />
          Auditoría de Cambios Meta
          <Badge variant="slate" size="sm">
            {auditLogs.length}
          </Badge>
        </button>
      </div>

      {/* TAB 1: SUGERENCIAS */}
      {activeTab === 'suggestions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'open', label: 'Pendientes / Aprobadas' },
                  { id: 'applied', label: 'Aplicadas' },
                  { id: 'dismissed', label: 'Descartadas' },
                  { id: 'all', label: 'Todas' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSuggestionFilter(f.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    suggestionFilter === f.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setShowSuggestionModal(true)}
            >
              Registrar Sugerencia Manual
            </Button>
          </div>

          {filteredSuggestions.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="Sin sugerencias en esta vista"
              description="Pulsa 'Analizar Rendimiento Real' para evaluar tus campañas con Meta Insights + embudo CRM o crea una sugerencia estratégica manual."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredSuggestions.map((sg) => {
                const canExecuteInMeta =
                  guardrails.allowMetaWrites &&
                  EXECUTABLE_ACTIONS.has(sg.recommended_action_type) &&
                  Boolean(sg.target_meta_id) &&
                  (sg.status === 'pending' || sg.status === 'approved');
                const metricsEntries = Object.entries(sg.metrics_snapshot || {});

                return (
                  <Card key={sg.id}>
                    <CardContent className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge variant={severityBadge(sg.severity)} size="sm">
                              {sg.severity}
                            </Badge>
                            <Badge variant="slate" size="sm">
                              {sg.category}
                            </Badge>
                            <Badge variant={sg.source === 'auto_engine' ? 'indigo' : 'purple'} size="sm">
                              {sg.source === 'auto_engine' ? 'Motor Meta + CRM' : 'Manual'}
                            </Badge>
                            <Badge
                              variant={
                                sg.status === 'applied'
                                  ? 'emerald'
                                  : sg.status === 'dismissed'
                                  ? 'slate'
                                  : 'amber'
                              }
                              size="sm"
                            >
                              {sg.status}
                            </Badge>
                          </div>
                          <h3 className="font-bold text-white text-sm">{sg.title}</h3>
                        </div>
                      </div>

                      <p className="text-slate-300 leading-relaxed">{sg.rationale}</p>

                      {sg.target_entity_name && (
                        <p className="text-[11px] text-slate-400">
                          Objetivo: <strong className="text-slate-200">{sg.target_entity_name}</strong>
                          {sg.target_meta_id && (
                            <span className="font-mono text-slate-500"> · ID {sg.target_meta_id}</span>
                          )}
                        </p>
                      )}

                      {metricsEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {metricsEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300"
                            >
                              {k}: {String(v)}
                            </span>
                          ))}
                        </div>
                      )}

                      {(sg.status === 'pending' || sg.status === 'approved') && (
                        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-800/80">
                          {canExecuteInMeta && (
                            <Button
                              variant="primary"
                              size="sm"
                              isLoading={isPending}
                              leftIcon={<Play className="w-3 h-3" />}
                              onClick={() => setConfirmApply(sg)}
                            >
                              Aplicar en Meta
                            </Button>
                          )}
                          {sg.status === 'pending' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              isLoading={isPending}
                              leftIcon={<CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                              onClick={() => handleUpdateSuggestionStatus(sg.id, 'approved')}
                            >
                              Aprobar
                            </Button>
                          )}
                          {!canExecuteInMeta && (
                            <Button
                              variant="secondary"
                              size="sm"
                              isLoading={isPending}
                              onClick={() => handleUpdateSuggestionStatus(sg.id, 'applied')}
                            >
                              Marcar Aplicada
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            isLoading={isPending}
                            leftIcon={<XCircle className="w-3 h-3 text-rose-400" />}
                            onClick={() => handleUpdateSuggestionStatus(sg.id, 'dismissed')}
                          >
                            Descartar
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ESTRATEGIAS RSD */}
      {activeTab === 'strategies' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={openNewStrategy}
            >
              Nueva Estrategia de Marketing
            </Button>
          </div>

          {strategies.length === 0 ? (
            <EmptyState
              icon={Target}
              title="Aún no hay estrategias documentadas"
              description="Crea tu primera estrategia (servicio RSD, público objetivo, hooks/copys, hipótesis y campañas vinculadas) para gestionarla y medirla con datos reales."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {strategies.map((st) => {
                const linkedCamps = (st.linked_meta_campaign_ids || [])
                  .map((id) => campaignByMetaId.get(id))
                  .filter((c): c is MetaCampaignAttributionRow => Boolean(c));
                const spend = linkedCamps.reduce((s, c) => s + Number(c.meta_spend || 0), 0);
                const leads = linkedCamps.reduce(
                  (s, c) => s + Math.max(Number(c.crm_leads || 0), Number(c.meta_leads || 0)),
                  0
                );
                const clients = linkedCamps.reduce((s, c) => s + Number(c.crm_clients || 0), 0);
                const cpl = leads > 0 ? spend / leads : null;

                return (
                  <Card key={st.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <Badge variant={strategyStatusBadge(st.status)} size="sm" dot>
                              {st.status}
                            </Badge>
                            <Badge variant="slate" size="sm">
                              {st.service_line}
                            </Badge>
                            <Badge variant={st.priority === 'Alta' ? 'amber' : 'slate'} size="sm">
                              Prioridad {st.priority}
                            </Badge>
                          </div>
                          <CardTitle>{st.title}</CardTitle>
                          <CardDescription>
                            Objetivo: {st.objective} · Presupuesto mensual:{' '}
                            {st.monthly_budget_usd ? `$${Number(st.monthly_budget_usd).toFixed(2)}` : 'N/D'} · CPL meta:{' '}
                            {st.target_cpl_usd ? `$${Number(st.target_cpl_usd).toFixed(2)}` : 'N/D'}
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEditStrategy(st)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title="Editar estrategia"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteStrategy(st.id, st.title)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                            title="Eliminar estrategia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      {/* Métricas reales de campañas vinculadas */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-center">
                        <div>
                          <p className="text-[10px] text-slate-500">Campañas</p>
                          <p className="font-bold text-white">{linkedCamps.length}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Inversión</p>
                          <p className="font-mono font-bold text-white">${spend.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Leads / CPL</p>
                          <p className="font-mono font-bold text-indigo-300">
                            {leads} {cpl !== null ? `($${cpl.toFixed(2)})` : ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Clientes</p>
                          <p className="font-bold text-emerald-400">{clients}</p>
                        </div>
                      </div>

                      {st.target_audience && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Público Objetivo</p>
                          <p className="text-slate-300 mt-0.5 whitespace-pre-line">{st.target_audience}</p>
                        </div>
                      )}
                      {st.value_proposition && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Propuesta de Valor / Ángulo</p>
                          <p className="text-slate-300 mt-0.5 whitespace-pre-line">{st.value_proposition}</p>
                        </div>
                      )}
                      {st.hooks_and_copies && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Hooks & Copys</p>
                          <p className="text-slate-300 mt-0.5 whitespace-pre-line bg-slate-950 p-2.5 rounded-lg border border-slate-800/80">
                            {st.hooks_and_copies}
                          </p>
                        </div>
                      )}
                      {st.hypothesis && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Hipótesis</p>
                          <p className="text-slate-300 mt-0.5">{st.hypothesis}</p>
                        </div>
                      )}
                      {st.learnings && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">Aprendizajes / Bitácora</p>
                          <p className="text-emerald-200/90 mt-0.5 whitespace-pre-line">{st.learnings}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUDITORÍA DE ESCRITURAS META */}
      {activeTab === 'audit' && (
        <Card>
          <CardHeader>
            <CardTitle>Registro Inmutable de Escrituras en Meta Marketing API</CardTitle>
            <CardDescription>
              Cada creación, ajuste de presupuesto o cambio ACTIVE/PAUSED queda auditado con respuesta real de Meta.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="px-4 py-2.5 text-left">Acción</th>
                    <th className="px-3 py-2.5 text-left">Entidad</th>
                    <th className="px-3 py-2.5 text-left">Estado</th>
                    <th className="px-3 py-2.5 text-left">Cambio / Error</th>
                    <th className="px-4 py-2.5 text-right">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        Sin operaciones de escritura registradas aún.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-200">{log.action_type}</td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-white">{log.entity_name || log.entity_type}</p>
                          <p className="text-[10px] font-mono text-slate-500">
                            {log.target_meta_id || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={log.status === 'succeeded' ? 'emerald' : 'rose'} size="sm">
                            {log.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 max-w-xs">
                          {log.error_message ? (
                            <p className="text-rose-400 truncate" title={log.error_message}>
                              {log.error_message}
                            </p>
                          ) : (
                            <p className="font-mono text-[10px] text-slate-400 truncate">
                              {JSON.stringify(log.after_state)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-500">
                          {new Date(log.created_at).toLocaleString('es-EC')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* MODAL CREAR / EDITAR ESTRATEGIA */}
      {showStrategyModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4 my-0 sm:my-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {strategyForm.id ? 'Editar Estrategia de Marketing' : 'Nueva Estrategia de Marketing RSD'}
              </h2>
              <button onClick={() => setShowStrategyModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStrategy} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Título *</label>
                  <input
                    required
                    minLength={3}
                    value={strategyForm.title}
                    onChange={(e) => setStrategyForm({ ...strategyForm, title: e.target.value })}
                    placeholder="Ej. Captación ERP Panaderías Ecuador"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Línea de servicio RSD
                  </label>
                  <select
                    value={strategyForm.service_line}
                    onChange={(e) =>
                      setStrategyForm({ ...strategyForm, service_line: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="Software a Medida">Software a Medida</option>
                    <option value="Sistemas Administrativos / ERP">Sistemas Administrativos / ERP</option>
                    <option value="Automatización de Procesos">Automatización de Procesos</option>
                    <option value="Plataformas & Páginas Web">Plataformas & Páginas Web</option>
                    <option value="IA & Agentes Comerciales">IA & Agentes Comerciales</option>
                    <option value="Otro">Otro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Estado</label>
                  <select
                    value={strategyForm.status}
                    onChange={(e) =>
                      setStrategyForm({
                        ...strategyForm,
                        status: e.target.value as MetaMarketingStrategyStatus,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="Borrador">Borrador</option>
                    <option value="Activa">Activa</option>
                    <option value="En prueba">En prueba</option>
                    <option value="Pausada">Pausada</option>
                    <option value="Completada">Completada</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Prioridad</label>
                  <select
                    value={strategyForm.priority}
                    onChange={(e) =>
                      setStrategyForm({
                        ...strategyForm,
                        priority: e.target.value as 'Alta' | 'Media' | 'Baja',
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="Alta">Alta</option>
                    <option value="Media">Media</option>
                    <option value="Baja">Baja</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Presupuesto/mes USD
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="10"
                    value={strategyForm.monthly_budget_usd}
                    onChange={(e) =>
                      setStrategyForm({ ...strategyForm, monthly_budget_usd: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    CPL Meta USD
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={strategyForm.target_cpl_usd}
                    onChange={(e) =>
                      setStrategyForm({ ...strategyForm, target_cpl_usd: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Público Objetivo & Segmentación
                  </label>
                  <textarea
                    rows={2}
                    value={strategyForm.target_audience}
                    onChange={(e) =>
                      setStrategyForm({ ...strategyForm, target_audience: e.target.value })
                    }
                    placeholder="Dueños y gerentes de pymes en Quito/Guayaquil/Cuenca..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Propuesta de Valor / Ángulo Oferta
                  </label>
                  <textarea
                    rows={2}
                    value={strategyForm.value_proposition}
                    onChange={(e) =>
                      setStrategyForm({ ...strategyForm, value_proposition: e.target.value })
                    }
                    placeholder="Diagnóstico gratuito + demo funcional en 7 días..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Hooks, Copys & Guiones de Creativos
                </label>
                <textarea
                  rows={3}
                  value={strategyForm.hooks_and_copies}
                  onChange={(e) =>
                    setStrategyForm({ ...strategyForm, hooks_and_copies: e.target.value })
                  }
                  placeholder="Hook 1: ¿Tu equipo pierde horas cruzando Excel?..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Hipótesis & Criterio de Éxito
                  </label>
                  <textarea
                    rows={2}
                    value={strategyForm.hypothesis}
                    onChange={(e) => setStrategyForm({ ...strategyForm, hypothesis: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Aprendizajes / Bitácora de Iteración
                  </label>
                  <textarea
                    rows={2}
                    value={strategyForm.learnings}
                    onChange={(e) => setStrategyForm({ ...strategyForm, learnings: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              {campaigns.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    Vincular campañas reales de Meta (para medir inversión/CPL en vivo)
                  </label>
                  <div className="max-h-36 overflow-y-auto rounded-xl bg-slate-950 border border-slate-800 p-2 space-y-1">
                    {campaigns.map((c) => (
                      <label
                        key={c.meta_campaign_id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-900 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={strategyForm.linked_meta_campaign_ids.includes(
                              c.meta_campaign_id
                            )}
                            onChange={() => toggleLinkedCampaign(c.meta_campaign_id)}
                          />
                          <span className="text-slate-200 truncate">{c.name}</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 flex-shrink-0">
                          ${Number(c.meta_spend || 0).toFixed(2)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowStrategyModal(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Guardar Estrategia
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CREAR SUGERENCIA MANUAL */}
      {showSuggestionModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white">Registrar Sugerencia / Acción Propuesta</h2>
              <button onClick={() => setShowSuggestionModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateManualSuggestion} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Título *</label>
                <input
                  required
                  minLength={3}
                  value={suggestionForm.title}
                  onChange={(e) => setSuggestionForm({ ...suggestionForm, title: e.target.value })}
                  placeholder="Ej. Probar ángulo de automatización WhatsApp para clínicas"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Categoría</label>
                  <select
                    value={suggestionForm.category}
                    onChange={(e) =>
                      setSuggestionForm({
                        ...suggestionForm,
                        category: e.target.value as MetaSuggestionCategory,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="estrategia">Estrategia</option>
                    <option value="presupuesto">Presupuesto</option>
                    <option value="creativo">Creativo</option>
                    <option value="segmentacion">Segmentación</option>
                    <option value="embudo">Embudo CRM</option>
                    <option value="pausa">Pausa</option>
                    <option value="activacion">Activación</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Prioridad</label>
                  <select
                    value={suggestionForm.severity}
                    onChange={(e) =>
                      setSuggestionForm({
                        ...suggestionForm,
                        severity: e.target.value as MetaSuggestionSeverity,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="info">Info</option>
                    <option value="media">Media</option>
                    <option value="alta">Alta</option>
                    <option value="critica">Crítica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Acción</label>
                  <select
                    value={suggestionForm.recommended_action_type}
                    onChange={(e) =>
                      setSuggestionForm({
                        ...suggestionForm,
                        recommended_action_type: e.target.value as MetaSuggestionActionType,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="manual_note">Nota estratégica</option>
                    <option value="pause_campaign">Pausar campaña</option>
                    <option value="activate_campaign">Activar campaña</option>
                    <option value="update_campaign_budget">Ajustar presupuesto diario</option>
                  </select>
                </div>
              </div>

              {suggestionForm.recommended_action_type !== 'manual_note' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Campaña objetivo
                    </label>
                    <select
                      required
                      value={suggestionForm.target_meta_id}
                      onChange={(e) =>
                        setSuggestionForm({ ...suggestionForm, target_meta_id: e.target.value })
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    >
                      <option value="">Selecciona campaña...</option>
                      {campaigns.map((c) => (
                        <option key={c.meta_campaign_id} value={c.meta_campaign_id}>
                          {c.name} ({c.effective_status || c.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  {suggestionForm.recommended_action_type === 'update_campaign_budget' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Nuevo presupuesto diario (máx. ${guardrails.maxDailyBudgetUsd})
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={guardrails.maxDailyBudgetUsd}
                        step="0.5"
                        value={suggestionForm.new_daily_budget}
                        onChange={(e) =>
                          setSuggestionForm({ ...suggestionForm, new_daily_budget: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Justificación / Estrategia detallada *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={suggestionForm.rationale}
                  onChange={(e) => setSuggestionForm({ ...suggestionForm, rationale: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowSuggestionModal(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Guardar Sugerencia
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN EXPLÍCITA PARA APLICAR SUGERENCIA EN META */}
      {confirmApply && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Confirmar ejecución real en Meta Ads</h2>
                <p className="text-xs text-slate-300 mt-1">{confirmApply.title}</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Acción: <code className="text-indigo-300">{confirmApply.recommended_action_type}</code> sobre{' '}
                  <strong className="text-white">{confirmApply.target_entity_name}</strong>. Se validarán los topes de seguridad (${guardrails.maxDailyBudgetUsd}/día) y se registrará en auditoría.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmApply(null)}>
                Cancelar
              </Button>
              <Button variant="primary" size="sm" isLoading={isPending} onClick={handleConfirmApplyInMeta}>
                Sí, aplicar en Meta Ads
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
