import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAttributionAndAdvisorsAction } from '@/app/actions/meta-advertising';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CommercialFunnelChart } from '@/components/advertising/advertising-charts';
import { GitBranch, Users, Info } from 'lucide-react';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Atribución Comercial | RSD Advertising',
};

function fmtUsd(v: number | null) {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `$${v.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function AdvertisingAttributionPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const { dashboard, advisors } = await getAttributionAndAdvisorsAction();
  const { kpis } = dashboard;

  return (
    <div className="space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-black text-white tracking-tight">
            Atribución y Rendimiento Comercial
          </h1>
          <Badge variant="emerald" size="sm">Cálculo Interno CRM</Badge>
        </div>
        <p className="text-xs text-slate-400 mt-1">
          Trazabilidad de punta a punta desde la inversión publicitaria hasta los pagos confirmados, más desempeño por asesor comercial.
        </p>
      </div>

      {/* Explicación transparente de fórmulas y ventana */}
      <div className="p-4 rounded-2xl bg-indigo-950/25 border border-indigo-500/25 text-xs text-slate-300 flex items-start gap-3">
        <Info className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-white">Metodología de Atribución y Separación de Métricas</p>
          <p className="text-slate-400">
            Los indicadores <strong>CPL</strong>, <strong>CAC</strong>, <strong>Tasa de Conversión</strong> y <strong>ROAS Calculado</strong> son computados por el CRM cruzando la inversión oficial de Meta (<code className="text-indigo-300">meta_insights_daily</code>) con registros reales de <code className="text-indigo-300">leads</code>, <code className="text-indigo-300">clients</code>, <code className="text-indigo-300">proposals</code> (ingresos contratados) y <code className="text-indigo-300">payments</code> confirmados (ingresos cobrados). <strong>No se presentan como Purchase ROAS oficial de Meta.</strong>
          </p>
        </div>
      </div>

      {/* Embudo y KPIs económicos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-indigo-400" /> Embudo Completo Atribuido
              </CardTitle>
              <CardDescription>Últimos 30 días — Cohorte Meta Ads</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <CommercialFunnelChart data={dashboard.funnelStages} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Economía de Adquisición (Unit Economics)</CardTitle>
              <CardDescription>Comparación entre gasto Meta, ingresos contratados y cobrados</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">Inversión Meta (Oficial)</p>
              <p className="text-xl font-black text-white mt-1">{fmtUsd(kpis.metaSpend)}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">CPL Calculado (CRM)</p>
              <p className="text-xl font-black text-amber-300 mt-1">{fmtUsd(kpis.crmCpl)}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">CAC Calculado (CRM)</p>
              <p className="text-xl font-black text-indigo-300 mt-1">{fmtUsd(kpis.crmCac)}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">Tasa Conversión Lead → Cliente</p>
              <p className="text-xl font-black text-emerald-400 mt-1">
                {kpis.crmConversionRatePct !== null ? `${kpis.crmConversionRatePct.toFixed(1)}%` : 'N/A'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">ROAS Calculado (Cobrado)</p>
              <p className="text-xl font-black text-emerald-300 mt-1">
                {kpis.crmRoasCollected !== null ? `${kpis.crmRoasCollected.toFixed(2)}x` : 'N/A'}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">{fmtUsd(kpis.crmCollectedRevenue)} en pagos confirmados</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <p className="text-slate-400">ROAS Calculado (Contratado)</p>
              <p className="text-xl font-black text-cyan-300 mt-1">
                {kpis.crmRoasContracted !== null ? `${kpis.crmRoasContracted.toFixed(2)}x` : 'N/A'}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">{fmtUsd(kpis.crmContractedRevenue)} en propuestas aceptadas</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Rendimiento por Asesor Comercial */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" /> Rendimiento Comercial por Asesor (Leads Meta Ads)
            </CardTitle>
            <CardDescription>
              Seguimiento y conversión de prospectos publicitarios asignados a cada responsable.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Asesor</th>
                  <th className="px-3 py-3 text-right">Leads</th>
                  <th className="px-3 py-3 text-right">Contactados</th>
                  <th className="px-3 py-3 text-right">Calificados</th>
                  <th className="px-3 py-3 text-right">Demos</th>
                  <th className="px-3 py-3 text-right">Propuestas</th>
                  <th className="px-3 py-3 text-right">Clientes</th>
                  <th className="px-3 py-3 text-right">Conv. %</th>
                  <th className="px-4 py-3 text-right">Ingresos Cobrados</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {advisors.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      Aún no existen leads atribuidos a Meta Ads asignados a asesores.
                    </td>
                  </tr>
                ) : (
                  advisors.map((adv) => (
                    <tr key={adv.advisorName} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-bold text-white">{adv.advisorName}</td>
                      <td className="px-3 py-3 text-right font-semibold text-indigo-300">{adv.totalLeads}</td>
                      <td className="px-3 py-3 text-right text-slate-300">{adv.contacted}</td>
                      <td className="px-3 py-3 text-right text-slate-300">{adv.qualified}</td>
                      <td className="px-3 py-3 text-right text-purple-300">{adv.demos}</td>
                      <td className="px-3 py-3 text-right text-amber-300">{adv.proposals}</td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-400">{adv.clients}</td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {adv.conversionRatePct !== null ? `${adv.conversionRatePct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-300">
                        {fmtUsd(adv.collectedRevenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
