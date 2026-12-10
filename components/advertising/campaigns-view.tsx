'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { CampaignPerformanceRow } from '@/app/actions/meta-advertising';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Megaphone, Search, ArrowRight, Lock } from 'lucide-react';

function fmtUsd(v: number | null) {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `$${v.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CampaignsTableView({ campaigns }: { campaigns: CampaignPerformanceRow[] }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = useMemo(() => {
    return campaigns.filter((c) => {
      if (search.trim() && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (statusFilter !== 'all' && (c.effectiveStatus || c.status) !== statusFilter) return false;
      return true;
    });
  }, [campaigns, search, statusFilter]);

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-white tracking-tight">Campañas Publicitarias</h1>
            <Badge variant="slate" size="sm">
              <Lock className="w-3 h-3 mr-1" /> Solo Lectura
            </Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Rendimiento consolidado de Meta Ads cruzado con clientes e ingresos reales del CRM.
          </p>
        </div>

        <div className="flex items-center gap-2">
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
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Sin campañas sincronizadas"
          description="Conecta Meta Ads, selecciona tus cuentas publicitarias y ejecuta la sincronización de campañas desde Integraciones."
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
                  <th className="px-3 py-3.5 text-right">Impresiones</th>
                  <th className="px-3 py-3.5 text-right">Leads CRM</th>
                  <th className="px-3 py-3.5 text-right">CPL</th>
                  <th className="px-3 py-3.5 text-right">Clientes</th>
                  <th className="px-3 py-3.5 text-right">CAC</th>
                  <th className="px-3 py-3.5 text-right">Ingresos Cobrados</th>
                  <th className="px-4 py-3.5 text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((c) => {
                  const st = c.effectiveStatus || c.status || 'UNKNOWN';
                  const budgetLabel = c.dailyBudget
                    ? `${fmtUsd(c.dailyBudget)}/día`
                    : c.lifetimeBudget
                    ? `${fmtUsd(c.lifetimeBudget)} total`
                    : '—';

                  return (
                    <tr key={c.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{c.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono">ID: {c.metaCampaignId}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={st === 'ACTIVE' ? 'emerald' : st === 'PAUSED' ? 'amber' : 'slate'}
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
                      <td className="px-3 py-3 text-right text-slate-300">
                        {c.kpis.metaImpressions.toLocaleString('es-EC')}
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
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {fmtUsd(c.kpis.crmCac)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-emerald-300">
                        {fmtUsd(c.kpis.crmCollectedRevenue)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/advertising/campanas/${c.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-semibold transition-colors"
                        >
                          Abrir <ArrowRight className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
