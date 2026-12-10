'use client';

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { DailySeriesPoint, CampaignPerformanceRow } from '@/app/actions/meta-advertising';

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '12px',
  fontSize: '12px',
  color: '#f8fafc',
};

export function SpendAndLeadsChart({ data }: { data: DailySeriesPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-500">
        Sin datos diarios sincronizados para el rango seleccionado.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="leadsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="date" stroke="#64748b" fontSize={10} tickFormatter={(v: string) => v.slice(5)} />
          <YAxis yAxisId="left" stroke="#818cf8" fontSize={10} tickFormatter={(v: number) => `$${v}`} />
          <YAxis yAxisId="right" orientation="right" stroke="#34d399" fontSize={10} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="spend"
            name="Inversión Meta ($)"
            stroke="#6366f1"
            fillOpacity={1}
            fill="url(#spendFill)"
            strokeWidth={2}
          />
          <Area
            yAxisId="right"
            type="monotone"
            dataKey="crmLeads"
            name="Leads CRM"
            stroke="#10b981"
            fillOpacity={1}
            fill="url(#leadsFill)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HistoricalCplChart({ data }: { data: DailySeriesPoint[] }) {
  const valid = data.filter((d) => d.cpl !== null);
  if (valid.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-500">
        Sin datos suficientes para calcular CPL histórico diario.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={valid} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="date" stroke="#64748b" fontSize={10} tickFormatter={(v: string) => v.slice(5)} />
          <YAxis stroke="#f59e0b" fontSize={10} tickFormatter={(v: number) => `$${v}`} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Line
            type="monotone"
            dataKey="cpl"
            name="CPL Calculado ($)"
            stroke="#f59e0b"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#f59e0b' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CommercialFunnelChart({
  data,
}: {
  data: Array<{ stage: string; count: number; color: string }>;
}) {
  if (data.every((d) => d.count === 0)) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-500">
        Aún no hay leads atribuidos a Meta Ads en el rango seleccionado.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 20, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
          <XAxis type="number" stroke="#64748b" fontSize={10} />
          <YAxis type="category" dataKey="stage" stroke="#cbd5e1" fontSize={11} width={92} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="count" name="Cantidad" radius={[0, 8, 8, 0]}>
            {data.map((entry) => (
              <Cell key={entry.stage} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CampaignComparisonChart({ campaigns }: { campaigns: CampaignPerformanceRow[] }) {
  const top = campaigns.slice(0, 8).map((c) => ({
    name: c.name.length > 22 ? `${c.name.slice(0, 20)}…` : c.name,
    spend: Math.round(c.kpis.metaSpend * 100) / 100,
    leads: c.kpis.crmLeads,
    clients: c.kpis.crmClients,
    revenue: Math.round(c.kpis.crmCollectedRevenue * 100) / 100,
  }));

  if (top.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-500">
        Sincroniza tus cuentas publicitarias para comparar campañas.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={top} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} interval={0} angle={-15} textAnchor="end" height={46} />
          <YAxis stroke="#64748b" fontSize={10} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="leads" name="Leads CRM" fill="#6366f1" radius={[6, 6, 0, 0]} />
          <Bar dataKey="clients" name="Clientes" fill="#10b981" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
