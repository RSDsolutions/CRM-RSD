-- =============================================================
-- MIGRACIÓN META 02: ATRIBUCIÓN EN LEADS, WEBHOOKS, CAPTACIÓN Y TURNOS
-- RSD Solutions CRM — Módulo RSD Advertising
-- 100% aditiva. Protege identificadores de Meta contra edición comercial.
-- =============================================================

-- 1. Extensión aditiva de public.leads (sin duplicar lead_source ni campaign)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS source_platform    TEXT,
  ADD COLUMN IF NOT EXISTS source_campaign_id TEXT,
  ADD COLUMN IF NOT EXISTS source_adset_id    TEXT,
  ADD COLUMN IF NOT EXISTS source_ad_id       TEXT,
  ADD COLUMN IF NOT EXISTS source_form_id     TEXT,
  ADD COLUMN IF NOT EXISTS meta_leadgen_id    TEXT,
  ADD COLUMN IF NOT EXISTS meta_page_id       TEXT,
  ADD COLUMN IF NOT EXISTS meta_created_time  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS attribution_status TEXT NOT NULL DEFAULT 'unattributed',
  ADD COLUMN IF NOT EXISTS meta_opt_out       BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS normalized_email   TEXT GENERATED ALWAYS AS (
    CASE WHEN email IS NOT NULL AND btrim(email) <> '' THEN lower(btrim(email)) ELSE NULL END
  ) STORED,
  ADD COLUMN IF NOT EXISTS normalized_phone   TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_meta_leadgen_id
  ON public.leads (meta_leadgen_id)
  WHERE meta_leadgen_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_source_campaign_id
  ON public.leads (source_campaign_id)
  WHERE source_campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_source_ad_id
  ON public.leads (source_ad_id)
  WHERE source_ad_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_normalized_email
  ON public.leads (normalized_email)
  WHERE normalized_email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_normalized_phone
  ON public.leads (normalized_phone)
  WHERE normalized_phone IS NOT NULL;

-- 2. Trigger de normalización automática de teléfono + inmutabilidad de atribución Meta
CREATE OR REPLACE FUNCTION private.guard_leads_meta_attribution()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_db_role TEXT;
  v_caller_role TEXT;
  v_digits TEXT;
BEGIN
  -- Mantener normalized_phone sincronizado para deduplicación robusta
  IF (TG_OP = 'INSERT' AND NEW.phone IS NOT NULL) OR (TG_OP = 'UPDATE' AND NEW.phone IS DISTINCT FROM OLD.phone) THEN
    IF NEW.phone IS NULL OR btrim(NEW.phone) = '' THEN
      NEW.normalized_phone := NULL;
    ELSIF NEW.normalized_phone IS NULL OR (TG_OP = 'UPDATE' AND NEW.phone IS DISTINCT FROM OLD.phone) THEN
      v_digits := regexp_replace(NEW.phone, '\D', '', 'g');
      IF length(v_digits) = 10 AND left(v_digits, 1) = '0' THEN
        NEW.normalized_phone := '+593' || substring(v_digits FROM 2);
      ELSIF length(v_digits) = 9 AND left(v_digits, 1) = '9' THEN
        NEW.normalized_phone := '+593' || v_digits;
      ELSIF length(v_digits) >= 10 AND left(v_digits, 3) = '593' THEN
        NEW.normalized_phone := '+' || v_digits;
      ELSIF length(v_digits) >= 7 THEN
        NEW.normalized_phone := '+' || v_digits;
      ELSE
        NEW.normalized_phone := NULL;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_db_role := current_setting('role', true);
    IF v_db_role IN ('service_role', 'postgres', 'supabase_admin') THEN
      RETURN NEW;
    END IF;

    -- Ningún usuario comercial puede modificar identificadores de atribución Meta
    IF NEW.source_platform IS DISTINCT FROM OLD.source_platform
       OR NEW.source_campaign_id IS DISTINCT FROM OLD.source_campaign_id
       OR NEW.source_adset_id IS DISTINCT FROM OLD.source_adset_id
       OR NEW.source_ad_id IS DISTINCT FROM OLD.source_ad_id
       OR NEW.source_form_id IS DISTINCT FROM OLD.source_form_id
       OR NEW.meta_leadgen_id IS DISTINCT FROM OLD.meta_leadgen_id
       OR NEW.meta_page_id IS DISTINCT FROM OLD.meta_page_id
       OR NEW.meta_created_time IS DISTINCT FROM OLD.meta_created_time
       OR NEW.attribution_status IS DISTINCT FROM OLD.attribution_status
    THEN
      RAISE EXCEPTION 'ATTRIBUTION_IMMUTABLE: Los identificadores de atribución de Meta son de solo lectura.';
    END IF;

    -- Solo admin puede modificar meta_opt_out (cumplimiento LOPDP)
    IF NEW.meta_opt_out IS DISTINCT FROM OLD.meta_opt_out THEN
      v_caller_role := private.get_verified_user_role();
      IF v_caller_role <> 'admin' THEN
        RAISE EXCEPTION 'OPT_OUT_ADMIN_ONLY: Solo un administrador puede modificar meta_opt_out.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_leads_meta_attribution() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.guard_leads_meta_attribution() TO service_role;

DROP TRIGGER IF EXISTS trigger_guard_leads_meta_attribution ON public.leads;
CREATE TRIGGER trigger_guard_leads_meta_attribution
  BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_leads_meta_attribution();

-- 3. Tabla: meta_forms (Formularios Instantáneos Lead Ads)
CREATE TABLE IF NOT EXISTS public.meta_forms (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id  UUID NULL,
  page_asset_id    UUID REFERENCES public.meta_assets(id) ON DELETE SET NULL,
  meta_page_id     TEXT NOT NULL,
  meta_form_id     TEXT NOT NULL,
  name             TEXT,
  status           TEXT,
  locale           TEXT,
  questions        JSONB NOT NULL DEFAULT '[]'::jsonb,
  leads_count_meta INTEGER,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  last_backfill_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, meta_form_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_forms_page ON public.meta_forms (meta_page_id);
CREATE INDEX IF NOT EXISTS idx_meta_forms_active ON public.meta_forms (workspace_key) WHERE is_active = true;

DROP TRIGGER IF EXISTS trigger_set_meta_forms_updated_at ON public.meta_forms;
CREATE TRIGGER trigger_set_meta_forms_updated_at
  BEFORE UPDATE ON public.meta_forms
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_forms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_forms FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_forms TO service_role;
GRANT SELECT ON public.meta_forms TO authenticated;

-- 4. Tabla: meta_webhook_events (Buzón idempotente de notificaciones webhook)
CREATE TABLE IF NOT EXISTS public.meta_webhook_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key   TEXT NOT NULL DEFAULT 'rsd-default',
  event_object    TEXT NOT NULL,
  field           TEXT NOT NULL,
  meta_page_id    TEXT,
  meta_leadgen_id TEXT,
  meta_form_id    TEXT,
  meta_ad_id      TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  signature_valid BOOLEAN NOT NULL,
  raw_payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processing', 'processed', 'duplicate', 'retry_pending', 'failed')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_retry_at   TIMESTAMPTZ,
  last_error      TEXT,
  processed_at    TIMESTAMPTZ,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_webhook_events_leadgen
  ON public.meta_webhook_events (meta_leadgen_id)
  WHERE meta_leadgen_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meta_webhook_events_retry
  ON public.meta_webhook_events (next_retry_at ASC)
  WHERE status IN ('received', 'retry_pending');

CREATE INDEX IF NOT EXISTS idx_meta_webhook_events_received
  ON public.meta_webhook_events (received_at DESC);

ALTER TABLE public.meta_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_webhook_events TO service_role;
GRANT SELECT ON public.meta_webhook_events TO authenticated;

-- 5. Tabla: meta_lead_submissions (Historial inmutable de envíos Lead Ads + deduplicación)
CREATE TABLE IF NOT EXISTS public.meta_lead_submissions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key      TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id    UUID NULL,
  webhook_event_id   UUID REFERENCES public.meta_webhook_events(id) ON DELETE SET NULL,
  lead_id            UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  client_id          UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  meta_leadgen_id    TEXT NOT NULL UNIQUE,
  meta_page_id       TEXT,
  meta_form_id       TEXT,
  meta_campaign_id   TEXT,
  meta_campaign_name TEXT,
  meta_adset_id      TEXT,
  meta_adset_name    TEXT,
  meta_ad_id         TEXT,
  meta_ad_name       TEXT,
  platform           TEXT,
  is_organic         BOOLEAN NOT NULL DEFAULT false,
  meta_created_time  TIMESTAMPTZ,
  raw_field_data     JSONB NOT NULL DEFAULT '[]'::jsonb,
  normalized_data    JSONB NOT NULL DEFAULT '{}'::jsonb,
  match_type         TEXT NOT NULL
    CHECK (match_type IN ('new_lead', 'existing_lead_email', 'existing_lead_phone', 'existing_client', 'duplicate_leadgen')),
  is_duplicate       BOOLEAN NOT NULL DEFAULT false,
  pii_anonymized_at  TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_submissions_lead_id ON public.meta_lead_submissions (lead_id);
CREATE INDEX IF NOT EXISTS idx_meta_submissions_client_id ON public.meta_lead_submissions (client_id);
CREATE INDEX IF NOT EXISTS idx_meta_submissions_campaign_id ON public.meta_lead_submissions (meta_campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_submissions_ad_id ON public.meta_lead_submissions (meta_ad_id);
CREATE INDEX IF NOT EXISTS idx_meta_submissions_created_at ON public.meta_lead_submissions (created_at DESC);

ALTER TABLE public.meta_lead_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_lead_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_lead_submissions TO service_role;
GRANT SELECT ON public.meta_lead_submissions TO authenticated;

-- 6. Tabla: meta_advisor_rotation (Extensión ligera sobre public.profiles para turnos round-robin)
CREATE TABLE IF NOT EXISTS public.meta_advisor_rotation (
  profile_id       UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  workspace_key    TEXT NOT NULL DEFAULT 'rsd-default',
  is_active        BOOLEAN NOT NULL DEFAULT true,
  rotation_order   INTEGER NOT NULL DEFAULT 100,
  weight           INTEGER NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 10),
  assigned_count   INTEGER NOT NULL DEFAULT 0,
  last_assigned_at TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_advisor_rotation_active
  ON public.meta_advisor_rotation (workspace_key, last_assigned_at ASC NULLS FIRST, rotation_order ASC)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trigger_set_meta_advisor_rotation_updated_at ON public.meta_advisor_rotation;
CREATE TRIGGER trigger_set_meta_advisor_rotation_updated_at
  BEFORE UPDATE ON public.meta_advisor_rotation
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_advisor_rotation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_advisor_rotation FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_advisor_rotation TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_advisor_rotation TO authenticated;

-- 7. RPC atómica round-robin para asignar el siguiente asesor comercial (solo service_role)
CREATE OR REPLACE FUNCTION public.claim_next_advisor_for_meta_lead(p_workspace_key TEXT DEFAULT 'rsd-default')
RETURNS TABLE (
  profile_id UUID,
  full_name  TEXT,
  email      TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id UUID;
BEGIN
  -- 1. Intentar elegir del pool explícito de rotación configurado
  SELECT r.profile_id
  INTO v_profile_id
  FROM public.meta_advisor_rotation r
  INNER JOIN public.profiles p ON p.id = r.profile_id
  WHERE r.workspace_key = p_workspace_key
    AND r.is_active = true
    AND p.role IN ('admin', 'comercial')
  ORDER BY r.last_assigned_at ASC NULLS FIRST, r.rotation_order ASC, r.profile_id ASC
  LIMIT 1
  FOR UPDATE OF r SKIP LOCKED;

  IF v_profile_id IS NOT NULL THEN
    UPDATE public.meta_advisor_rotation
    SET last_assigned_at = now(),
        assigned_count = assigned_count + 1,
        updated_at = now()
    WHERE public.meta_advisor_rotation.profile_id = v_profile_id;

    RETURN QUERY
    SELECT p.id, COALESCE(NULLIF(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Asesor Comercial'), p.email
    FROM public.profiles p
    WHERE p.id = v_profile_id;
    RETURN;
  END IF;

  -- 2. Fallback seguro: tomar cualquier perfil comercial/admin y registrarlo en rotación
  SELECT p.id
  INTO v_profile_id
  FROM public.profiles p
  WHERE p.role IN ('comercial', 'admin')
  ORDER BY CASE WHEN p.role = 'comercial' THEN 0 ELSE 1 END, p.created_at ASC
  LIMIT 1;

  IF v_profile_id IS NOT NULL THEN
    INSERT INTO public.meta_advisor_rotation (profile_id, workspace_key, is_active, assigned_count, last_assigned_at)
    VALUES (v_profile_id, p_workspace_key, true, 1, now())
    ON CONFLICT ON CONSTRAINT meta_advisor_rotation_pkey
    DO UPDATE SET assigned_count = public.meta_advisor_rotation.assigned_count + 1, last_assigned_at = now();

    RETURN QUERY
    SELECT p.id, COALESCE(NULLIF(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Asesor Comercial'), p.email
    FROM public.profiles p
    WHERE p.id = v_profile_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_next_advisor_for_meta_lead(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_advisor_for_meta_lead(TEXT) TO service_role;

-- 8. RPC atómica para reclamar eventos webhook pendientes con SKIP LOCKED (solo service_role)
CREATE OR REPLACE FUNCTION public.claim_meta_webhook_events(p_batch_size INTEGER DEFAULT 20)
RETURNS SETOF public.meta_webhook_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT e.id
    FROM public.meta_webhook_events e
    WHERE e.status IN ('received', 'retry_pending')
      AND (e.next_retry_at IS NULL OR e.next_retry_at <= now())
      AND e.attempts < 5
    ORDER BY e.received_at ASC
    LIMIT GREATEST(1, LEAST(p_batch_size, 100))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.meta_webhook_events target
  SET status = 'processing',
      attempts = target.attempts + 1
  FROM picked
  WHERE target.id = picked.id
  RETURNING target.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_meta_webhook_events(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_meta_webhook_events(INTEGER) TO service_role;
