import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdSetsAndAdsAction } from '@/app/actions/meta-advertising';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Layers } from 'lucide-react';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Conjuntos de Anuncios | RSD Advertising',
};

export default async function AdvertisingAdSetsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const { adSets } = await getAdSetsAndAdsAction();

  return (
    <div className="space-y-5 pb-12">
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">Conjuntos de Anuncios</h1>
        <p className="text-xs text-slate-400 mt-1">
          Estructura sincronizada de Ad Sets, presupuestos disponibles, optimización y métricas oficiales de Meta.
        </p>
      </div>

      {adSets.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Sin conjuntos de anuncios sincronizados"
          description="Ejecuta la sincronización de campañas desde Integraciones para importar tus conjuntos de anuncios."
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
                  <th className="px-3 py-3 text-right">Impresiones</th>
                  <th className="px-3 py-3 text-right">Clics</th>
                  <th className="px-4 py-3 text-right">Leads Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {adSets.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-bold text-white">{s.name}</p>
                      <p className="text-[10px] font-mono text-slate-500">ID: {s.meta_adset_id}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{s.campaignName}</td>
                    <td className="px-3 py-3">
                      <Badge variant={s.effective_status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm" dot>
                        {s.effective_status || s.status || '—'}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-slate-400 text-[11px]">{s.optimization_goal || '—'}</td>
                    <td className="px-3 py-3 text-right font-mono text-slate-300">
                      {s.daily_budget ? `$${Number(s.daily_budget).toFixed(2)}/d` : s.lifetime_budget ? `$${Number(s.lifetime_budget).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-white">
                      ${s.metrics.spend.toFixed(2)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {s.metrics.impressions.toLocaleString('es-EC')}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {s.metrics.clicks.toLocaleString('es-EC')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-indigo-300">
                      {s.metrics.metaLeads}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
