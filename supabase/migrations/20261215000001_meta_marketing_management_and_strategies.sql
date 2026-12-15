-- =============================================================================
-- MIGRACIÓN 7 — RSD ADVERTISING FASE 2:
-- GESTIÓN ACTIVA DE CAMPAÑAS/CONJUNTOS/ANUNCIOS, ESTRATEGIAS, SUGERENCIAS Y AUDITORÍA
-- 100 % aditiva, idempotente, RLS por rol verificado y guardrails de presupuesto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ampliar meta_capi_settings con guardrails financieros y CPL meta
-- -----------------------------------------------------------------------------
ALTER TABLE public.meta_capi_settings
  ADD COLUMN IF NOT EXISTS max_daily_budget_usd    NUMERIC(10,2) NOT NULL DEFAULT 50.00,
  ADD COLUMN IF NOT EXISTS max_lifetime_budget_usd NUMERIC(12,2) NOT NULL DEFAULT 1500.00,
  ADD COLUMN IF NOT EXISTS target_cpl_usd          NUMERIC(10,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS allow_meta_writes       BOOLEAN NOT NULL DEFAULT true;

-- -----------------------------------------------------------------------------
-- 2. Estrategias de Marketing Publicitario (RSD Solutions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meta_marketing_strategies (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key            TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id          UUID NULL,
  title                    TEXT NOT NULL,
  service_line             TEXT NOT NULL DEFAULT 'Software a Medida',
  status                   TEXT NOT NULL DEFAULT 'Borrador'
    CHECK (status IN ('Borrador', 'Activa', 'En prueba', 'Pausada', 'Completada', 'Archivada')),
  objective                TEXT NOT NULL DEFAULT 'OUTCOME_LEADS',
  priority                 TEXT NOT NULL DEFAULT 'Media'
    CHECK (priority IN ('Alta', 'Media', 'Baja')),
  target_audience          TEXT,
  value_proposition        TEXT,
  hooks_and_copies         TEXT,
  hypothesis               TEXT,
  learnings                TEXT,
  monthly_budget_usd       NUMERIC(12,2),
  target_cpl_usd           NUMERIC(10,2),
  linked_meta_campaign_ids TEXT[] NOT NULL DEFAULT '{}',
  owner_id                 UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by               UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_strategies_workspace_status
  ON public.meta_marketing_strategies (workspace_key, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_meta_strategies_owner
  ON public.meta_marketing_strategies (owner_id);
CREATE INDEX IF NOT EXISTS idx_meta_strategies_created_by
  ON public.meta_marketing_strategies (created_by);
CREATE INDEX IF NOT EXISTS idx_meta_strategies_linked_campaigns
  ON public.meta_marketing_strategies USING GIN (linked_meta_campaign_ids);

DROP TRIGGER IF EXISTS trigger_meta_strategies_updated_at ON public.meta_marketing_strategies;
CREATE TRIGGER trigger_meta_strategies_updated_at
  BEFORE UPDATE ON public.meta_marketing_strategies
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_marketing_strategies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_strategies_admin_all" ON public.meta_marketing_strategies;
CREATE POLICY "meta_strategies_admin_all"
  ON public.meta_marketing_strategies
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

-- -----------------------------------------------------------------------------
-- 3. Sugerencias Automáticas (Motor Insights + CRM) y Manuales
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meta_marketing_suggestions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key           TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id         UUID NULL,
  strategy_id             UUID REFERENCES public.meta_marketing_strategies(id) ON DELETE SET NULL,
  source                  TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('auto_engine', 'manual', 'advisor')),
  category                TEXT NOT NULL DEFAULT 'estrategia'
    CHECK (category IN ('presupuesto', 'pausa', 'activacion', 'creativo', 'segmentacion', 'embudo', 'estrategia')),
  severity                TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('critica', 'alta', 'media', 'info')),
  title                   TEXT NOT NULL,
  rationale               TEXT NOT NULL,
  recommended_action_type TEXT NOT NULL DEFAULT 'manual_note'
    CHECK (recommended_action_type IN (
      'pause_campaign',
      'activate_campaign',
      'update_campaign_budget',
      'pause_adset',
      'activate_adset',
      'update_adset_budget',
      'pause_ad',
      'activate_ad',
      'create_campaign_draft',
      'manual_note'
    )),
  target_entity_type      TEXT
    CHECK (target_entity_type IS NULL OR target_entity_type IN ('campaign', 'adset', 'ad', 'strategy', 'account')),
  target_meta_id          TEXT,
  target_entity_name      TEXT,
  action_payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  metrics_snapshot        JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key              TEXT,
  status                  TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'applied', 'dismissed')),
  decision_notes          TEXT,
  created_by              UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_by              UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at              TIMESTAMPTZ,
  applied_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_suggestions_open_dedupe
  ON public.meta_marketing_suggestions (workspace_key, dedupe_key)
  WHERE dedupe_key IS NOT NULL AND status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_meta_suggestions_workspace_status
  ON public.meta_marketing_suggestions (workspace_key, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meta_suggestions_strategy
  ON public.meta_marketing_suggestions (strategy_id);
CREATE INDEX IF NOT EXISTS idx_meta_suggestions_created_by
  ON public.meta_marketing_suggestions (created_by);
CREATE INDEX IF NOT EXISTS idx_meta_suggestions_decided_by
  ON public.meta_marketing_suggestions (decided_by);

DROP TRIGGER IF EXISTS trigger_meta_suggestions_updated_at ON public.meta_marketing_suggestions;
CREATE TRIGGER trigger_meta_suggestions_updated_at
  BEFORE UPDATE ON public.meta_marketing_suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_marketing_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_suggestions_admin_all" ON public.meta_marketing_suggestions;
CREATE POLICY "meta_suggestions_admin_all"
  ON public.meta_marketing_suggestions
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

-- -----------------------------------------------------------------------------
-- 4. Auditoría inmutable de operaciones de escritura hacia Meta Marketing API
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meta_write_audit_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key   TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id UUID NULL,
  actor_user_id   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ad_account_id   UUID REFERENCES public.meta_ad_accounts(id) ON DELETE SET NULL,
  suggestion_id   UUID REFERENCES public.meta_marketing_suggestions(id) ON DELETE SET NULL,
  action_type     TEXT NOT NULL,
  entity_type     TEXT NOT NULL,
  target_meta_id  TEXT,
  entity_name     TEXT,
  before_state    JSONB NOT NULL DEFAULT '{}'::jsonb,
  after_state     JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta_response   JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL CHECK (status IN ('succeeded', 'failed')),
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_write_audit_workspace_created
  ON public.meta_write_audit_logs (workspace_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meta_write_audit_target
  ON public.meta_write_audit_logs (target_meta_id);
CREATE INDEX IF NOT EXISTS idx_meta_write_audit_actor
  ON public.meta_write_audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_meta_write_audit_account
  ON public.meta_write_audit_logs (ad_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_write_audit_suggestion
  ON public.meta_write_audit_logs (suggestion_id);

ALTER TABLE public.meta_write_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.meta_write_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.meta_write_audit_logs TO authenticated;
GRANT ALL ON TABLE public.meta_write_audit_logs TO service_role;

DROP POLICY IF EXISTS "meta_write_audit_admin_select" ON public.meta_write_audit_logs;
CREATE POLICY "meta_write_audit_admin_select"
  ON public.meta_write_audit_logs
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

NOTIFY pgrst, 'reload schema';
