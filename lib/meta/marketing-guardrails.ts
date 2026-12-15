export const DEFAULT_MAX_DAILY_BUDGET_USD = 50;
export const DEFAULT_MAX_LIFETIME_BUDGET_USD = 1500;
export const DEFAULT_TARGET_CPL_USD = 5;

export const ALLOWED_CAMPAIGN_OBJECTIVES = [
  'OUTCOME_LEADS',
  'OUTCOME_TRAFFIC',
  'OUTCOME_AWARENESS',
  'OUTCOME_ENGAGEMENT',
  'OUTCOME_SALES',
] as const;

export type MetaCampaignObjective = (typeof ALLOWED_CAMPAIGN_OBJECTIVES)[number];

export const ALLOWED_SPECIAL_AD_CATEGORIES = [
  'NONE',
  'CREDIT',
  'EMPLOYMENT',
  'HOUSING',
  'ISSUES_ELECTIONS_POLITICS',
] as const;

export type MetaSpecialAdCategory = (typeof ALLOWED_SPECIAL_AD_CATEGORIES)[number];

export const ALLOWED_OPTIMIZATION_GOALS = [
  'LEAD_GENERATION',
  'QUALITY_LEAD',
  'LINK_CLICKS',
  'LANDING_PAGE_VIEWS',
  'REACH',
  'IMPRESSIONS',
  'CONVERSATIONS',
  'OFFSITE_CONVERSIONS',
] as const;

export type MetaOptimizationGoal = (typeof ALLOWED_OPTIMIZATION_GOALS)[number];

export const ALLOWED_DESTINATION_TYPES = [
  'ON_AD',
  'WEBSITE',
  'WHATSAPP',
  'MESSENGER',
] as const;

export type MetaDestinationType = (typeof ALLOWED_DESTINATION_TYPES)[number];

export const ALLOWED_CTA_TYPES = [
  'LEARN_MORE',
  'SIGN_UP',
  'GET_QUOTE',
  'CONTACT_US',
  'APPLY_NOW',
  'WHATSAPP_MESSAGE',
  'SEND_WHATSAPP_MESSAGE',
  'BOOK_TRAVEL',
] as const;

export type MetaCtaType = (typeof ALLOWED_CTA_TYPES)[number];

export interface BudgetGuardrailsConfig {
  allowMetaWrites: boolean;
  maxDailyBudgetUsd: number;
  maxLifetimeBudgetUsd: number;
}

export function usdToMetaCents(usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) {
    throw new Error('El presupuesto debe ser un número positivo en USD.');
  }
  return Math.round(usd * 100);
}

export function validateBudgetGuardrails(params: {
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  guardrails: BudgetGuardrailsConfig;
  requireBudget?: boolean;
}): { dailyBudgetCents?: number; lifetimeBudgetCents?: number } {
  const { dailyBudgetUsd, lifetimeBudgetUsd, guardrails, requireBudget = false } = params;

  if (!guardrails.allowMetaWrites) {
    throw new Error(
      'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.'
    );
  }

  const hasDaily = dailyBudgetUsd !== undefined && dailyBudgetUsd !== null;
  const hasLifetime = lifetimeBudgetUsd !== undefined && lifetimeBudgetUsd !== null;

  if (hasDaily && hasLifetime) {
    throw new Error(
      'No puedes definir presupuesto diario y presupuesto total simultáneamente en el mismo objeto de Meta.'
    );
  }

  if (requireBudget && !hasDaily && !hasLifetime) {
    throw new Error('Debes indicar un presupuesto diario o total en USD.');
  }

  const result: { dailyBudgetCents?: number; lifetimeBudgetCents?: number } = {};

  if (hasDaily) {
    const v = Number(dailyBudgetUsd);
    if (!Number.isFinite(v) || v < 1) {
      throw new Error('El presupuesto diario mínimo en Meta Ads es de 1.00 USD.');
    }
    if (v > guardrails.maxDailyBudgetUsd) {
      throw new Error(
        `El presupuesto diario (${v.toFixed(2)} USD) supera el tope de seguridad configurado (${guardrails.maxDailyBudgetUsd.toFixed(2)} USD/día). Ajústalo primero en /advertising/configuracion si realmente deseas invertir más.`
      );
    }
    result.dailyBudgetCents = usdToMetaCents(v);
  }

  if (hasLifetime) {
    const v = Number(lifetimeBudgetUsd);
    if (!Number.isFinite(v) || v < 5) {
      throw new Error('El presupuesto total mínimo recomendado es de 5.00 USD.');
    }
    if (v > guardrails.maxLifetimeBudgetUsd) {
      throw new Error(
        `El presupuesto total (${v.toFixed(2)} USD) supera el tope de seguridad configurado (${guardrails.maxLifetimeBudgetUsd.toFixed(2)} USD).`
      );
    }
    result.lifetimeBudgetCents = usdToMetaCents(v);
  }

  return result;
}

export interface CreateCampaignPayloadInput {
  name: string;
  objective: MetaCampaignObjective;
  specialAdCategories?: MetaSpecialAdCategory[];
  budgetMode: 'CBO' | 'ABO';
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  enableAdsetBudgetSharing?: boolean;
  guardrails: BudgetGuardrailsConfig;
}

/**
 * Construye el payload oficial de Meta Marketing API v26.0 para crear una campaña.
 * Por seguridad financiera TODA campaña nueva se crea obligatoriamente en estado PAUSED.
 */
export function buildMetaCampaignCreatePayload(
  input: CreateCampaignPayloadInput
): Record<string, unknown> {
  const cleanName = input.name.trim();
  if (cleanName.length < 3 || cleanName.length > 180) {
    throw new Error('El nombre de la campaña debe tener entre 3 y 180 caracteres.');
  }

  const categories =
    input.specialAdCategories && input.specialAdCategories.length > 0
      ? input.specialAdCategories
      : ['NONE'];

  const payload: Record<string, unknown> = {
    name: cleanName,
    objective: input.objective,
    buying_type: 'AUCTION',
    status: 'PAUSED',
    special_ad_categories: categories,
  };

  if (input.budgetMode === 'CBO') {
    const budget = validateBudgetGuardrails({
      dailyBudgetUsd: input.dailyBudgetUsd,
      lifetimeBudgetUsd: input.lifetimeBudgetUsd,
      guardrails: input.guardrails,
      requireBudget: true,
    });
    if (budget.dailyBudgetCents) payload.daily_budget = budget.dailyBudgetCents;
    if (budget.lifetimeBudgetCents) payload.lifetime_budget = budget.lifetimeBudgetCents;
    payload.bid_strategy = 'LOWEST_COST_WITHOUT_CAP';
  } else {
    if (!input.guardrails.allowMetaWrites) {
      throw new Error(
        'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.'
      );
    }
    // Obligatorio en Meta Marketing API v24.0+ / v26.0 para campañas ABO (sin presupuesto en campaña)
    payload.is_adset_budget_sharing_enabled = Boolean(input.enableAdsetBudgetSharing);
  }

  return payload;
}

export interface CreateAdSetPayloadInput {
  name: string;
  metaCampaignId: string;
  optimizationGoal: MetaOptimizationGoal;
  destinationType: MetaDestinationType;
  dailyBudgetUsd?: number | null;
  lifetimeBudgetUsd?: number | null;
  startTimeIso?: string | null;
  endTimeIso?: string | null;
  countries: string[];
  ageMin?: number;
  ageMax?: number;
  genders?: number[];
  advantageAudience?: boolean;
  pageId?: string | null;
  campaignHasCboBudget?: boolean;
  guardrails: BudgetGuardrailsConfig;
}

/**
 * Construye el payload oficial de Meta Marketing API v26.0 para crear un Ad Set.
 * Por seguridad financiera TODO conjunto nuevo nace en estado PAUSED.
 */
export function buildMetaAdSetCreatePayload(
  input: CreateAdSetPayloadInput
): Record<string, unknown> {
  const cleanName = input.name.trim();
  if (cleanName.length < 3 || cleanName.length > 180) {
    throw new Error('El nombre del conjunto debe tener entre 3 y 180 caracteres.');
  }

  const normalizedCountries = Array.from(
    new Set(
      input.countries
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c))
    )
  );
  if (normalizedCountries.length === 0) {
    throw new Error('Debes seleccionar al menos un país ISO de 2 letras (ej. EC).');
  }

  const ageMin = Math.max(18, Math.min(65, Math.floor(input.ageMin ?? 22)));
  const ageMax = Math.max(ageMin, Math.min(65, Math.floor(input.ageMax ?? 58)));

  const useAdvantageAudience = input.advantageAudience !== false;
  const targeting: Record<string, unknown> = {
    geo_locations: {
      countries: normalizedCountries,
    },
    age_min: ageMin,
    // Meta Marketing API v26.0 (subcode 1870189): con Advantage+ Audience activo, age_max debe ser 65
    // y el límite superior deseado se pasa como sugerencia en age_range.
    age_max: useAdvantageAudience ? 65 : ageMax,
    ...(useAdvantageAudience && ageMax < 65 ? { age_range: [ageMin, ageMax] } : {}),
    targeting_automation: {
      advantage_audience: useAdvantageAudience ? 1 : 0,
    },
  };

  if (input.genders && input.genders.length > 0) {
    const validGenders = input.genders.filter((g) => g === 1 || g === 2);
    if (validGenders.length > 0 && validGenders.length < 2) {
      targeting.genders = validGenders;
    }
  }

  const payload: Record<string, unknown> = {
    name: cleanName,
    campaign_id: input.metaCampaignId.trim(),
    optimization_goal: input.optimizationGoal,
    billing_event: 'IMPRESSIONS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    destination_type: input.destinationType,
    status: 'PAUSED',
    targeting,
  };

  if (!input.campaignHasCboBudget) {
    const budget = validateBudgetGuardrails({
      dailyBudgetUsd: input.dailyBudgetUsd,
      lifetimeBudgetUsd: input.lifetimeBudgetUsd,
      guardrails: input.guardrails,
      requireBudget: true,
    });
    if (budget.dailyBudgetCents) payload.daily_budget = budget.dailyBudgetCents;
    if (budget.lifetimeBudgetCents) {
      payload.lifetime_budget = budget.lifetimeBudgetCents;
      if (!input.endTimeIso) {
        throw new Error(
          'Meta requiere una fecha de finalización (end_time) cuando usas presupuesto total (lifetime_budget) en un conjunto.'
        );
      }
    }
  } else if (!input.guardrails.allowMetaWrites) {
    throw new Error(
      'Las operaciones de escritura en Meta Ads están desactivadas en /advertising/configuracion.'
    );
  }

  if (input.startTimeIso) payload.start_time = input.startTimeIso;
  if (input.endTimeIso) payload.end_time = input.endTimeIso;

  if (
    input.pageId &&
    (input.optimizationGoal === 'LEAD_GENERATION' ||
      input.optimizationGoal === 'QUALITY_LEAD' ||
      input.destinationType === 'ON_AD' ||
      input.destinationType === 'WHATSAPP' ||
      input.destinationType === 'MESSENGER')
  ) {
    payload.promoted_object = { page_id: input.pageId.trim() };
  }

  return payload;
}

export interface CreativeCarouselCardInput {
  imageHash: string;
  headline: string;
  description?: string | null;
  link?: string | null;
}

export interface CreateAdCreativePayloadInput {
  name: string;
  pageId: string;
  instagramActorId?: string | null;
  imageHash?: string | null;
  videoId?: string | null;
  videoThumbnailUrl?: string | null;
  carouselCards?: CreativeCarouselCardInput[];
  primaryText: string;
  headline: string;
  description?: string | null;
  destinationUrl?: string | null;
  callToActionType: MetaCtaType;
  leadGenFormId?: string | null;
  whatsappWelcomeMessage?: string | null;
}

/**
 * Construye el payload oficial de Meta Marketing API v26.0 para crear un Ad Creative:
 * - Soporta Video (video_data con video_id + miniatura), Imagen Única (image_hash) y Carrusel (2 a 10 child_attachments).
 * - Soporta Click-to-WhatsApp nativo (WHATSAPP_MESSAGE + app_destination WHATSAPP + page_welcome_message).
 * - Soporta Meta Lead Ads con Formulario Instantáneo (lead_gen_form_id).
 */
export function buildMetaAdCreativePayload(
  input: CreateAdCreativePayloadInput
): Record<string, unknown> {
  if (!input.pageId.trim()) {
    throw new Error('Se requiere una Página de Facebook vinculada para crear el anuncio.');
  }
  if (input.primaryText.trim().length < 5) {
    throw new Error('El texto principal (copy) del anuncio debe tener al menos 5 caracteres.');
  }

  const cards = (input.carouselCards || []).filter((c) => c.imageHash?.trim());
  const isVideo = Boolean(input.videoId?.trim());
  const isCarousel = !isVideo && cards.length > 0;

  if (isVideo) {
    if (input.headline.trim().length < 3) {
      throw new Error('El titular (headline) del anuncio de video debe tener al menos 3 caracteres.');
    }
  } else if (isCarousel) {
    if (cards.length < 2 || cards.length > 10) {
      throw new Error('Un anuncio de Carrusel en Meta requiere entre 2 y 10 láminas con imagen subida.');
    }
    for (let idx = 0; idx < cards.length; idx++) {
      const card = cards[idx];
      if (!card.headline || card.headline.trim().length < 3) {
        throw new Error(`La lámina #${idx + 1} del carrusel necesita un titular (mín. 3 caracteres).`);
      }
    }
  } else {
    if (!input.imageHash?.trim()) {
      throw new Error('Se requiere subir una imagen válida (image_hash) o video (video_id) antes de crear el creativo.');
    }
    if (input.headline.trim().length < 3) {
      throw new Error('El titular (headline) del anuncio debe tener al menos 3 caracteres.');
    }
  }

  const isWhatsAppCta =
    input.callToActionType === 'WHATSAPP_MESSAGE' ||
    input.callToActionType === 'SEND_WHATSAPP_MESSAGE';
  const normalizedCtaType = isWhatsAppCta ? 'WHATSAPP_MESSAGE' : input.callToActionType;

  const ctaValue: Record<string, unknown> = {};
  let cleanUrl = input.destinationUrl?.trim() || '';

  if (input.leadGenFormId?.trim()) {
    ctaValue.lead_gen_form_id = input.leadGenFormId.trim();
    if (!cleanUrl) cleanUrl = 'https://crm-rsd.vercel.app/privacidad';
  } else if (isWhatsAppCta) {
    ctaValue.app_destination = 'WHATSAPP';
    if (!cleanUrl || cleanUrl.includes('rsdsolutions.lat')) {
      cleanUrl = 'https://api.whatsapp.com/send';
    }
  } else {
    if (!cleanUrl) cleanUrl = 'https://crm-rsd.vercel.app/privacidad';
    ctaValue.link = cleanUrl;
  }

  const callToAction = {
    type: normalizedCtaType,
    value: ctaValue,
  };

  const welcomeMessageJson =
    isWhatsAppCta && input.whatsappWelcomeMessage?.trim()
      ? JSON.stringify({
          type: 'VISUAL_EDITOR',
          version: 2,
          landing_screen_type: 'welcome_message',
          media_type: 'text',
          text_format: {
            customer_action_type: 'autofill_message',
            message: {
              text: input.whatsappWelcomeMessage.trim(),
            },
          },
        })
      : null;

  const objectStorySpec: Record<string, unknown> = {
    page_id: input.pageId.trim(),
  };

  if (isVideo) {
    const videoData: Record<string, unknown> = {
      video_id: input.videoId!.trim(),
      message: input.primaryText.trim(),
      title: input.headline.trim(),
      call_to_action: callToAction,
    };
    if (input.description?.trim()) {
      videoData.link_description = input.description.trim();
    }
    if (input.imageHash?.trim()) {
      videoData.image_hash = input.imageHash.trim();
    } else if (input.videoThumbnailUrl?.trim()) {
      videoData.image_url = input.videoThumbnailUrl.trim();
    }
    if (welcomeMessageJson) {
      videoData.page_welcome_message = welcomeMessageJson;
    }
    objectStorySpec.video_data = videoData;
  } else {
    const linkData: Record<string, unknown> = {
      message: input.primaryText.trim(),
      link: cleanUrl,
      call_to_action: callToAction,
    };

    if (isCarousel) {
      linkData.child_attachments = cards.map((card) => {
        const attachment: Record<string, unknown> = {
          image_hash: card.imageHash.trim(),
          name: card.headline.trim(),
          link: card.link?.trim() || cleanUrl,
          call_to_action: callToAction,
        };
        if (card.description?.trim()) {
          attachment.description = card.description.trim();
        }
        return attachment;
      });
      linkData.multi_share_end_card = false;
      linkData.multi_share_optimized = false;
    } else {
      linkData.image_hash = input.imageHash!.trim();
      linkData.name = input.headline.trim();
      if (input.description?.trim()) {
        linkData.description = input.description.trim();
      }
    }

    if (welcomeMessageJson) {
      linkData.page_welcome_message = welcomeMessageJson;
    }
    objectStorySpec.link_data = linkData;
  }

  if (input.instagramActorId?.trim()) {
    objectStorySpec.instagram_user_id = input.instagramActorId.trim();
  }

  return {
    name: input.name.trim(),
    object_story_spec: objectStorySpec,
  };
}
