'use client';

import { useState, useTransition } from 'react';
import { MetaCapiSettings, MetaFunnelStage } from '@/types/database.types';
import {
  updateAdvisorRotationAction,
  updateCapiSettingsAction,
  updateFunnelStageAction,
} from '@/app/actions/meta-advertising';
import {
  HelpGuideDialogButton,
  HelpInfoButton,
  type HelpOptionSpec,
} from '@/components/advertising/help-info-dialog';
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

const CONFIG_HELP: Record<string, HelpOptionSpec> = {
  capi_section: {
    id: 'capi_section',
    category: 'Conversions API CRM',
    title: 'Conversions API para CRM & Privacidad (LOPDP)',
    whatIs:
      'Permite que el CRM le avise a Meta cuando un prospecto avanza de verdad (Calificado, Diagnóstico, Demo o Venta), entrenando al algoritmo para buscar compradores reales y no solo clics baratos.',
    howToUse:
      'A diferencia del Pixel web, CAPI para CRM funciona desde el servidor (sin depender del navegador del cliente) usando action_source="system_generated".',
    recommended: 'Mantener activo con el Dataset dedicado de CRM (2940734952978002).',
  },
  dataset_id: {
    id: 'dataset_id',
    category: 'Conversions API CRM',
    title: 'Meta CRM Dataset ID',
    whatIs:
      'Identificador numérico del "Conjunto de datos (CRM)" creado en Meta Events Manager donde se reciben tus eventos comerciales.',
    howToUse:
      'Lo encuentras en Meta Events Manager → Conjuntos de datos → "RSD Solutions CRM".',
    recommended: 'Dataset oficial de RSD: 2940734952978002.',
    caution: 'No confundir con el ID de la App ni con un Pixel web común.',
  },
  lead_event_source: {
    id: 'lead_event_source',
    category: 'Conversions API CRM',
    title: 'lead_event_source (Nombre CRM)',
    whatIs:
      'Nombre identificativo que Meta exige en cada evento CAPI para saber qué software CRM está reportando la conversión.',
    howToUse: 'Aparece en los diagnósticos de Events Manager como la fuente oficial de tus leads.',
    recommended: 'RSD Solutions CRM (mantener un nombre constante sin cambiarlo con frecuencia).',
  },
  test_event_code: {
    id: 'test_event_code',
    category: 'Conversions API CRM',
    title: 'Test Event Code (solo pruebas)',
    whatIs:
      'Código temporal (ej. TEST12345) que genera Meta Events Manager en la pestaña "Probar eventos" para verificar tu integración en vivo.',
    howToUse:
      'Pégalo aquí solo mientras "Modo Test Events" esté marcado. Al pasar a producción, desactiva "Modo Test Events" y limpia este campo.',
    caution:
      'Si dejas "Modo Test Events" encendido en producción, Meta trata las conversiones como prueba y NO optimiza tus campañas con ellas.',
  },
  is_enabled: {
    id: 'is_enabled',
    category: 'Conversions API CRM',
    title: 'Activar envío CAPI CRM',
    whatIs:
      'Interruptor principal del worker que procesa la cola de eventos comerciales cada 10 minutos y los despacha a Meta.',
    howToUse:
      'Si está apagado, los eventos siguen registrándose internamente en el CRM pero no salen hacia Meta.',
    recommended: 'Activado (encendido).',
  },
  test_mode: {
    id: 'test_mode',
    category: 'Conversions API CRM',
    title: 'Modo Test Events',
    whatIs:
      'Cuando está activo, adjunta el test_event_code a cada envío para ver los eventos en la pestaña "Probar eventos" de Meta sin afectar estadísticas reales.',
    howToUse:
      'Déjalo encendido hasta probar tu primer lead de Formulario Instantáneo. Una vez confirmado en Meta sin errores, desactívalo para entrar en producción.',
    recommended: 'Encendido durante la prueba inicial de Campaña 2; apagado en operación normal.',
  },
  send_hashed_pii: {
    id: 'send_hashed_pii',
    category: 'Privacidad LOPDP',
    title: 'Enviar PII hasheada (SHA-256)',
    whatIs:
      'Adjunta el correo y teléfono del lead transformados en un código hash irreversible SHA-256 junto al lead_id para mejorar la tasa de coincidencia (Event Match Quality) en Meta.',
    howToUse:
      'Solo debe activarse cuando el cliente aceptó la Política de Privacidad (https://crm-rsd.vercel.app/privacidad) conforme a la LOPDP de Ecuador.',
    recommended: 'Activar únicamente con formularios que incluyan tu enlace público /privacidad.',
  },
  guardrails_section: {
    id: 'guardrails_section',
    category: 'Control de Gasto',
    title: 'Guardrails Financieros & Motor de Optimización',
    whatIs:
      'Son los límites duros de seguridad del servidor que impiden errores humanos o presupuestos accidentales al crear o modificar campañas desde el CRM.',
    howToUse:
      'Ninguna campaña ni conjunto de anuncios puede crearse o editarse por encima de estos topes, y toda entidad nueva nace siempre en estado PAUSED.',
  },
  max_daily_budget: {
    id: 'max_daily_budget',
    category: 'Control de Gasto',
    title: 'Tope Presupuesto Diario (USD/día)',
    whatIs:
      'Monto máximo en dólares por día permitido al crear o editar una campaña/conjunto desde el CRM.',
    howToUse:
      'Si alguien intenta poner un valor mayor (por ejemplo $100 por error de tipeo), el servidor rechaza la operación automáticamente.',
    recommended:
      'Para tu presupuesto actual de $150–$250/mes ($5–$8/día), puedes mantener $50 USD/día o bajarlo a $15–$20 USD/día para mayor seguridad.',
  },
  max_lifetime_budget: {
    id: 'max_lifetime_budget',
    category: 'Control de Gasto',
    title: 'Tope Presupuesto Total (USD)',
    whatIs:
      'Límite máximo permitido cuando creas una campaña o conjunto con presupuesto total (lifetime_budget) en vez de diario.',
    howToUse: 'Protege contra gastos totales desproporcionados en campañas por fecha fija.',
    recommended: '$300 a $1,500 USD según el horizonte de tus pruebas.',
  },
  target_cpl: {
    id: 'target_cpl',
    category: 'Motor de Sugerencias',
    title: 'CPL Objetivo para Sugerencias (USD)',
    whatIs:
      'Costo por Lead de referencia que usa el motor de análisis automático en /advertising/estrategias para detectar anuncios caros o ganadores.',
    howToUse:
      'Si una campaña supera este CPL objetivo en exceso, el motor propone bajar presupuesto o pausarla; si rinde mejor y convierte en CRM, sugiere escalarla.',
    recommended:
      'Para RSD (ticket $175 y costo histórico ~$1.52/conv WA), un CPL objetivo de $2.50 a $5.00 USD es un excelente umbral de control.',
  },
  allow_meta_writes: {
    id: 'allow_meta_writes',
    category: 'Control de Gasto',
    title: 'Permitir escritura Meta (Kill Switch)',
    whatIs:
      'Interruptor maestro que habilita o bloquea por completo cualquier operación de escritura hacia Meta Marketing API (crear, pausar, activar o cambiar presupuestos).',
    howToUse:
      'Si lo desactivas, todo el módulo RSD Advertising queda en modo 100% solo lectura de inmediato.',
    caution: 'Déjalo encendido solo cuando necesites gestionar campañas desde el CRM.',
  },
  funnel_mapping: {
    id: 'funnel_mapping',
    category: 'Embudo CAPI',
    title: 'Mapeo de Embudo Comercial → Eventos Meta CRM',
    whatIs:
      'Conecta cada columna de tu Pipeline Kanban (Contactado, Diagnóstico, Demo, Propuesta, Cerrado-Ganado) con el evento oficial que se enviará a Meta.',
    howToUse:
      'Cuando un asesor mueve un lead proveniente de Meta Ads a una etapa activa aquí, el CRM encola automáticamente la conversión sin frenar al asesor.',
    recommended:
      'Mantener activos los hitos de calidad real (Diagnóstico, Demo, Propuesta y Venta) y desactivadas etapas irrelevantes o de descarte.',
  },
  stage_idempotency: {
    id: 'stage_idempotency',
    category: 'Embudo CAPI',
    title: 'Grupo Idempotencia',
    whatIs:
      'Llave interna única por etapa y lead que impide enviar conversiones duplicadas a Meta si un asesor mueve la tarjeta hacia atrás y adelante por error.',
    howToUse: 'No necesita editarse manualmente; protege la calidad de tus datos automáticamente.',
  },
  stage_window: {
    id: 'stage_window',
    category: 'Embudo CAPI',
    title: 'Ventana de Atribución (días)',
    whatIs:
      'Número máximo de días desde que entró el lead en que el evento sigue siendo elegible para reportarse a Meta.',
    howToUse:
      'Meta optimiza Conversion Leads principalmente con eventos ocurridos dentro de los primeros 7 a 28 días desde la captación.',
    recommended: '28 días para Diagnóstico/Demo y hasta 60–90 días para cierres de proyectos.',
  },
  stage_value: {
    id: 'stage_value',
    category: 'Embudo CAPI',
    title: 'Enviar Valor USD',
    whatIs:
      'Indica si ese evento debe adjuntar el monto real de venta o propuesta en dólares USD al reportarlo a Meta.',
    howToUse:
      'Útil para que Meta entienda cuánto vale un cliente cerrado ($175+) y optimice hacia clientes de mayor ticket.',
    recommended: 'Marcar solo en etapas finales con monto confirmado (Propuesta aceptada / Cerrado-Ganado).',
  },
  advisor_rotation: {
    id: 'advisor_rotation',
    category: 'Asignación Comercial',
    title: 'Rotación de Asesores para Leads Meta',
    whatIs:
      'Reparto automático equitativo (round-robin atómico) que asigna cada nuevo lead captado por Meta Ads al siguiente asesor disponible en turno.',
    howToUse:
      'Marca "En turno" a los usuarios que deben recibir leads automáticamente y "Pausado" si alguien está de vacaciones o no atiende nuevos leads.',
    recommended:
      'Mantener al menos 1 asesor "En turno" en todo momento para asegurar respuesta en menos de 15 minutos.',
  },
};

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

  const guideItems: HelpOptionSpec[] = [
    CONFIG_HELP.capi_section,
    CONFIG_HELP.dataset_id,
    CONFIG_HELP.test_mode,
    CONFIG_HELP.send_hashed_pii,
    CONFIG_HELP.max_daily_budget,
    CONFIG_HELP.target_cpl,
    CONFIG_HELP.allow_meta_writes,
    CONFIG_HELP.funnel_mapping,
    CONFIG_HELP.advisor_rotation,
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Configuración de RSD Advertising
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Administra el Dataset CRM, los topes de presupuesto, el mapeo de etapas hacia Meta y la
            rotación de asesores. Toca cualquier <strong className="text-indigo-300">(?)</strong>{' '}
            para ver qué hace cada ajuste.
          </p>
        </div>
        <HelpGuideDialogButton
          guideTitle="Guía Completa — Configuración de RSD Advertising"
          guideSubtitle="Explicación paso a paso de CAPI CRM, privacidad LOPDP, topes financieros, mapeo de embudo y turnos de asesores."
          items={guideItems}
        />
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
              <Settings className="w-4 h-4 text-indigo-400" />
              <span>Conversions API para CRM & Privacidad (LOPDP)</span>
              <HelpInfoButton spec={CONFIG_HELP.capi_section} />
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
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                  <span>Meta CRM Dataset ID</span>
                  <HelpInfoButton spec={CONFIG_HELP.dataset_id} compact />
                </label>
                <input
                  type="text"
                  value={settings.dataset_id}
                  onChange={(e) => setSettings({ ...settings, dataset_id: e.target.value })}
                  placeholder="Ej. 2940734952978002"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                  <span>lead_event_source (Nombre CRM)</span>
                  <HelpInfoButton spec={CONFIG_HELP.lead_event_source} compact />
                </label>
                <input
                  type="text"
                  value={settings.lead_event_source}
                  onChange={(e) => setSettings({ ...settings, lead_event_source: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                  <span>Test Event Code (solo pruebas)</span>
                  <HelpInfoButton spec={CONFIG_HELP.test_event_code} compact />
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
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <span>Activar envío CAPI CRM</span>
                    <HelpInfoButton spec={CONFIG_HELP.is_enabled} compact />
                  </p>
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
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <span>Modo Test Events</span>
                    <HelpInfoButton spec={CONFIG_HELP.test_mode} compact />
                  </p>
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
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Enviar PII hasheada</span>
                    <HelpInfoButton spec={CONFIG_HELP.send_hashed_pii} compact />
                  </p>
                  <p className="text-[10px] text-slate-400">SHA-256 con base legal LOPDP</p>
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
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>
                    Guardrails Financieros & Motor de Optimización (Gestión Activa Meta Ads)
                  </span>
                  <HelpInfoButton spec={CONFIG_HELP.guardrails_section} compact />
                </p>
                <p className="text-[11px] text-slate-400">
                  Topes máximos de presupuesto para prevenir errores al crear/editar campañas y meta
                  de CPL para generar sugerencias automáticas.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                    <span>Tope Diario (USD/día)</span>
                    <HelpInfoButton spec={CONFIG_HELP.max_daily_budget} compact />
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
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                    <span>Tope Total (USD)</span>
                    <HelpInfoButton spec={CONFIG_HELP.max_lifetime_budget} compact />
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
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
                    <span>CPL Objetivo (USD)</span>
                    <HelpInfoButton spec={CONFIG_HELP.target_cpl} compact />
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
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <span>Permitir escritura Meta</span>
                      <HelpInfoButton spec={CONFIG_HELP.allow_meta_writes} compact />
                    </p>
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
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isPending}
                leftIcon={<Save className="w-3.5 h-3.5" />}
              >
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
            <CardTitle className="flex items-center gap-2">
              <span>Mapeo de Embudo Comercial → Eventos Meta CRM</span>
              <HelpInfoButton spec={CONFIG_HELP.funnel_mapping} />
            </CardTitle>
            <CardDescription>
              Define qué estados de <code className="text-slate-300">leads</code> generan señales
              CAPI, su nombre constante en Meta y si adjuntan valor real USD.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Estado CRM</th>
                  <th className="px-3 py-3 text-left">
                    <span className="inline-flex items-center gap-1">
                      Grupo Idempotencia
                      <HelpInfoButton spec={CONFIG_HELP.stage_idempotency} compact />
                    </span>
                  </th>
                  <th className="px-3 py-3 text-left">Evento Meta (event_name)</th>
                  <th className="px-3 py-3 text-center">
                    <span className="inline-flex items-center gap-1">
                      Ventana (días)
                      <HelpInfoButton spec={CONFIG_HELP.stage_window} compact />
                    </span>
                  </th>
                  <th className="px-3 py-3 text-center">
                    <span className="inline-flex items-center gap-1">
                      Valor USD
                      <HelpInfoButton spec={CONFIG_HELP.stage_value} compact />
                    </span>
                  </th>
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
                            prev.map((row, i) =>
                              i === idx ? { ...row, meta_event_name: val } : row
                            )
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
              <Users className="w-4 h-4 text-emerald-400" />
              <span>Rotación de Asesores para Leads Meta</span>
              <HelpInfoButton spec={CONFIG_HELP.advisor_rotation} />
            </CardTitle>
            <CardDescription>
              Reutiliza el directorio existente <code className="text-slate-300">public.profiles</code>{' '}
              con reparto atómico round-robin.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {advisors.length === 0 ? (
            <p className="text-slate-500">
              No hay usuarios comerciales/admin registrados en `profiles`.
            </p>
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
                    {adv.email} · Leads asignados por turno:{' '}
                    <strong className="text-white">{adv.assigned_count}</strong>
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
