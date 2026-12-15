'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { MetaAdSet } from '@/types/database.types';
import {
  createMetaAdSetAction,
  MarketingWriteContextData,
  updateMetaAdSetAction,
} from '@/app/actions/meta-marketing';
import type {
  MetaDestinationType,
  MetaOptimizationGoal,
} from '@/lib/meta/marketing-guardrails';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Layers,
  Plus,
  Play,
  Pause,
  Pencil,
  AlertTriangle,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface AdSetWithMetrics extends MetaAdSet {
  campaignName: string;
  metrics: {
    spend: number;
    impressions: number;
    clicks: number;
    metaLeads: number;
    waConversations?: number;
  };
}

export function AdSetsView({
  adSets,
  writeContext,
}: {
  adSets: AdSetWithMetrics[];
  writeContext: MarketingWriteContextData;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    metaCampaignId: writeContext.campaigns[0]?.meta_campaign_id || '',
    name: '',
    optimizationGoal: 'LEAD_GENERATION' as MetaOptimizationGoal,
    destinationType: 'ON_AD' as MetaDestinationType,
    budgetType: 'daily' as 'daily' | 'lifetime',
    budgetUsd: '10',
    countriesText: 'EC',
    ageMin: '22',
    ageMax: '58',
    gender: 'all' as 'all' | '1' | '2',
    advantageAudience: true,
    pageId: writeContext.pages[0]?.meta_asset_id || '',
    endTimeLocal: '',
  });

  const [editing, setEditing] = useState<AdSetWithMetrics | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    budgetType: 'daily' as 'daily' | 'lifetime' | 'none',
    budgetUsd: '',
  });

  const [statusConfirm, setStatusConfirm] = useState<{
    adSet: AdSetWithMetrics;
    nextStatus: 'ACTIVE' | 'PAUSED';
  } | null>(null);

  const selectedCampaign = writeContext.campaigns.find(
    (c) => c.meta_campaign_id === createForm.metaCampaignId
  );
  const selectedCampaignHasCbo =
    Number(selectedCampaign?.daily_budget || 0) > 0 ||
    Number(selectedCampaign?.lifetime_budget || 0) > 0;

  const openEdit = (s: AdSetWithMetrics) => {
    setEditing(s);
    setEditForm({
      name: s.name,
      budgetType: s.daily_budget ? 'daily' : s.lifetime_budget ? 'lifetime' : 'none',
      budgetUsd: s.daily_budget
        ? String(s.daily_budget)
        : s.lifetime_budget
        ? String(s.lifetime_budget)
        : '',
    });
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const countries = createForm.countriesText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const budgetVal = Number(createForm.budgetUsd);

    startTransition(async () => {
      const res = await createMetaAdSetAction({
        metaCampaignId: createForm.metaCampaignId,
        name: createForm.name,
        optimizationGoal: createForm.optimizationGoal,
        destinationType: createForm.destinationType,
        dailyBudgetUsd:
          !selectedCampaignHasCbo && createForm.budgetType === 'daily' ? budgetVal : null,
        lifetimeBudgetUsd:
          !selectedCampaignHasCbo && createForm.budgetType === 'lifetime' ? budgetVal : null,
        endTimeIso: createForm.endTimeLocal
          ? new Date(createForm.endTimeLocal).toISOString()
          : null,
        countries,
        ageMin: Number(createForm.ageMin) || 22,
        ageMax: Number(createForm.ageMax) || 58,
        genders: createForm.gender === 'all' ? undefined : [Number(createForm.gender)],
        advantageAudience: createForm.advantageAudience,
        pageId: createForm.pageId || null,
      });

      if (res.success) {
        setShowCreate(false);
        setCreateForm((prev) => ({ ...prev, name: '' }));
        setFeedback({
          type: 'ok',
          text: `Conjunto "${res.name}" creado en Meta en estado PAUSED (ID: ${res.metaAdSetId}).`,
        });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo crear el conjunto.' });
      }
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFeedback(null);
    const budgetNum = editForm.budgetUsd.trim() ? Number(editForm.budgetUsd) : null;

    startTransition(async () => {
      const res = await updateMetaAdSetAction({
        metaAdSetId: editing.meta_adset_id,
        name: editForm.name,
        dailyBudgetUsd: editForm.budgetType === 'daily' ? budgetNum : undefined,
        lifetimeBudgetUsd: editForm.budgetType === 'lifetime' ? budgetNum : undefined,
      });
      if (res.success) {
        setEditing(null);
        setFeedback({ type: 'ok', text: `Conjunto "${editForm.name}" actualizado en Meta Ads.` });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Error actualizando conjunto.' });
      }
    });
  };

  const handleConfirmStatus = () => {
    if (!statusConfirm) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateMetaAdSetAction({
        metaAdSetId: statusConfirm.adSet.meta_adset_id,
        status: statusConfirm.nextStatus,
      });
      if (res.success) {
        setFeedback({
          type: 'ok',
          text: `Conjunto "${statusConfirm.adSet.name}" cambiado a ${statusConfirm.nextStatus}.`,
        });
        setStatusConfirm(null);
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Error cambiando estado.' });
        setStatusConfirm(null);
      }
    });
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-black text-white tracking-tight">Conjuntos de Anuncios</h1>
            <Badge variant={writeContext.allowMetaWrites ? 'emerald' : 'amber'} size="sm">
              <ShieldCheck className="w-3 h-3 mr-1" />
              {writeContext.allowMetaWrites
                ? `Tope $${writeContext.maxDailyBudgetUsd}/día`
                : 'Solo Lectura'}
            </Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Crea y edita Ad Sets con segmentación geográfica (EC), Advantage+ Audience y optimización para Lead Ads.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={!writeContext.allowMetaWrites || writeContext.campaigns.length === 0}
          leftIcon={<Plus className="w-3.5 h-3.5" />}
          onClick={() => setShowCreate(true)}
        >
          Nuevo Conjunto
        </Button>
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

      {adSets.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Sin conjuntos de anuncios sincronizados"
          description="Crea tu primer conjunto para una campaña o sincroniza desde Integraciones."
          action={{ label: 'Ir a Integraciones', href: '/advertising/integraciones' }}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Conjunto</th>
                  <th className="px-4 py-3 text-left">Campaña</th>
                  <th className="px-3 py-3 text-left">Estado</th>
                  <th className="px-3 py-3 text-left">Optimización</th>
                  <th className="px-3 py-3 text-right">Presupuesto</th>
                  <th className="px-3 py-3 text-right">Inversión</th>
                  <th className="px-3 py-3 text-right">Clics</th>
                  <th className="px-3 py-3 text-right">Conv. WA</th>
                  <th className="px-3 py-3 text-right">Leads Form</th>
                  <th className="px-4 py-3 text-right">Acciones Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {adSets.map((s) => {
                  const st = s.effective_status || s.status || 'UNKNOWN';
                  const isActive = st === 'ACTIVE';
                  return (
                    <tr key={s.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{s.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">ID: {s.meta_adset_id}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-400">{s.campaignName}</td>
                      <td className="px-3 py-3">
                        <Badge variant={isActive ? 'emerald' : st === 'PAUSED' ? 'amber' : 'slate'} size="sm" dot>
                          {st}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-slate-400 text-[11px]">{s.optimization_goal || '—'}</td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {s.daily_budget
                          ? `$${Number(s.daily_budget).toFixed(2)}/d`
                          : s.lifetime_budget
                          ? `$${Number(s.lifetime_budget).toFixed(2)}`
                          : 'CBO'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-white">
                        ${s.metrics.spend.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-300">
                        {s.metrics.clicks.toLocaleString('es-EC')}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-300">
                        {s.metrics.waConversations || 0}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-indigo-300">
                        {s.metrics.metaLeads}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {writeContext.allowMetaWrites && st !== 'ARCHIVED' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                setStatusConfirm({
                                  adSet: s,
                                  nextStatus: isActive ? 'PAUSED' : 'ACTIVE',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                                isActive
                                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                              }`}
                            >
                              {isActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                              {isActive ? 'Pausar' : 'Activar'}
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => openEdit(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                            >
                              <Pencil className="w-3 h-3" /> Editar
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODAL CREAR CONJUNTO */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4 my-0 sm:my-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">Crear Conjunto de Anuncios (Ad Set)</h2>
                <p className="text-[11px] text-slate-400">
                  Se creará en estado <strong className="text-amber-300">PAUSED</strong> en Meta Marketing API v26.0.
                </p>
              </div>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Campaña padre *
                </label>
                <select
                  required
                  value={createForm.metaCampaignId}
                  onChange={(e) => setCreateForm({ ...createForm, metaCampaignId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  {writeContext.campaigns.map((c) => (
                    <option key={c.meta_campaign_id} value={c.meta_campaign_id}>
                      {c.name} ({c.objective || '—'} · {c.effective_status || c.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Nombre del conjunto *
                </label>
                <input
                  required
                  minLength={3}
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="Ej. EC - Dueños PyMEs 25-55 - Lead Form"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Optimización
                  </label>
                  <select
                    value={createForm.optimizationGoal}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        optimizationGoal: e.target.value as MetaOptimizationGoal,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="LEAD_GENERATION">LEAD_GENERATION (Leads Instantáneos)</option>
                    <option value="QUALITY_LEAD">QUALITY_LEAD (Conversion Leads CRM)</option>
                    <option value="CONVERSATIONS">CONVERSATIONS (WhatsApp / Mensajes)</option>
                    <option value="LINK_CLICKS">LINK_CLICKS (Clics en enlace)</option>
                    <option value="LANDING_PAGE_VIEWS">LANDING_PAGE_VIEWS (Visitas web)</option>
                    <option value="REACH">REACH (Alcance)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Destino
                  </label>
                  <select
                    value={createForm.destinationType}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        destinationType: e.target.value as MetaDestinationType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="ON_AD">ON_AD (Formulario instantáneo)</option>
                    <option value="WHATSAPP">WHATSAPP</option>
                    <option value="WEBSITE">WEBSITE</option>
                    <option value="MESSENGER">MESSENGER</option>
                  </select>
                </div>
              </div>

              {!selectedCampaignHasCbo ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Presupuesto del conjunto (tope ${writeContext.maxDailyBudgetUsd}/día)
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
                  {createForm.budgetType === 'lifetime' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Fecha de fin (obligatoria para total)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={createForm.endTimeLocal}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, endTimeLocal: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-indigo-300 p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30">
                  La campaña seleccionada ya administra presupuesto a nivel de campaña (CBO); este conjunto heredará su presupuesto automáticamente.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Países ISO (coma)
                  </label>
                  <input
                    required
                    value={createForm.countriesText}
                    onChange={(e) => setCreateForm({ ...createForm, countriesText: e.target.value })}
                    placeholder="EC, CO, PE"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Edad (mín – máx)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={18}
                      max={65}
                      value={createForm.ageMin}
                      onChange={(e) => setCreateForm({ ...createForm, ageMin: e.target.value })}
                      className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                    <input
                      type="number"
                      min={18}
                      max={65}
                      value={createForm.ageMax}
                      onChange={(e) => setCreateForm({ ...createForm, ageMax: e.target.value })}
                      className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Género</label>
                  <select
                    value={createForm.gender}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        gender: e.target.value as 'all' | '1' | '2',
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="all">Todos</option>
                    <option value="1">Hombres</option>
                    <option value="2">Mujeres</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Página de Facebook
                  </label>
                  <select
                    value={createForm.pageId}
                    onChange={(e) => setCreateForm({ ...createForm, pageId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    {writeContext.pages.map((p) => (
                      <option key={p.meta_asset_id} value={p.meta_asset_id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer self-end">
                  <input
                    type="checkbox"
                    checked={createForm.advantageAudience}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, advantageAudience: e.target.checked })
                    }
                  />
                  <span className="text-[11px] text-slate-300">Advantage+ Audience (v26.0)</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Crear Conjunto (PAUSED)
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR CONJUNTO */}
      {editing && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white">Editar Conjunto en Meta</h2>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-white">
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
              {editForm.budgetType !== 'none' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Presupuesto {editForm.budgetType === 'daily' ? `Diario (máx. $${writeContext.maxDailyBudgetUsd})` : `Total (máx. $${writeContext.maxLifetimeBudgetUsd})`} USD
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
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(null)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Guardar en Meta
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN ESTADO */}
      {statusConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Confirmar cambio de conjunto</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Cambiar <strong className="text-white">{statusConfirm.adSet.name}</strong> a{' '}
                  <strong className={statusConfirm.nextStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}>
                    {statusConfirm.nextStatus}
                  </strong>{' '}
                  en Meta Ads.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStatusConfirm(null)}>
                Cancelar
              </Button>
              <Button variant="primary" size="sm" isLoading={isPending} onClick={handleConfirmStatus}>
                Confirmar {statusConfirm.nextStatus}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
