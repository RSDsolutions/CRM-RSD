import { describe, it, expect } from 'vitest';
import { extractMetaLeadsFromActions } from '@/lib/meta/insights';
import { computeAdvertisingKpis } from '@/lib/meta/attribution';
import {
  classifyMetaError,
  computeNextRetryIso,
  parseMetaUsageHeaders,
} from '@/lib/meta/rate-limit';

describe('Meta Insights Parsing, Rate Limits & CRM Attribution KPIs', () => {
  it('extrae leads desde el arreglo actions sin fallar ante objetivos sin leads', () => {
    expect(
      extractMetaLeadsFromActions([
        { action_type: 'link_click', value: '120' },
        { action_type: 'onsite_conversion.lead_grouped', value: '14' },
        { action_type: 'lead', value: '16' },
      ])
    ).toEqual({ leadsCount: 16, formSubmissionsCount: 14 });

    expect(extractMetaLeadsFromActions([])).toEqual({ leadsCount: 0, formSubmissionsCount: 0 });
    expect(extractMetaLeadsFromActions(undefined)).toEqual({ leadsCount: 0, formSubmissionsCount: 0 });
  });

  it('calcula correctamente CPL, CAC, Tasa de Conversión y ROAS Cobrado/Contratado sin divisiones por cero', () => {
    const kpis = computeAdvertisingKpis({
      metaSpend: 500,
      metaImpressions: 25_000,
      metaReach: 18_000,
      metaClicks: 500,
      metaLeads: 25,
      crmLeads: 20,
      crmContacted: 16,
      crmQualified: 10,
      crmDemos: 5,
      crmProposals: 4,
      crmClients: 2,
      crmCollectedRevenue: 3000,
      crmContractedRevenue: 4500,
    });

    expect(kpis.metaCtrPct).toBeCloseTo(2.0, 4);
    expect(kpis.metaCpc).toBeCloseTo(1.0, 4);
    expect(kpis.metaCpm).toBeCloseTo(20.0, 4);
    expect(kpis.metaCplOfficial).toBeCloseTo(20.0, 4);
    expect(kpis.crmCpl).toBeCloseTo(25.0, 4);
    expect(kpis.crmCac).toBeCloseTo(250.0, 4);
    expect(kpis.crmConversionRatePct).toBeCloseTo(10.0, 4);
    expect(kpis.crmRoasCollected).toBeCloseTo(6.0, 4);
    expect(kpis.crmRoasContracted).toBeCloseTo(9.0, 4);

    const empty = computeAdvertisingKpis({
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
    expect(empty.crmCpl).toBeNull();
    expect(empty.crmCac).toBeNull();
    expect(empty.crmRoasCollected).toBeNull();
  });

  it('detecta throttling en x-business-use-case-usage y clasifica errores de Meta API', () => {
    const headers = new Headers({
      'x-business-use-case-usage': JSON.stringify({
        act_123: [{ call_count: 82, total_cputime: 40, total_time: 30, estimated_time_to_regain_access: 120 }],
      }),
    });

    const parsed = parseMetaUsageHeaders(headers);
    expect(parsed?.maxUsagePct).toBe(82);
    expect(parsed?.shouldThrottle).toBe(true);
    expect(parsed?.estimatedWaitSeconds).toBe(120);

    expect(classifyMetaError(400, 190)).toBe('auth_revoked');
    expect(classifyMetaError(400, 80000)).toBe('rate_limit');
    expect(classifyMetaError(403, 200)).toBe('permission');
    expect(classifyMetaError(503, 2)).toBe('transient');
    expect(classifyMetaError(400, 100)).toBe('permanent_validation');

    const retryIso = computeNextRetryIso(2);
    expect(new Date(retryIso).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
  });
});
