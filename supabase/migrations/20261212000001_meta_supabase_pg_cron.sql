-- =============================================================================
-- MIGRACIÓN 6 — RSD ADVERTISING: CRON JOBS DESATENDIDOS EN SUPABASE (VERCEL HOBBY)
-- Habilita pg_cron + pg_net y gestiona los 6 jobs de Meta vía Supabase Vault
-- Sin secretos en texto plano en cron.job; acceso exclusivo service_role.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Helper interno invocado por pg_cron: lee URL y CRON_SECRET desde Vault
--    en tiempo de ejecución (nunca expone secretos en cron.job.command).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.invoke_meta_cron_endpoint(p_path TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_base_url TEXT;
  v_secret   TEXT;
  v_req_id   BIGINT;
BEGIN
  IF p_path IS NULL OR left(p_path, 15) <> '/api/cron/meta/' THEN
    RAISE EXCEPTION 'INVALID_CRON_PATH: solo se permiten rutas /api/cron/meta/*';
  END IF;

  SELECT decrypted_secret
    INTO v_base_url
    FROM vault.decrypted_secrets
   WHERE name = 'meta_cron_app_base_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'meta_cron_secret'
   LIMIT 1;

  IF v_base_url IS NULL OR btrim(v_base_url) = '' OR v_secret IS NULL OR length(v_secret) < 16 THEN
    RAISE WARNING 'RSD Meta Cron omitido (%): meta_cron_app_base_url o meta_cron_secret no configurados en Vault.', p_path;
    RETURN NULL;
  END IF;

  SELECT net.http_get(
    url => rtrim(btrim(v_base_url), '/') || p_path,
    headers => jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Accept', 'application/json',
      'X-Cron-Provider', 'supabase-pg-cron'
    ),
    timeout_milliseconds => 55000
  )
  INTO v_req_id;

  RETURN v_req_id;
END;
$$;

REVOKE ALL ON FUNCTION private.invoke_meta_cron_endpoint(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.invoke_meta_cron_endpoint(TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Helper interno para upsert idempotente de secretos en Supabase Vault
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.upsert_vault_secret(
  p_name        TEXT,
  p_secret      TEXT,
  p_description TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_id UUID;
  v_new_id      UUID;
BEGIN
  SELECT id
    INTO v_existing_id
    FROM vault.secrets
   WHERE name = p_name
   LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    PERFORM vault.update_secret(v_existing_id, p_secret, p_name, p_description);
    RETURN v_existing_id;
  ELSE
    SELECT vault.create_secret(p_secret, p_name, p_description)
      INTO v_new_id;
    RETURN v_new_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.upsert_vault_secret(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.upsert_vault_secret(TEXT, TEXT, TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. RPC (solo service_role): configurar/reactivar los 6 jobs en pg_cron + Vault
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.configure_meta_cron_jobs(
  p_app_base_url TEXT,
  p_cron_secret  TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_url TEXT;
  v_host      TEXT;
  v_job_id    BIGINT;
BEGIN
  v_clean_url := rtrim(btrim(COALESCE(p_app_base_url, '')), '/');

  IF v_clean_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$' THEN
    RAISE EXCEPTION 'INVALID_APP_BASE_URL: debe ser una URL HTTPS pública válida (ej. https://tu-crm.vercel.app)';
  END IF;

  v_host := lower(regexp_replace(regexp_replace(v_clean_url, '^https://', ''), ':[0-9]+$', ''));

  IF v_host IN ('localhost', '127.0.0.1', '0.0.0.0')
     OR v_host ~ '^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)'
     OR position('.' IN v_host) = 0
  THEN
    RAISE EXCEPTION 'INVALID_APP_BASE_URL: no se permiten hosts internos o locales';
  END IF;

  IF p_cron_secret IS NULL OR length(btrim(p_cron_secret)) < 16 THEN
    RAISE EXCEPTION 'INVALID_CRON_SECRET: debe tener al menos 16 caracteres';
  END IF;

  PERFORM private.upsert_vault_secret(
    'meta_cron_app_base_url',
    v_clean_url,
    'URL base HTTPS de producción en Vercel para los Cron Jobs de RSD Advertising'
  );

  PERFORM private.upsert_vault_secret(
    'meta_cron_secret',
    btrim(p_cron_secret),
    'Bearer CRON_SECRET compartido entre Supabase pg_cron y Vercel /api/cron/meta/*'
  );

  -- Reprogramar de forma idempotente los 6 jobs gestionados por RSD Advertising
  FOR v_job_id IN
    SELECT jobid
      FROM cron.job
     WHERE jobname IN (
       'rsd_meta_process_conversions',
       'rsd_meta_backfill_leads',
       'rsd_meta_sync_campaigns',
       'rsd_meta_sync_insights_recent',
       'rsd_meta_sync_insights_historical',
       'rsd_meta_health_check'
     )
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'rsd_meta_process_conversions',
    '*/10 * * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/process-conversions');$cron$
  );

  PERFORM cron.schedule(
    'rsd_meta_backfill_leads',
    '*/30 * * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/backfill-leads');$cron$
  );

  PERFORM cron.schedule(
    'rsd_meta_sync_campaigns',
    '*/30 * * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/sync-campaigns');$cron$
  );

  PERFORM cron.schedule(
    'rsd_meta_sync_insights_recent',
    '*/30 * * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/sync-insights?mode=recent');$cron$
  );

  PERFORM cron.schedule(
    'rsd_meta_sync_insights_historical',
    '0 8 * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/sync-insights?mode=historical');$cron$
  );

  PERFORM cron.schedule(
    'rsd_meta_health_check',
    '0 */6 * * *',
    $cron$SELECT private.invoke_meta_cron_endpoint('/api/cron/meta/health-check');$cron$
  );

  RETURN jsonb_build_object(
    'configured', true,
    'app_base_url', v_clean_url,
    'jobs_count', 6
  );
END;
$$;

REVOKE ALL ON FUNCTION public.configure_meta_cron_jobs(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.configure_meta_cron_jobs(TEXT, TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. RPC (solo service_role): pausar/desprogramar los 6 jobs en pg_cron
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.unschedule_meta_cron_jobs()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_job_id BIGINT;
  v_count  INTEGER := 0;
BEGIN
  FOR v_job_id IN
    SELECT jobid
      FROM cron.job
     WHERE jobname IN (
       'rsd_meta_process_conversions',
       'rsd_meta_backfill_leads',
       'rsd_meta_sync_campaigns',
       'rsd_meta_sync_insights_recent',
       'rsd_meta_sync_insights_historical',
       'rsd_meta_health_check'
     )
  LOOP
    PERFORM cron.unschedule(v_job_id);
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'unscheduled_count', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unschedule_meta_cron_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unschedule_meta_cron_jobs() TO service_role;

-- -----------------------------------------------------------------------------
-- 5. RPC (solo service_role): consultar estado de jobs (NUNCA expone CRON_SECRET)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_meta_cron_jobs_status()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_app_base_url    TEXT;
  v_has_cron_secret BOOLEAN;
  v_jobs            JSONB;
  v_active_count    INTEGER;
BEGIN
  SELECT NULLIF(btrim(decrypted_secret), '')
    INTO v_app_base_url
    FROM vault.decrypted_secrets
   WHERE name = 'meta_cron_app_base_url'
   LIMIT 1;

  SELECT EXISTS (
    SELECT 1
      FROM vault.decrypted_secrets
     WHERE name = 'meta_cron_secret'
       AND length(btrim(COALESCE(decrypted_secret, ''))) >= 16
  ) INTO v_has_cron_secret;

  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'jobname', j.jobname,
          'schedule', j.schedule,
          'active', j.active,
          'last_status', r.status,
          'last_run_at', r.start_time,
          'last_return_message', left(COALESCE(r.return_message, ''), 180)
        )
        ORDER BY j.jobname
      ),
      '[]'::jsonb
    ),
    COUNT(*) FILTER (WHERE j.active)::INTEGER
  INTO v_jobs, v_active_count
  FROM cron.job j
  LEFT JOIN LATERAL (
    SELECT d.status, d.start_time, d.return_message
      FROM cron.job_run_details d
     WHERE d.jobid = j.jobid
     ORDER BY d.start_time DESC
     LIMIT 1
  ) r ON true
  WHERE j.jobname LIKE 'rsd_meta_%';

  RETURN jsonb_build_object(
    'configured', (v_app_base_url IS NOT NULL AND COALESCE(v_has_cron_secret, false) AND COALESCE(v_active_count, 0) = 6),
    'app_base_url', v_app_base_url,
    'has_cron_secret', COALESCE(v_has_cron_secret, false),
    'active_jobs_count', COALESCE(v_active_count, 0),
    'jobs', COALESCE(v_jobs, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_meta_cron_jobs_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_meta_cron_jobs_status() TO service_role;
