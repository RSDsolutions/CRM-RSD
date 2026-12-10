import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getAdSetsAndAdsAction } from '@/app/actions/meta-advertising';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Image as ImageIcon } from 'lucide-react';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Anuncios | RSD Advertising',
};

export default async function AdvertisingAdsPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const { ads } = await getAdSetsAndAdsAction();

  return (
    <div className="space-y-5 pb-12">
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">Anuncios y Creatividades</h1>
        <p className="text-xs text-slate-400 mt-1">
          Detalle de anuncios sincronizados, formulario instantáneo vinculado y rendimiento oficial de Meta.
        </p>
      </div>

      {ads.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title="Sin anuncios sincronizados"
          description="Sincroniza tus campañas y métricas desde Integraciones para visualizar el rendimiento por anuncio."
          action={{ label: 'Ir a Integraciones', href: '/advertising/integraciones' }}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Anuncio</th>
                  <th className="px-4 py-3 text-left">Conjunto / Campaña</th>
                  <th className="px-3 py-3 text-left">Estado</th>
                  <th className="px-3 py-3 text-left">Formulario</th>
                  <th className="px-3 py-3 text-right">Inversión</th>
                  <th className="px-3 py-3 text-right">Impresiones</th>
                  <th className="px-3 py-3 text-right">Clics</th>
                  <th className="px-4 py-3 text-right">Leads Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {ads.map((ad) => (
                  <tr key={ad.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-bold text-white">{ad.name}</p>
                      <p className="text-[10px] font-mono text-slate-500">ID: {ad.meta_ad_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-200">{ad.adsetName}</p>
                      <p className="text-[10px] text-slate-500">{ad.campaignName}</p>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={ad.effective_status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm" dot>
                        {ad.effective_status || ad.status || '—'}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                      {ad.meta_form_id || '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-white">
                      ${ad.metrics.spend.toFixed(2)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {ad.metrics.impressions.toLocaleString('es-EC')}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {ad.metrics.clicks.toLocaleString('es-EC')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-indigo-300">
                      {ad.metrics.metaLeads}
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
