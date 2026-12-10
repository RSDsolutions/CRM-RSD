/**
 * Motor de cálculo de KPIs comerciales propios del CRM (separados de los datos oficiales de Meta).
 * Ventana y método documentados:
 * - Atribución por cohorte de captación del lead (source_campaign_id / source_ad_id).
 * - Ingresos Cobrados = SUM(payments.amount) con status = 'Confirmado'.
 * - Ingresos Contratados = SUM(proposals.total) con status = 'Aceptada'.
 */
export interface CrmAttributionKpis {
  /** Métricas oficiales de Meta */
  metaSpend: number;
  metaImpressions: number;
  metaReach: number;
  metaClicks: number;
  metaLeads: number;
  metaCtrPct: number | null;
  metaCpc: number | null;
  metaCpm: number | null;
  metaCplOfficial: number | null;

  /** Métricas e indicadores calculados internamente por RSD CRM */
  crmLeads: number;
  crmContacted: number;
  crmQualified: number;
  crmDemos: number;
  crmProposals: number;
  crmClients: number;
  crmCollectedRevenue: number;
  crmContractedRevenue: number;
  crmCpl: number | null;
  crmCac: number | null;
  crmConversionRatePct: number | null;
  crmRoasCollected: number | null;
  crmRoasContracted: number | null;
}

export function safeDivide(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return numerator / denominator;
}

export function computeAdvertisingKpis(input: {
  metaSpend: number;
  metaImpressions: number;
  metaReach: number;
  metaClicks: number;
  metaLeads: number;
  crmLeads: number;
  crmContacted: number;
  crmQualified: number;
  crmDemos: number;
  crmProposals: number;
  crmClients: number;
  crmCollectedRevenue: number;
  crmContractedRevenue: number;
}): CrmAttributionKpis {
  const effectiveLeadsForCpl = input.crmLeads > 0 ? input.crmLeads : input.metaLeads;

  return {
    metaSpend: input.metaSpend,
    metaImpressions: input.metaImpressions,
    metaReach: input.metaReach,
    metaClicks: input.metaClicks,
    metaLeads: input.metaLeads,
    metaCtrPct:
      input.metaImpressions > 0 ? (input.metaClicks / input.metaImpressions) * 100 : null,
    metaCpc: safeDivide(input.metaSpend, input.metaClicks),
    metaCpm:
      input.metaImpressions > 0 ? (input.metaSpend / input.metaImpressions) * 1000 : null,
    metaCplOfficial: safeDivide(input.metaSpend, input.metaLeads),

    crmLeads: input.crmLeads,
    crmContacted: input.crmContacted,
    crmQualified: input.crmQualified,
    crmDemos: input.crmDemos,
    crmProposals: input.crmProposals,
    crmClients: input.crmClients,
    crmCollectedRevenue: input.crmCollectedRevenue,
    crmContractedRevenue: input.crmContractedRevenue,
    crmCpl: safeDivide(input.metaSpend, effectiveLeadsForCpl),
    crmCac: safeDivide(input.metaSpend, input.crmClients),
    crmConversionRatePct:
      input.crmLeads > 0 ? (input.crmClients / input.crmLeads) * 100 : null,
    crmRoasCollected: safeDivide(input.crmCollectedRevenue, input.metaSpend),
    crmRoasContracted: safeDivide(input.crmContractedRevenue, input.metaSpend),
  };
}
