-- =============================================================================
-- MIGRACIÓN 12 — WHATSAPP BUSINESS CLOUD API + COEXISTENCIA + CAPI MENSAJES
-- 100 % aditiva, idempotente, RLS estricto y Realtime habilitado para el Inbox.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columna `ctwa_clid` aditiva en `leads` para atribución Click-to-WhatsApp
-- -----------------------------------------------------------------------------
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

CREATE INDEX IF NOT EXISTS idx_leads_ctwa_clid
  ON public.leads (ctwa_clid)
  WHERE ctwa_clid IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Cuentas / Números de WhatsApp Business (Prueba, Cloud API o Coexistencia)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_accounts (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key          TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id        UUID NULL,
  waba_id                TEXT NOT NULL,
  phone_number_id        TEXT NOT NULL,
  display_phone_number   TEXT NOT NULL,
  verified_name          TEXT,
  mode                   TEXT NOT NULL DEFAULT 'test_sandbox'
    CHECK (mode IN ('test_sandbox', 'cloud_api', 'coexistence')),
  capi_dataset_id        TEXT DEFAULT '931837959574062',
  access_token_encrypted TEXT,
  embedded_config_id     TEXT,
  is_default             BOOLEAN NOT NULL DEFAULT false,
  is_active              BOOLEAN NOT NULL DEFAULT true,
  webhook_subscribed     BOOLEAN NOT NULL DEFAULT false,
  quality_rating         TEXT,
  last_synced_at         TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_accounts_phone UNIQUE (workspace_key, phone_number_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_accounts_waba
  ON public.whatsapp_accounts (workspace_key, waba_id);

DROP TRIGGER IF EXISTS trigger_whatsapp_accounts_updated_at ON public.whatsapp_accounts;
CREATE TRIGGER trigger_whatsapp_accounts_updated_at
  BEFORE UPDATE ON public.whatsapp_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.whatsapp_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_accounts_admin_all" ON public.whatsapp_accounts;
CREATE POLICY "whatsapp_accounts_admin_all"
  ON public.whatsapp_accounts
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "whatsapp_accounts_comercial_select" ON public.whatsapp_accounts;
CREATE POLICY "whatsapp_accounts_comercial_select"
  ON public.whatsapp_accounts
  FOR SELECT
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'comercial');

-- -----------------------------------------------------------------------------
-- 3. Conversaciones de WhatsApp (1 hilo por número de cliente y cuenta WA)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key           TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id         UUID NULL,
  account_id              UUID NOT NULL REFERENCES public.whatsapp_accounts(id) ON DELETE CASCADE,
  lead_id                 UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  wa_id                   TEXT NOT NULL,
  profile_name            TEXT,
  last_message_preview    TEXT,
  last_message_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_inbound_at         TIMESTAMPTZ,
  last_outbound_at        TIMESTAMPTZ,
  unread_count            INT NOT NULL DEFAULT 0,
  status                  TEXT NOT NULL DEFAULT 'abierta'
    CHECK (status IN ('abierta', 'resuelta', 'archivada')),
  is_from_ctwa_ad         BOOLEAN NOT NULL DEFAULT false,
  ctwa_clid               TEXT,
  referral_ad_id          TEXT,
  referral_source_id      TEXT,
  referral_headline       TEXT,
  referral_source_url     TEXT,
  referral_raw            JSONB,
  service_window_until    TIMESTAMPTZ,
  free_entry_window_until TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_conv_wa UNIQUE (workspace_key, account_id, wa_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_conv_last_msg
  ON public.whatsapp_conversations (workspace_key, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conv_lead
  ON public.whatsapp_conversations (lead_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conv_account
  ON public.whatsapp_conversations (account_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conv_ctwa
  ON public.whatsapp_conversations (ctwa_clid)
  WHERE ctwa_clid IS NOT NULL;

DROP TRIGGER IF EXISTS trigger_whatsapp_conv_updated_at ON public.whatsapp_conversations;
CREATE TRIGGER trigger_whatsapp_conv_updated_at
  BEFORE UPDATE ON public.whatsapp_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_conv_staff_all" ON public.whatsapp_conversations;
CREATE POLICY "whatsapp_conv_staff_all"
  ON public.whatsapp_conversations
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'))
  WITH CHECK ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

-- -----------------------------------------------------------------------------
-- 4. Mensajes de WhatsApp (entrantes, salientes CRM y ecos del celular)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key   TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id UUID NULL,
  conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES public.whatsapp_accounts(id) ON DELETE CASCADE,
  wa_message_id   TEXT NOT NULL,
  direction       TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound', 'outbound_echo')),
  source          TEXT NOT NULL DEFAULT 'customer'
    CHECK (source IN ('customer', 'crm', 'mobile_app_echo', 'system')),
  message_type    TEXT NOT NULL DEFAULT 'text',
  body_text       TEXT,
  media_id        TEXT,
  media_mime_type TEXT,
  media_caption   TEXT,
  status          TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'sent', 'delivered', 'read', 'failed')),
  error_message   TEXT,
  sent_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  wa_timestamp    TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw_payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_msg_ext UNIQUE (workspace_key, wa_message_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_msg_conv_time
  ON public.whatsapp_messages (conversation_id, wa_timestamp ASC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_msg_account
  ON public.whatsapp_messages (account_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_msg_sent_by
  ON public.whatsapp_messages (sent_by);

DROP TRIGGER IF EXISTS trigger_whatsapp_msg_updated_at ON public.whatsapp_messages;
CREATE TRIGGER trigger_whatsapp_msg_updated_at
  BEFORE UPDATE ON public.whatsapp_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_msg_staff_all" ON public.whatsapp_messages;
CREATE POLICY "whatsapp_msg_staff_all"
  ON public.whatsapp_messages
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'))
  WITH CHECK ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

-- -----------------------------------------------------------------------------
-- 5. Eventos CAPI para Mensajes Empresariales (retroalimentación ctwa_clid)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_capi_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_key   TEXT NOT NULL DEFAULT 'rsd-default',
  organization_id UUID NULL,
  conversation_id UUID REFERENCES public.whatsapp_conversations(id) ON DELETE SET NULL,
  lead_id         UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  event_id        TEXT NOT NULL,
  event_name      TEXT NOT NULL,
  ctwa_clid       TEXT NOT NULL,
  dataset_id      TEXT NOT NULL,
  value_usd       NUMERIC(12, 2),
  currency        TEXT NOT NULL DEFAULT 'USD',
  status          TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed')),
  meta_response   JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message   TEXT,
  sent_at         TIMESTAMPTZ,
  created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_capi_event UNIQUE (workspace_key, event_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_capi_conv
  ON public.whatsapp_capi_events (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_capi_lead
  ON public.whatsapp_capi_events (lead_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_capi_created_by
  ON public.whatsapp_capi_events (created_by);

DROP TRIGGER IF EXISTS trigger_whatsapp_capi_updated_at ON public.whatsapp_capi_events;
CREATE TRIGGER trigger_whatsapp_capi_updated_at
  BEFORE UPDATE ON public.whatsapp_capi_events
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.whatsapp_capi_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_capi_staff_all" ON public.whatsapp_capi_events;
CREATE POLICY "whatsapp_capi_staff_all"
  ON public.whatsapp_capi_events
  FOR ALL
  TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'))
  WITH CHECK ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

-- -----------------------------------------------------------------------------
-- 6. Habilitar Supabase Realtime en conversaciones y mensajes (idempotente)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'whatsapp_conversations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversations;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'whatsapp_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
