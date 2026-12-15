-- =============================================================================
-- MIGRACIÓN 9 — ESTUDIO Y BIBLIOTECA PERSISTENTE DE CREATIVOS PUBLICITARIOS
-- 100 % aditiva, idempotente, Storage bucket 'marketing-creatives' + tabla con RLS.
-- Permite subir, previsualizar, reemplazar y sincronizar a Meta /adimages cada creativo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Bucket de Supabase Storage para imágenes creativas de RSD Advertising
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'marketing-creatives',
  'marketing-creatives',
  true,
  8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "marketing_creatives_public_read" ON storage.objects;
CREATE POLICY "marketing_creatives_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'marketing-creatives');

DROP POLICY IF EXISTS "marketing_creatives_admin_insert" ON storage.objects;
CREATE POLICY "marketing_creatives_admin_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'marketing-creatives'
    AND (SELECT private.get_verified_user_role()) = 'admin'
  );

DROP POLICY IF EXISTS "marketing_creatives_admin_update" ON storage.objects;
CREATE POLICY "marketing_creatives_admin_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'marketing-creatives'
    AND (SELECT private.get_verified_user_role()) = 'admin'
  )
  WITH CHECK (
    bucket_id = 'marketing-creatives'
    AND (SELECT private.get_verified_user_role()) = 'admin'
  );

DROP POLICY IF EXISTS "marketing_creatives_admin_delete" ON storage.objects;
CREATE POLICY "marketing_creatives_admin_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'marketing-creatives'
    AND (SELECT private.get_verified_user_role()) = 'admin'
  );

-- -----------------------------------------------------------------------------
-- 2. Tabla persistente de activos creativos vinculados a slots y Meta image_hash
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_creative_assets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key   TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id UUID NULL,
  slot_code       TEXT NOT NULL,
  ad_group_code   TEXT NOT NULL,
  ad_format       TEXT NOT NULL DEFAULT 'carousel_slide'
    CHECK (ad_format IN ('carousel_slide', 'single_image', 'custom')),
  slide_order     INT NOT NULL DEFAULT 1,
  title           TEXT NOT NULL,
  dimensions_hint TEXT,
  storage_path    TEXT NOT NULL,
  public_url      TEXT NOT NULL,
  filename        TEXT NOT NULL,
  mime_type       TEXT NOT NULL,
  file_size_bytes INT NOT NULL DEFAULT 0,
  meta_image_hash TEXT,
  meta_image_url  TEXT,
  meta_synced_at  TIMESTAMPTZ,
  notes           TEXT,
  uploaded_by     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_marketing_creative_assets_slot UNIQUE (workspace_key, slot_code)
);

CREATE INDEX IF NOT EXISTS idx_marketing_creative_assets_group
  ON public.marketing_creative_assets (workspace_key, ad_group_code, slide_order ASC);
CREATE INDEX IF NOT EXISTS idx_marketing_creative_assets_uploaded_by
  ON public.marketing_creative_assets (uploaded_by);

DROP TRIGGER IF EXISTS trigger_marketing_creative_assets_updated_at ON public.marketing_creative_assets;
CREATE TRIGGER trigger_marketing_creative_assets_updated_at
  BEFORE UPDATE ON public.marketing_creative_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.marketing_creative_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_creative_assets_admin_all" ON public.marketing_creative_assets;
CREATE POLICY "marketing_creative_assets_admin_all"
  ON public.marketing_creative_assets
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "marketing_creative_assets_comercial_select" ON public.marketing_creative_assets;
CREATE POLICY "marketing_creative_assets_comercial_select"
  ON public.marketing_creative_assets
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'comercial');

NOTIFY pgrst, 'reload schema';
