'use client';

import { useState, useMemo } from 'react';
import { Lead, UserRole } from '@/types/database.types';
import { LeadDetailSheet } from '@/components/kanban/lead-detail-sheet';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { anonymizeLeadLopdpAction } from '@/app/actions/meta-advertising';
import {
  Users2,
  Search,
  Copy,
  ExternalLink,
  ShieldOff,
  Phone,
  Mail,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

export interface AdvertisingLeadRow {
  lead: Lead;
  campaignName: string;
  adName: string;
  submissionsCount: number;
  hasDuplicates: boolean;
  latestMatchType: string;
}

export function AdLeadsView({
  initialRows,
  campaigns,
  ads,
  role,
}: {
  initialRows: AdvertisingLeadRow[];
  campaigns: Array<{ id: string; name: string }>;
  ads: Array<{ id: string; name: string }>;
  role: UserRole;
}) {
  const [rows, setRows] = useState<AdvertisingLeadRow[]>(initialRows);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [search, setSearch] = useState('');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [adFilter, setAdFilter] = useState('all');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          r.lead.contact_name?.toLowerCase().includes(q) ||
          r.lead.company_name?.toLowerCase().includes(q) ||
          r.lead.email?.toLowerCase().includes(q) ||
          r.lead.phone?.toLowerCase().includes(q) ||
          r.lead.meta_leadgen_id?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (campaignFilter !== 'all' && r.lead.source_campaign_id !== campaignFilter) return false;
      if (adFilter !== 'all' && r.lead.source_ad_id !== adFilter) return false;
      if (onlyDuplicates && !r.hasDuplicates) return false;
      return true;
    });
  }, [rows, search, campaignFilter, adFilter, onlyDuplicates]);

  const handleLeadUpdated = (updated: Lead) => {
    setRows((prev) =>
      prev.map((r) => (r.lead.id === updated.id ? { ...r, lead: updated } : r))
    );
    setSelectedLead(updated);
  };

  const handleLopdpOptOut = async (lead: Lead) => {
    if (
      !confirm(
        `¿Confirmas aplicar supresión/oposición LOPDP publicitaria para "${lead.contact_name}"? Esto bloqueará envíos CAPI a Meta y anonimizará el payload crudo del formulario.`
      )
    ) {
      return;
    }
    const res = await anonymizeLeadLopdpAction(lead.id);
    if (res.ok) {
      setStatusMessage(
        `LOPDP aplicado: ${res.submissionsAnonymized} envío(s) anonimizados, ${res.eventsCancelled} evento(s) CAPI cancelados.`
      );
      setRows((prev) =>
        prev.map((r) =>
          r.lead.id === lead.id ? { ...r, lead: { ...r.lead, meta_opt_out: true } } : r
        )
      );
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-black text-white tracking-tight">Leads Publicitarios</h1>
          <Badge variant="indigo" size="sm">{rows.length} registros</Badge>
        </div>
        <p className="text-xs text-slate-400 mt-1">
          Prospectos captados desde Facebook e Instagram Lead Ads con atribución protegida y acceso directo a su ficha comercial.
        </p>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          {statusMessage}
        </div>
      )}

      {/* Filtros */}
      <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, empresa, correo, teléfono o leadgen_id..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <select
          value={campaignFilter}
          onChange={(e) => setCampaignFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
        >
          <option value="all">Todas las campañas</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          value={adFilter}
          onChange={(e) => setAdFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
        >
          <option value="all">Todos los anuncios</option>
          {ads.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setOnlyDuplicates((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
            onlyDuplicates
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
          }`}
        >
          <Copy className="w-3.5 h-3.5" />
          Solo duplicados / re-captados
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users2}
          title="Sin leads publicitarios para mostrar"
          description="Cuando lleguen leads desde Facebook o Instagram Lead Ads vía Webhook o Backfill aparecerán aquí automáticamente."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Prospecto</th>
                  <th className="px-4 py-3 text-left">Contacto</th>
                  <th className="px-4 py-3 text-left">Campaña / Anuncio</th>
                  <th className="px-3 py-3 text-left">Captación</th>
                  <th className="px-3 py-3 text-left">Estado CRM</th>
                  <th className="px-3 py-3 text-left">Asesor</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((row) => (
                  <tr
                    key={row.lead.id}
                    onClick={() => setSelectedLead(row.lead)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <p className="font-bold text-white">{row.lead.contact_name}</p>
                      <p className="text-[11px] text-slate-400">{row.lead.company_name}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        {row.lead.source_platform && (
                          <Badge variant="indigo" size="sm">{row.lead.source_platform}</Badge>
                        )}
                        {row.hasDuplicates && (
                          <Badge variant="amber" size="sm">
                            Duplicado ({row.submissionsCount})
                          </Badge>
                        )}
                        {row.lead.meta_opt_out && (
                          <Badge variant="rose" size="sm">LOPDP Opt-out</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1 text-slate-300">
                      {row.lead.phone && (
                        <div className="flex items-center gap-1 font-mono text-[11px]">
                          <Phone className="w-3 h-3 text-slate-500" /> {row.lead.phone}
                        </div>
                      )}
                      {row.lead.email && (
                        <div className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Mail className="w-3 h-3 text-slate-500" /> {row.lead.email}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-200 truncate max-w-[200px]">
                        {row.campaignName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {row.adName}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                      {format(
                        parseISO(row.lead.meta_created_time || row.lead.created_at),
                        'dd MMM yyyy HH:mm',
                        { locale: es }
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="cyan" size="sm" dot>{row.lead.status}</Badge>
                    </td>
                    <td className="px-3 py-3 text-slate-300">{row.lead.assigned_to}</td>
                    <td
                      className="px-4 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedLead(row.lead)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" /> Ficha
                        </button>
                        {role === 'admin' && !row.lead.meta_opt_out && (
                          <button
                            type="button"
                            onClick={() => handleLopdpOptOut(row.lead)}
                            title="Aplicar supresión/oposición LOPDP publicitaria"
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30"
                          >
                            <ShieldOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <LeadDetailSheet
        lead={selectedLead}
        onClose={() => setSelectedLead(null)}
        onLeadUpdated={handleLeadUpdated}
      />
    </div>
  );
}
