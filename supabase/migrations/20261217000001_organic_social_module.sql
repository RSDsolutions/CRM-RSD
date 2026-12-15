-- =============================================================================
-- MIGRACIÓN 11 — MÓDULO DE CONTENIDO ORGÁNICO (FACEBOOK + INSTAGRAM)
-- 100 % aditiva, idempotente, RLS estricto y lista para futura evolución multiempresa.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pilares de Contenido Orgánico (estrategia editorial)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organic_content_pillars (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id  UUID NULL,
  code             TEXT NOT NULL,
  name             TEXT NOT NULL,
  description      TEXT NOT NULL,
  target_share_pct INT NOT NULL DEFAULT 25 CHECK (target_share_pct BETWEEN 0 AND 100),
  objective        TEXT NOT NULL,
  tone_guidelines  TEXT,
  example_hooks    JSONB NOT NULL DEFAULT '[]'::jsonb,
  color_token      TEXT NOT NULL DEFAULT 'indigo',
  display_order    INT NOT NULL DEFAULT 10,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_organic_pillars_code UNIQUE (workspace_key, code)
);

CREATE INDEX IF NOT EXISTS idx_organic_pillars_order
  ON public.organic_content_pillars (workspace_key, display_order ASC);

DROP TRIGGER IF EXISTS trigger_organic_pillars_updated_at ON public.organic_content_pillars;
CREATE TRIGGER trigger_organic_pillars_updated_at
  BEFORE UPDATE ON public.organic_content_pillars
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.organic_content_pillars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "organic_pillars_admin_all" ON public.organic_content_pillars;
CREATE POLICY "organic_pillars_admin_all"
  ON public.organic_content_pillars
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "organic_pillars_comercial_select" ON public.organic_content_pillars;
CREATE POLICY "organic_pillars_comercial_select"
  ON public.organic_content_pillars
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'comercial');

-- -----------------------------------------------------------------------------
-- 2. Publicaciones Orgánicas (Calendario, Copies, Media y Publicación Real FB/IG)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organic_posts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id  UUID NULL,
  post_code        TEXT,
  pillar_id        UUID REFERENCES public.organic_content_pillars(id) ON DELETE SET NULL,
  pillar_code      TEXT,
  title            TEXT NOT NULL,
  channel          TEXT NOT NULL DEFAULT 'both'
    CHECK (channel IN ('facebook', 'instagram', 'both')),
  format           TEXT NOT NULL DEFAULT 'single_image'
    CHECK (format IN ('text', 'single_image', 'carousel', 'reel_video')),
  status           TEXT NOT NULL DEFAULT 'borrador'
    CHECK (status IN ('borrador', 'listo', 'programado', 'publicado', 'parcial', 'error', 'archivado')),
  target_vertical  TEXT,
  week_number      INT,
  day_slot         TEXT,
  hook             TEXT,
  caption          TEXT NOT NULL DEFAULT '',
  hashtags         TEXT,
  cta_text         TEXT,
  visual_brief     TEXT,
  video_script     TEXT,
  media_items      JSONB NOT NULL DEFAULT '[]'::jsonb,
  link_url         TEXT,
  scheduled_for    TIMESTAMPTZ,
  published_at     TIMESTAMPTZ,
  fb_post_id       TEXT,
  fb_permalink     TEXT,
  fb_publish_error TEXT,
  ig_media_id      TEXT,
  ig_permalink     TEXT,
  ig_publish_error TEXT,
  metrics_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  source           TEXT NOT NULL DEFAULT 'crm_manual'
    CHECK (source IN ('ide_strategy', 'crm_manual')),
  created_by       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_organic_posts_code
  ON public.organic_posts (workspace_key, post_code)
  WHERE post_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_organic_posts_status_schedule
  ON public.organic_posts (workspace_key, status, scheduled_for ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_organic_posts_pillar
  ON public.organic_posts (pillar_id);
CREATE INDEX IF NOT EXISTS idx_organic_posts_created_by
  ON public.organic_posts (created_by);

DROP TRIGGER IF EXISTS trigger_organic_posts_updated_at ON public.organic_posts;
CREATE TRIGGER trigger_organic_posts_updated_at
  BEFORE UPDATE ON public.organic_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.organic_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "organic_posts_admin_all" ON public.organic_posts;
CREATE POLICY "organic_posts_admin_all"
  ON public.organic_posts
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "organic_posts_comercial_select" ON public.organic_posts;
CREATE POLICY "organic_posts_comercial_select"
  ON public.organic_posts
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'comercial');

-- -----------------------------------------------------------------------------
-- 3. Historial y Métricas Reales Sincronizadas desde Facebook Page e Instagram
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organic_social_snapshots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key     TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id   UUID NULL,
  platform          TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram')),
  external_post_id  TEXT NOT NULL,
  organic_post_id   UUID REFERENCES public.organic_posts(id) ON DELETE SET NULL,
  media_type        TEXT,
  caption_preview   TEXT,
  permalink         TEXT,
  thumbnail_url     TEXT,
  published_at      TIMESTAMPTZ,
  likes_count       INT NOT NULL DEFAULT 0,
  comments_count    INT NOT NULL DEFAULT 0,
  shares_count      INT NOT NULL DEFAULT 0,
  reach_count       INT,
  impressions_count INT,
  saved_count       INT,
  raw_metrics       JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_organic_snapshots_ext UNIQUE (workspace_key, platform, external_post_id)
);

CREATE INDEX IF NOT EXISTS idx_organic_snapshots_platform_date
  ON public.organic_social_snapshots (workspace_key, platform, published_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_organic_snapshots_organic_post
  ON public.organic_social_snapshots (organic_post_id);

DROP TRIGGER IF EXISTS trigger_organic_snapshots_updated_at ON public.organic_social_snapshots;
CREATE TRIGGER trigger_organic_snapshots_updated_at
  BEFORE UPDATE ON public.organic_social_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.organic_social_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "organic_snapshots_admin_all" ON public.organic_social_snapshots;
CREATE POLICY "organic_snapshots_admin_all"
  ON public.organic_social_snapshots
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "organic_snapshots_comercial_select" ON public.organic_social_snapshots;
CREATE POLICY "organic_snapshots_comercial_select"
  ON public.organic_social_snapshots
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'comercial');

NOTIFY pgrst, 'reload schema';
