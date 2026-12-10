'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AdvertisingDashboardPayload,
  AdvertisingFilters,
  getAdvertisingDashboardDataAction,
} from '@/app/actions/meta-advertising';
import { MetricCard } from '@/components/dashboard/metric-card';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  SpendAndLeadsChart,
  HistoricalCplChart,
  CommercialFunnelChart,
  CampaignComparisonChart,
} from './advertising-charts';
import {
  DollarSign,
  Eye,
  Users,
  MousePointerClick,
  UserPlus,
  TrendingUp,
  Target,
  Monitor,
  Award,
  AlertTriangle,
  Filter,
  RefreshCw,
  ArrowRight,
  Plug,
  BarChart3,
} from 'lucide-react';

function fmtUsd(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `$${v.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtNum(v: number): string {
  return v.toLocaleString('es-EC');
}

function fmtRatio(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `${v.toFixed(2)}x`;
}

export function AdvertisingDashboardView({
  initialData,
  initialFilters,
}: {
  initialData: AdvertisingDashboardPayload;
  initialFilters: AdvertisingFilters;
}) {
  const [data, setData] = useState<AdvertisingDashboardPayload>(initialData);
  const [filters, setFilters] = useState<AdvertisingFilters>(initialFilters);
  const [isPending, startTransition] = useTransition();

  const applyFilters = (nextFilters: AdvertisingFilters) => {
    setFilters(nextFilters);
    startTransition(async () => {
      try {
        const refreshed = await getAdvertisingDashboardDataAction(nextFilters);
        setData(refreshed);
      } catch (err) {
        console.error('Error actualizando dashboard publicitario:', err);
      }
    });
  };

  const { kpis, health } = data;

  return (
    <div className="space-y-6 pb-12">
      {/* Banner superior */}
      <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/35 to-slate-900 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="indigo" size="sm">RSD Advertising</Badge>
            <Badge
              variant={health.connection?.status === 'active' ? 'emerald' : 'amber'}
              size="sm"
              dot
            >
              {health.connection?.status === 'active'
                ? 'Meta Ads Conectado'
                : 'Meta Ads Sin Conexión Activa'}
            </Badge>
            <Badge variant="slate" size="sm">
              Graph API {health.env.graphApiVersion}
            </Badge>
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Centro de Control Publicitario y Comercial
          </h1>
          <p className="text-xs text-slate-400 max-w-2xl">
            Recorrido completo: Anuncio → Lead → Contacto → Diagnóstico → Demo → Propuesta → Venta, separando datos oficiales de Meta de KPIs calculados por el CRM.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            isLoading={isPending}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => applyFilters(filters)}
          >
            Actualizar
          </Button>
          <Link
            href="/advertising/integraciones"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20"
          >
            <Plug className="w-3.5 h-3.5" />
            Integraciones & Salud
          </Link>
        </div>
      </div>

      {/* Alertas activas de salud */}
      {health.alerts.length > 0 && (
        <div className="space-y-2">
          {health.alerts.slice(0, 3).map((alert) => (
            <div
              key={alert.id}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                alert.severity === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{alert.title}: </span>
                  <span className="text-slate-300">{alert.message}</span>
                </div>
              </div>
              <Link
                href={alert.actionHref}
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap"
              >
                Revisar <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Barra de filtros globales */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Desde</label>
              <input
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => applyFilters({ ...filters, dateFrom: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Hasta</label>
              <input
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => applyFilters({ ...filters, dateTo: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Cuenta</label>
              <select
                value={filters.adAccountId || ''}
                onChange={(e) =>
                  applyFilters({ ...filters, adAccountId: e.target.value || undefined })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="">Todas</option>
                {data.filterOptions.adAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Campaña</label>
              <select
                value={filters.campaignMetaId || ''}
                onChange={(e) =>
                  applyFilters({
                    ...filters,
                    campaignMetaId: e.target.value || undefined,
                    adsetMetaId: undefined,
                    adMetaId: undefined,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="">Todas</option>
                {data.filterOptions.campaigns.map((c) => (
                  <option key={c.metaId} value={c.metaId}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Estado CRM</label>
              <select
                value={filters.status || ''}
                onChange={(e) => applyFilters({ ...filters, status: e.target.value || undefined })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="">Todos</option>
                {['Nuevo', 'Contactado', 'Diagnóstico', 'Demo', 'Propuesta', 'Negociación', 'Convertido', 'Cerrado-Perdido'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Asesor</label>
              <select
                value={filters.advisor || ''}
                onChange={(e) => applyFilters({ ...filters, advisor: e.target.value || undefined })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="">Todos</option>
                {data.filterOptions.advisors.map((adv) => (
                  <option key={adv} value={adv}>{adv}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Origen</label>
              <select
                value={filters.platform || ''}
                onChange={(e) => applyFilters({ ...filters, platform: e.target.value || undefined })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
              >
                <option value="">FB + IG</option>
                <option value="facebook">Facebook Ads</option>
                <option value="instagram">Instagram Ads</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* BLOQUE 1: Métricas Oficiales de Meta Marketing API */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
          <h2 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" /> Indicadores Oficiales de Meta Ads
          </h2>
          <Badge variant="indigo" size="sm">Fuente: Meta Marketing API</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            title="Inversión Meta"
            value={fmtUsd(kpis.metaSpend)}
            subtitle={`CPM: ${fmtUsd(kpis.metaCpm)}`}
            icon={DollarSign}
            color="indigo"
          />
          <MetricCard
            title="Impresiones"
            value={fmtNum(kpis.metaImpressions)}
            subtitle={`Alcance: ${fmtNum(kpis.metaReach)}`}
            icon={Eye}
            color="cyan"
          />
          <MetricCard
            title="Clics"
            value={fmtNum(kpis.metaClicks)}
            subtitle={
              kpis.metaCtrPct !== null
                ? `CTR: ${kpis.metaCtrPct.toFixed(2)}% | CPC: ${fmtUsd(kpis.metaCpc)}`
                : 'Sin clics registrados'
            }
            icon={MousePointerClick}
            color="purple"
          />
          <MetricCard
            title="Leads (Meta)"
            value={fmtNum(kpis.metaLeads)}
            subtitle={`CPL Meta: ${fmtUsd(kpis.metaCplOfficial)}`}
            icon={UserPlus}
            color="amber"
          />
          <MetricCard
            title="Leads Atribuidos (CRM)"
            value={fmtNum(kpis.crmLeads)}
            subtitle={`CPL CRM: ${fmtUsd(kpis.crmCpl)}`}
            icon={Users}
            color="emerald"
            href="/advertising/leads"
          />
        </div>
      </section>

      {/* BLOQUE 2: Indicadores Comerciales Calculados por el CRM */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
          <h2 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" /> Conversión Comercial e Ingresos (Calculado por CRM)
          </h2>
          <Badge variant="emerald" size="sm">Cálculo interno RSD — No es ROAS oficial de Meta</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            title="Contactados / Calificados"
            value={`${kpis.crmContacted} / ${kpis.crmQualified}`}
            subtitle="Leads avanzados en embudo"
            icon={Filter}
            color="cyan"
          />
          <MetricCard
            title="Demos / Propuestas"
            value={`${kpis.crmDemos} / ${kpis.crmProposals}`}
            subtitle="Oportunidades técnicas"
            icon={Monitor}
            color="purple"
          />
          <MetricCard
            title="Clientes Adquiridos"
            value={fmtNum(kpis.crmClients)}
            subtitle={
              kpis.crmConversionRatePct !== null
                ? `Tasa conv.: ${kpis.crmConversionRatePct.toFixed(1)}%`
                : 'Sin conversiones aún'
            }
            icon={Award}
            color="emerald"
          />
          <MetricCard
            title="CAC Calculado"
            value={fmtUsd(kpis.crmCac)}
            subtitle="Inversión / Clientes CRM"
            icon={Target}
            color="amber"
          />
          <MetricCard
            title="ROAS Calculado (CRM)"
            value={fmtRatio(kpis.crmRoasCollected)}
            subtitle={`Cobrado: ${fmtUsd(kpis.crmCollectedRevenue)} | Contratado: ${fmtUsd(kpis.crmContractedRevenue)}`}
            icon={DollarSign}
            color="emerald"
            href="/advertising/atribucion"
          />
        </div>
      </section>

      {/* Gráficos principales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Inversión Meta vs Leads CRM por Día</CardTitle>
              <CardDescription>Evolución diaria de gasto oficial y prospectos ingresados al CRM</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <SpendAndLeadsChart data={data.dailySeries} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>CPL Histórico Diario</CardTitle>
              <CardDescription>Costo por Lead calculado (Inversión / Leads)</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <HistoricalCplChart data={data.dailySeries} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Embudo Comercial de Leads Meta</CardTitle>
              <CardDescription>Progresión real en el pipeline de RSD Solutions</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <CommercialFunnelChart data={data.funnelStages} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Comparación de Campañas (Leads vs Clientes)</CardTitle>
              <CardDescription>Volumen comercial atribuido por campaña publicitaria</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <CampaignComparisonChart campaigns={data.campaigns} />
          </CardContent>
        </Card>
      </div>

      {/* Rendimiento de Anuncios Top */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Rendimiento de Anuncios Destacados</CardTitle>
            <CardDescription>Anuncios con mayor volumen de leads atribuidos o inversión</CardDescription>
          </div>
          <Link href="/advertising/anuncios" className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold">
            Ver todos →
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.topAds.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No hay anuncios con actividad registrada en el rango seleccionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="px-5 py-3 text-left">Anuncio</th>
                    <th className="px-4 py-3 text-left">Campaña</th>
                    <th className="px-4 py-3 text-right">Inversión</th>
                    <th className="px-4 py-3 text-right">Leads Meta</th>
                    <th className="px-4 py-3 text-right">Leads CRM</th>
                    <th className="px-4 py-3 text-right">CPL</th>
                    <th className="px-5 py-3 text-right">Clientes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.topAds.map((ad) => (
                    <tr key={ad.metaAdId} className="hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-semibold text-white">{ad.name}</td>
                      <td className="px-4 py-3 text-slate-400">{ad.campaignName}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200">{fmtUsd(ad.spend)}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{ad.metaLeads}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-300">{ad.crmLeads}</td>
                      <td className="px-4 py-3 text-right font-mono text-amber-300">{fmtUsd(ad.cpl)}</td>
                      <td className="px-5 py-3 text-right font-bold text-emerald-400">{ad.clients}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
