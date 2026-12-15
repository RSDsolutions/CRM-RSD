import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import {
  DEFAULT_MAX_DAILY_BUDGET_USD,
  DEFAULT_MAX_LIFETIME_BUDGET_USD,
  DEFAULT_TARGET_CPL_USD,
} from '@/lib/meta/marketing-guardrails';
import {
  filterDocumentsForRole,
  type MarketingSyncPayload,
} from '@/lib/marketing/hub-schema';
import type {
  MarketingHubDocStatus,
  MarketingHubDocument,
  MarketingHubSyncRun,
  MetaMarketingStrategy,
  UserRole,
} from '@/types/database.types';

export interface MarketingHubLivePulse {
  metaSpendUsd: number;
  metaImpressions: number;
  metaClicks: number;
  metaCtrPct: number;
  metaWaConversations: number;
  metaFormLeads: number;
  insightsMinDate: string | null;
  insightsMaxDate: string | null;
  activeCampaignsCount: number;
  crmLeadsTotal: number;
  crmMetaLeads: number;
  crmDemosTotal: number;
  crmClientsTotal: number;
  openSuggestionsCount: number;
  strategiesCount: number;
  capiDatasetId: string | null;
  capiEnabled: boolean;
  capiTestMode: boolean;
  allowMetaWrites: boolean;
  maxDailyBudgetUsd: number;
  maxLifetimeBudgetUsd: number;
  targetCplUsd: number;
}

export interface MarketingHubOverviewData {
  role: UserRole;
  documents: MarketingHubDocument[];
  syncRuns: MarketingHubSyncRun[];
  strategies: MetaMarketingStrategy[];
  pulse: MarketingHubLivePulse;
}

function extractWhatsAppConversations(actions: unknown): number {
  if (!Array.isArray(actions)) return 0;
  let total = 0;
  for (const item of actions) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { action_type?: unknown; value?: unknown };
    if (rec.action_type === 'onsite_conversion.messaging_conversation_started_7d') {
      const n = Number(rec.value ?? 0);
      if (Number.isFinite(n)) total += n;
    }
  }
  return total;
}

export async function getMarketingHubOverview(
  role: UserRole
): Promise<MarketingHubOverviewData> {
  const admin = createAdminClient();
  const isAdmin = role === 'admin';

  const [
    docsRes,
    runsRes,
    strategiesRes,
    suggestionsCountRes,
    campaignsRes,
    insightsRes,
    leadsRes,
    demosCountRes,
    clientsCountRes,
    capiRes,
  ] = await Promise.all([
    admin
      .from('marketing_hub_documents')
      .select('*')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .order('display_order', { ascending: true })
      .order('updated_at', { ascending: false }),
    isAdmin
      ? admin
          .from('marketing_hub_sync_runs')
          .select('*')
          .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] as MarketingHubSyncRun[], error: null }),
    isAdmin
      ? admin
          .from('meta_marketing_strategies')
          .select('*')
          .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
          .order('updated_at', { ascending: false })
      : Promise.resolve({ data: [] as MetaMarketingStrategy[], error: null }),
    isAdmin
      ? admin
          .from('meta_marketing_suggestions')
          .select('id', { count: 'exact', head: true })
          .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
          .in('status', ['pending', 'approved'])
      : Promise.resolve({ count: 0, error: null }),
    admin
      .from('meta_campaigns')
      .select('id, status, effective_status')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY),
    admin
      .from('meta_insights_daily')
      .select('date_start, spend, impressions, clicks, leads_count, actions')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('entity_level', 'campaign'),
    admin.from('leads').select('id, meta_leadgen_id, source_platform'),
    admin.from('demos').select('id', { count: 'exact', head: true }),
    admin.from('clients').select('id', { count: 'exact', head: true }),
    admin
      .from('meta_capi_settings')
      .select(
        'dataset_id, is_enabled, test_mode, allow_meta_writes, max_daily_budget_usd, max_lifetime_budget_usd, target_cpl_usd'
      )
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .maybeSingle(),
  ]);

  const rawDocs = ((docsRes.data || []) as MarketingHubDocument[]).map((d) => ({
    ...d,
    highlights: Array.isArray(d.highlights) ? d.highlights : [],
    structured_data:
      d.structured_data && typeof d.structured_data === 'object' ? d.structured_data : {},
  }));

  const documents = filterDocumentsForRole(rawDocs, role);
  const syncRuns = (runsRes.data || []) as MarketingHubSyncRun[];
  const strategies = (strategiesRes.data || []) as MetaMarketingStrategy[];

  let metaSpendUsd = 0;
  let metaImpressions = 0;
  let metaClicks = 0;
  let metaFormLeads = 0;
  let metaWaConversations = 0;
  let insightsMinDate: string | null = null;
  let insightsMaxDate: string | null = null;

  for (const row of (insightsRes.data || []) as Array<{
    date_start: string | null;
    spend: number | string | null;
    impressions: number | null;
    clicks: number | null;
    leads_count: number | null;
    actions: unknown;
  }>) {
    metaSpendUsd += Number(row.spend || 0);
    metaImpressions += Number(row.impressions || 0);
    metaClicks += Number(row.clicks || 0);
    metaFormLeads += Number(row.leads_count || 0);
    metaWaConversations += extractWhatsAppConversations(row.actions);
    if (row.date_start) {
      if (!insightsMinDate || row.date_start < insightsMinDate) insightsMinDate = row.date_start;
      if (!insightsMaxDate || row.date_start > insightsMaxDate) insightsMaxDate = row.date_start;
    }
  }

  const campaignRows = (campaignsRes.data || []) as Array<{
    status: string | null;
    effective_status: string | null;
  }>;
  const activeCampaignsCount = campaignRows.filter(
    (c) => c.effective_status === 'ACTIVE' || c.status === 'ACTIVE'
  ).length;

  const leadRows = (leadsRes.data || []) as Array<{
    meta_leadgen_id: string | null;
    source_platform: string | null;
  }>;
  const crmMetaLeads = leadRows.filter(
    (l) => Boolean(l.meta_leadgen_id) || l.source_platform === 'meta_ads'
  ).length;

  const capi = capiRes.data;

  return {
    role,
    documents,
    syncRuns,
    strategies,
    pulse: {
      metaSpendUsd: Number(metaSpendUsd.toFixed(2)),
      metaImpressions,
      metaClicks,
      metaCtrPct:
        metaImpressions > 0 ? Number(((metaClicks / metaImpressions) * 100).toFixed(2)) : 0,
      metaWaConversations,
      metaFormLeads,
      insightsMinDate,
      insightsMaxDate,
      activeCampaignsCount,
      crmLeadsTotal: leadRows.length,
      crmMetaLeads,
      crmDemosTotal: demosCountRes.count ?? 0,
      crmClientsTotal: clientsCountRes.count ?? 0,
      openSuggestionsCount: suggestionsCountRes.count ?? 0,
      strategiesCount: strategies.length,
      capiDatasetId: capi?.dataset_id ?? null,
      capiEnabled: Boolean(capi?.is_enabled),
      capiTestMode: capi?.test_mode !== false,
      allowMetaWrites: capi?.allow_meta_writes !== false,
      maxDailyBudgetUsd: Number(capi?.max_daily_budget_usd ?? DEFAULT_MAX_DAILY_BUDGET_USD),
      maxLifetimeBudgetUsd: Number(
        capi?.max_lifetime_budget_usd ?? DEFAULT_MAX_LIFETIME_BUDGET_USD
      ),
      targetCplUsd: Number(capi?.target_cpl_usd ?? DEFAULT_TARGET_CPL_USD),
    },
  };
}

export interface MarketingHubSyncResult {
  syncRunId: string | null;
  docsUpserted: number;
  strategiesUpserted: number;
  suggestionsUpserted: number;
  changedSlugs: string[];
}

export async function upsertMarketingHubPayload(
  payload: MarketingSyncPayload
): Promise<MarketingHubSyncResult> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  const changedSlugs: string[] = [];

  try {
    let docsUpserted = 0;
    if (payload.documents.length > 0) {
      const slugs = payload.documents.map((d) => d.slug);
      const { data: existing } = await admin
        .from('marketing_hub_documents')
        .select('slug, content_hash')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .in('slug', slugs);

      const existingHashes = new Map(
        ((existing || []) as Array<{ slug: string; content_hash: string | null }>).map((e) => [
          e.slug,
          e.content_hash,
        ])
      );

      const rows = payload.documents.map((doc) => {
        if (!doc.content_hash || existingHashes.get(doc.slug) !== doc.content_hash) {
          changedSlugs.push(doc.slug);
        }
        return {
          workspace_key: DEFAULT_WORKSPACE_KEY,
          slug: doc.slug,
          section_key: doc.section_key,
          title: doc.title,
          subtitle: doc.subtitle ?? null,
          summary: doc.summary ?? null,
          source_path: doc.source_path ?? null,
          version_label: doc.version_label,
          status: doc.status,
          owner_agent: doc.owner_agent ?? null,
          highlights: doc.highlights,
          structured_data: doc.structured_data,
          content_markdown: doc.content_markdown,
          content_hash: doc.content_hash ?? null,
          display_order: doc.display_order,
          last_synced_at: nowIso,
          synced_from: payload.sync_source,
        };
      });

      const { error: docErr } = await admin
        .from('marketing_hub_documents')
        .upsert(rows, { onConflict: 'workspace_key,slug' });
      if (docErr) throw new Error(`Error guardando documentos Hub: ${docErr.message}`);
      docsUpserted = rows.length;
    }

    let strategiesUpserted = 0;
    for (const s of payload.strategies) {
      const { data: existingStrat } = await admin
        .from('meta_marketing_strategies')
        .select('id')
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .eq('ide_slug', s.ide_slug)
        .maybeSingle();

      const body = {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        ide_slug: s.ide_slug,
        title: s.title,
        service_line: s.service_line,
        status: s.status,
        objective: s.objective,
        priority: s.priority,
        target_audience: s.target_audience ?? null,
        value_proposition: s.value_proposition ?? null,
        hooks_and_copies: s.hooks_and_copies ?? null,
        hypothesis: s.hypothesis ?? null,
        learnings: s.learnings ?? null,
        monthly_budget_usd: s.monthly_budget_usd ?? null,
        target_cpl_usd: s.target_cpl_usd ?? null,
        linked_meta_campaign_ids: s.linked_meta_campaign_ids,
      };

      if (existingStrat?.id) {
        const { error } = await admin
          .from('meta_marketing_strategies')
          .update(body)
          .eq('id', existingStrat.id);
        if (error) throw new Error(`Error actualizando estrategia ${s.ide_slug}: ${error.message}`);
      } else {
        const { error } = await admin.from('meta_marketing_strategies').insert(body);
        if (error) throw new Error(`Error creando estrategia ${s.ide_slug}: ${error.message}`);
      }
      strategiesUpserted++;
    }

    let suggestionsUpserted = 0;
    for (const sg of payload.suggestions) {
      if (sg.dedupe_key) {
        const { data: openDup } = await admin
          .from('meta_marketing_suggestions')
          .select('id')
          .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
          .eq('dedupe_key', sg.dedupe_key)
          .in('status', ['pending', 'approved'])
          .maybeSingle();

        if (openDup?.id) {
          const { error } = await admin
            .from('meta_marketing_suggestions')
            .update({
              category: sg.category,
              severity: sg.severity,
              title: sg.title,
              rationale: sg.rationale,
              recommended_action_type: sg.recommended_action_type,
              target_entity_type: sg.target_entity_type ?? null,
              target_meta_id: sg.target_meta_id ?? null,
              target_entity_name: sg.target_entity_name ?? null,
              action_payload: sg.action_payload,
              metrics_snapshot: sg.metrics_snapshot,
            })
            .eq('id', openDup.id);
          if (error) throw new Error(`Error actualizando sugerencia ${sg.title}: ${error.message}`);
          suggestionsUpserted++;
          continue;
        }
      }

      const { error } = await admin.from('meta_marketing_suggestions').insert({
        workspace_key: DEFAULT_WORKSPACE_KEY,
        source: 'manual',
        category: sg.category,
        severity: sg.severity,
        title: sg.title,
        rationale: sg.rationale,
        recommended_action_type: sg.recommended_action_type,
        target_entity_type: sg.target_entity_type ?? null,
        target_meta_id: sg.target_meta_id ?? null,
        target_entity_name: sg.target_entity_name ?? null,
        action_payload: sg.action_payload,
        metrics_snapshot: sg.metrics_snapshot,
        dedupe_key: sg.dedupe_key ?? null,
        status: 'pending',
      });
      if (error) throw new Error(`Error creando sugerencia ${sg.title}: ${error.message}`);
      suggestionsUpserted++;
    }

    const { data: runRow } = await admin
      .from('marketing_hub_sync_runs')
      .insert({
        workspace_key: DEFAULT_WORKSPACE_KEY,
        sync_source: payload.sync_source,
        release_label: payload.release_label,
        notes: payload.notes ?? null,
        docs_upserted: docsUpserted,
        strategies_upserted: strategiesUpserted,
        suggestions_upserted: suggestionsUpserted,
        changed_slugs: changedSlugs,
        status: 'succeeded',
      })
      .select('id')
      .maybeSingle();

    return {
      syncRunId: runRow?.id ?? null,
      docsUpserted,
      strategiesUpserted,
      suggestionsUpserted,
      changedSlugs,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido sincronizando Hub';
    await admin.from('marketing_hub_sync_runs').insert({
      workspace_key: DEFAULT_WORKSPACE_KEY,
      sync_source: payload.sync_source,
      release_label: payload.release_label,
      notes: payload.notes ?? null,
      status: 'failed',
      error_message: message.slice(0, 500),
    });
    throw err;
  }
}

export async function updateMarketingHubDocumentStatus(
  id: string,
  status: MarketingHubDocStatus,
  actorUserId: string
): Promise<void> {
  const admin = createAdminClient();
  const isApproved = status === 'aprobado' || status === 'activo';
  const { error } = await admin
    .from('marketing_hub_documents')
    .update({
      status,
      approved_by: isApproved ? actorUserId : null,
      approved_at: isApproved ? new Date().toISOString() : null,
    })
    .eq('id', id)
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY);

  if (error) {
    throw new Error(`No se pudo actualizar el estado del documento: ${error.message}`);
  }
}
