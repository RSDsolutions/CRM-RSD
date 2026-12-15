import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import {
  DEFAULT_MAX_DAILY_BUDGET_USD,
  DEFAULT_TARGET_CPL_USD,
} from './marketing-guardrails';
import {
  updateMetaAdInApi,
  updateMetaAdSetInApi,
  updateMetaCampaignInApi,
} from './marketing-write';
import type {
  MetaCampaignAttributionRow,
  MetaMarketingStrategy,
  MetaMarketingSuggestion,
  MetaSuggestionActionType,
  MetaSuggestionCategory,
  MetaSuggestionSeverity,
} from '@/types/database.types';

export interface CandidateSuggestion {
  category: MetaSuggestionCategory;
  severity: MetaSuggestionSeverity;
  title: string;
  rationale: string;
  recommended_action_type: MetaSuggestionActionType;
  target_entity_type: 'campaign' | 'adset' | 'ad' | 'strategy' | 'account';
  target_meta_id: string | null;
  target_entity_name: string | null;
  action_payload: Record<string, unknown>;
  metrics_snapshot: Record<string, unknown>;
  dedupe_key: string;
}

export interface OptimizationRuleInput {
  targetCplUsd: number;
  maxDailyBudgetUsd: number;
  campaigns: Array<{
    meta_campaign_id: string;
    name: string;
    status: string | null;
    effective_status: string | null;
    daily_budget: number | null;
    meta_spend: number;
    meta_impressions: number;
    meta_clicks: number;
    meta_leads: number;
    crm_leads: number;
    crm_qualified: number;
    crm_demos: number;
    crm_clients: number;
    crm_collected_revenue: number;
  }>;
  ads: Array<{
    meta_ad_id: string;
    name: string;
    campaign_name: string;
    effective_status: string | null;
    spend: number;
    impressions: number;
    clicks: number;
    avg_frequency: number;
    leads: number;
  }>;
}

/**
 * Motor determinista de reglas basado exclusivamente en métricas reales de Meta + CRM.
 * 100 % puro y testeable unitariamente (sin respuestas inventadas).
 */
export function evaluateOptimizationRules(input: OptimizationRuleInput): CandidateSuggestion[] {
  const suggestions: CandidateSuggestion[] = [];
  const targetCpl = Math.max(0.5, input.targetCplUsd || DEFAULT_TARGET_CPL_USD);
  const maxDaily = Math.max(1, input.maxDailyBudgetUsd || DEFAULT_MAX_DAILY_BUDGET_USD);

  const activeCampaigns = input.campaigns.filter(
    (c) => (c.effective_status || c.status) === 'ACTIVE'
  );

  if (input.campaigns.length > 0 && activeCampaigns.length === 0) {
    suggestions.push({
      category: 'activacion',
      severity: 'info',
      title: 'No hay campañas activas en este momento',
      rationale: `Se detectaron ${input.campaigns.length} campañas sincronizadas pero ninguna está en estado ACTIVE. Revisa tus estrategias en borrador o activa una campaña validada para mantener flujo constante de prospectos.`,
      recommended_action_type: 'create_campaign_draft',
      target_entity_type: 'account',
      target_meta_id: null,
      target_entity_name: 'Cuenta publicitaria RSD',
      action_payload: {},
      metrics_snapshot: { total_campaigns: input.campaigns.length, active_campaigns: 0 },
      dedupe_key: 'account:no_active_campaigns',
    });
  }

  for (const c of input.campaigns) {
    const isActive = (c.effective_status || c.status) === 'ACTIVE';
    const totalLeads = Math.max(c.crm_leads, c.meta_leads);
    const cpl = totalLeads > 0 ? c.meta_spend / totalLeads : null;
    const roas = c.meta_spend > 0 ? c.crm_collected_revenue / c.meta_spend : null;
    const spendWithoutLeadsThreshold = Math.max(targetCpl * 2, 10);

    // Regla 1: Gasto activo sin leads
    if (isActive && c.meta_spend >= spendWithoutLeadsThreshold && totalLeads === 0) {
      suggestions.push({
        category: 'pausa',
        severity: 'critica',
        title: `Pausar campaña sin leads: ${c.name}`,
        rationale: `La campaña lleva $${c.meta_spend.toFixed(2)} USD invertidos con 0 leads registrados (umbral configurado: $${spendWithoutLeadsThreshold.toFixed(2)} USD). Pausar evita fuga de presupuesto mientras revisas creativo, oferta o formulario.`,
        recommended_action_type: 'pause_campaign',
        target_entity_type: 'campaign',
        target_meta_id: c.meta_campaign_id,
        target_entity_name: c.name,
        action_payload: { next_status: 'PAUSED' },
        metrics_snapshot: {
          spend: c.meta_spend,
          impressions: c.meta_impressions,
          clicks: c.meta_clicks,
          leads: 0,
        },
        dedupe_key: `campaign:spend_no_leads:${c.meta_campaign_id}`,
      });
      continue;
    }

    // Regla 2: CPL elevado en campaña activa
    if (isActive && cpl !== null && totalLeads >= 3 && cpl > targetCpl * 1.6) {
      const currentDaily = Number(c.daily_budget || 0);
      const canCutBudget = currentDaily >= 2;
      const recommendedBudget = canCutBudget
        ? Math.max(1, Number((currentDaily * 0.75).toFixed(2)))
        : null;

      suggestions.push({
        category: canCutBudget ? 'presupuesto' : 'pausa',
        severity: cpl > targetCpl * 2.5 ? 'critica' : 'alta',
        title: canCutBudget
          ? `Reducir presupuesto (-25%) por CPL alto: ${c.name}`
          : `Revisar o pausar campaña por CPL alto: ${c.name}`,
        rationale: `CPL actual de $${cpl.toFixed(2)} USD frente a tu meta de $${targetCpl.toFixed(2)} USD (${totalLeads} leads con $${c.meta_spend.toFixed(2)} USD invertidos). ${
          canCutBudget && recommendedBudget
            ? `Se sugiere ajustar el presupuesto diario de $${currentDaily.toFixed(2)} a $${recommendedBudget.toFixed(2)} USD mientras pruebas nuevos ángulos.`
            : 'Se sugiere pausar y renovar creativos o segmentación.'
        }`,
        recommended_action_type: canCutBudget ? 'update_campaign_budget' : 'pause_campaign',
        target_entity_type: 'campaign',
        target_meta_id: c.meta_campaign_id,
        target_entity_name: c.name,
        action_payload: canCutBudget
          ? { current_daily_budget: currentDaily, new_daily_budget: recommendedBudget }
          : { next_status: 'PAUSED' },
        metrics_snapshot: {
          spend: c.meta_spend,
          leads: totalLeads,
          cpl: Number(cpl.toFixed(2)),
          target_cpl: targetCpl,
        },
        dedupe_key: `campaign:high_cpl:${c.meta_campaign_id}`,
      });
    }

    // Regla 3: Campaña ganadora lista para escalar (+20 % dentro del tope de seguridad)
    if (
      isActive &&
      ((cpl !== null && totalLeads >= 3 && cpl <= targetCpl * 0.85) ||
        (c.crm_clients >= 1 && roas !== null && roas >= 2))
    ) {
      const currentDaily = Number(c.daily_budget || 0);
      if (currentDaily >= 1) {
        const nextDaily = Math.min(maxDaily, Number((currentDaily * 1.2).toFixed(2)));
        if (nextDaily > currentDaily) {
          suggestions.push({
            category: 'presupuesto',
            severity: 'media',
            title: `Escalar +20% campaña ganadora: ${c.name}`,
            rationale: `Rendimiento sobresaliente: ${totalLeads} leads${
              cpl !== null ? ` a $${cpl.toFixed(2)} CPL (meta $${targetCpl.toFixed(2)})` : ''
            }${c.crm_clients > 0 ? ` y ${c.crm_clients} cliente(s) convertido(s)` : ''}. Incrementar de $${currentDaily.toFixed(2)} a $${nextDaily.toFixed(2)} USD/día respeta tu tope de seguridad ($${maxDaily.toFixed(2)}/día) y evita reiniciar abruptamente la fase de aprendizaje.`,
            recommended_action_type: 'update_campaign_budget',
            target_entity_type: 'campaign',
            target_meta_id: c.meta_campaign_id,
            target_entity_name: c.name,
            action_payload: { current_daily_budget: currentDaily, new_daily_budget: nextDaily },
            metrics_snapshot: {
              spend: c.meta_spend,
              leads: totalLeads,
              cpl: cpl !== null ? Number(cpl.toFixed(2)) : null,
              crm_clients: c.crm_clients,
              roas: roas !== null ? Number(roas.toFixed(2)) : null,
            },
            dedupe_key: `campaign:scale_winner:${c.meta_campaign_id}`,
          });
        }
      }
    }

    // Regla 4: Fuga en el embudo comercial CRM (leads captados sin avanzar a calificación/demo)
    if (c.crm_leads >= 5 && c.crm_qualified === 0 && c.crm_demos === 0) {
      suggestions.push({
        category: 'embudo',
        severity: 'media',
        title: `Calidad/seguimiento comercial bajo en: ${c.name}`,
        rationale: `Esta campaña captó ${c.crm_leads} leads en el CRM pero 0 avanzaron a Diagnóstico o Demo. Revisa si el formulario instantáneo necesita una pregunta de calificación (tipo de negocio o presupuesto) o si el tiempo de primer contacto está superando los 15 minutos.`,
        recommended_action_type: 'manual_note',
        target_entity_type: 'campaign',
        target_meta_id: c.meta_campaign_id,
        target_entity_name: c.name,
        action_payload: {},
        metrics_snapshot: {
          crm_leads: c.crm_leads,
          crm_qualified: c.crm_qualified,
          crm_demos: c.crm_demos,
        },
        dedupe_key: `campaign:crm_funnel_drop:${c.meta_campaign_id}`,
      });
    }
  }

  // Regla 5: Fatiga creativa en anuncios activos
  for (const ad of input.ads) {
    if (ad.effective_status !== 'ACTIVE') continue;
    const ctr = ad.impressions > 0 ? (ad.clicks / ad.impressions) * 100 : 0;
    if (ad.impressions >= 1500 && ad.avg_frequency >= 3.2 && ctr < 1.0) {
      suggestions.push({
        category: 'creativo',
        severity: 'alta',
        title: `Fatiga creativa detectada en anuncio: ${ad.name}`,
        rationale: `Frecuencia promedio de ${ad.avg_frequency.toFixed(2)} con CTR bajo (${ctr.toFixed(2)}%) en ${ad.impressions.toLocaleString('es-EC')} impresiones (campaña "${ad.campaign_name}"). Se recomienda pausar este anuncio y rotar un nuevo hook o imagen desde /advertising/anuncios.`,
        recommended_action_type: 'pause_ad',
        target_entity_type: 'ad',
        target_meta_id: ad.meta_ad_id,
        target_entity_name: ad.name,
        action_payload: { next_status: 'PAUSED' },
        metrics_snapshot: {
          impressions: ad.impressions,
          clicks: ad.clicks,
          ctr: Number(ctr.toFixed(2)),
          frequency: Number(ad.avg_frequency.toFixed(2)),
          spend: ad.spend,
        },
        dedupe_key: `ad:creative_fatigue:${ad.meta_ad_id}`,
      });
    }
  }

  return suggestions;
}

/**
 * Ejecuta el motor de reglas sobre los datos reales sincronizados de Supabase y persiste
 * sugerencias nuevas sin duplicar sugerencias abiertas existentes.
 */
export async function generateAndPersistMarketingSuggestions(params: {
  actorUserId: string;
  workspaceKey?: string;
}) {
  const workspaceKey = params.workspaceKey || DEFAULT_WORKSPACE_KEY;
  const admin = createAdminClient();

  const [
    { data: settings },
    { data: attrRows },
    { data: adsRows },
    { data: adInsights },
    { data: openSuggestions },
  ] = await Promise.all([
    admin
      .from('meta_capi_settings')
      .select('target_cpl_usd, max_daily_budget_usd')
      .eq('workspace_key', workspaceKey)
      .maybeSingle(),
    admin.from('v_meta_campaign_attribution').select('*'),
    admin
      .from('meta_ads')
      .select('meta_ad_id, name, effective_status, meta_campaign_id')
      .eq('workspace_key', workspaceKey),
    admin
      .from('meta_insights_daily')
      .select('meta_ad_id, spend, impressions, clicks, frequency, meta_leads_count')
      .eq('workspace_key', workspaceKey)
      .eq('entity_level', 'ad'),
    admin
      .from('meta_marketing_suggestions')
      .select('dedupe_key')
      .eq('workspace_key', workspaceKey)
      .in('status', ['pending', 'approved'])
      .not('dedupe_key', 'is', null),
  ]);

  const campaigns = ((attrRows as MetaCampaignAttributionRow[]) || []).map((r) => ({
    meta_campaign_id: r.meta_campaign_id,
    name: r.name,
    status: r.status,
    effective_status: r.effective_status,
    daily_budget: r.daily_budget ? Number(r.daily_budget) : null,
    meta_spend: Number(r.meta_spend || 0),
    meta_impressions: Number(r.meta_impressions || 0),
    meta_clicks: Number(r.meta_clicks || 0),
    meta_leads: Number(r.meta_leads || 0),
    crm_leads: Number(r.crm_leads || 0),
    crm_qualified: Number(r.crm_qualified || 0),
    crm_demos: Number(r.crm_demos || 0),
    crm_clients: Number(r.crm_clients || 0),
    crm_collected_revenue: Number(r.crm_collected_revenue || 0),
  }));

  const campaignNameMap = new Map(campaigns.map((c) => [c.meta_campaign_id, c.name]));
  const adAgg = new Map<
    string,
    { spend: number; impressions: number; clicks: number; freqSum: number; freqCount: number; leads: number }
  >();
  for (const row of adInsights || []) {
    const id = row.meta_ad_id as string | null;
    if (!id) continue;
    const prev = adAgg.get(id) || {
      spend: 0,
      impressions: 0,
      clicks: 0,
      freqSum: 0,
      freqCount: 0,
      leads: 0,
    };
    prev.spend += Number(row.spend || 0);
    prev.impressions += Number(row.impressions || 0);
    prev.clicks += Number(row.clicks || 0);
    if (row.frequency !== null && row.frequency !== undefined) {
      prev.freqSum += Number(row.frequency || 0);
      prev.freqCount += 1;
    }
    prev.leads += Number(row.meta_leads_count || 0);
    adAgg.set(id, prev);
  }

  const ads = (adsRows || []).map((a) => {
    const agg = adAgg.get(a.meta_ad_id) || {
      spend: 0,
      impressions: 0,
      clicks: 0,
      freqSum: 0,
      freqCount: 0,
      leads: 0,
    };
    return {
      meta_ad_id: a.meta_ad_id as string,
      name: a.name as string,
      campaign_name: campaignNameMap.get(a.meta_campaign_id as string) || (a.meta_campaign_id as string),
      effective_status: (a.effective_status as string | null) || null,
      spend: agg.spend,
      impressions: agg.impressions,
      clicks: agg.clicks,
      avg_frequency: agg.freqCount > 0 ? agg.freqSum / agg.freqCount : 0,
      leads: agg.leads,
    };
  });

  const candidates = evaluateOptimizationRules({
    targetCplUsd: Number(settings?.target_cpl_usd ?? DEFAULT_TARGET_CPL_USD),
    maxDailyBudgetUsd: Number(settings?.max_daily_budget_usd ?? DEFAULT_MAX_DAILY_BUDGET_USD),
    campaigns,
    ads,
  });

  const existingKeys = new Set(
    (openSuggestions || []).map((s) => s.dedupe_key as string).filter(Boolean)
  );
  const toInsert = candidates.filter((c) => !existingKeys.has(c.dedupe_key));

  if (toInsert.length > 0) {
    await admin.from('meta_marketing_suggestions').insert(
      toInsert.map((c) => ({
        workspace_key: workspaceKey,
        source: 'auto_engine',
        category: c.category,
        severity: c.severity,
        title: c.title,
        rationale: c.rationale,
        recommended_action_type: c.recommended_action_type,
        target_entity_type: c.target_entity_type,
        target_meta_id: c.target_meta_id,
        target_entity_name: c.target_entity_name,
        action_payload: c.action_payload,
        metrics_snapshot: c.metrics_snapshot,
        dedupe_key: c.dedupe_key,
        status: 'pending',
        created_by: params.actorUserId,
      }))
    );
  }

  return {
    evaluated: candidates.length,
    inserted: toInsert.length,
    skippedDuplicates: candidates.length - toInsert.length,
  };
}

/**
 * Ejecuta una sugerencia accionable directamente en Meta Marketing API (solo tras confirmación explícita del admin).
 */
export async function applyMarketingSuggestionInMeta(params: {
  suggestionId: string;
  actorUserId: string;
}) {
  const admin = createAdminClient();
  const { data: row } = await admin
    .from('meta_marketing_suggestions')
    .select('*')
    .eq('id', params.suggestionId)
    .maybeSingle();

  const suggestion = row as MetaMarketingSuggestion | null;
  if (!suggestion) {
    return { success: false, error: 'Sugerencia no encontrada.' };
  }
  if (suggestion.status === 'applied') {
    return { success: false, error: 'Esta sugerencia ya fue aplicada anteriormente.' };
  }

  const targetId = suggestion.target_meta_id;
  const payload = suggestion.action_payload || {};
  let execResult: { success: boolean; error?: string } = {
    success: false,
    error: 'Esta sugerencia es de tipo estratégico/manual y no tiene acción automática en Meta.',
  };

  switch (suggestion.recommended_action_type) {
    case 'pause_campaign':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de campaña.' };
      execResult = await updateMetaCampaignInApi({
        actorUserId: params.actorUserId,
        metaCampaignId: targetId,
        status: 'PAUSED',
        suggestionId: suggestion.id,
      });
      break;

    case 'activate_campaign':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de campaña.' };
      execResult = await updateMetaCampaignInApi({
        actorUserId: params.actorUserId,
        metaCampaignId: targetId,
        status: 'ACTIVE',
        suggestionId: suggestion.id,
      });
      break;

    case 'update_campaign_budget': {
      if (!targetId) return { success: false, error: 'Falta target_meta_id de campaña.' };
      const newDaily = Number(payload.new_daily_budget);
      if (!Number.isFinite(newDaily) || newDaily < 1) {
        return { success: false, error: 'La sugerencia no contiene un new_daily_budget válido.' };
      }
      execResult = await updateMetaCampaignInApi({
        actorUserId: params.actorUserId,
        metaCampaignId: targetId,
        dailyBudgetUsd: newDaily,
        suggestionId: suggestion.id,
      });
      break;
    }

    case 'pause_adset':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de conjunto.' };
      execResult = await updateMetaAdSetInApi({
        actorUserId: params.actorUserId,
        metaAdSetId: targetId,
        status: 'PAUSED',
        suggestionId: suggestion.id,
      });
      break;

    case 'activate_adset':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de conjunto.' };
      execResult = await updateMetaAdSetInApi({
        actorUserId: params.actorUserId,
        metaAdSetId: targetId,
        status: 'ACTIVE',
        suggestionId: suggestion.id,
      });
      break;

    case 'update_adset_budget': {
      if (!targetId) return { success: false, error: 'Falta target_meta_id de conjunto.' };
      const newDaily = Number(payload.new_daily_budget);
      if (!Number.isFinite(newDaily) || newDaily < 1) {
        return { success: false, error: 'La sugerencia no contiene un new_daily_budget válido.' };
      }
      execResult = await updateMetaAdSetInApi({
        actorUserId: params.actorUserId,
        metaAdSetId: targetId,
        dailyBudgetUsd: newDaily,
        suggestionId: suggestion.id,
      });
      break;
    }

    case 'pause_ad':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de anuncio.' };
      execResult = await updateMetaAdInApi({
        actorUserId: params.actorUserId,
        metaAdId: targetId,
        status: 'PAUSED',
        suggestionId: suggestion.id,
      });
      break;

    case 'activate_ad':
      if (!targetId) return { success: false, error: 'Falta target_meta_id de anuncio.' };
      execResult = await updateMetaAdInApi({
        actorUserId: params.actorUserId,
        metaAdId: targetId,
        status: 'ACTIVE',
        suggestionId: suggestion.id,
      });
      break;

    default:
      return execResult;
  }

  if (!execResult.success) {
    return execResult;
  }

  const nowIso = new Date().toISOString();
  await admin
    .from('meta_marketing_suggestions')
    .update({
      status: 'applied',
      decided_by: params.actorUserId,
      decided_at: nowIso,
      applied_at: nowIso,
    })
    .eq('id', suggestion.id);

  return { success: true };
}

/**
 * Construye un brief estratégico en Markdown con datos reales de Meta + CRM para iterar
 * estrategias directamente en sesiones de trabajo con IA o equipo comercial.
 */
export function buildStrategicMarkdownBrief(params: {
  strategies: MetaMarketingStrategy[];
  campaigns: MetaCampaignAttributionRow[];
  suggestions: MetaMarketingSuggestion[];
  targetCplUsd: number;
  maxDailyBudgetUsd: number;
}): string {
  const totalSpend = params.campaigns.reduce((s, c) => s + Number(c.meta_spend || 0), 0);
  const totalCrmLeads = params.campaigns.reduce((s, c) => s + Number(c.crm_leads || 0), 0);
  const totalMetaLeads = params.campaigns.reduce((s, c) => s + Number(c.meta_leads || 0), 0);
  const totalClients = params.campaigns.reduce((s, c) => s + Number(c.crm_clients || 0), 0);
  const totalRev = params.campaigns.reduce((s, c) => s + Number(c.crm_collected_revenue || 0), 0);

  const lines: string[] = [
    '# Contexto Estratégico de Marketing — RSD Solutions (Meta Ads + CRM)',
    `Fecha de corte: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    '## 1. Resumen de Rendimiento Real',
    `- Inversión acumulada Meta Ads: $${totalSpend.toFixed(2)} USD`,
    `- Leads Meta: ${totalMetaLeads} | Leads atribuidos en CRM: ${totalCrmLeads}`,
    `- Clientes convertidos: ${totalClients} | Ingresos cobrados atribuidos: $${totalRev.toFixed(2)} USD`,
    `- CPL objetivo configurado: $${params.targetCplUsd.toFixed(2)} USD | Tope diario de seguridad: $${params.maxDailyBudgetUsd.toFixed(2)} USD/día`,
    '',
    '## 2. Campañas Sincronizadas (Top por Inversión)',
  ];

  const sortedCamps = [...params.campaigns]
    .sort((a, b) => Number(b.meta_spend || 0) - Number(a.meta_spend || 0))
    .slice(0, 12);

  if (sortedCamps.length === 0) {
    lines.push('- Sin campañas sincronizadas todavía.');
  } else {
    for (const c of sortedCamps) {
      const leads = Math.max(Number(c.crm_leads || 0), Number(c.meta_leads || 0));
      const cpl = leads > 0 ? `$${(Number(c.meta_spend || 0) / leads).toFixed(2)}` : 'N/A';
      lines.push(
        `- **${c.name}** (${c.effective_status || c.status}, ID \`${c.meta_campaign_id}\`): Gasto $${Number(c.meta_spend || 0).toFixed(2)} | Leads ${leads} | CPL ${cpl} | Demos ${c.crm_demos} | Clientes ${c.crm_clients}`
      );
    }
  }

  lines.push('', '## 3. Estrategias Registradas en el CRM');
  if (params.strategies.length === 0) {
    lines.push('- Sin estrategias registradas aún.');
  } else {
    for (const s of params.strategies) {
      lines.push(
        `### ${s.title} [${s.status} · Prioridad ${s.priority}]`,
        `- Línea de servicio: ${s.service_line} | Objetivo Meta: ${s.objective} | Presupuesto mensual: ${s.monthly_budget_usd ? `$${Number(s.monthly_budget_usd).toFixed(2)}` : 'N/D'} | CPL meta: ${s.target_cpl_usd ? `$${Number(s.target_cpl_usd).toFixed(2)}` : 'N/D'}`,
        `- Público objetivo: ${s.target_audience || '—'}`,
        `- Propuesta de valor / Ángulo: ${s.value_proposition || '—'}`,
        `- Hooks & Copys: ${s.hooks_and_copies || '—'}`,
        `- Hipótesis: ${s.hypothesis || '—'}`,
        `- Aprendizajes: ${s.learnings || '—'}`,
        ''
      );
    }
  }

  const openSugg = params.suggestions.filter((s) => s.status === 'pending' || s.status === 'approved');
  lines.push('## 4. Sugerencias Abiertas');
  if (openSugg.length === 0) {
    lines.push('- Sin sugerencias pendientes.');
  } else {
    for (const sg of openSugg) {
      lines.push(
        `- [${sg.severity.toUpperCase()} / ${sg.category}] **${sg.title}** (${sg.recommended_action_type}): ${sg.rationale}`
      );
    }
  }

  return lines.join('\n');
}
