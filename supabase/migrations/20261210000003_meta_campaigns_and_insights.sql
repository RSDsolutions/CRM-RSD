-- =============================================================
-- MIGRACIÓN META 03: CAMPAÑAS, CONJUNTOS, ANUNCIOS, INSIGHTS Y SYNC LOGS
-- RSD Solutions CRM — Módulo RSD Advertising (Solo lectura sobre Meta Ads)
-- =============================================================

-- 1. Tabla: meta_campaigns
CREATE TABLE IF NOT EXISTS public.meta_campaigns (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key     TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id   UUID NULL,
  ad_account_id     UUID NOT NULL REFERENCES public.meta_ad_accounts(id) ON DELETE CASCADE,
  meta_campaign_id  TEXT NOT NULL,
  name              TEXT NOT NULL,
  objective         TEXT,
  status            TEXT,
  effective_status  TEXT,
  buying_type       TEXT,
  daily_budget      NUMERIC(14,2),
  lifetime_budget   NUMERIC(14,2),
  budget_remaining  NUMERIC(14,2),
  meta_created_time TIMESTAMPTZ,
  meta_updated_time TIMESTAMPTZ,
  start_time        TIMESTAMPTZ,
  stop_time         TIMESTAMPTZ,
  raw_metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at    TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, meta_campaign_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_campaigns_ad_account ON public.meta_campaigns (ad_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_campaigns_status ON public.meta_campaigns (effective_status);
CREATE INDEX IF NOT EXISTS idx_meta_campaigns_synced ON public.meta_campaigns (last_synced_at DESC);

DROP TRIGGER IF EXISTS trigger_set_meta_campaigns_updated_at ON public.meta_campaigns;
CREATE TRIGGER trigger_set_meta_campaigns_updated_at
  BEFORE UPDATE ON public.meta_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_campaigns FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_campaigns TO service_role;
GRANT SELECT ON public.meta_campaigns TO authenticated;

-- 2. Tabla: meta_ad_sets
CREATE TABLE IF NOT EXISTS public.meta_ad_sets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key     TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id   UUID NULL,
  ad_account_id     UUID NOT NULL REFERENCES public.meta_ad_accounts(id) ON DELETE CASCADE,
  campaign_id       UUID REFERENCES public.meta_campaigns(id) ON DELETE CASCADE,
  meta_adset_id     TEXT NOT NULL,
  meta_campaign_id  TEXT NOT NULL,
  name              TEXT NOT NULL,
  status            TEXT,
  effective_status  TEXT,
  optimization_goal TEXT,
  billing_event     TEXT,
  daily_budget      NUMERIC(14,2),
  lifetime_budget   NUMERIC(14,2),
  targeting_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  start_time        TIMESTAMPTZ,
  end_time          TIMESTAMPTZ,
  last_synced_at    TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, meta_adset_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_ad_sets_campaign ON public.meta_ad_sets (campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_ad_sets_meta_campaign ON public.meta_ad_sets (meta_campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_ad_sets_ad_account ON public.meta_ad_sets (ad_account_id);

DROP TRIGGER IF EXISTS trigger_set_meta_ad_sets_updated_at ON public.meta_ad_sets;
CREATE TRIGGER trigger_set_meta_ad_sets_updated_at
  BEFORE UPDATE ON public.meta_ad_sets
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_ad_sets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_ad_sets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_ad_sets TO service_role;
GRANT SELECT ON public.meta_ad_sets TO authenticated;

-- 3. Tabla: meta_ads
CREATE TABLE IF NOT EXISTS public.meta_ads (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id  UUID NULL,
  ad_account_id    UUID NOT NULL REFERENCES public.meta_ad_accounts(id) ON DELETE CASCADE,
  campaign_id      UUID REFERENCES public.meta_campaigns(id) ON DELETE CASCADE,
  adset_id         UUID REFERENCES public.meta_ad_sets(id) ON DELETE CASCADE,
  meta_ad_id       TEXT NOT NULL,
  meta_adset_id    TEXT NOT NULL,
  meta_campaign_id TEXT NOT NULL,
  name             TEXT NOT NULL,
  status           TEXT,
  effective_status TEXT,
  creative_id      TEXT,
  creative_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta_form_id     TEXT,
  last_synced_at   TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, meta_ad_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_ads_adset ON public.meta_ads (adset_id);
CREATE INDEX IF NOT EXISTS idx_meta_ads_campaign ON public.meta_ads (campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_ads_meta_campaign ON public.meta_ads (meta_campaign_id);

DROP TRIGGER IF EXISTS trigger_set_meta_ads_updated_at ON public.meta_ads;
CREATE TRIGGER trigger_set_meta_ads_updated_at
  BEFORE UPDATE ON public.meta_ads
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_ads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_ads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_ads TO service_role;
GRANT SELECT ON public.meta_ads TO authenticated;

-- 4. Tabla: meta_insights_daily (Métricas oficiales diarias de Meta Marketing API)
CREATE TABLE IF NOT EXISTS public.meta_insights_daily (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key               TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id             UUID NULL,
  ad_account_id               UUID NOT NULL REFERENCES public.meta_ad_accounts(id) ON DELETE CASCADE,
  entity_level                TEXT NOT NULL CHECK (entity_level IN ('account', 'campaign', 'adset', 'ad')),
  meta_entity_id              TEXT NOT NULL,
  meta_campaign_id            TEXT,
  meta_adset_id               TEXT,
  meta_ad_id                  TEXT,
  date_start                  DATE NOT NULL,
  date_stop                   DATE NOT NULL,
  currency                    TEXT NOT NULL DEFAULT 'USD',
  impressions                 BIGINT NOT NULL DEFAULT 0,
  reach                       BIGINT NOT NULL DEFAULT 0,
  frequency                   NUMERIC(10,4) NOT NULL DEFAULT 0,
  spend                       NUMERIC(14,4) NOT NULL DEFAULT 0,
  clicks                      BIGINT NOT NULL DEFAULT 0,
  inline_link_clicks          BIGINT NOT NULL DEFAULT 0,
  ctr                         NUMERIC(10,6) NOT NULL DEFAULT 0,
  cpc                         NUMERIC(14,4) NOT NULL DEFAULT 0,
  cpm                         NUMERIC(14,4) NOT NULL DEFAULT 0,
  meta_leads_count            INTEGER NOT NULL DEFAULT 0,
  meta_form_submissions_count INTEGER NOT NULL DEFAULT 0,
  actions                     JSONB NOT NULL DEFAULT '[]'::jsonb,
  cost_per_action_type        JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_synced_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, entity_level, meta_entity_id, date_start)
);

CREATE INDEX IF NOT EXISTS idx_meta_insights_date_level
  ON public.meta_insights_daily (date_start DESC, entity_level);

CREATE INDEX IF NOT EXISTS idx_meta_insights_campaign_date
  ON public.meta_insights_daily (meta_campaign_id, date_start DESC)
  WHERE meta_campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meta_insights_ad_date
  ON public.meta_insights_daily (meta_ad_id, date_start DESC)
  WHERE meta_ad_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meta_insights_account_date
  ON public.meta_insights_daily (ad_account_id, date_start DESC);

DROP TRIGGER IF EXISTS trigger_set_meta_insights_updated_at ON public.meta_insights_daily;
CREATE TRIGGER trigger_set_meta_insights_updated_at
  BEFORE UPDATE ON public.meta_insights_daily
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_insights_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_insights_daily FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_insights_daily TO service_role;
GRANT SELECT ON public.meta_insights_daily TO authenticated;

-- 5. Tabla: meta_sync_logs (Observabilidad de sincronizaciones — sin PII ni tokens)
CREATE TABLE IF NOT EXISTS public.meta_sync_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  job_type         TEXT NOT NULL
    CHECK (job_type IN ('campaigns', 'insights_recent', 'insights_historical', 'lead_backfill', 'token_health', 'capi_worker', 'assets')),
  trigger_source   TEXT NOT NULL DEFAULT 'cron'
    CHECK (trigger_source IN ('cron', 'manual', 'webhook')),
  ad_account_id    UUID REFERENCES public.meta_ad_accounts(id) ON DELETE SET NULL,
  status           TEXT NOT NULL
    CHECK (status IN ('running', 'success', 'partial', 'failed', 'rate_limited')),
  records_fetched  INTEGER NOT NULL DEFAULT 0,
  records_upserted INTEGER NOT NULL DEFAULT 0,
  buc_usage        JSONB,
  error_code       TEXT,
  error_message    TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at      TIMESTAMPTZ,
  duration_ms      INTEGER,
  triggered_by     UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_meta_sync_logs_job_started
  ON public.meta_sync_logs (job_type, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_sync_logs_status_started
  ON public.meta_sync_logs (status, started_at DESC);

ALTER TABLE public.meta_sync_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_sync_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_sync_logs TO service_role;
GRANT SELECT ON public.meta_sync_logs TO authenticated;
