'use client';

import { useState, useTransition } from 'react';
import { MetaCapiSettings, MetaConversionEvent, MetaEventLog } from '@/types/database.types';
import {
  requeueConversionEventAction,
  runConversionQueueNowAction,
} from '@/app/actions/meta-advertising';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MetricCard } from '@/components/dashboard/metric-card';
import {
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

export function ConversionsPanelView({
  summary,
  events,
  logsByEvent,
  settings,
}: {
  summary: {
    pending: number;
    retrying: number;
    accepted: number;
    rejected: number;
    internalRecorded: number;
    skipped: number;
  };
  events: MetaConversionEvent[];
  logsByEvent: Record<string, MetaEventLog[]>;
  settings: MetaCapiSettings | null;
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = events.filter((e) =>
    statusFilter === 'all' ? true : e.status === statusFilter
  );

  const handleRunQueue = () => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await runConversionQueueNowAction();
        setFeedback({
          type: res.errorMessage ? 'err' : 'ok',
          text:
            res.errorMessage ||
            `Cola procesada: ${res.claimed} reclamados, ${res.accepted} aceptados por Meta, ${res.retried} en reintento, ${res.rejected} rechazados.`,
        });
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Error ejecutando worker CAPI.',
        });
      }
    });
  };

  const handleRequeue = (id: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await requeueConversionEventAction(id);
      setFeedback({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? 'Evento reencolado para envío en el próximo lote.'
          : res.error || 'No se pudo reencolar.',
      });
    });
  };

  const statusBadge = (status: MetaConversionEvent['status']) => {
    const map: Record<string, { variant: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate' | 'cyan'; label: string }> = {
      pending: { variant: 'indigo', label: 'Pendiente' },
      processing: { variant: 'cyan', label: 'Procesando' },
      retry_pending: { variant: 'amber', label: 'Reintento' },
      sent: { variant: 'cyan', label: 'Enviado' },
      accepted: { variant: 'emerald', label: 'Aceptado Meta' },
      rejected_permanent: { variant: 'rose', label: 'Rechazado' },
      internal_recorded: { variant: 'slate', label: 'Solo interno' },
      skipped_ineligible: { variant: 'slate', label: 'No elegible' },
    };
    const cfg = map[status] || { variant: 'slate', label: status };
    return <Badge variant={cfg.variant} size="sm" dot>{cfg.label}</Badge>;
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-white tracking-tight">
              Panel de Conversiones (CAPI para CRM)
            </h1>
            <Badge variant={settings?.is_enabled ? 'emerald' : 'amber'} size="sm" dot>
              {settings?.is_enabled ? 'CAPI CRM Activa' : 'CAPI CRM Pausada'}
            </Badge>
            {settings?.test_mode && (
              <Badge variant="purple" size="sm">Modo Test Events</Badge>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Cola transaccional asíncrona con `action_source: system_generated`, `event_source: crm` e idempotencia estricta por etapa.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          isLoading={isPending}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          onClick={handleRunQueue}
        >
          Procesar Cola Ahora
        </Button>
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

      {/* Contadores KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard title="Pendientes" value={summary.pending} icon={Clock} color="indigo" />
        <MetricCard
          title="En Reintento"
          value={summary.retrying}
          icon={AlertTriangle}
          color={summary.retrying > 0 ? 'amber' : 'indigo'}
        />
        <MetricCard title="Aceptados por Meta" value={summary.accepted} icon={CheckCircle2} color="emerald" />
        <MetricCard
          title="Rechazados"
          value={summary.rejected}
          icon={XCircle}
          color={summary.rejected > 0 ? 'rose' : 'indigo'}
          urgency={summary.rejected > 0}
        />
        <MetricCard
          title="Internos / Omitidos"
          value={summary.internalRecorded + summary.skipped}
          subtitle={`${summary.internalRecorded} internos | ${summary.skipped} no elegibles`}
          icon={Send}
          color="purple"
        />
      </div>

      {/* Filtro estado */}
      <div className="flex items-center gap-2 flex-wrap text-xs">
        {[
          { id: 'all', label: 'Todos' },
          { id: 'pending', label: 'Pendientes' },
          { id: 'retry_pending', label: 'En reintento' },
          { id: 'accepted', label: 'Aceptados' },
          { id: 'rejected_permanent', label: 'Rechazados' },
          { id: 'internal_recorded', label: 'Solo internos' },
          { id: 'skipped_ineligible', label: 'No elegibles' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id)}
            className={`px-3 py-1.5 rounded-xl font-semibold border transition-colors ${
              statusFilter === f.id
                ? 'bg-indigo-500/20 text-white border-indigo-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Tabla de eventos */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                <th className="px-4 py-3 text-left">Lead / Meta ID</th>
                <th className="px-3 py-3 text-left">Evento Comercial</th>
                <th className="px-3 py-3 text-left">Estado</th>
                <th className="px-3 py-3 text-right">Intentos</th>
                <th className="px-3 py-3 text-left">Último intento</th>
                <th className="px-3 py-3 text-left">Diagnóstico / Respuesta Meta</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500">
                    No existen eventos de conversión registrados con este filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => {
                  const isOpen = expandedId === ev.id;
                  const evLogs = logsByEvent[ev.id] || [];
                  const canRequeue =
                    ev.status !== 'accepted' &&
                    ev.status !== 'sent' &&
                    ev.status !== 'processing';

                  return (
                    <>
                      <tr key={ev.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <p className="font-bold text-white">
                            {ev.leads?.contact_name || 'Lead'} — {ev.leads?.company_name || ''}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            leadgen_id: {ev.meta_leadgen_id || 'sin ID'} | event_id: {ev.event_id}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-indigo-300">{ev.meta_event_name}</p>
                          <p className="text-[10px] text-slate-400">
                            Etapa CRM: {ev.crm_status}
                            {ev.event_value ? ` · $${Number(ev.event_value).toFixed(2)} ${ev.event_currency}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-3">{statusBadge(ev.status)}</td>
                        <td className="px-3 py-3 text-right font-mono text-slate-300">
                          {ev.attempts}/{ev.max_attempts}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {ev.last_attempt_at
                            ? format(parseISO(ev.last_attempt_at), 'dd MMM HH:mm:ss', { locale: es })
                            : '—'}
                        </td>
                        <td className="px-3 py-3 max-w-[260px]">
                          <p className="text-[11px] text-slate-300 truncate" title={ev.last_error_message || ev.ineligible_reason || ''}>
                            {ev.last_error_message ||
                              ev.ineligible_reason ||
                              (ev.status === 'accepted' ? 'Confirmado por Meta API (HTTP 200)' : 'En espera de despacho')}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canRequeue && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleRequeue(ev.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-semibold"
                                title="Reencolar para envío"
                              >
                                <RotateCcw className="w-3 h-3" /> Reintentar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : ev.id)}
                              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
                              title="Ver logs y respuesta Meta"
                            >
                              {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr key={`${ev.id}-details`} className="bg-slate-950/70">
                          <td colSpan={7} className="p-4 space-y-3">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px]">
                              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                                <p className="font-bold text-slate-300 mb-1.5">Última Respuesta de Meta</p>
                                <pre className="text-[10px] text-slate-400 overflow-x-auto">
                                  {JSON.stringify(ev.last_meta_response || { info: 'Sin respuesta aún' }, null, 2)}
                                </pre>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                                <p className="font-bold text-slate-300 mb-1.5">
                                  Historial de Intentos ({evLogs.length})
                                </p>
                                {evLogs.length === 0 ? (
                                  <p className="text-slate-500">Sin intentos registrados todavía.</p>
                                ) : (
                                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                    {evLogs.map((l) => (
                                      <div key={l.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800/80 font-mono text-[10px]">
                                        <span className="text-indigo-400">#{l.attempt_number}</span> · HTTP {l.http_status ?? 'N/A'} · {l.duration_ms ?? 0}ms · fbtrace: {l.fbtrace_id || '—'}
                                        {l.error_message && <p className="text-rose-400 mt-0.5">{l.error_message}</p>}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
