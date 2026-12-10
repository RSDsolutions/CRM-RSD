-- =============================================================
-- MIGRACIÓN META 04: CONVERSIONS API PARA CRM, COLA TRANSACCIONAL Y TRIGGER
-- RSD Solutions CRM — Módulo RSD Advertising
-- =============================================================

-- 1. Tabla: meta_funnel_stages (Mapeo administrable de estados CRM -> eventos Meta CAPI CRM)
CREATE TABLE IF NOT EXISTS public.meta_funnel_stages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key      TEXT NOT NULL DEFAULT 'rsd-default',
  crm_status         TEXT NOT NULL,
  stage_group_key    TEXT NOT NULL,
  display_name       TEXT NOT NULL,
  meta_event_name    TEXT NOT NULL,
  stage_order        INTEGER NOT NULL,
  is_enabled         BOOLEAN NOT NULL DEFAULT true,
  send_value         BOOLEAN NOT NULL DEFAULT false,
  allow_repeat       BOOLEAN NOT NULL DEFAULT false,
  max_days_from_lead INTEGER NOT NULL DEFAULT 28 CHECK (max_days_from_lead >= 1 AND max_days_from_lead <= 90),
  description        TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, crm_status)
);

DROP TRIGGER IF EXISTS trigger_set_meta_funnel_stages_updated_at ON public.meta_funnel_stages;
CREATE TRIGGER trigger_set_meta_funnel_stages_updated_at
  BEFORE UPDATE ON public.meta_funnel_stages
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_funnel_stages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_funnel_stages FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_funnel_stages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_funnel_stages TO authenticated;

-- Seed idempotente con el embudo comercial real de RSD Solutions
INSERT INTO public.meta_funnel_stages (
  workspace_key, crm_status, stage_group_key, display_name, meta_event_name, stage_order, is_enabled, send_value, description
) VALUES
  ('rsd-default', 'Nuevo',           'lead_received',   'Lead recibido',       'LeadReceived',          10, true,  false, 'Recepción inicial en CRM para integridad del embudo Meta CRM.'),
  ('rsd-default', 'Contactado',      'contacted',       'Contacto efectivo',   'Contacted',             20, true,  false, 'Primer contacto confirmado con el prospecto.'),
  ('rsd-default', 'Diagnóstico',     'qualified',       'Prospecto calificado','QualifiedLead',         30, true,  false, 'Diagnóstico agendado/completado (candidata principal para Conversion Leads).'),
  ('rsd-default', 'Demo',            'demo',            'Demo realizada',      'DemoCompleted',         40, true,  false, 'Demostración técnica en curso o presentada.'),
  ('rsd-default', 'Feedback Demo',   'demo_feedback',   'Feedback Demo',       'DemoFeedback',          45, false, false, 'Etapa intermedia opcional; desactivada por defecto para evitar ruido.'),
  ('rsd-default', 'Propuesta',       'proposal',        'Propuesta enviada',   'ProposalSent',          50, true,  false, 'Propuesta económica formal enviada al prospecto.'),
  ('rsd-default', 'Negociación',     'negotiation',     'Negociación',         'OpportunityNegotiation',60, false, false, 'Opcional; desactivada por defecto.'),
  ('rsd-default', 'Aprobado',        'approved',        'Aprobado',            'OpportunityApproved',   65, false, false, 'Opcional; desactivada por defecto.'),
  ('rsd-default', 'Convertido',      'converted',       'Venta concretada',    'ConvertedCustomer',     70, true,  true,  'Conversión a cliente formal / venta cerrada (con valor real USD).'),
  ('rsd-default', 'Cerrado-Ganado',  'converted',       'Venta concretada',    'ConvertedCustomer',     70, true,  true,  'Alias legacy de Convertido; comparte stage_group_key para evitar duplicados.'),
  ('rsd-default', 'Cerrado-Perdido', 'disqualified',    'Descalificado/Perdido','Disqualified',         90, false, false, 'Señal negativa opcional; desactivada por defecto.'),
  ('rsd-default', 'Perdido',         'disqualified',    'Descalificado/Perdido','Disqualified',         90, false, false, 'Alias de Cerrado-Perdido; comparte stage_group_key.')
ON CONFLICT (workspace_key, crm_status) DO NOTHING;

-- 2. Tabla: meta_capi_settings (Configuración global de CAPI CRM y frecuencias)
CREATE TABLE IF NOT EXISTS public.meta_capi_settings (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key               TEXT NOT NULL UNIQUE DEFAULT 'rsd-default',
  dataset_id                  TEXT,
  lead_event_source           TEXT NOT NULL DEFAULT 'RSD Solutions CRM',
  is_enabled                  BOOLEAN NOT NULL DEFAULT false,
  test_mode                   BOOLEAN NOT NULL DEFAULT false,
  test_event_code             TEXT,
  send_hashed_pii             BOOLEAN NOT NULL DEFAULT false,
  campaigns_sync_interval_min INTEGER NOT NULL DEFAULT 30 CHECK (campaigns_sync_interval_min >= 5),
  insights_sync_interval_min  INTEGER NOT NULL DEFAULT 30 CHECK (insights_sync_interval_min >= 5),
  backfill_interval_min       INTEGER NOT NULL DEFAULT 30 CHECK (backfill_interval_min >= 5),
  updated_by                  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trigger_set_meta_capi_settings_updated_at ON public.meta_capi_settings;
CREATE TRIGGER trigger_set_meta_capi_settings_updated_at
  BEFORE UPDATE ON public.meta_capi_settings
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_capi_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_capi_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_capi_settings TO service_role;
GRANT SELECT, UPDATE ON public.meta_capi_settings TO authenticated;

INSERT INTO public.meta_capi_settings (workspace_key)
VALUES ('rsd-default')
ON CONFLICT (workspace_key) DO NOTHING;

-- 3. Tabla: meta_conversion_events (Cola transaccional idempotente de eventos CAPI CRM)
CREATE TABLE IF NOT EXISTS public.meta_conversion_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key      TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id    UUID NULL,
  lead_id            UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  stage_id           UUID REFERENCES public.meta_funnel_stages(id) ON DELETE SET NULL,
  stage_group_key    TEXT NOT NULL,
  crm_status         TEXT NOT NULL,
  meta_event_name    TEXT NOT NULL,
  event_id           TEXT NOT NULL UNIQUE,
  meta_leadgen_id    TEXT,
  dataset_id         TEXT,
  event_time         TIMESTAMPTZ NOT NULL,
  event_value        NUMERIC(12,2),
  event_currency     TEXT NOT NULL DEFAULT 'USD',
  status             TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'internal_recorded', 'pending', 'processing', 'sent',
      'accepted', 'retry_pending', 'rejected_permanent', 'skipped_ineligible'
    )),
  ineligible_reason  TEXT,
  attempts           INTEGER NOT NULL DEFAULT 0,
  max_attempts       INTEGER NOT NULL DEFAULT 5,
  next_retry_at      TIMESTAMPTZ DEFAULT now(),
  locked_at          TIMESTAMPTZ,
  locked_by          TEXT,
  last_attempt_at    TIMESTAMPTZ,
  accepted_at        TIMESTAMPTZ,
  last_http_status   INTEGER,
  last_error_code    TEXT,
  last_error_message TEXT,
  last_meta_response JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_conv_lead_stage_group
  ON public.meta_conversion_events (lead_id, stage_group_key);

CREATE INDEX IF NOT EXISTS idx_meta_conv_queue_ready
  ON public.meta_conversion_events (next_retry_at ASC)
  WHERE status IN ('pending', 'retry_pending');

CREATE INDEX IF NOT EXISTS idx_meta_conv_status_created
  ON public.meta_conversion_events (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_conv_lead_id
  ON public.meta_conversion_events (lead_id);

DROP TRIGGER IF EXISTS trigger_set_meta_conversion_events_updated_at ON public.meta_conversion_events;
CREATE TRIGGER trigger_set_meta_conversion_events_updated_at
  BEFORE UPDATE ON public.meta_conversion_events
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_conversion_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_conversion_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_conversion_events TO service_role;
GRANT SELECT ON public.meta_conversion_events TO authenticated;

-- 4. Tabla: meta_event_logs (Bitácora append-only de cada intento de envío a Meta CAPI)
CREATE TABLE IF NOT EXISTS public.meta_event_logs (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversion_event_id       UUID NOT NULL REFERENCES public.meta_conversion_events(id) ON DELETE CASCADE,
  attempt_number            INTEGER NOT NULL,
  request_payload_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
  http_status               INTEGER,
  response_body             JSONB,
  fbtrace_id                TEXT,
  is_transient_error        BOOLEAN,
  error_message             TEXT,
  duration_ms               INTEGER,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_event_logs_event_created
  ON public.meta_event_logs (conversion_event_id, created_at DESC);

ALTER TABLE public.meta_event_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_event_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_event_logs TO service_role;
GRANT SELECT ON public.meta_event_logs TO authenticated;

-- 5. Trigger transaccional: encola automáticamente eventos CAPI CRM ante cualquier cambio de estado en leads
--    (captura tanto Server Actions como Drag & Drop directo del Kanban sin depender de Meta)
CREATE OR REPLACE FUNCTION private.enqueue_meta_conversion_on_lead_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_stage       RECORD;
  v_settings    RECORD;
  v_event_id    TEXT;
  v_status      TEXT := 'pending';
  v_reason      TEXT := NULL;
  v_value       NUMERIC(12,2) := NULL;
  v_lead_origin TIMESTAMPTZ;
  v_has_dnc     BOOLEAN := false;
BEGIN
  -- Solo actuar en INSERT o cuando status realmente cambie
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Solo leads con atribución Meta (leadgen_id o plataforma Meta)
  IF NEW.meta_leadgen_id IS NULL
     AND COALESCE(NEW.source_platform, '') NOT IN ('facebook', 'instagram', 'meta')
  THEN
    RETURN NEW;
  END IF;

  -- Buscar etapa mapeada y habilitada
  SELECT * INTO v_stage
  FROM public.meta_funnel_stages
  WHERE workspace_key = 'rsd-default'
    AND crm_status = NEW.status::TEXT
  LIMIT 1;

  IF NOT FOUND OR v_stage.is_enabled = false THEN
    RETURN NEW;
  END IF;

  -- Leer configuración CAPI
  SELECT * INTO v_settings
  FROM public.meta_capi_settings
  WHERE workspace_key = 'rsd-default'
  LIMIT 1;

  -- Verificar do_not_contact en lost_opportunities (cumplimiento LOPDP)
  SELECT EXISTS (
    SELECT 1 FROM public.lost_opportunities lo
    WHERE lo.lead_id = NEW.id AND lo.do_not_contact = true
  ) INTO v_has_dnc;

  v_lead_origin := COALESCE(NEW.meta_created_time, NEW.created_at, now());

  -- Evaluar elegibilidad real antes de encolar
  IF NEW.meta_opt_out = true OR v_has_dnc = true THEN
    v_status := 'skipped_ineligible';
    v_reason := 'LOPDP_OPT_OUT: El titular registró oposición o solicitud de no contacto.';
  ELSIF NEW.meta_leadgen_id IS NULL AND NEW.normalized_email IS NULL AND NEW.normalized_phone IS NULL THEN
    v_status := 'skipped_ineligible';
    v_reason := 'MISSING_IDENTIFIERS: El lead carece de meta_leadgen_id, email y teléfono válidos.';
  ELSIF v_settings IS NULL OR v_settings.is_enabled = false OR COALESCE(btrim(v_settings.dataset_id), '') = '' THEN
    v_status := 'internal_recorded';
    v_reason := 'CAPI_NOT_ENABLED: Evento registrado internamente; CAPI CRM desactivado o sin Dataset ID.';
  ELSIF EXTRACT(EPOCH FROM (now() - v_lead_origin)) > (v_stage.max_days_from_lead * 86400) THEN
    v_status := 'skipped_ineligible';
    v_reason := format('ATTRIBUTION_WINDOW_EXCEEDED: Superó la ventana de %s días desde captación.', v_stage.max_days_from_lead);
  END IF;

  -- Calcular valor real solo si la etapa lo solicita (nunca inventar montos)
  IF v_stage.send_value = true THEN
    SELECT COALESCE(
      (SELECT SUM(pay.amount) FROM public.payments pay WHERE pay.client_id = NEW.client_id AND pay.status = 'Confirmado'),
      (SELECT pr.total FROM public.proposals pr WHERE pr.lead_id = NEW.id AND pr.status = 'Aceptada' ORDER BY pr.accepted_at DESC NULLS LAST LIMIT 1),
      (SELECT pj.price FROM public.projects pj WHERE pj.client_id = NEW.client_id ORDER BY pj.created_at DESC LIMIT 1)
    ) INTO v_value;
  END IF;

  v_event_id := 'rsd_' || NEW.id::TEXT || '_' || v_stage.stage_group_key;

  INSERT INTO public.meta_conversion_events (
    workspace_key,
    lead_id,
    stage_id,
    stage_group_key,
    crm_status,
    meta_event_name,
    event_id,
    meta_leadgen_id,
    dataset_id,
    event_time,
    event_value,
    event_currency,
    status,
    ineligible_reason,
    next_retry_at
  ) VALUES (
    'rsd-default',
    NEW.id,
    v_stage.id,
    v_stage.stage_group_key,
    NEW.status::TEXT,
    v_stage.meta_event_name,
    v_event_id,
    NEW.meta_leadgen_id,
    v_settings.dataset_id,
    GREATEST(now(), v_lead_origin + INTERVAL '1 second'),
    v_value,
    'USD',
    v_status,
    v_reason,
    CASE WHEN v_status = 'pending' THEN now() ELSE NULL END
  )
  ON CONFLICT (lead_id, stage_group_key) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enqueue_meta_conversion_on_lead_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.enqueue_meta_conversion_on_lead_change() TO service_role;

DROP TRIGGER IF EXISTS trigger_enqueue_meta_conversion ON public.leads;
CREATE TRIGGER trigger_enqueue_meta_conversion
  AFTER INSERT OR UPDATE OF status ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION private.enqueue_meta_conversion_on_lead_change();

-- 6. RPC atómica para reclamar lotes de la cola CAPI con SKIP LOCKED y recuperación de locks huérfanos
CREATE OR REPLACE FUNCTION public.claim_meta_conversion_events(
  p_batch_size INTEGER DEFAULT 25,
  p_worker_id  TEXT DEFAULT 'cron-worker'
)
RETURNS SETOF public.meta_conversion_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Liberar locks huérfanos (> 5 minutos sin respuesta)
  UPDATE public.meta_conversion_events
  SET status = 'retry_pending',
      locked_at = NULL,
      locked_by = NULL,
      next_retry_at = now() + INTERVAL '1 minute'
  WHERE status = 'processing'
    AND locked_at < now() - INTERVAL '5 minutes';

  RETURN QUERY
  WITH picked AS (
    SELECT e.id
    FROM public.meta_conversion_events e
    WHERE e.status IN ('pending', 'retry_pending')
      AND (e.next_retry_at IS NULL OR e.next_retry_at <= now())
      AND e.attempts < e.max_attempts
    ORDER BY e.next_retry_at ASC NULLS FIRST, e.created_at ASC
    LIMIT GREATEST(1, LEAST(p_batch_size, 100))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.meta_conversion_events target
  SET status = 'processing',
      locked_at = now(),
      locked_by = p_worker_id,
      attempts = target.attempts + 1,
      last_attempt_at = now(),
      updated_at = now()
  FROM picked
  WHERE target.id = picked.id
  RETURNING target.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_meta_conversion_events(INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_meta_conversion_events(INTEGER, TEXT) TO service_role;
