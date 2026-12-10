-- =============================================================
-- MIGRACIÓN META 01: SEGURIDAD RBAC, CONEXIONES OAUTH Y ACTIVOS META
-- RSD Solutions CRM — Módulo RSD Advertising
-- 100% aditiva. No altera datos ni tablas comerciales existentes.
-- =============================================================

-- 1. Esquema privado para funciones privilegiadas (no expuesto en PostgREST)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 2. Función segura de verificación de rol basada en public.profiles (NO en user_metadata editable)
CREATE OR REPLACE FUNCTION private.get_verified_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT p.role
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
      LIMIT 1
    ),
    'comercial'
  );
$$;

REVOKE ALL ON FUNCTION private.get_verified_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_verified_user_role() TO authenticated, service_role;

-- 3. Protección contra escalada de privilegios en public.profiles.role
CREATE OR REPLACE FUNCTION private.guard_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_db_role TEXT;
  v_caller_role TEXT;
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    v_db_role := current_setting('role', true);
    IF v_db_role IN ('service_role', 'postgres', 'supabase_admin') THEN
      RETURN NEW;
    END IF;

    SELECT p.role INTO v_caller_role
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
    LIMIT 1;

    IF COALESCE(v_caller_role, '') <> 'admin' THEN
      RAISE EXCEPTION 'ROLE_ESCALATION_DENIED: Solo un administrador puede modificar roles de usuario.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_profile_role_escalation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.guard_profile_role_escalation() TO service_role;

DROP TRIGGER IF EXISTS trigger_guard_profile_role ON public.profiles;
CREATE TRIGGER trigger_guard_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_profile_role_escalation();

-- 4. Tabla: meta_connections (contiene tokens cifrados — ACCESO EXCLUSIVO service_role)
CREATE TABLE IF NOT EXISTS public.meta_connections (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key          TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id        UUID NULL,
  connection_mode        TEXT NOT NULL DEFAULT 'oauth'
    CHECK (connection_mode IN ('oauth', 'system_user')),
  meta_app_id            TEXT NOT NULL,
  meta_user_id           TEXT,
  meta_user_name         TEXT,
  business_id            TEXT,
  business_name          TEXT,
  access_token_encrypted TEXT NOT NULL,
  encryption_key_version SMALLINT NOT NULL DEFAULT 1,
  token_type             TEXT NOT NULL DEFAULT 'long_lived_user',
  granted_scopes         TEXT[] NOT NULL DEFAULT '{}',
  token_expires_at       TIMESTAMPTZ,
  data_access_expires_at TIMESTAMPTZ,
  last_verified_at       TIMESTAMPTZ,
  status                 TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expiring_soon', 'expired', 'revoked', 'disconnected', 'error')),
  last_error_code        TEXT,
  last_error_message     TEXT,
  connected_by           UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  disconnected_at        TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_connections_workspace_status
  ON public.meta_connections (workspace_key, status);

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_connections_active_workspace
  ON public.meta_connections (workspace_key)
  WHERE status IN ('active', 'expiring_soon');

DROP TRIGGER IF EXISTS trigger_set_meta_connections_updated_at ON public.meta_connections;
CREATE TRIGGER trigger_set_meta_connections_updated_at
  BEFORE UPDATE ON public.meta_connections
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_connections TO service_role;

-- 5. Tabla: meta_oauth_states (anti-CSRF / anti-replay — ACCESO EXCLUSIVO service_role)
CREATE TABLE IF NOT EXISTS public.meta_oauth_states (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key  TEXT NOT NULL DEFAULT 'rsd-default',
  state_hash     TEXT NOT NULL UNIQUE,
  user_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  redirect_after TEXT,
  expires_at     TIMESTAMPTZ NOT NULL,
  consumed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_oauth_states_expires
  ON public.meta_oauth_states (expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE public.meta_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_oauth_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_oauth_states TO service_role;

-- 6. Tabla: meta_assets (Páginas FB, cuentas IG, Datasets CAPI — contiene page tokens cifrados, ACCESO EXCLUSIVO service_role)
CREATE TABLE IF NOT EXISTS public.meta_assets (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key             TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id           UUID NULL,
  connection_id             UUID NOT NULL REFERENCES public.meta_connections(id) ON DELETE CASCADE,
  asset_type                TEXT NOT NULL
    CHECK (asset_type IN ('page', 'instagram_account', 'dataset')),
  meta_asset_id             TEXT NOT NULL,
  name                      TEXT NOT NULL,
  category                  TEXT,
  access_token_encrypted    TEXT,
  encryption_key_version    SMALLINT NOT NULL DEFAULT 1,
  is_selected               BOOLEAN NOT NULL DEFAULT false,
  webhook_subscribed        BOOLEAN NOT NULL DEFAULT false,
  webhook_subscribed_fields TEXT[] NOT NULL DEFAULT '{}',
  metadata                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at            TIMESTAMPTZ,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, asset_type, meta_asset_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_assets_connection_type
  ON public.meta_assets (connection_id, asset_type);

CREATE INDEX IF NOT EXISTS idx_meta_assets_selected
  ON public.meta_assets (workspace_key, asset_type)
  WHERE is_selected = true;

DROP TRIGGER IF EXISTS trigger_set_meta_assets_updated_at ON public.meta_assets;
CREATE TRIGGER trigger_set_meta_assets_updated_at
  BEFORE UPDATE ON public.meta_assets
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_assets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_assets TO service_role;

-- 7. Tabla: meta_ad_accounts (Cuentas Publicitarias autorizadas — sin secretos)
CREATE TABLE IF NOT EXISTS public.meta_ad_accounts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key         TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id       UUID NULL,
  connection_id         UUID NOT NULL REFERENCES public.meta_connections(id) ON DELETE CASCADE,
  meta_ad_account_id    TEXT NOT NULL,
  account_numeric_id    TEXT NOT NULL,
  name                  TEXT NOT NULL,
  account_status        INTEGER,
  currency              TEXT NOT NULL DEFAULT 'USD',
  timezone_name         TEXT,
  timezone_offset_hours NUMERIC(4,2),
  is_selected           BOOLEAN NOT NULL DEFAULT false,
  last_synced_at        TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_key, meta_ad_account_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_ad_accounts_connection
  ON public.meta_ad_accounts (connection_id);

CREATE INDEX IF NOT EXISTS idx_meta_ad_accounts_selected
  ON public.meta_ad_accounts (workspace_key)
  WHERE is_selected = true;

DROP TRIGGER IF EXISTS trigger_set_meta_ad_accounts_updated_at ON public.meta_ad_accounts;
CREATE TRIGGER trigger_set_meta_ad_accounts_updated_at
  BEFORE UPDATE ON public.meta_ad_accounts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.meta_ad_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_ad_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_ad_accounts TO service_role;
GRANT SELECT ON public.meta_ad_accounts TO authenticated;
