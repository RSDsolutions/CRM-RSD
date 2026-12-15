import { describe, expect, it } from 'vitest';
import {
  buildMetaAdCreativePayload,
  buildMetaAdSetCreatePayload,
  buildMetaCampaignCreatePayload,
  usdToMetaCents,
  validateBudgetGuardrails,
} from '@/lib/meta/marketing-guardrails';
import { evaluateOptimizationRules } from '@/lib/meta/suggestions-engine';

const DEFAULT_GUARDRAILS = {
  allowMetaWrites: true,
  maxDailyBudgetUsd: 50,
  maxLifetimeBudgetUsd: 1500,
};

describe('Meta Marketing API v26.0 Write Guardrails & Payloads', () => {
  it('enforces 50 USD/day safety cap, kill-switch, and converts USD to Meta cents', () => {
    expect(usdToMetaCents(12.5)).toBe(1250);
    expect(
      validateBudgetGuardrails({ dailyBudgetUsd: 50, guardrails: DEFAULT_GUARDRAILS })
    ).toEqual({ dailyBudgetCents: 5000 });

    expect(() =>
      validateBudgetGuardrails({ dailyBudgetUsd: 50.01, guardrails: DEFAULT_GUARDRAILS })
    ).toThrow(/tope de seguridad/i);

    expect(() =>
      validateBudgetGuardrails({
        dailyBudgetUsd: 10,
        lifetimeBudgetUsd: 100,
        guardrails: DEFAULT_GUARDRAILS,
      })
    ).toThrow(/simultáneamente/i);

    expect(() =>
      validateBudgetGuardrails({
        dailyBudgetUsd: 10,
        guardrails: { ...DEFAULT_GUARDRAILS, allowMetaWrites: false },
      })
    ).toThrow(/desactivadas/i);
  });

  it('builds compliant v26.0 campaign payloads always starting PAUSED (CBO and ABO)', () => {
    const cbo = buildMetaCampaignCreatePayload({
      name: 'RSD Leads ERP Ecuador',
      objective: 'OUTCOME_LEADS',
      budgetMode: 'CBO',
      dailyBudgetUsd: 15,
      guardrails: DEFAULT_GUARDRAILS,
    });
    expect(cbo.status).toBe('PAUSED');
    expect(cbo.buying_type).toBe('AUCTION');
    expect(cbo.special_ad_categories).toEqual(['NONE']);
    expect(cbo.daily_budget).toBe(1500);
    expect(cbo.bid_strategy).toBe('LOWEST_COST_WITHOUT_CAP');

    const abo = buildMetaCampaignCreatePayload({
      name: 'RSD Leads ABO',
      objective: 'OUTCOME_LEADS',
      budgetMode: 'ABO',
      enableAdsetBudgetSharing: false,
      guardrails: DEFAULT_GUARDRAILS,
    });
    expect(abo.status).toBe('PAUSED');
    expect(abo.is_adset_budget_sharing_enabled).toBe(false);
    expect(abo.daily_budget).toBeUndefined();
  });

  it('builds compliant v26.0 adset payloads with nested targeting_automation and promoted_object', () => {
    const adset = buildMetaAdSetCreatePayload({
      name: 'EC Pymes 25-55',
      metaCampaignId: '12020001',
      optimizationGoal: 'LEAD_GENERATION',
      destinationType: 'ON_AD',
      dailyBudgetUsd: 10,
      countries: ['ec', 'EC'],
      ageMin: 25,
      ageMax: 55,
      advantageAudience: true,
      pageId: '111999',
      campaignHasCboBudget: false,
      guardrails: DEFAULT_GUARDRAILS,
    });

    expect(adset.status).toBe('PAUSED');
    expect(adset.daily_budget).toBe(1000);
    expect(adset.promoted_object).toEqual({ page_id: '111999' });
    expect(adset.targeting).toEqual({
      geo_locations: { countries: ['EC'] },
      age_min: 25,
      age_max: 65,
      age_range: [25, 55],
      targeting_automation: { advantage_audience: 1 },
    });
  });

  it('builds compliant v26.0 lead ad creative spec with image_hash and lead_gen_form_id', () => {
    const creative = buildMetaAdCreativePayload({
      name: 'AD-01 Creative',
      pageId: '111999',
      instagramActorId: '17841400',
      imageHash: 'hash_abc123',
      primaryText: 'Digitaliza tu negocio con software a medida en Ecuador.',
      headline: 'Diagnóstico Gratuito',
      callToActionType: 'SIGN_UP',
      leadGenFormId: '987654321',
    });

    const spec = creative.object_story_spec as Record<string, unknown>;
    expect(spec.page_id).toBe('111999');
    expect(spec.instagram_user_id).toBe('17841400');
    const linkData = spec.link_data as Record<string, unknown>;
    expect(linkData.image_hash).toBe('hash_abc123');
    expect(linkData.call_to_action).toEqual({
      type: 'SIGN_UP',
      value: { lead_gen_form_id: '987654321' },
    });
  });

  it('builds compliant v26.0 Click-to-WhatsApp Carousel creative with child_attachments and page_welcome_message', () => {
    const creative = buildMetaAdCreativePayload({
      name: 'R3_CITAS_175_Carrusel',
      pageId: '1158085834062627',
      instagramActorId: '17841479281813937',
      carouselCards: [
        { imageHash: 'hash_s1', headline: '¿Citas perdidas en WhatsApp?', description: 'Sistema de citas $175' },
        { imageHash: 'hash_s2', headline: 'Demo en 48h · Entrega 72h', description: 'Pago contraentrega' },
      ],
      primaryText: 'Crea tu Sistema de Citas a medida por $175 a contraentrega en Ecuador.',
      headline: 'Sistema de Citas $175',
      callToActionType: 'WHATSAPP_MESSAGE',
      whatsappWelcomeMessage: '¡Hola! ¿De qué rubro es tu negocio y qué te quita más tiempo hoy?',
    });

    const spec = creative.object_story_spec as Record<string, unknown>;
    const linkData = spec.link_data as Record<string, unknown>;
    expect(linkData.link).toBe('https://api.whatsapp.com/send');
    expect(linkData.call_to_action).toEqual({
      type: 'WHATSAPP_MESSAGE',
      value: { app_destination: 'WHATSAPP' },
    });
    expect(Array.isArray(linkData.child_attachments)).toBe(true);
    expect((linkData.child_attachments as unknown[]).length).toBe(2);
    expect(typeof linkData.page_welcome_message).toBe('string');
    expect(String(linkData.page_welcome_message)).toContain('autofill_message');
  });

  it('builds compliant v26.0 Video Ad creatives for both WhatsApp and Lead Ads Instant Form', () => {
    const waVideo = buildMetaAdCreativePayload({
      name: 'R3_WA_CITAS_Video_Reels',
      pageId: '1158085834062627',
      instagramActorId: '17841479281813937',
      videoId: '987654321000111',
      videoThumbnailUrl: 'https://cdn.example.com/thumb.jpg',
      primaryText: 'Sistema de Citas a medida por $175 contraentrega en Ecuador.',
      headline: 'Sistema de Citas $175',
      description: 'Demo en 48h · Entrega en 72h',
      callToActionType: 'WHATSAPP_MESSAGE',
      whatsappWelcomeMessage: '¡Hola! ¿De qué rubro es tu negocio?',
    });

    const waSpec = waVideo.object_story_spec as Record<string, unknown>;
    const waVideoData = waSpec.video_data as Record<string, unknown>;
    expect(waVideoData.video_id).toBe('987654321000111');
    expect(waVideoData.image_url).toBe('https://cdn.example.com/thumb.jpg');
    expect(waVideoData.call_to_action).toEqual({
      type: 'WHATSAPP_MESSAGE',
      value: { app_destination: 'WHATSAPP' },
    });
    expect(String(waVideoData.page_welcome_message)).toContain('autofill_message');

    const formVideo = buildMetaAdCreativePayload({
      name: 'R3_FORM_CRM_Video_Reels',
      pageId: '1158085834062627',
      videoId: '987654321000222',
      imageHash: 'cover_hash_123',
      primaryText: 'Deja de perder clientes en WhatsApp y Excel.',
      headline: 'Tu CRM a Medida · Contraentrega',
      callToActionType: 'GET_QUOTE',
      leadGenFormId: 'form_999',
    });

    const formSpec = formVideo.object_story_spec as Record<string, unknown>;
    const formVideoData = formSpec.video_data as Record<string, unknown>;
    expect(formVideoData.video_id).toBe('987654321000222');
    expect(formVideoData.image_hash).toBe('cover_hash_123');
    expect(formVideoData.call_to_action).toEqual({
      type: 'GET_QUOTE',
      value: { lead_gen_form_id: 'form_999' },
    });
  });
});

describe('Optimization Suggestions Engine (Real Meta + CRM Rules)', () => {
  it('detects spend without leads, high CPL, winning scale within cap, funnel drop, and creative fatigue', () => {
    const suggestions = evaluateOptimizationRules({
      targetCplUsd: 5,
      maxDailyBudgetUsd: 50,
      campaigns: [
        {
          meta_campaign_id: 'c_zero',
          name: 'Campaña Sin Leads',
          status: 'ACTIVE',
          effective_status: 'ACTIVE',
          daily_budget: 15,
          meta_spend: 25,
          meta_impressions: 3000,
          meta_clicks: 40,
          meta_leads: 0,
          crm_leads: 0,
          crm_qualified: 0,
          crm_demos: 0,
          crm_clients: 0,
          crm_collected_revenue: 0,
        },
        {
          meta_campaign_id: 'c_high_cpl',
          name: 'Campaña CPL Caro',
          status: 'ACTIVE',
          effective_status: 'ACTIVE',
          daily_budget: 20,
          meta_spend: 40,
          meta_impressions: 5000,
          meta_clicks: 80,
          meta_leads: 4,
          crm_leads: 4,
          crm_qualified: 1,
          crm_demos: 0,
          crm_clients: 0,
          crm_collected_revenue: 0,
        },
        {
          meta_campaign_id: 'c_winner',
          name: 'Campaña Ganadora',
          status: 'ACTIVE',
          effective_status: 'ACTIVE',
          daily_budget: 45,
          meta_spend: 30,
          meta_impressions: 6000,
          meta_clicks: 200,
          meta_leads: 10,
          crm_leads: 10,
          crm_qualified: 0,
          crm_demos: 0,
          crm_clients: 1,
          crm_collected_revenue: 800,
        },
      ],
      ads: [
        {
          meta_ad_id: 'ad_fatigued',
          name: 'Anuncio Quemado',
          campaign_name: 'Campaña CPL Caro',
          effective_status: 'ACTIVE',
          spend: 18,
          impressions: 2400,
          clicks: 12,
          avg_frequency: 3.8,
          leads: 1,
        },
      ],
    });

    const byKey = new Map(suggestions.map((s) => [s.dedupe_key, s]));
    expect(byKey.get('campaign:spend_no_leads:c_zero')?.recommended_action_type).toBe('pause_campaign');
    expect(byKey.get('campaign:high_cpl:c_high_cpl')?.action_payload).toEqual({
      current_daily_budget: 20,
      new_daily_budget: 15,
    });
    // 45 * 1.2 = 54, clamped to maxDailyBudgetUsd (50)
    expect(byKey.get('campaign:scale_winner:c_winner')?.action_payload).toEqual({
      current_daily_budget: 45,
      new_daily_budget: 50,
    });
    expect(byKey.get('campaign:crm_funnel_drop:c_winner')?.category).toBe('embudo');
    expect(byKey.get('ad:creative_fatigue:ad_fatigued')?.recommended_action_type).toBe('pause_ad');
  });
});
