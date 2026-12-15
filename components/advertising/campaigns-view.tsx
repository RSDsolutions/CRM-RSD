'use client';

import { useState, useMemo, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CampaignPerformanceRow } from '@/app/actions/meta-advertising';
import {
  createMetaCampaignAction,
  MarketingWriteContextData,
  updateMetaCampaignAction,
} from '@/app/actions/meta-marketing';
import type {
  MetaCampaignObjective,
  MetaSpecialAdCategory,
} from '@/lib/meta/marketing-guardrails';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Megaphone,
  Search,
  ArrowRight,
  Plus,
  Pencil,
  Play,
  Pause,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';

function fmtUsd(v: number | null) {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `$${v.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CampaignsTableView({
  campaigns,
  writeContext,
}: {
  campaigns: CampaignPerformanceRow[];
  writeContext: MarketingWriteContextData;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Modal crear campaña
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    adAccountDbId:
      writeContext.adAccounts.find((a) => a.is_selected)?.id ||
      writeContext.adAccounts[0]?.id ||
      '',
    name: '',
    objective: 'OUTCOME_LEADS' as MetaCampaignObjective,
    specialAdCategory: 'NONE' as MetaSpecialAdCategory,
    budgetMode: 'CBO' as 'CBO' | 'ABO',
    budgetType: 'daily' as 'daily' | 'lifetime',
    budgetUsd: '10',
    enableAdsetBudgetSharing: false,
  });

  // Modal editar campaña (nombre / presupuesto)
  const [editingCampaign, setEditingCampaign] = useState<CampaignPerformanceRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    budgetType: 'daily' as 'daily' | 'lifetime' | 'none',
    budgetUsd: '',
  });

  // Modal confirmación explícita para Pausar / Activar
  const [statusConfirm, setStatusConfirm] = useState<{
    campaign: CampaignPerformanceRow;
    nextStatus: 'ACTIVE' | 'PAUSED';
  } | null>(null);

  const filtered = useMemo(() => {
    return campaigns.filter((c) => {
      if (search.trim() && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (statusFilter !== 'all' && (c.effectiveStatus || c.status) !== statusFilter) return false;
      return true;
    });
  }, [campaigns, search, statusFilter]);

  const openEditModal = (c: CampaignPerformanceRow) => {
    setEditingCampaign(c);
    setEditForm({
      name: c.name,
      budgetType: c.dailyBudget ? 'daily' : c.lifetimeBudget ? 'lifetime' : 'none',
      budgetUsd: c.dailyBudget
        ? String(c.dailyBudget)
        : c.lifetimeBudget
        ? String(c.lifetimeBudget)
        : '',
    });
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const budgetVal = Number(createForm.budgetUsd);
    if (createForm.budgetMode === 'CBO') {
      if (!Number.isFinite(budgetVal) || budgetVal < 1) {
        setFeedback({ type: 'err', text: 'Ingresa un presupuesto válido en USD.' });
        return;
      }
      if (createForm.budgetType === 'daily' && budgetVal > writeContext.maxDailyBudgetUsd) {
        setFeedback({
          type: 'err',
          text: `El presupuesto diario excede el tope de seguridad (${writeContext.maxDailyBudgetUsd} USD/día).`,
        });
        return;
      }
    }

    startTransition(async () => {
      const res = await createMetaCampaignAction({
        adAccountDbId: createForm.adAccountDbId || undefined,
        name: createForm.name,
        objective: createForm.objective,
        specialAdCategories: [createForm.specialAdCategory],
        budgetMode: createForm.budgetMode,
        dailyBudgetUsd:
          createForm.budgetMode === 'CBO' && createForm.budgetType === 'daily' ? budgetVal : null,
        lifetimeBudgetUsd:
          createForm.budgetMode === 'CBO' && createForm.budgetType === 'lifetime'
            ? budgetVal
            : null,
        enableAdsetBudgetSharing: createForm.enableAdsetBudgetSharing,
      });

      if (res.success) {
        setShowCreate(false);
        setCreateForm((prev) => ({ ...prev, name: '' }));
        setFeedback({
          type: 'ok',
          text: `Campaña "${res.name}" creada en Meta en estado PAUSED (ID: ${res.metaCampaignId}).`,
        });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo crear la campaña.' });
      }
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampaign) return;
    setFeedback(null);
    const budgetNum = editForm.budgetUsd.trim() ? Number(editForm.budgetUsd) : null;

    startTransition(async () => {
      const res = await updateMetaCampaignAction({
        metaCampaignId: editingCampaign.metaCampaignId,
        name: editForm.name,
        dailyBudgetUsd: editForm.budgetType === 'daily' ? budgetNum : undefined,
        lifetimeBudgetUsd: editForm.budgetType === 'lifetime' ? budgetNum : undefined,
      });
      if (res.success) {
        setEditingCampaign(null);
        setFeedback({
          type: 'ok',
          text: `Campaña "${editForm.name}" actualizada y confirmada en Meta Ads.`,
        });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo modificar la campaña.' });
      }
    });
  };

  const handleConfirmStatusChange = () => {
    if (!statusConfirm) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateMetaCampaignAction({
        metaCampaignId: statusConfirm.campaign.metaCampaignId,
        status: statusConfirm.nextStatus,
      });
      if (res.success) {
        setFeedback({
          type: 'ok',
          text: `Campaña "${statusConfirm.campaign.name}" cambiada a ${statusConfirm.nextStatus} en Meta Ads.`,
        });
        setStatusConfirm(null);
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo cambiar el estado en Meta.' });
        setStatusConfirm(null);
      }
    });
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-black text-white tracking-tight">
              Campañas Publicitarias
            </h1>
            <Badge variant={writeContext.allowMetaWrites ? 'emerald' : 'amber'} size="sm">
              <ShieldCheck className="w-3 h-3 mr-1" />
              {writeContext.allowMetaWrites
                ? `Gestión Activa · Tope $${writeContext.maxDailyBudgetUsd}/día`
                : 'Escritura Desactivada'}
            </Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Crea, edita presupuestos y pausa/activa campañas directamente en Meta API v26.0 con confirmación explícita y auditoría.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar campaña..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200"
          >
            <option value="all">Todos los estados</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PAUSED">PAUSED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
          <Button
            variant="primary"
            size="sm"
            disabled={!writeContext.allowMetaWrites}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => setShowCreate(true)}
          >
            Nueva Campaña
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

      {filtered.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Sin campañas para mostrar"
          description="Crea tu primera campaña directamente desde aquí o sincroniza tus campañas existentes en Integraciones."
          action={{ label: 'Ir a Integraciones', href: '/advertising/integraciones' }}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3.5 text-left">Campaña</th>
                  <th className="px-3 py-3.5 text-left">Estado</th>
                  <th className="px-3 py-3.5 text-left">Objetivo</th>
                  <th className="px-3 py-3.5 text-right">Presupuesto</th>
                  <th className="px-3 py-3.5 text-right">Inversión</th>
                  <th className="px-3 py-3.5 text-right">Leads CRM</th>
                  <th className="px-3 py-3.5 text-right">CPL</th>
                  <th className="px-3 py-3.5 text-right">Clientes</th>
                  <th className="px-3 py-3.5 text-right">Ingresos</th>
                  <th className="px-4 py-3.5 text-right">Acciones Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((c) => {
                  const st = c.effectiveStatus || c.status || 'UNKNOWN';
                  const isActive = st === 'ACTIVE';
                  const budgetLabel = c.dailyBudget
                    ? `${fmtUsd(c.dailyBudget)}/día`
                    : c.lifetimeBudget
                    ? `${fmtUsd(c.lifetimeBudget)} total`
                    : 'ABO (en conjuntos)';

                  return (
                    <tr key={c.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{c.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono">ID: {c.metaCampaignId}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={isActive ? 'emerald' : st === 'PAUSED' ? 'amber' : 'slate'}
                          size="sm"
                          dot
                        >
                          {st}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-slate-400 text-[11px]">{c.objective || '—'}</td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">{budgetLabel}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-white">
                        {fmtUsd(c.kpis.metaSpend)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-indigo-300">
                        {c.kpis.crmLeads}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-amber-300">
                        {fmtUsd(c.kpis.crmCpl)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-400">
                        {c.kpis.crmClients}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-emerald-300">
                        {fmtUsd(c.kpis.crmCollectedRevenue)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {writeContext.allowMetaWrites && st !== 'ARCHIVED' && (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  setStatusConfirm({
                                    campaign: c,
                                    nextStatus: isActive ? 'PAUSED' : 'ACTIVE',
                                  })
                                }
                                title={isActive ? 'Pausar campaña en Meta' : 'Activar campaña en Meta'}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                  isActive
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                                }`}
                              >
                                {isActive ? (
                                  <>
                                    <Pause className="w-3 h-3" /> Pausar
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" /> Activar
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => openEditModal(c)}
                                title="Editar nombre y presupuesto"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                              >
                                <Pencil className="w-3 h-3" /> Editar
                              </button>
                            </>
                          )}
                          <Link
                            href={`/advertising/campanas/${c.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-semibold transition-colors"
                          >
                            Ver <ArrowRight className="w-3 h-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODAL CREAR CAMPAÑA */}
      {showCreate && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">Crear Nueva Campaña en Meta</h2>
                <p className="text-[11px] text-slate-400">
                  Se crea obligatoriamente en estado <strong className="text-amber-300">PAUSED</strong> para tu revisión antes de invertir.
                </p>
              </div>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Cuenta publicitaria
                </label>
                <select
                  value={createForm.adAccountDbId}
                  onChange={(e) => setCreateForm({ ...createForm, adAccountDbId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  {writeContext.adAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.meta_ad_account_id} · {acc.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Nombre de la campaña *
                </label>
                <input
                  required
                  minLength={3}
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="Ej. RSD - Leads Software a Medida EC - Q1"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Objetivo Meta (ODAX)
                  </label>
                  <select
                    value={createForm.objective}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        objective: e.target.value as MetaCampaignObjective,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="OUTCOME_LEADS">OUTCOME_LEADS (Clientes potenciales)</option>
                    <option value="OUTCOME_TRAFFIC">OUTCOME_TRAFFIC (Tráfico)</option>
                    <option value="OUTCOME_ENGAGEMENT">OUTCOME_ENGAGEMENT (Mensajes / Interacción)</option>
                    <option value="OUTCOME_AWARENESS">OUTCOME_AWARENESS (Reconocimiento)</option>
                    <option value="OUTCOME_SALES">OUTCOME_SALES (Ventas)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Categoría de anuncio especial
                  </label>
                  <select
                    value={createForm.specialAdCategory}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        specialAdCategory: e.target.value as MetaSpecialAdCategory,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="NONE">Ninguna (Estándar B2B/Software)</option>
                    <option value="EMPLOYMENT">Empleo</option>
                    <option value="CREDIT">Crédito / Finanzas</option>
                    <option value="HOUSING">Vivienda</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Control de presupuesto
                  </label>
                  <select
                    value={createForm.budgetMode}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        budgetMode: e.target.value as 'CBO' | 'ABO',
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="CBO">En la Campaña (Advantage+ CBO)</option>
                    <option value="ABO">En cada Conjunto de Anuncios (ABO)</option>
                  </select>
                </div>

                {createForm.budgetMode === 'CBO' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Presupuesto ({createForm.budgetType === 'daily' ? `máx. $${writeContext.maxDailyBudgetUsd}/día` : `máx. $${writeContext.maxLifetimeBudgetUsd}`})
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={createForm.budgetType}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            budgetType: e.target.value as 'daily' | 'lifetime',
                          })
                        }
                        className="px-2 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                      >
                        <option value="daily">Diario</option>
                        <option value="lifetime">Total</option>
                      </select>
                      <input
                        type="number"
                        required
                        min={1}
                        step="0.5"
                        max={
                          createForm.budgetType === 'daily'
                            ? writeContext.maxDailyBudgetUsd
                            : writeContext.maxLifetimeBudgetUsd
                        }
                        value={createForm.budgetUsd}
                        onChange={(e) => setCreateForm({ ...createForm, budgetUsd: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </div>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer self-end">
                    <input
                      type="checkbox"
                      checked={createForm.enableAdsetBudgetSharing}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          enableAdsetBudgetSharing: e.target.checked,
                        })
                      }
                    />
                    <span className="text-[11px] text-slate-300">
                      Compartir hasta 20% entre conjuntos
                    </span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Crear Campaña (PAUSED)
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR CAMPAÑA */}
      {editingCampaign && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white">Editar Campaña en Meta</h2>
              <button onClick={() => setEditingCampaign(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">Nombre</label>
                <input
                  required
                  minLength={3}
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              {editForm.budgetType !== 'none' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    {editForm.budgetType === 'daily'
                      ? `Presupuesto Diario USD (tope $${writeContext.maxDailyBudgetUsd}/día)`
                      : `Presupuesto Total USD (tope $${writeContext.maxLifetimeBudgetUsd})`}
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    max={
                      editForm.budgetType === 'daily'
                        ? writeContext.maxDailyBudgetUsd
                        : writeContext.maxLifetimeBudgetUsd
                    }
                    value={editForm.budgetUsd}
                    onChange={(e) => setEditForm({ ...editForm, budgetUsd: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  Esta campaña usa presupuesto por conjunto (ABO). Ajusta su presupuesto en la pestaña <strong className="text-white">Conjuntos</strong>.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setEditingCampaign(null)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Confirmar y Aplicar en Meta
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN EXPLÍCITA DE CAMBIO DE ESTADO */}
      {statusConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Confirmar cambio real en Meta Ads</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Vas a cambiar la campaña <strong className="text-white">{statusConfirm.campaign.name}</strong> a estado{' '}
                  <strong className={statusConfirm.nextStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}>
                    {statusConfirm.nextStatus}
                  </strong>.
                  {statusConfirm.nextStatus === 'ACTIVE' &&
                    ' Al activarla, Meta comenzará a consumir el presupuesto asignado.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStatusConfirm(null)}>
                Cancelar
              </Button>
              <Button
                variant={statusConfirm.nextStatus === 'ACTIVE' ? 'primary' : 'secondary'}
                size="sm"
                isLoading={isPending}
                onClick={handleConfirmStatusChange}
              >
                Sí, cambiar a {statusConfirm.nextStatus}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
