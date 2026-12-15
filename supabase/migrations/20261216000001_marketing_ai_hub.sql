-- =============================================================================
-- MIGRACIÓN 8 — CENTRO DE MARKETING IA (IDE → CRM WEB HUB)
-- 100 % aditiva, idempotente, RLS optimizado con (SELECT private.get_verified_user_role()).
-- Almacena documentación viva, estrategias, ICPs, creativos, guiones de WhatsApp,
-- experimentos y reportes sincronizados controladamente desde el IDE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Clave idempotente opcional en meta_marketing_strategies para sincronización IDE
-- -----------------------------------------------------------------------------
ALTER TABLE public.meta_marketing_strategies
  ADD COLUMN IF NOT EXISTS ide_slug TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_strategies_workspace_ide_slug
  ON public.meta_marketing_strategies (workspace_key, ide_slug)
  WHERE ide_slug IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Documentos y vistas estructuradas del Hub de Marketing IA
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_hub_documents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key     TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id   UUID NULL,
  slug              TEXT NOT NULL,
  section_key       TEXT NOT NULL
    CHECK (section_key IN (
      'panorama',
      'estrategia',
      'mercado',
      'creativos',
      'experimentos',
      'reportes',
      'operaciones'
    )),
  title             TEXT NOT NULL,
  subtitle          TEXT,
  summary           TEXT,
  source_path       TEXT,
  version_label     TEXT NOT NULL DEFAULT 'v1.0',
  status            TEXT NOT NULL DEFAULT 'borrador'
    CHECK (status IN ('borrador', 'en_revision', 'aprobado', 'activo', 'archivado')),
  owner_agent       TEXT,
  highlights        JSONB NOT NULL DEFAULT '[]'::jsonb,
  structured_data   JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_markdown  TEXT NOT NULL DEFAULT '',
  content_hash      TEXT,
  display_order     INT NOT NULL DEFAULT 100,
  last_synced_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced_from       TEXT NOT NULL DEFAULT 'ide',
  approved_by       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_marketing_hub_docs_workspace_slug UNIQUE (workspace_key, slug)
);

CREATE INDEX IF NOT EXISTS idx_marketing_hub_docs_section_order
  ON public.marketing_hub_documents (workspace_key, section_key, display_order ASC);
CREATE INDEX IF NOT EXISTS idx_marketing_hub_docs_status
  ON public.marketing_hub_documents (workspace_key, status, last_synced_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_hub_docs_approved_by
  ON public.marketing_hub_documents (approved_by);

DROP TRIGGER IF EXISTS trigger_marketing_hub_docs_updated_at ON public.marketing_hub_documents;
CREATE TRIGGER trigger_marketing_hub_docs_updated_at
  BEFORE UPDATE ON public.marketing_hub_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.marketing_hub_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_hub_docs_admin_all" ON public.marketing_hub_documents;
CREATE POLICY "marketing_hub_docs_admin_all"
  ON public.marketing_hub_documents
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "marketing_hub_docs_comercial_select_approved" ON public.marketing_hub_documents;
CREATE POLICY "marketing_hub_docs_comercial_select_approved"
  ON public.marketing_hub_documents
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.get_verified_user_role()) = 'comercial'
    AND section_key IN ('panorama', 'creativos', 'mercado')
    AND status IN ('aprobado', 'activo')
  );

-- -----------------------------------------------------------------------------
-- 3. Bitácora inmutable de sincronizaciones IDE → CRM Hub
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_hub_sync_runs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key         TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id       UUID NULL,
  sync_source           TEXT NOT NULL DEFAULT 'ide_script',
  release_label         TEXT,
  notes                 TEXT,
  docs_upserted         INT NOT NULL DEFAULT 0,
  strategies_upserted   INT NOT NULL DEFAULT 0,
  suggestions_upserted  INT NOT NULL DEFAULT 0,
  changed_slugs         TEXT[] NOT NULL DEFAULT '{}',
  status                TEXT NOT NULL DEFAULT 'succeeded'
    CHECK (status IN ('succeeded', 'failed')),
  error_message         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_hub_sync_runs_workspace_created
  ON public.marketing_hub_sync_runs (workspace_key, created_at DESC);

ALTER TABLE public.marketing_hub_sync_runs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.marketing_hub_sync_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketing_hub_sync_runs TO authenticated;
GRANT ALL ON TABLE public.marketing_hub_sync_runs TO service_role;

DROP POLICY IF EXISTS "marketing_hub_sync_runs_admin_select" ON public.marketing_hub_sync_runs;
CREATE POLICY "marketing_hub_sync_runs_admin_select"
  ON public.marketing_hub_sync_runs
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

NOTIFY pgrst, 'reload schema';
