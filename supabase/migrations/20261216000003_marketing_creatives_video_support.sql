-- =============================================================================
-- MIGRACIÓN 10 — SOPORTE COMPLETO DE VIDEOS (MP4/MOV/WEBM HASTA 50 MB) EN CREATIVOS
-- 100 % aditiva, idempotente. Permite subir imágenes, carruseles y videos sin límite
-- de formato y sincronizarlos con Meta /adimages y /advideos.
-- =============================================================================

-- 1. Ampliar bucket marketing-creatives a 50 MB y MIME types de video
UPDATE storage.buckets
SET
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
WHERE id = 'marketing-creatives';

-- 2. Ampliar tabla marketing_creative_assets con metadatos de video y Meta video_id
ALTER TABLE public.marketing_creative_assets
  ADD COLUMN IF NOT EXISTS media_type       TEXT NOT NULL DEFAULT 'image'
    CHECK (media_type IN ('image', 'video')),
  ADD COLUMN IF NOT EXISTS meta_video_id    TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url    TEXT,
  ADD COLUMN IF NOT EXISTS duration_seconds NUMERIC(6,1);

-- Reemplazar constraint de ad_format para permitir 'video'
ALTER TABLE public.marketing_creative_assets
  DROP CONSTRAINT IF EXISTS marketing_creative_assets_ad_format_check;

ALTER TABLE public.marketing_creative_assets
  ADD CONSTRAINT marketing_creative_assets_ad_format_check
  CHECK (ad_format IN ('carousel_slide', 'single_image', 'video', 'custom'));

NOTIFY pgrst, 'reload schema';
