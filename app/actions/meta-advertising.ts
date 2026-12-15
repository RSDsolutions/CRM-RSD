'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/utils/supabase/admin';
import {
  requireVerifiedAdmin,
  requireVerifiedAdvertisingReader,
} from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import {
  getMetaIntegrationHealth,
  MetaIntegrationHealthSnapshot,
} from '@/lib/meta/monitoring';
import {
  listMetaAssetsAndAccounts,
  refreshMetaAssetsFromActiveConnection,
  subscribeMetaPageToLeadgen,
} from '@/lib/meta/assets';
import { connectWithMetaSystemUserToken } from '@/lib/meta/oauth';
import { disconnectMetaConnection, verifyActiveTokenHealth } from '@/lib/meta/tokens';
import { syncMetaCampaignHierarchy } from '@/lib/meta/campaigns';
import { syncMetaAdsInsights } from '@/lib/meta/insights';
import { runMetaLeadsBackfill } from '@/lib/meta/lead-backfill';
import {
  processMetaConversionQueue,
  requeueSingleConversionEvent,
} from '@/lib/meta/conversion-queue';
import { anonymizeLeadMetaDataForLopdp } from '@/lib/meta/lopdp';
import {
  activateMetaSupabaseCronJobs,
  getMetaSupabaseCronStatus,
  MetaSupabaseCronStatus,
  pauseMetaSupabaseCronJobs,
} from '@/lib/meta/supabase-cron';
import { computeAdvertisingKpis, CrmAttributionKpis } from '@/lib/meta/attribution';
import {
  Lead,
  MetaAd,
  MetaAdAccount,
  MetaAdSet,
  MetaAdvisorRotation,
  MetaAssetPublic,
  MetaCampaign,
  MetaCapiSettings,
  MetaConversionEvent,
  MetaEventLog,
  MetaFunnelStage,
  MetaLeadSubmission,
  MetaWebhookEvent,
} from '@/types/database.types';

export interface AdvertisingFilters {
  dateFrom?: string;
  dateTo?: string;
  adAccountId?: string;
  campaignMetaId?: string;
  adsetMetaId?: string;
  adMetaId?: string;
  status?: string;
  advisor?: string;
  platform?: string;
}

export interface DailySeriesPoint {
  date: string;
  spend: number;
  metaLeads: number;
  crmLeads: number;
  cpl: number | null;
}

export interface CampaignPerformanceRow {
  id: string;
  adAccountId: string;
  metaCampaignId: string;
  name: string;
  objective: string | null;
  status: string | null;
  effectiveStatus: string | null;
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  lastSyncedAt: string | null;
  kpis: CrmAttributionKpis;
}

export interface AdvisorPerformanceRow {
  advisorName: string;
  totalLeads: number;
  contacted: number;
  qualified: number;
  demos: number;
  proposals: number;
  clients: number;
  conversionRatePct: number | null;
  collectedRevenue: number;
  contractedRevenue: number;
}

export interface AdvertisingDashboardPayload {
  kpis: CrmAttributionKpis;
  dailySeries: DailySeriesPoint[];
  funnelStages: Array<{ stage: string; count: number; color: string }>;
  campaigns: CampaignPerformanceRow[];
  topAds: Array<{
    metaAdId: string;
    name: string;
    campaignName: string;
    spend: number;
    metaLeads: number;
    crmLeads: number;
    cpl: number | null;
    clients: number;
  }>;
  filterOptions: {
    adAccounts: Array<{ id: string; name: string }>;
    campaigns: Array<{ metaId: string; name: string }>;
    adsets: Array<{ metaId: string; name: string; campaignMetaId: string }>;
    ads: Array<{ metaId: string; name: string; adsetMetaId: string }>;
    advisors: string[];
  };
  health: MetaIntegrationHealthSnapshot;
}

function defaultDateRange(): { from: string; to: string } {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  return { from, to };
}

/**
 * 1. RESUMEN / DASHBOARD PUBLICITARIO (Solo Admin)
 */
export async function getAdvertisingDashboardDataAction(
  filters: AdvertisingFilters = {}
): Promise<AdvertisingDashboardPayload> {
  await requireVerifiedAdmin();
  const health = await getMetaIntegrationHealth();

  const emptyKpis = computeAdvertisingKpis({
    metaSpend: 0,
    metaImpressions: 0,
    metaReach: 0,
    metaClicks: 0,
    metaLeads: 0,
    crmLeads: 0,
    crmContacted: 0,
    crmQualified: 0,
    crmDemos: 0,
    crmProposals: 0,
    crmClients: 0,
    crmCollectedRevenue: 0,
    crmContractedRevenue: 0,
  });

  if (!health.env.hasSupabaseServiceRole) {
    return {
      kpis: emptyKpis,
      dailySeries: [],
      funnelStages: [],
      campaigns: [],
      topAds: [],
      filterOptions: { adAccounts: [], campaigns: [], adsets: [], ads: [], advisors: [] },
      health,
    };
  }

  const admin = createAdminClient();
  const range = defaultDateRange();
  const dateFrom = filters.dateFrom || range.from;
  const dateTo = filters.dateTo || range.to;

  const [
    { data: adAccountsData },
    { data: campaignsData },
    { data: adsetsData },
    { data: adsData },
    { data: insightsData },
    { data: leadsData },
    { data: demosData },
    { data: proposalsData },
    { data: clientsData },
    { data: paymentsData },
  ] = await Promise.all([
    admin.from('meta_ad_accounts').select('id, name').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
    admin.from('meta_campaigns').select('*').eq('workspace_key', DEFAULT_WORKSPACE_KEY).order('name'),
    admin.from('meta_ad_sets').select('meta_adset_id, name, meta_campaign_id').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
    admin.from('meta_ads').select('meta_ad_id, name, meta_adset_id, meta_campaign_id').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
    admin
      .from('meta_insights_daily')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .gte('date_start', dateFrom)
      .lte('date_start', dateTo),
    admin
      .from('leads')
      .select('*')
      .or('meta_leadgen_id.not.is.null,source_campaign_id.not.is.null,source_platform.in.(facebook,instagram,meta)')
      .gte('created_at', `${dateFrom}T00:00:00.000Z`)
      .lte('created_at', `${dateTo}T23:59:59.999Z`),
    admin.from('demos').select('id, lead_id'),
    admin.from('proposals').select('id, lead_id, status, total'),
    admin.from('clients').select('id, lead_id'),
    admin.from('payments').select('id, client_id, amount, status').eq('status', 'Confirmado'),
  ]);

  const campaignsList = (campaignsData as MetaCampaign[]) || [];
  const campaignNameMap = new Map(campaignsList.map((c) => [c.meta_campaign_id, c.name]));
  const campaignAccountMap = new Map(campaignsList.map((c) => [c.meta_campaign_id, c.ad_account_id]));

  // Filtrar leads según filtros activos
  const allMetaLeads = (leadsData as Lead[]) || [];
  const filteredLeads = allMetaLeads.filter((l) => {
    if (filters.adAccountId && l.source_campaign_id) {
      if (campaignAccountMap.get(l.source_campaign_id) !== filters.adAccountId) return false;
    }
    if (filters.campaignMetaId && l.source_campaign_id !== filters.campaignMetaId) return false;
    if (filters.adsetMetaId && l.source_adset_id !== filters.adsetMetaId) return false;
    if (filters.adMetaId && l.source_ad_id !== filters.adMetaId) return false;
    if (filters.status && l.status !== filters.status) return false;
    if (filters.advisor && l.assigned_to !== filters.advisor) return false;
    if (filters.platform && l.source_platform !== filters.platform) return false;
    return true;
  });

  // Mapas comerciales por lead_id (sin fan-out cartesiano)
  const demosCountByLead = new Map<string, number>();
  for (const d of demosData || []) {
    if (d.lead_id) demosCountByLead.set(d.lead_id, (demosCountByLead.get(d.lead_id) || 0) + 1);
  }

  const proposalsByLead = new Map<string, { count: number; contracted: number }>();
  for (const p of proposalsData || []) {
    if (!p.lead_id) continue;
    const prev = proposalsByLead.get(p.lead_id) || { count: 0, contracted: 0 };
    prev.count += 1;
    if (p.status === 'Aceptada') prev.contracted += Number(p.total || 0);
    proposalsByLead.set(p.lead_id, prev);
  }

  const clientByLead = new Map<string, string>();
  for (const c of clientsData || []) {
    if (c.lead_id) clientByLead.set(c.lead_id, c.id);
  }

  const paidByClient = new Map<string, number>();
  for (const pay of paymentsData || []) {
    if (pay.client_id) {
      paidByClient.set(pay.client_id, (paidByClient.get(pay.client_id) || 0) + Number(pay.amount || 0));
    }
  }

  // Filtrar insights al nivel adecuado
  const targetInsightLevel = filters.adMetaId
    ? 'ad'
    : filters.adsetMetaId
    ? 'adset'
    : 'campaign';

  const allInsights = insightsData || [];
  const filteredInsights = allInsights.filter((row) => {
    if (row.entity_level !== targetInsightLevel) return false;
    if (filters.adAccountId && row.ad_account_id !== filters.adAccountId) return false;
    if (filters.campaignMetaId && row.meta_campaign_id !== filters.campaignMetaId) return false;
    if (filters.adsetMetaId && row.meta_adset_id !== filters.adsetMetaId) return false;
    if (filters.adMetaId && row.meta_ad_id !== filters.adMetaId) return false;
    return true;
  });

  // Agregar totales Meta + serie diaria
  let metaSpend = 0;
  let metaImpressions = 0;
  let metaReach = 0;
  let metaClicks = 0;
  let metaLeads = 0;

  const dailyMap = new Map<string, { spend: number; metaLeads: number; crmLeads: number }>();
  for (const row of filteredInsights) {
    const spend = Number(row.spend || 0);
    const imp = Number(row.impressions || 0);
    const reach = Number(row.reach || 0);
    const clicks = Number(row.clicks || 0);
    const mLeads = Number(row.meta_leads_count || 0);

    metaSpend += spend;
    metaImpressions += imp;
    metaReach += reach;
    metaClicks += clicks;
    metaLeads += mLeads;

    const prev = dailyMap.get(row.date_start) || { spend: 0, metaLeads: 0, crmLeads: 0 };
    prev.spend += spend;
    prev.metaLeads += mLeads;
    dailyMap.set(row.date_start, prev);
  }

  // Agregar totales CRM
  let crmContacted = 0;
  let crmQualified = 0;
  let crmDemos = 0;
  let crmProposals = 0;
  let crmCollectedRevenue = 0;
  let crmContractedRevenue = 0;
  const convertedClientIds = new Set<string>();

  const qualifiedStatuses = new Set([
    'Diagnóstico',
    'Demo',
    'Feedback Demo',
    'Propuesta',
    'Negociación',
    'Aprobado',
    'Convertido',
    'Cerrado-Ganado',
  ]);

  for (const lead of filteredLeads) {
    const dayKey = (lead.meta_created_time || lead.created_at).slice(0, 10);
    const prevDay = dailyMap.get(dayKey) || { spend: 0, metaLeads: 0, crmLeads: 0 };
    prevDay.crmLeads += 1;
    dailyMap.set(dayKey, prevDay);

    if (lead.status !== 'Nuevo') crmContacted += 1;
    if (qualifiedStatuses.has(lead.status)) crmQualified += 1;

    crmDemos += demosCountByLead.get(lead.id) || 0;
    const propInfo = proposalsByLead.get(lead.id);
    if (propInfo) {
      crmProposals += propInfo.count;
      crmContractedRevenue += propInfo.contracted;
    }

    const clientId = lead.client_id || clientByLead.get(lead.id) || null;
    if (clientId && !convertedClientIds.has(clientId)) {
      convertedClientIds.add(clientId);
      crmCollectedRevenue += paidByClient.get(clientId) || 0;
    } else if (
      !clientId &&
      (lead.status === 'Convertido' || lead.status === 'Cerrado-Ganado')
    ) {
      convertedClientIds.add(`lead:${lead.id}`);
    }
  }

  const kpis = computeAdvertisingKpis({
    metaSpend,
    metaImpressions,
    metaReach,
    metaClicks,
    metaLeads,
    crmLeads: filteredLeads.length,
    crmContacted,
    crmQualified,
    crmDemos,
    crmProposals,
    crmClients: convertedClientIds.size,
    crmCollectedRevenue,
    crmContractedRevenue,
  });

  const dailySeries: DailySeriesPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => {
      const denom = v.crmLeads > 0 ? v.crmLeads : v.metaLeads;
      return {
        date,
        spend: Math.round(v.spend * 100) / 100,
        metaLeads: v.metaLeads,
        crmLeads: v.crmLeads,
        cpl: denom > 0 ? Math.round((v.spend / denom) * 100) / 100 : null,
      };
    });

  const funnelStages = [
    { stage: 'Leads CRM', count: filteredLeads.length, color: '#6366f1' },
    { stage: 'Contactados', count: crmContacted, color: '#0ea5e9' },
    { stage: 'Calificados', count: crmQualified, color: '#8b5cf6' },
    { stage: 'Demos', count: crmDemos, color: '#a855f7' },
    { stage: 'Propuestas', count: crmProposals, color: '#f59e0b' },
    { stage: 'Clientes', count: convertedClientIds.size, color: '#10b981' },
  ];

  // Rendimiento por Campaña
  const campaignRows: CampaignPerformanceRow[] = campaignsList
    .filter((c) => {
      if (filters.adAccountId && c.ad_account_id !== filters.adAccountId) return false;
      if (filters.campaignMetaId && c.meta_campaign_id !== filters.campaignMetaId) return false;
      return true;
    })
    .map((c) => {
      const cInsights = allInsights.filter(
        (i) => i.entity_level === 'campaign' && i.meta_campaign_id === c.meta_campaign_id
      );
      const cLeads = filteredLeads.filter((l) => l.source_campaign_id === c.meta_campaign_id);

      let cSpend = 0,
        cImp = 0,
        cReach = 0,
        cClicks = 0,
        cMLeads = 0;
      for (const i of cInsights) {
        cSpend += Number(i.spend || 0);
        cImp += Number(i.impressions || 0);
        cReach += Number(i.reach || 0);
        cClicks += Number(i.clicks || 0);
        cMLeads += Number(i.meta_leads_count || 0);
      }

      let cCont = 0,
        cQual = 0,
        cDemos = 0,
        cProps = 0,
        cColRev = 0,
        cConRev = 0;
      const cClients = new Set<string>();
      for (const l of cLeads) {
        if (l.status !== 'Nuevo') cCont += 1;
        if (qualifiedStatuses.has(l.status)) cQual += 1;
        cDemos += demosCountByLead.get(l.id) || 0;
        const pInfo = proposalsByLead.get(l.id);
        if (pInfo) {
          cProps += pInfo.count;
          cConRev += pInfo.contracted;
        }
        const cid = l.client_id || clientByLead.get(l.id) || null;
        if (cid && !cClients.has(cid)) {
          cClients.add(cid);
          cColRev += paidByClient.get(cid) || 0;
        } else if (!cid && (l.status === 'Convertido' || l.status === 'Cerrado-Ganado')) {
          cClients.add(`lead:${l.id}`);
        }
      }

      return {
        id: c.id,
        adAccountId: c.ad_account_id,
        metaCampaignId: c.meta_campaign_id,
        name: c.name,
        objective: c.objective,
        status: c.status,
        effectiveStatus: c.effective_status,
        dailyBudget: c.daily_budget !== null ? Number(c.daily_budget) : null,
        lifetimeBudget: c.lifetime_budget !== null ? Number(c.lifetime_budget) : null,
        lastSyncedAt: c.last_synced_at,
        kpis: computeAdvertisingKpis({
          metaSpend: cSpend,
          metaImpressions: cImp,
          metaReach: cReach,
          metaClicks: cClicks,
          metaLeads: cMLeads,
          crmLeads: cLeads.length,
          crmContacted: cCont,
          crmQualified: cQual,
          crmDemos: cDemos,
          crmProposals: cProps,
          crmClients: cClients.size,
          crmCollectedRevenue: cColRev,
          crmContractedRevenue: cConRev,
        }),
      };
    })
    .sort((a, b) => b.kpis.metaSpend - a.kpis.metaSpend);

  // Top Anuncios
  const adRows = ((adsData || []) as Array<{ meta_ad_id: string; name: string; meta_campaign_id: string }>)
    .map((ad) => {
      const aInsights = allInsights.filter(
        (i) => i.entity_level === 'ad' && i.meta_ad_id === ad.meta_ad_id
      );
      const aLeads = filteredLeads.filter((l) => l.source_ad_id === ad.meta_ad_id);
      const spend = aInsights.reduce((s, r) => s + Number(r.spend || 0), 0);
      const mLeads = aInsights.reduce((s, r) => s + Number(r.meta_leads_count || 0), 0);
      const clientsCount = aLeads.filter(
        (l) => Boolean(l.client_id || clientByLead.get(l.id)) || l.status === 'Convertido' || l.status === 'Cerrado-Ganado'
      ).length;
      const denom = aLeads.length > 0 ? aLeads.length : mLeads;

      return {
        metaAdId: ad.meta_ad_id,
        name: ad.name,
        campaignName: campaignNameMap.get(ad.meta_campaign_id) || ad.meta_campaign_id,
        spend,
        metaLeads: mLeads,
        crmLeads: aLeads.length,
        cpl: denom > 0 ? spend / denom : null,
        clients: clientsCount,
      };
    })
    .filter((a) => a.spend > 0 || a.crmLeads > 0 || a.metaLeads > 0)
    .sort((a, b) => b.crmLeads - a.crmLeads || b.spend - a.spend)
    .slice(0, 10);

  const uniqueAdvisors = Array.from(
    new Set(allMetaLeads.map((l) => l.assigned_to).filter(Boolean))
  ).sort();

  return {
    kpis,
    dailySeries,
    funnelStages,
    campaigns: campaignRows,
    topAds: adRows,
    filterOptions: {
      adAccounts: (adAccountsData || []).map((a) => ({ id: a.id, name: a.name })),
      campaigns: campaignsList.map((c) => ({ metaId: c.meta_campaign_id, name: c.name })),
      adsets: (adsetsData || []).map((s) => ({
        metaId: s.meta_adset_id,
        name: s.name,
        campaignMetaId: s.meta_campaign_id,
      })),
      ads: (adsData || []).map((a) => ({
        metaId: a.meta_ad_id,
        name: a.name,
        adsetMetaId: a.meta_adset_id,
      })),
      advisors: uniqueAdvisors,
    },
    health,
  };
}

/**
 * 2. DETALLE DE CAMPAÑA (Solo Admin, Solo lectura)
 */
export async function getCampaignDetailAction(campaignId: string) {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const { data: campaign } = await admin
    .from('meta_campaigns')
    .select('*')
    .eq('id', campaignId)
    .maybeSingle();

  if (!campaign) return null;

  const [{ data: adSets }, { data: ads }, { data: insights }, { data: leads }] =
    await Promise.all([
      admin.from('meta_ad_sets').select('*').eq('meta_campaign_id', campaign.meta_campaign_id).order('name'),
      admin.from('meta_ads').select('*').eq('meta_campaign_id', campaign.meta_campaign_id).order('name'),
      admin
        .from('meta_insights_daily')
        .select('*')
        .eq('entity_level', 'campaign')
        .eq('meta_campaign_id', campaign.meta_campaign_id)
        .order('date_start', { ascending: true }),
      admin
        .from('leads')
        .select('*')
        .eq('source_campaign_id', campaign.meta_campaign_id)
        .order('created_at', { ascending: false }),
    ]);

  return {
    campaign: campaign as MetaCampaign,
    adSets: (adSets as MetaAdSet[]) || [],
    ads: (ads as MetaAd[]) || [],
    insights: insights || [],
    leads: (leads as Lead[]) || [],
  };
}

/**
 * 3 & 4. LISTADO DE CONJUNTOS Y ANUNCIOS (Solo Admin)
 */
export async function getAdSetsAndAdsAction() {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const [{ data: campaigns }, { data: adSets }, { data: ads }, { data: insights }] =
    await Promise.all([
      admin.from('meta_campaigns').select('meta_campaign_id, name').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
      admin.from('meta_ad_sets').select('*').eq('workspace_key', DEFAULT_WORKSPACE_KEY).order('name'),
      admin.from('meta_ads').select('*').eq('workspace_key', DEFAULT_WORKSPACE_KEY).order('name'),
      admin
        .from('meta_insights_daily')
        .select('entity_level, meta_entity_id, spend, impressions, clicks, meta_leads_count, actions')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .in('entity_level', ['adset', 'ad']),
    ]);

  const campaignMap = new Map((campaigns || []).map((c) => [c.meta_campaign_id, c.name]));
  const adsetMap = new Map(((adSets as MetaAdSet[]) || []).map((s) => [s.meta_adset_id, s.name]));

  const metricsByEntity = new Map<
    string,
    { spend: number; impressions: number; clicks: number; metaLeads: number; waConversations: number }
  >();
  for (const row of insights || []) {
    const key = `${row.entity_level}:${row.meta_entity_id}`;
    const prev = metricsByEntity.get(key) || {
      spend: 0,
      impressions: 0,
      clicks: 0,
      metaLeads: 0,
      waConversations: 0,
    };
    prev.spend += Number(row.spend || 0);
    prev.impressions += Number(row.impressions || 0);
    prev.clicks += Number(row.clicks || 0);
    prev.metaLeads += Number(row.meta_leads_count || 0);
    if (Array.isArray(row.actions)) {
      for (const act of row.actions as Array<{ action_type?: string; value?: string | number }>) {
        if (act?.action_type === 'onsite_conversion.messaging_conversation_started_7d') {
          prev.waConversations += Number(act.value || 0);
        }
      }
    }
    metricsByEntity.set(key, prev);
  }

  return {
    adSets: ((adSets as MetaAdSet[]) || []).map((s) => ({
      ...s,
      campaignName: campaignMap.get(s.meta_campaign_id) || s.meta_campaign_id,
      metrics: metricsByEntity.get(`adset:${s.meta_adset_id}`) || {
        spend: 0,
        impressions: 0,
        clicks: 0,
        metaLeads: 0,
        waConversations: 0,
      },
    })),
    ads: ((ads as MetaAd[]) || []).map((a) => ({
      ...a,
      campaignName: campaignMap.get(a.meta_campaign_id) || a.meta_campaign_id,
      adsetName: adsetMap.get(a.meta_adset_id) || a.meta_adset_id,
      metrics: metricsByEntity.get(`ad:${a.meta_ad_id}`) || {
        spend: 0,
        impressions: 0,
        clicks: 0,
        metaLeads: 0,
        waConversations: 0,
      },
    })),
  };
}

/**
 * 5. LEADS PUBLICITARIOS (Admin ve todos; Asesor comercial ve los suyos asignados)
 */
export async function getAdvertisingLeadsAction() {
  const auth = await requireVerifiedAdvertisingReader();
  const admin = createAdminClient();

  let leadsQuery = admin
    .from('leads')
    .select('*')
    .or('meta_leadgen_id.not.is.null,source_campaign_id.not.is.null,source_platform.in.(facebook,instagram,meta)')
    .order('created_at', { ascending: false })
    .limit(300);

  if (auth.role === 'comercial') {
    leadsQuery = leadsQuery.or(`assigned_to_user_id.eq.${auth.user.id},assigned_to.ilike.${auth.fullName}`);
  }

  const [{ data: leads }, { data: submissions }, { data: campaigns }, { data: ads }] =
    await Promise.all([
      leadsQuery,
      admin
        .from('meta_lead_submissions')
        .select('lead_id, meta_leadgen_id, meta_campaign_name, meta_adset_name, meta_ad_name, match_type, is_duplicate, created_at')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .order('created_at', { ascending: false })
        .limit(500),
      admin.from('meta_campaigns').select('meta_campaign_id, name').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
      admin.from('meta_ads').select('meta_ad_id, name').eq('workspace_key', DEFAULT_WORKSPACE_KEY),
    ]);

  const submissionsByLead = new Map<string, Array<Partial<MetaLeadSubmission>>>();
  for (const s of submissions || []) {
    if (!s.lead_id) continue;
    const arr = submissionsByLead.get(s.lead_id) || [];
    arr.push(s as Partial<MetaLeadSubmission>);
    submissionsByLead.set(s.lead_id, arr);
  }

  const campaignNameMap = new Map((campaigns || []).map((c) => [c.meta_campaign_id, c.name]));
  const adNameMap = new Map((ads || []).map((a) => [a.meta_ad_id, a.name]));

  const rows = ((leads as Lead[]) || []).map((lead) => {
    const subs = submissionsByLead.get(lead.id) || [];
    const latestSub = subs[0];
    return {
      lead,
      campaignName:
        (lead.source_campaign_id && campaignNameMap.get(lead.source_campaign_id)) ||
        latestSub?.meta_campaign_name ||
        lead.campaign ||
        'Sin campaña',
      adName:
        (lead.source_ad_id && adNameMap.get(lead.source_ad_id)) ||
        latestSub?.meta_ad_name ||
        'Sin anuncio',
      submissionsCount: subs.length,
      hasDuplicates: subs.length > 1 || subs.some((s) => s.is_duplicate),
      latestMatchType: latestSub?.match_type || 'new_lead',
    };
  });

  return {
    role: auth.role,
    rows,
    campaigns: (campaigns || []).map((c) => ({ id: c.meta_campaign_id, name: c.name })),
    ads: (ads || []).map((a) => ({ id: a.meta_ad_id, name: a.name })),
  };
}

/**
 * 6. ATRIBUCIÓN Y RENDIMIENTO DE ASESORES (Solo Admin)
 */
export async function getAttributionAndAdvisorsAction() {
  await requireVerifiedAdmin();
  const dashboard = await getAdvertisingDashboardDataAction();
  const admin = createAdminClient();

  const [{ data: leads }, { data: demos }, { data: proposals }, { data: clients }, { data: payments }] =
    await Promise.all([
      admin
        .from('leads')
        .select('id, status, assigned_to, client_id')
        .or('meta_leadgen_id.not.is.null,source_campaign_id.not.is.null,source_platform.in.(facebook,instagram,meta)'),
      admin.from('demos').select('id, lead_id'),
      admin.from('proposals').select('id, lead_id, status, total'),
      admin.from('clients').select('id, lead_id'),
      admin.from('payments').select('client_id, amount').eq('status', 'Confirmado'),
    ]);

  const demosByLead = new Map<string, number>();
  for (const d of demos || []) {
    if (d.lead_id) demosByLead.set(d.lead_id, (demosByLead.get(d.lead_id) || 0) + 1);
  }
  const propByLead = new Map<string, { count: number; contracted: number }>();
  for (const p of proposals || []) {
    if (!p.lead_id) continue;
    const prev = propByLead.get(p.lead_id) || { count: 0, contracted: 0 };
    prev.count += 1;
    if (p.status === 'Aceptada') prev.contracted += Number(p.total || 0);
    propByLead.set(p.lead_id, prev);
  }
  const clientByLead = new Map((clients || []).filter((c) => c.lead_id).map((c) => [c.lead_id!, c.id]));
  const paidByClient = new Map<string, number>();
  for (const pay of payments || []) {
    paidByClient.set(pay.client_id, (paidByClient.get(pay.client_id) || 0) + Number(pay.amount || 0));
  }

  const advisorMap = new Map<string, AdvisorPerformanceRow>();
  const qualifiedSet = new Set([
    'Diagnóstico', 'Demo', 'Feedback Demo', 'Propuesta', 'Negociación', 'Aprobado', 'Convertido', 'Cerrado-Ganado',
  ]);

  for (const l of leads || []) {
    const key = l.assigned_to || 'Sin asignar';
    const row = advisorMap.get(key) || {
      advisorName: key,
      totalLeads: 0,
      contacted: 0,
      qualified: 0,
      demos: 0,
      proposals: 0,
      clients: 0,
      conversionRatePct: null,
      collectedRevenue: 0,
      contractedRevenue: 0,
    };

    row.totalLeads += 1;
    if (l.status !== 'Nuevo') row.contacted += 1;
    if (qualifiedSet.has(l.status)) row.qualified += 1;
    row.demos += demosByLead.get(l.id) || 0;
    const pInfo = propByLead.get(l.id);
    if (pInfo) {
      row.proposals += pInfo.count;
      row.contractedRevenue += pInfo.contracted;
    }

    const cid = l.client_id || clientByLead.get(l.id) || null;
    if (cid || l.status === 'Convertido' || l.status === 'Cerrado-Ganado') {
      row.clients += 1;
      if (cid) row.collectedRevenue += paidByClient.get(cid) || 0;
    }

    row.conversionRatePct = row.totalLeads > 0 ? (row.clients / row.totalLeads) * 100 : null;
    advisorMap.set(key, row);
  }

  return {
    dashboard,
    advisors: Array.from(advisorMap.values()).sort((a, b) => b.clients - a.clients || b.totalLeads - a.totalLeads),
  };
}

/**
 * 7. PANEL DE CONVERSIONES CAPI PARA CRM (Solo Admin)
 */
export async function getConversionsPanelDataAction() {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const [{ data: events }, { data: logs }, { data: settings }] = await Promise.all([
    admin
      .from('meta_conversion_events')
      .select('*, leads:lead_id(company_name, contact_name, status, assigned_to)')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('created_at', { ascending: false })
      .limit(200),
    admin
      .from('meta_event_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(250),
    admin
      .from('meta_capi_settings')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .maybeSingle(),
  ]);

  const eventsList = (events as MetaConversionEvent[]) || [];
  const logsByEvent: Record<string, MetaEventLog[]> = {};
  for (const log of (logs as MetaEventLog[]) || []) {
    if (!logsByEvent[log.conversion_event_id]) logsByEvent[log.conversion_event_id] = [];
    logsByEvent[log.conversion_event_id].push(log);
  }

  const summary = {
    pending: eventsList.filter((e) => e.status === 'pending').length,
    retrying: eventsList.filter((e) => e.status === 'retry_pending').length,
    accepted: eventsList.filter((e) => e.status === 'accepted' || e.status === 'sent').length,
    rejected: eventsList.filter((e) => e.status === 'rejected_permanent').length,
    internalRecorded: eventsList.filter((e) => e.status === 'internal_recorded').length,
    skipped: eventsList.filter((e) => e.status === 'skipped_ineligible').length,
  };

  return {
    summary,
    events: eventsList,
    logsByEvent,
    settings: (settings as MetaCapiSettings | null) ?? null,
  };
}

export async function runConversionQueueNowAction() {
  const auth = await requireVerifiedAdmin();
  const res = await processMetaConversionQueue({
    batchSize: 30,
    workerId: `manual-${auth.user.id.slice(0, 8)}`,
    triggerSource: 'manual',
    triggeredBy: auth.user.id,
  });
  revalidatePath('/advertising/conversiones');
  revalidatePath('/advertising/integraciones');
  return { success: true, ...res };
}

export async function requeueConversionEventAction(eventId: string) {
  await requireVerifiedAdmin();
  const res = await requeueSingleConversionEvent(eventId);
  revalidatePath('/advertising/conversiones');
  return res;
}

/**
 * 8. INTEGRACIONES Y SALUD (Solo Admin)
 */
export async function getIntegrationsPanelDataAction(): Promise<{
  health: MetaIntegrationHealthSnapshot;
  assets: MetaAssetPublic[];
  adAccounts: MetaAdAccount[];
  recentWebhooks: MetaWebhookEvent[];
  cronStatus: MetaSupabaseCronStatus;
}> {
  await requireVerifiedAdmin();
  const health = await getMetaIntegrationHealth();

  if (!health.env.hasSupabaseServiceRole) {
    const cronStatus = await getMetaSupabaseCronStatus();
    return { health, assets: [], adAccounts: [], recentWebhooks: [], cronStatus };
  }

  const admin = createAdminClient();
  const [{ assets, adAccounts }, { data: webhooks }, cronStatus] = await Promise.all([
    listMetaAssetsAndAccounts(),
    admin
      .from('meta_webhook_events')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('received_at', { ascending: false })
      .limit(30),
    getMetaSupabaseCronStatus(),
  ]);

  return {
    health,
    assets,
    adAccounts,
    recentWebhooks: (webhooks as MetaWebhookEvent[]) || [],
    cronStatus,
  };
}

export async function activateSupabaseCronJobsAction(customBaseUrl?: string) {
  await requireVerifiedAdmin();
  const res = await activateMetaSupabaseCronJobs(customBaseUrl);
  revalidatePath('/advertising/integraciones');
  return res;
}

export async function pauseSupabaseCronJobsAction() {
  await requireVerifiedAdmin();
  const res = await pauseMetaSupabaseCronJobs();
  revalidatePath('/advertising/integraciones');
  return res;
}

export async function connectSystemUserTokenAction(rawToken: string, businessName?: string) {
  const auth = await requireVerifiedAdmin();
  try {
    const res = await connectWithMetaSystemUserToken({
      rawToken,
      userId: auth.user.id,
      businessName,
    });
    revalidatePath('/advertising/integraciones');
    revalidatePath('/advertising');
    return { success: true, assetsSummary: res.assetsSummary };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error conectando System User Token.',
    };
  }
}

export async function disconnectMetaAction() {
  await requireVerifiedAdmin();
  await disconnectMetaConnection();
  revalidatePath('/advertising/integraciones');
  revalidatePath('/advertising');
  return { success: true };
}

export async function verifyMetaTokenHealthAction() {
  await requireVerifiedAdmin();
  const res = await verifyActiveTokenHealth();
  revalidatePath('/advertising/integraciones');
  return { success: true, ...res };
}

export async function refreshMetaAssetsAction() {
  await requireVerifiedAdmin();
  try {
    const res = await refreshMetaAssetsFromActiveConnection();
    revalidatePath('/advertising/integraciones');
    return { success: true, ...res };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudieron actualizar los activos.',
    };
  }
}

export async function toggleAdAccountSelectionAction(adAccountId: string, isSelected: boolean) {
  await requireVerifiedAdmin();
  const admin = createAdminClient();
  const { error } = await admin
    .from('meta_ad_accounts')
    .update({ is_selected: isSelected })
    .eq('id', adAccountId);

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/integraciones');
  return { success: true };
}

export async function subscribePageWebhookAction(metaPageId: string) {
  await requireVerifiedAdmin();
  try {
    const res = await subscribeMetaPageToLeadgen(metaPageId);
    revalidatePath('/advertising/integraciones');
    return { success: true, ...res };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo suscribir la página al webhook.',
    };
  }
}

export async function triggerManualSyncAction(
  job: 'campaigns' | 'insights_recent' | 'insights_historical' | 'lead_backfill'
) {
  const auth = await requireVerifiedAdmin();
  try {
    if (job === 'campaigns') {
      const res = await syncMetaCampaignHierarchy({
        triggerSource: 'manual',
        triggeredBy: auth.user.id,
      });
      revalidatePath('/advertising');
      revalidatePath('/advertising/campanas');
      revalidatePath('/advertising/integraciones');
      return { success: true, summary: `${res.campaignsUpserted} campañas, ${res.adSetsUpserted} conjuntos, ${res.adsUpserted} anuncios.` };
    }
    if (job === 'insights_recent' || job === 'insights_historical') {
      const res = await syncMetaAdsInsights({
        mode: job === 'insights_historical' ? 'historical' : 'recent',
        triggerSource: 'manual',
        triggeredBy: auth.user.id,
      });
      revalidatePath('/advertising');
      revalidatePath('/advertising/campanas');
      revalidatePath('/advertising/integraciones');
      return { success: true, summary: `${res.rowsUpserted} registros diarios (${res.dateRange.since} a ${res.dateRange.until}).` };
    }
    const res = await runMetaLeadsBackfill({
      lookbackDays: 7,
      triggerSource: 'manual',
      triggeredBy: auth.user.id,
    });
    revalidatePath('/advertising/leads');
    revalidatePath('/advertising/integraciones');
    return {
      success: true,
      summary: `${res.leadsIngested} leads recuperados, ${res.duplicatesSkipped} duplicados omitidos.`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error ejecutando sincronización manual.',
    };
  }
}

/**
 * 9. CONFIGURACIÓN (CAPI CRM, Mapeo de Embudo, Turnos de Asesores, LOPDP) — Solo Admin
 */
export async function getAdvertisingConfigDataAction() {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const [{ data: settings }, { data: stages }, { data: profiles }, { data: rotations }] =
    await Promise.all([
      admin.from('meta_capi_settings').select('*').eq('workspace_key', DEFAULT_WORKSPACE_KEY).maybeSingle(),
      admin
        .from('meta_funnel_stages')
        .select('*')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .order('stage_order', { ascending: true }),
      admin
        .from('profiles')
        .select('id, full_name, email, role')
        .in('role', ['admin', 'comercial'])
        .order('full_name', { ascending: true }),
      admin
        .from('meta_advisor_rotation')
        .select('*')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .order('rotation_order', { ascending: true }),
    ]);

  const rotationByProfile = new Map(
    ((rotations as MetaAdvisorRotation[]) || []).map((r) => [r.profile_id, r])
  );

  const advisorsPool = (profiles || []).map((p) => {
    const existing = rotationByProfile.get(p.id);
    return {
      profile_id: p.id,
      full_name: p.full_name || p.email?.split('@')[0] || 'Asesor',
      email: p.email,
      role: p.role,
      is_active: existing ? existing.is_active : false,
      rotation_order: existing ? existing.rotation_order : 100,
      assigned_count: existing ? existing.assigned_count : 0,
      last_assigned_at: existing?.last_assigned_at || null,
    };
  });

  return {
    settings: (settings as MetaCapiSettings | null) ?? null,
    stages: (stages as MetaFunnelStage[]) || [],
    advisorsPool,
  };
}

export async function updateCapiSettingsAction(payload: {
  dataset_id: string | null;
  lead_event_source: string;
  is_enabled: boolean;
  test_mode: boolean;
  test_event_code: string | null;
  send_hashed_pii: boolean;
  campaigns_sync_interval_min: number;
  insights_sync_interval_min: number;
  backfill_interval_min: number;
  max_daily_budget_usd?: number;
  max_lifetime_budget_usd?: number;
  target_cpl_usd?: number;
  allow_meta_writes?: boolean;
}) {
  const auth = await requireVerifiedAdmin();
  const admin = createAdminClient();

  if (payload.is_enabled && (!payload.dataset_id || !/^\d{5,25}$/.test(payload.dataset_id.trim()))) {
    return {
      success: false,
      error: 'Para activar Conversions API para CRM debes ingresar un Dataset ID numérico válido de Meta.',
    };
  }

  const updateRow: Record<string, unknown> = {
    dataset_id: payload.dataset_id?.trim() || null,
    lead_event_source: payload.lead_event_source.trim() || 'RSD Solutions CRM',
    is_enabled: payload.is_enabled,
    test_mode: payload.test_mode,
    test_event_code: payload.test_event_code?.trim() || null,
    send_hashed_pii: payload.send_hashed_pii,
    campaigns_sync_interval_min: Math.max(5, Number(payload.campaigns_sync_interval_min) || 30),
    insights_sync_interval_min: Math.max(5, Number(payload.insights_sync_interval_min) || 30),
    backfill_interval_min: Math.max(5, Number(payload.backfill_interval_min) || 30),
    updated_by: auth.user.id,
  };

  if (payload.max_daily_budget_usd !== undefined) {
    updateRow.max_daily_budget_usd = Math.max(1, Math.min(10000, Number(payload.max_daily_budget_usd) || 50));
  }
  if (payload.max_lifetime_budget_usd !== undefined) {
    updateRow.max_lifetime_budget_usd = Math.max(5, Math.min(100000, Number(payload.max_lifetime_budget_usd) || 1500));
  }
  if (payload.target_cpl_usd !== undefined) {
    updateRow.target_cpl_usd = Math.max(0.5, Math.min(500, Number(payload.target_cpl_usd) || 5));
  }
  if (payload.allow_meta_writes !== undefined) {
    updateRow.allow_meta_writes = Boolean(payload.allow_meta_writes);
  }

  const { error } = await admin
    .from('meta_capi_settings')
    .update(updateRow)
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY);

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/configuracion');
  revalidatePath('/advertising/conversiones');
  revalidatePath('/advertising/campanas');
  revalidatePath('/advertising/estrategias');
  return { success: true };
}

export async function updateFunnelStageAction(
  stageId: string,
  updates: {
    meta_event_name: string;
    is_enabled: boolean;
    send_value: boolean;
    max_days_from_lead: number;
  }
) {
  await requireVerifiedAdmin();
  const cleanName = updates.meta_event_name.trim();
  if (!/^[A-Za-z0-9_ -]{2,64}$/.test(cleanName)) {
    return {
      success: false,
      error: 'Nombre de evento Meta inválido (usa solo letras, números, guiones o guiones bajos).',
    };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from('meta_funnel_stages')
    .update({
      meta_event_name: cleanName,
      is_enabled: updates.is_enabled,
      send_value: updates.send_value,
      max_days_from_lead: Math.max(1, Math.min(90, Number(updates.max_days_from_lead) || 28)),
    })
    .eq('id', stageId);

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/configuracion');
  return { success: true };
}

export async function updateAdvisorRotationAction(
  profileId: string,
  isActive: boolean,
  rotationOrder: number
) {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const { error } = await admin.from('meta_advisor_rotation').upsert(
    {
      profile_id: profileId,
      workspace_key: DEFAULT_WORKSPACE_KEY,
      is_active: isActive,
      rotation_order: Math.max(1, Number(rotationOrder) || 100),
    },
    { onConflict: 'profile_id' }
  );

  if (error) return { success: false, error: error.message };
  revalidatePath('/advertising/configuracion');
  return { success: true };
}

export async function anonymizeLeadLopdpAction(leadId: string) {
  await requireVerifiedAdmin();
  const res = await anonymizeLeadMetaDataForLopdp(leadId);
  revalidatePath('/advertising/leads');
  revalidatePath('/advertising/conversiones');
  return res;
}
