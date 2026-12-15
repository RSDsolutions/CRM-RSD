'use client';

import { useState, useTransition } from 'react';
import { MetaCapiSettings, MetaFunnelStage } from '@/types/database.types';
import {
  updateAdvisorRotationAction,
  updateCapiSettingsAction,
  updateFunnelStageAction,
} from '@/app/actions/meta-advertising';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Settings, Save, Users, Shield } from 'lucide-react';

interface AdvisorPoolItem {
  profile_id: string;
  full_name: string;
  email: string | null;
  role: string;
  is_active: boolean;
  rotation_order: number;
  assigned_count: number;
  last_assigned_at: string | null;
}

export function AdvertisingConfigView({
  initialSettings,
  initialStages,
  initialAdvisors,
}: {
  initialSettings: MetaCapiSettings | null;
  initialStages: MetaFunnelStage[];
  initialAdvisors: AdvisorPoolItem[];
}) {
  const [settings, setSettings] = useState({
    dataset_id: initialSettings?.dataset_id || '',
    lead_event_source: initialSettings?.lead_event_source || 'RSD Solutions CRM',
    is_enabled: Boolean(initialSettings?.is_enabled),
    test_mode: Boolean(initialSettings?.test_mode),
    test_event_code: initialSettings?.test_event_code || '',
    send_hashed_pii: Boolean(initialSettings?.send_hashed_pii),
    campaigns_sync_interval_min: initialSettings?.campaigns_sync_interval_min ?? 30,
    insights_sync_interval_min: initialSettings?.insights_sync_interval_min ?? 30,
    backfill_interval_min: initialSettings?.backfill_interval_min ?? 30,
    max_daily_budget_usd: Number(initialSettings?.max_daily_budget_usd ?? 50),
    max_lifetime_budget_usd: Number(initialSettings?.max_lifetime_budget_usd ?? 1500),
    target_cpl_usd: Number(initialSettings?.target_cpl_usd ?? 5),
    allow_meta_writes: initialSettings?.allow_meta_writes !== false,
  });

  const [stages, setStages] = useState<MetaFunnelStage[]>(initialStages);
  const [advisors, setAdvisors] = useState<AdvisorPoolItem[]>(initialAdvisors);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateCapiSettingsAction({
        ...settings,
        dataset_id: settings.dataset_id || null,
        test_event_code: settings.test_event_code || null,
      });
      setFeedback({
        type: res.success ? 'ok' : 'err',
        text: res.success
          ? 'Configuración de Conversions API para CRM guardada correctamente.'
          : res.error || 'Error guardando configuración.',
      });
    });
  };

  const handleSaveStage = (stage: MetaFunnelStage) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateFunnelStageAction(stage.id, {
        meta_event_name: stage.meta_event_name,
        is_enabled: stage.is_enabled,
        send_value: stage.send_value,
        max_days_from_lead: stage.max_days_from_lead,
      });
      setFeedback({
        type: res.success ? 'ok' : 'err',
        text: res.success
          ? `Etapa "${stage.crm_status}" actualizada.`
          : res.error || 'Error actualizando etapa.',
      });
    });
  };

  const handleToggleAdvisor = (adv: AdvisorPoolItem, isActive: boolean, order: number) => {
    setFeedback(null);
    setAdvisors((prev) =>
      prev.map((a) =>
        a.profile_id === adv.profile_id ? { ...a, is_active: isActive, rotation_order: order } : a
      )
    );
    startTransition(async () => {
      const res = await updateAdvisorRotationAction(adv.profile_id, isActive, order);
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Error actualizando turno del asesor.' });
      }
    });
  };

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">
          Configuración de RSD Advertising
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Administra el Dataset CRM, el mapeo de etapas del embudo hacia Meta, las reglas LOPDP y la rotación de asesores comerciales.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 1. Configuración CAPI CRM */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-400" /> Conversions API para CRM & Privacidad (LOPDP)
            </CardTitle>
            <CardDescription>
              Usa un Dataset dedicado de CRM en Meta Events Manager, separado del Pixel web.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Meta CRM Dataset ID
                </label>
                <input
                  type="text"
                  value={settings.dataset_id}
                  onChange={(e) => setSettings({ ...settings, dataset_id: e.target.value })}
                  placeholder="Ej. 123456789012345"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  lead_event_source (Nombre CRM)
                </label>
                <input
                  type="text"
                  value={settings.lead_event_source}
                  onChange={(e) => setSettings({ ...settings, lead_event_source: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Test Event Code (solo pruebas)
                </label>
                <input
                  type="text"
                  value={settings.test_event_code}
                  onChange={(e) => setSettings({ ...settings, test_event_code: e.target.value })}
                  placeholder="Ej. TEST12345"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <p className="font-bold text-white">Activar envío CAPI CRM</p>
                  <p className="text-[10px] text-slate-400">Despachar cola hacia Meta API</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.is_enabled}
                  onChange={(e) => setSettings({ ...settings, is_enabled: e.target.checked })}
                  className="w-4 h-4 rounded text-indigo-600"
                />
              </label>

              <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <p className="font-bold text-white">Modo Test Events</p>
                  <p className="text-[10px] text-slate-400">Adjunta test_event_code al envío</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.test_mode}
                  onChange={(e) => setSettings({ ...settings, test_mode: e.target.checked })}
                  className="w-4 h-4 rounded text-indigo-600"
                />
              </label>

              <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <p className="font-bold text-white flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" /> Enviar PII hasheada (SHA-256)
                  </p>
                  <p className="text-[10px] text-slate-400">Solo con base legal LOPDP vigente</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.send_hashed_pii}
                  onChange={(e) => setSettings({ ...settings, send_hashed_pii: e.target.checked })}
                  className="w-4 h-4 rounded text-indigo-600"
                />
              </label>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div>
                <p className="text-xs font-bold text-white">
                  Guardrails Financieros & Motor de Optimización (Gestión Activa Meta Ads)
                </p>
                <p className="text-[11px] text-slate-400">
                  Topes máximos de presupuesto para prevenir errores al crear/editar campañas y meta de CPL para generar sugerencias automáticas.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Tope Presupuesto Diario (USD/día)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    step="0.5"
                    value={settings.max_daily_budget_usd}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        max_daily_budget_usd: Number(e.target.value) || 50,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Tope Presupuesto Total (USD)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={100000}
                    step="5"
                    value={settings.max_lifetime_budget_usd}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        max_lifetime_budget_usd: Number(e.target.value) || 1500,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    CPL Objetivo para Sugerencias (USD)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={500}
                    step="0.5"
                    value={settings.target_cpl_usd}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        target_cpl_usd: Number(e.target.value) || 5,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer self-end">
                  <div>
                    <p className="font-bold text-white">Permitir escritura Meta</p>
                    <p className="text-[10px] text-slate-400">Crear/editar campañas y anuncios</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.allow_meta_writes}
                    onChange={(e) =>
                      setSettings({ ...settings, allow_meta_writes: e.target.checked })
                    }
                    className="w-4 h-4 rounded text-indigo-600"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" isLoading={isPending} leftIcon={<Save className="w-3.5 h-3.5" />}>
                Guardar Configuración
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 2. Mapeo de Embudo Comercial */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Mapeo de Embudo Comercial → Eventos Meta CRM</CardTitle>
            <CardDescription>
              Define qué estados de `leads` generan señales CAPI, su nombre constante en Meta y si adjuntan valor real USD.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Estado CRM</th>
                  <th className="px-3 py-3 text-left">Grupo Idempotencia</th>
                  <th className="px-3 py-3 text-left">Evento Meta (`event_name`)</th>
                  <th className="px-3 py-3 text-center">Ventana (días)</th>
                  <th className="px-3 py-3 text-center">Valor USD</th>
                  <th className="px-3 py-3 text-center">Activo</th>
                  <th className="px-4 py-3 text-right">Guardar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {stages.map((st, idx) => (
                  <tr key={st.id}>
                    <td className="px-4 py-2.5 font-bold text-white">{st.crm_status}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                      {st.stage_group_key}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={st.meta_event_name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStages((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, meta_event_name: val } : row))
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-indigo-300 font-mono text-xs w-44"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={st.max_days_from_lead}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 28;
                          setStages((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, max_days_from_lead: val } : row
                            )
                          );
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs w-16 text-center"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={st.send_value}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setStages((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, send_value: checked } : row))
                          );
                        }}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={st.is_enabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setStages((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, is_enabled: checked } : row))
                          );
                        }}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="secondary"
                        size="xs"
                        isLoading={isPending}
                        onClick={() => handleSaveStage(st)}
                      >
                        Guardar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 3. Turnos de Asignación de Leads Meta (sobre public.profiles) */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" /> Rotación de Asesores para Leads Meta
            </CardTitle>
            <CardDescription>
              Reutiliza el directorio existente `public.profiles` con reparto atómico round-robin.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {advisors.length === 0 ? (
            <p className="text-slate-500">No hay usuarios comerciales/admin registrados en `profiles`.</p>
          ) : (
            advisors.map((adv) => (
              <div
                key={adv.profile_id}
                className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-white flex items-center gap-2">
                    {adv.full_name}
                    <Badge variant={adv.role === 'admin' ? 'purple' : 'indigo'} size="sm">
                      {adv.role}
                    </Badge>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {adv.email} · Leads asignados por turno: <strong className="text-white">{adv.assigned_count}</strong>
                  </p>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <span className="text-[11px] text-slate-400">
                    {adv.is_active ? 'En turno' : 'Pausado'}
                  </span>
                  <input
                    type="checkbox"
                    checked={adv.is_active}
                    disabled={isPending}
                    onChange={(e) => handleToggleAdvisor(adv, e.target.checked, adv.rotation_order)}
                    className="w-4 h-4 rounded text-emerald-500"
                  />
                </label>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
