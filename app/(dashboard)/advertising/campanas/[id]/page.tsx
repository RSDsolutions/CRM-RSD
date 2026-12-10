import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { getCampaignDetailAction } from '@/app/actions/meta-advertising';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Lock } from 'lucide-react';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Detalle de Campaña | RSD Advertising',
};

export default async function CampaignDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const auth = await getVerifiedAuthContext();
  if (!auth) redirect('/login');
  if (auth.role !== 'admin') redirect('/advertising/leads');

  const detail = await getCampaignDetailAction(params.id);
  if (!detail) notFound();

  const totalSpend = detail.insights.reduce((s, r) => s + Number(r.spend || 0), 0);
  const totalImpressions = detail.insights.reduce((s, r) => s + Number(r.impressions || 0), 0);
  const totalClicks = detail.insights.reduce((s, r) => s + Number(r.clicks || 0), 0);
  const totalMetaLeads = detail.insights.reduce((s, r) => s + Number(r.meta_leads_count || 0), 0);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <Link
            href="/advertising/campanas"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Volver a Campañas
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-black text-white tracking-tight">
              {detail.campaign.name}
            </h1>
            <Badge
              variant={detail.campaign.effective_status === 'ACTIVE' ? 'emerald' : 'slate'}
              dot
            >
              {detail.campaign.effective_status || detail.campaign.status || 'UNKNOWN'}
            </Badge>
            <Badge variant="slate" size="sm">
              <Lock className="w-3 h-3 mr-1" /> Modo Lectura
            </Badge>
          </div>
          <p className="text-xs text-slate-400 font-mono">
            Campaign ID: {detail.campaign.meta_campaign_id} · Objetivo: {detail.campaign.objective || '—'}
          </p>
        </div>
      </div>

      {/* KPIs rápidos */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] uppercase font-bold text-slate-500">Inversión Meta</p>
          <p className="text-xl font-black text-white mt-1">${totalSpend.toFixed(2)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] uppercase font-bold text-slate-500">Impresiones / Clics</p>
          <p className="text-xl font-black text-white mt-1">
            {totalImpressions.toLocaleString('es-EC')} / {totalClicks.toLocaleString('es-EC')}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] uppercase font-bold text-slate-500">Leads Meta / CRM</p>
          <p className="text-xl font-black text-indigo-300 mt-1">
            {totalMetaLeads} / {detail.leads.length}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] uppercase font-bold text-slate-500">Conjuntos de Anuncios</p>
          <p className="text-xl font-black text-white mt-1">{detail.adSets.length}</p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] uppercase font-bold text-slate-500">Anuncios</p>
          <p className="text-xl font-black text-white mt-1">{detail.ads.length}</p>
        </div>
      </div>

      {/* Conjuntos y Anuncios */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Conjuntos de Anuncios ({detail.adSets.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {detail.adSets.length === 0 ? (
              <p className="text-slate-500">Sin conjuntos sincronizados.</p>
            ) : (
              detail.adSets.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{s.name}</p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      ID: {s.meta_adset_id} · Optimización: {s.optimization_goal || '—'}
                    </p>
                  </div>
                  <Badge variant={s.effective_status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm">
                    {s.effective_status || s.status || '—'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Anuncios ({detail.ads.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {detail.ads.length === 0 ? (
              <p className="text-slate-500">Sin anuncios sincronizados.</p>
            ) : (
              detail.ads.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{a.name}</p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      ID: {a.meta_ad_id}{a.meta_form_id ? ` · Form: ${a.meta_form_id}` : ''}
                    </p>
                  </div>
                  <Badge variant={a.effective_status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm">
                    {a.effective_status || a.status || '—'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Leads atribuidos */}
      <Card>
        <CardHeader>
          <CardTitle>Leads Atribuidos a esta Campaña ({detail.leads.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Contacto / Empresa</th>
                  <th className="px-4 py-3 text-left">Estado CRM</th>
                  <th className="px-4 py-3 text-left">Asesor</th>
                  <th className="px-4 py-3 text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {detail.leads.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-500">
                      Aún no existen leads atribuidos a esta campaña.
                    </td>
                  </tr>
                ) : (
                  detail.leads.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{l.contact_name}</p>
                        <p className="text-[11px] text-slate-400">{l.company_name}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="indigo" size="sm">{l.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{l.assigned_to}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500">
                        {new Date(l.created_at).toLocaleDateString('es-EC')}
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
