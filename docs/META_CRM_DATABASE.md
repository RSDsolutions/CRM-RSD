# Plan de Migraciones y Modelo de Datos — RSD Advertising (Supabase PostgreSQL 17)

**Proyecto:** `RSDsolutions/CRM-RSD` (Supabase PostgreSQL 17, flujo imperativo en `supabase/migrations/`)  
**Fecha:** 2026-12-10  
**Estado:** Plan aprobado para revisión previa a ejecución (**ninguna migración ha sido ejecutada todavía**).

---

## 1. Principios de Diseño de Base de Datos

1. **100 % Aditivo y Compatible:** No se elimina, renombra ni altera el tipo de ninguna columna o tabla comercial existente (`leads`, `clients`, `demos`, `proposals`, `projects`, `payments`, `activities`, `tasks`, `notifications`, `profiles`).
2. **Sin duplicación de columnas existentes:** `public.leads` ya cuenta con `lead_source TEXT` y `campaign TEXT`; por tanto **no se duplican**. Las nuevas columnas estructuradas complementan la atribución con IDs inmutables de Meta (`TEXT`).
3. **Regla crítica Supabase (Cambio global 30/10/2026 — Auto-Grants deshabilitados):** Toda migración declara explícitamente `REVOKE ALL` y los `GRANT` mínimos exactos a `service_role` y/o `authenticated`, además de `ENABLE ROW LEVEL SECURITY` y políticas específicas con subconsultas `(select ...)` para rendimiento.
4. **Aislamiento de secretos:** Los tokens OAuth/System User/Page cifrados viven en tablas con **cero permisos** para `anon` y `authenticated` (`REVOKE ALL ON ... FROM PUBLIC, anon, authenticated;`), accesibles únicamente desde backend vía `service_role`. **Nunca** se adjunta `handle_audit_log()` sobre tablas con tokens cifrados.
5. **Esquema `private` para funciones privilegiadas:** Las funciones `SECURITY DEFINER` nuevas (verificación de rol en `profiles`, reclamo atómico de cola `SKIP LOCKED`, asignación round-robin) se ubican en un esquema no expuesto `private` con `SET search_path = ''`, eliminando exposición accidental en PostgREST.
6. **Evolución futura multiempresa (sin implementar multi-tenant hoy):** Todas las tablas `meta_*` incluyen `workspace_key TEXT NOT NULL DEFAULT 'rsd-default'` y `organization_id UUID NULL` para escalar a multiempresa en el futuro sin reescribir claves.

---

## 2. Evaluación de Entidades Propuestas vs Esquema Real

| Entidad propuesta (Prompt) | Decisión arquitectónica | Justificación basada en el CRM real |
| :--- | :--- | :--- |
| `meta_connections` | **Crear** | Conexión principal OAuth / System User de RSD con token de usuario cifrado, estado de salud, `scopes`, `token_expires_at`, `data_access_expires_at`. |
| `meta_oauth_states` | **Crear (adicional seguridad)** | Nonces `state` de un solo uso con TTL de 10 min para protección CSRF y anti-replay en OAuth. |
| `meta_assets` | **Crear** | Activos autorizados (Páginas FB, cuentas IG vinculadas, Datasets CAPI CRM) con token de página cifrado (solo backend), estado de suscripción webhook `subscribed_apps` y bandera `is_selected`. |
| `meta_ad_accounts` | **Crear** | Cuentas publicitarias (`act_*`), moneda, zona horaria, estado de cuenta y selección activa para sincronización. |
| `meta_campaigns` | **Crear** | Campañas publicitarias sincronizadas (solo lectura): objetivo, estado efectivo, presupuestos diario/total, fechas Meta. |
| `meta_ad_sets` | **Crear** | Conjuntos de anuncios ligados a `meta_campaigns`: estado, presupuesto, objetivo de optimización y resumen de segmentación (`targeting_summary JSONB`). |
| `meta_ads` | **Crear** | Anuncios ligados a `meta_ad_sets` y `meta_campaigns`: estado, `creative_id`, resumen creativo y `meta_form_id` asociado. |
| `meta_forms` | **Crear** | Formularios Instantáneos (`leadgen_forms`) ligados a la Página (`meta_assets`): nombre, estado, preguntas normalizadas y cursor de respaldo (`last_backfill_at`). |
| `meta_insights_daily` | **Crear** | Métricas diarias oficiales de Meta por `(ad_account_id, entity_level, meta_entity_id, date_start)`: `impressions`, `reach`, `frequency`, `spend`, `clicks`, `ctr`, `cpc`, `cpm`, `actions JSONB`, `cost_per_action_type JSONB`, `meta_leads_count`. |
| `meta_webhook_events` | **Crear** | Buzón idempotente de notificaciones webhook crudas (`idempotency_key UNIQUE`), firma verificada, estado de procesamiento y trazabilidad de errores. |
| `meta_lead_submissions` | **Crear** | Registro inmutable de cada envío recibido de Meta Lead Ads (`meta_leadgen_id UNIQUE`). Vincula con `leads(id)` y opcionalmente `clients(id)`, guarda `raw_field_data`, resultado de deduplicación (`match_type`) y atribución exacta de ese envío. |
| `meta_lead_sources` | **Consolidada en `meta_forms` + `leads.source_platform`** | Evita redundancia: la fuente de un lead queda completamente modelada por `leads.source_platform` + `leads.lead_source` + `meta_forms` + `meta_lead_submissions`. |
| `meta_sync_logs` | **Crear** | Bitácora estructurada de ejecuciones de sincronización (campañas, insights, backfill leads, health check), duración, registros procesados, uso BUC y errores sanitizados (sin PII/tokens). |
| `meta_funnel_stages` | **Crear** | Configuración administrable que mapea etapas de `lead_status_enum` (ej. `Diagnóstico` → `QualifiedLead`, `Convertido`/`Cerrado-Ganado` → `ConvertedCustomer`) con elegibilidad, orden, envío de valor económico y estado activo. |
| `meta_conversion_events` + `meta_event_queue` | **Unificadas en `meta_conversion_events`** | Unificar el evento comercial y su estado de cola en una sola tabla transaccional con `status`, `next_retry_at`, `locked_at`, `locked_by` y `FOR UPDATE SKIP LOCKED` elimina inconsistencias de estado entre dos tablas gemelas y simplifica consultas del panel de conversiones. |
| `meta_event_logs` | **Crear** | Historial append-only de cada intento de envío a Meta Conversions API (payload sanitizado sin PII en claro, HTTP status, respuesta JSON de Meta, `fbtrace_id`, latencia y clasificación de error). |
| `meta_advisor_rotation` | **Crear (extensión ligera sobre `profiles`)** | Extiende el directorio real `public.profiles` (sin crear otro catálogo de asesores) indicando qué asesores `admin`/`comercial` participan en la asignación automática de leads Meta, su orden/peso y marca `last_assigned_at` para round-robin atómico. |

---

## 3. Diagrama Entidad-Relación (Integración con CRM Existente)

```mermaid
erDiagram
    meta_connections ||--o{ meta_assets : "autoriza"
    meta_connections ||--o{ meta_ad_accounts : "autoriza"
    meta_ad_accounts ||--o{ meta_campaigns : "contiene"
    meta_campaigns ||--o{ meta_ad_sets : "contiene"
    meta_ad_sets ||--o{ meta_ads : "contiene"
    meta_assets ||--o{ meta_forms : "posee"
    meta_ad_accounts ||--o{ meta_insights_daily : "mide"

    meta_webhook_events ||--o{ meta_lead_submissions : "origina"
    meta_forms ||--o{ meta_lead_submissions : "captura"
    meta_ads ||--o{ meta_lead_submissions : "atribuye"
    meta_lead_submissions }o--|| leads : "vincula / crea"

    leads ||--o{ activities : "historial"
    leads ||--o{ tasks : "seguimiento"
    leads ||--o{ demos : "demos"
    leads ||--o{ proposals : "propuestas"
    leads ||--o| clients : "convierte"
    clients ||--o{ projects : "proyectos"
    projects ||--o{ payments : "ingresos reales"

    profiles ||--o| meta_advisor_rotation : "participa en turnos"
    leads ||--o{ meta_conversion_events : "dispara"
    meta_funnel_stages ||--o{ meta_conversion_events : "mapea"
    meta_conversion_events ||--o{ meta_event_logs : "registra intentos"
```

---

## 4. Extensión Aditiva de `public.leads` y Protección de Columnas

### 4.1 Columnas aditivas propuestas en `public.leads`
```sql
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS source_platform    TEXT,          -- 'facebook' | 'instagram' | 'meta' | 'manual' | etc.
  ADD COLUMN IF NOT EXISTS source_campaign_id TEXT,          -- Meta campaign_id (string)
  ADD COLUMN IF NOT EXISTS source_adset_id    TEXT,          -- Meta adset_id (string)
  ADD COLUMN IF NOT EXISTS source_ad_id       TEXT,          -- Meta ad_id (string)
  ADD COLUMN IF NOT EXISTS source_form_id     TEXT,          -- Meta form_id (string)
  ADD COLUMN IF NOT EXISTS meta_leadgen_id    TEXT,          -- Meta leadgen_id (15-17+ dígitos como TEXT)
  ADD COLUMN IF NOT EXISTS meta_page_id       TEXT,          -- Meta page_id (string)
  ADD COLUMN IF NOT EXISTS meta_created_time  TIMESTAMPTZ,   -- created_time reportado por Meta
  ADD COLUMN IF NOT EXISTS attribution_status TEXT NOT NULL DEFAULT 'unattributed',
    -- 'unattributed' | 'meta_direct' | 'meta_organic' | 'meta_reengaged' | 'manual'
  ADD COLUMN IF NOT EXISTS meta_opt_out       BOOLEAN NOT NULL DEFAULT false,
    -- Cumplimiento LOPDP Ecuador: bloquea envío de eventos CAPI CRM si el titular ejerce oposición
  ADD COLUMN IF NOT EXISTS normalized_email   TEXT GENERATED ALWAYS AS (
    CASE WHEN email IS NOT NULL AND btrim(email) <> '' THEN lower(btrim(email)) ELSE NULL END
  ) STORED,
  ADD COLUMN IF NOT EXISTS normalized_phone   TEXT;          -- Formato E.164 (ej. +593991234567) mantenido por servicio/trigger
```

> **Compatibilidad garantizada:** Todas las columnas nuevas son nullable o tienen `DEFAULT` seguro (`attribution_status = 'unattributed'`, `meta_opt_out = false`). Los leads actuales permanecen 100 % intactos y las consultas de `KanbanBoard`, `LeadsView`, `LeadDetailSheet` y `nuevo-lead` no sufren ninguna regresión.

### 4.2 Índices sobre `public.leads`
```sql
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
```

### 4.3 Trigger de Inmutabilidad de Atribución (`BEFORE UPDATE ON public.leads`)
Dado que `public.leads` permite `UPDATE` a cualquier usuario `authenticated` (usado por el Kanban), se protege la atribución publicitaria a nivel de base de datos:
- Si `current_setting('role', true) IS DISTINCT FROM 'service_role'` y algún campo en (`source_platform`, `source_campaign_id`, `source_adset_id`, `source_ad_id`, `source_form_id`, `meta_leadgen_id`, `meta_page_id`, `meta_created_time`, `attribution_status`) cambia respecto a `OLD`, el trigger **rechaza la mutación** con excepción controlada (`ATTRIBUTION_IMMUTABLE: Los identificadores de atribución de Meta no pueden ser modificados por usuarios comerciales`).
- Únicamente `meta_opt_out` podrá ser marcado por un `admin` verificado (o `service_role`) para atender solicitudes LOPDP.

---

## 5. Plan Ordenado de Migraciones Incrementales (`supabase/migrations/`)

Las migraciones se dividirán en **5 archivos incrementales y atómicos**, respetando la convención cronológica del repositorio (`YYYYMMDDHHMMSS_<nombre>.sql`):

### Migración 1 — `*_meta_security_and_connections.sql` (Prerrequisito de Fase 2)
- Crea esquema `private` (`REVOKE ALL ON SCHEMA private FROM PUBLIC;`).
- Crea función segura `private.get_verified_user_role()`: lee `public.profiles.role` para `(select auth.uid())` con `SECURITY DEFINER SET search_path = ''`.
- Crea trigger defensivo `BEFORE UPDATE ON public.profiles`: impide que un usuario no-`admin` (y no-`service_role`) modifique su propia columna `role` (cierra vector de escalada de privilegios sin alterar RLS existentes).
- Crea tablas de conexión y secretos (**solo `service_role`**, cero acceso `anon`/`authenticated`):
  - `public.meta_connections`: `id`, `workspace_key`, `organization_id`, `connection_mode` (`'oauth' | 'system_user'`), `meta_app_id`, `meta_user_id`, `meta_user_name`, `business_id`, `business_name`, `access_token_encrypted`, `encryption_key_version`, `token_type`, `granted_scopes TEXT[]`, `token_expires_at`, `data_access_expires_at`, `last_verified_at`, `status` (`'active' | 'expiring_soon' | 'expired' | 'revoked' | 'disconnected' | 'error'`), `last_error_code`, `last_error_message`, `connected_by UUID REFERENCES public.profiles(id)`, `disconnected_at`, `created_at`, `updated_at`.
  - `public.meta_oauth_states`: `id`, `state_hash TEXT UNIQUE NOT NULL`, `user_id UUID NOT NULL REFERENCES public.profiles(id)`, `redirect_after TEXT`, `expires_at TIMESTAMPTZ NOT NULL`, `consumed_at TIMESTAMPTZ`, `created_at`.
  - `public.meta_assets`: `id`, `workspace_key`, `organization_id`, `connection_id UUID REFERENCES meta_connections(id) ON DELETE CASCADE`, `asset_type` (`'page' | 'instagram_account' | 'dataset'`), `meta_asset_id TEXT NOT NULL`, `name TEXT NOT NULL`, `category TEXT`, `access_token_encrypted TEXT` (nullable para datasets/IG; nunca expuesto al cliente), `encryption_key_version SMALLINT DEFAULT 1`, `is_selected BOOLEAN NOT NULL DEFAULT false`, `webhook_subscribed BOOLEAN NOT NULL DEFAULT false`, `webhook_subscribed_fields TEXT[]`, `metadata JSONB DEFAULT '{}'`, `last_synced_at`, `created_at`, `updated_at`, `UNIQUE(workspace_key, asset_type, meta_asset_id)`.
  - `public.meta_ad_accounts`: `id`, `workspace_key`, `organization_id`, `connection_id`, `meta_ad_account_id TEXT NOT NULL` (sin/con prefijo normalizado `act_*`), `account_numeric_id TEXT NOT NULL`, `name TEXT NOT NULL`, `account_status INTEGER`, `currency TEXT NOT NULL DEFAULT 'USD'`, `timezone_name TEXT`, `timezone_offset_hours NUMERIC(4,2)`, `is_selected BOOLEAN NOT NULL DEFAULT false`, `last_synced_at`, `created_at`, `updated_at`, `UNIQUE(workspace_key, meta_ad_account_id)`.
- Crea vista segura `public.meta_connections_public` (`WITH (security_invoker = false)` NO — **usar `WITH (security_invoker = true)`** o exponer vía Server Actions con `service_role` que filtran columnas seguras). **Decisión recomendada:** Consultar estado de conexión y activos siempre desde **Server Actions / Route Handlers de admin** usando `utils/supabase/admin.ts` proyectando únicamente columnas no sensibles (nunca `access_token_encrypted`).

### Migración 2 — `*_meta_leads_webhooks_and_attribution.sql` (Prerrequisito de Fase 3)
- Aplica `ALTER TABLE public.leads` + índices + trigger `BEFORE UPDATE` de inmutabilidad de atribución (Sección 4).
- Crea `public.meta_forms`: `id`, `workspace_key`, `organization_id`, `page_asset_id UUID REFERENCES meta_assets(id)`, `meta_page_id TEXT NOT NULL`, `meta_form_id TEXT NOT NULL`, `name TEXT`, `status TEXT`, `locale TEXT`, `questions JSONB`, `leads_count_meta INTEGER`, `is_active BOOLEAN NOT NULL DEFAULT true`, `last_backfill_at TIMESTAMPTZ`, `created_at`, `updated_at`, `UNIQUE(workspace_key, meta_form_id)`.
- Crea `public.meta_webhook_events`: `id`, `workspace_key`, `event_object TEXT NOT NULL`, `field TEXT NOT NULL`, `meta_page_id TEXT`, `meta_leadgen_id TEXT`, `meta_form_id TEXT`, `meta_ad_id TEXT`, `idempotency_key TEXT NOT NULL UNIQUE`, `signature_valid BOOLEAN NOT NULL`, `raw_payload JSONB NOT NULL` (solo metadatos webhook de Meta, nunca contiene PII porque Meta no envía PII en el webhook), `status TEXT NOT NULL DEFAULT 'received'` (`'received' | 'processing' | 'processed' | 'duplicate' | 'retry_pending' | 'failed'`), `attempts INTEGER NOT NULL DEFAULT 0`, `next_retry_at TIMESTAMPTZ`, `last_error TEXT`, `processed_at TIMESTAMPTZ`, `received_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Crea `public.meta_lead_submissions`: `id`, `workspace_key`, `organization_id`, `webhook_event_id UUID REFERENCES meta_webhook_events(id) ON DELETE SET NULL`, `lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL`, `client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL`, `meta_leadgen_id TEXT NOT NULL UNIQUE`, `meta_page_id TEXT`, `meta_form_id TEXT`, `meta_campaign_id TEXT`, `meta_campaign_name TEXT`, `meta_adset_id TEXT`, `meta_adset_name TEXT`, `meta_ad_id TEXT`, `meta_ad_name TEXT`, `platform TEXT`, `is_organic BOOLEAN NOT NULL DEFAULT false`, `meta_created_time TIMESTAMPTZ`, `raw_field_data JSONB NOT NULL DEFAULT '[]'`, `normalized_data JSONB NOT NULL DEFAULT '{}'`, `match_type TEXT NOT NULL` (`'new_lead' | 'existing_lead_email' | 'existing_lead_phone' | 'existing_client' | 'duplicate_leadgen'`), `is_duplicate BOOLEAN NOT NULL DEFAULT false`, `pii_anonymized_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Crea `public.meta_advisor_rotation`: `profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE`, `workspace_key TEXT NOT NULL DEFAULT 'rsd-default'`, `is_active BOOLEAN NOT NULL DEFAULT true`, `rotation_order INTEGER NOT NULL DEFAULT 100`, `weight INTEGER NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 10)`, `assigned_count INTEGER NOT NULL DEFAULT 0`, `last_assigned_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Crea RPC `private.claim_next_advisor_for_meta_lead()`: selecciona atómicamente con `FOR UPDATE SKIP LOCKED` al siguiente asesor activo (`is_active = true`, ordenado por `last_assigned_at ASC NULLS FIRST, rotation_order ASC`), actualiza `last_assigned_at = now(), assigned_count = assigned_count + 1` y retorna `(profile_id, full_name, email)`.

### Migración 3 — `*_meta_campaigns_and_insights.sql` (Prerrequisito de Fase 4)
- Crea `public.meta_campaigns`: `id`, `workspace_key`, `organization_id`, `ad_account_id UUID NOT NULL REFERENCES meta_ad_accounts(id) ON DELETE CASCADE`, `meta_campaign_id TEXT NOT NULL`, `name TEXT NOT NULL`, `objective TEXT`, `status TEXT`, `effective_status TEXT`, `buying_type TEXT`, `daily_budget NUMERIC(14,2)`, `lifetime_budget NUMERIC(14,2)`, `budget_remaining NUMERIC(14,2)`, `meta_created_time TIMESTAMPTZ`, `meta_updated_time TIMESTAMPTZ`, `start_time TIMESTAMPTZ`, `stop_time TIMESTAMPTZ`, `raw_metadata JSONB DEFAULT '{}'`, `last_synced_at TIMESTAMPTZ`, `created_at`, `updated_at`, `UNIQUE(workspace_key, meta_campaign_id)`.
- Crea `public.meta_ad_sets`: `id`, `workspace_key`, `organization_id`, `ad_account_id UUID NOT NULL REFERENCES meta_ad_accounts(id) ON DELETE CASCADE`, `campaign_id UUID REFERENCES meta_campaigns(id) ON DELETE CASCADE`, `meta_adset_id TEXT NOT NULL`, `meta_campaign_id TEXT NOT NULL`, `name TEXT NOT NULL`, `status TEXT`, `effective_status TEXT`, `optimization_goal TEXT`, `billing_event TEXT`, `daily_budget NUMERIC(14,2)`, `lifetime_budget NUMERIC(14,2)`, `targeting_summary JSONB DEFAULT '{}'`, `start_time TIMESTAMPTZ`, `end_time TIMESTAMPTZ`, `last_synced_at TIMESTAMPTZ`, `created_at`, `updated_at`, `UNIQUE(workspace_key, meta_adset_id)`.
- Crea `public.meta_ads`: `id`, `workspace_key`, `organization_id`, `ad_account_id UUID NOT NULL REFERENCES meta_ad_accounts(id) ON DELETE CASCADE`, `campaign_id UUID REFERENCES meta_campaigns(id) ON DELETE CASCADE`, `adset_id UUID REFERENCES meta_ad_sets(id) ON DELETE CASCADE`, `meta_ad_id TEXT NOT NULL`, `meta_adset_id TEXT NOT NULL`, `meta_campaign_id TEXT NOT NULL`, `name TEXT NOT NULL`, `status TEXT`, `effective_status TEXT`, `creative_id TEXT`, `creative_summary JSONB DEFAULT '{}'`, `meta_form_id TEXT`, `last_synced_at TIMESTAMPTZ`, `created_at`, `updated_at`, `UNIQUE(workspace_key, meta_ad_id)`.
- Crea `public.meta_insights_daily`: `id`, `workspace_key`, `organization_id`, `ad_account_id UUID NOT NULL REFERENCES meta_ad_accounts(id) ON DELETE CASCADE`, `entity_level TEXT NOT NULL CHECK (entity_level IN ('account', 'campaign', 'adset', 'ad'))`, `meta_entity_id TEXT NOT NULL`, `meta_campaign_id TEXT`, `meta_adset_id TEXT`, `meta_ad_id TEXT`, `date_start DATE NOT NULL`, `date_stop DATE NOT NULL`, `currency TEXT NOT NULL DEFAULT 'USD'`, `impressions BIGINT NOT NULL DEFAULT 0`, `reach BIGINT NOT NULL DEFAULT 0`, `frequency NUMERIC(10,4) NOT NULL DEFAULT 0`, `spend NUMERIC(14,4) NOT NULL DEFAULT 0`, `clicks BIGINT NOT NULL DEFAULT 0`, `inline_link_clicks BIGINT NOT NULL DEFAULT 0`, `ctr NUMERIC(10,6) NOT NULL DEFAULT 0`, `cpc NUMERIC(14,4) NOT NULL DEFAULT 0`, `cpm NUMERIC(14,4) NOT NULL DEFAULT 0`, `meta_leads_count INTEGER NOT NULL DEFAULT 0`, `meta_form_submissions_count INTEGER NOT NULL DEFAULT 0`, `actions JSONB NOT NULL DEFAULT '[]'`, `cost_per_action_type JSONB NOT NULL DEFAULT '[]'`, `last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `created_at`, `updated_at`, `UNIQUE(workspace_key, entity_level, meta_entity_id, date_start)`.
- Crea `public.meta_sync_logs`: `id`, `workspace_key`, `job_type TEXT NOT NULL` (`'campaigns' | 'insights_recent' | 'insights_historical' | 'lead_backfill' | 'token_health' | 'capi_worker'`), `trigger_source TEXT NOT NULL DEFAULT 'cron'` (`'cron' | 'manual' | 'webhook'`), `ad_account_id UUID REFERENCES meta_ad_accounts(id) ON DELETE SET NULL`, `status TEXT NOT NULL` (`'running' | 'success' | 'partial' | 'failed' | 'rate_limited'`), `records_fetched INTEGER NOT NULL DEFAULT 0`, `records_upserted INTEGER NOT NULL DEFAULT 0`, `buc_usage JSONB`, `error_code TEXT`, `error_message TEXT`, `started_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `finished_at TIMESTAMPTZ`, `duration_ms INTEGER`, `triggered_by UUID REFERENCES public.profiles(id)`.

### Migración 4 — `*_meta_conversions_api_crm.sql` (Prerrequisito de Fase 5)
- Crea `public.meta_funnel_stages`: `id`, `workspace_key`, `crm_status TEXT NOT NULL`, `stage_group_key TEXT NOT NULL` (ej. `'converted'` agrupa `'Convertido'` y `'Cerrado-Ganado'`), `display_name TEXT NOT NULL`, `meta_event_name TEXT NOT NULL`, `stage_order INTEGER NOT NULL`, `is_enabled BOOLEAN NOT NULL DEFAULT true`, `send_value BOOLEAN NOT NULL DEFAULT false`, `allow_repeat BOOLEAN NOT NULL DEFAULT false`, `max_days_from_lead INTEGER NOT NULL DEFAULT 28`, `description TEXT`, `created_at`, `updated_at`, `UNIQUE(workspace_key, crm_status)`.
  - Incluye seed idempotente (`ON CONFLICT DO NOTHING`) con el embudo inicial de RSD Solutions (`Nuevo` → `LeadReceived`, `Contactado` → `Contacted`, `Diagnóstico` → `QualifiedLead`, `Demo` → `DemoCompleted`, `Propuesta` → `ProposalSent`, `Convertido` y `Cerrado-Ganado` → `ConvertedCustomer` con `stage_group_key = 'converted'` y `send_value = true`).
- Crea `public.meta_capi_settings`: `id`, `workspace_key TEXT UNIQUE NOT NULL DEFAULT 'rsd-default'`, `dataset_id TEXT`, `lead_event_source TEXT NOT NULL DEFAULT 'RSD Solutions CRM'`, `is_enabled BOOLEAN NOT NULL DEFAULT false`, `test_mode BOOLEAN NOT NULL DEFAULT false`, `test_event_code TEXT`, `send_hashed_pii BOOLEAN NOT NULL DEFAULT false`, `campaigns_sync_interval_min INTEGER NOT NULL DEFAULT 30`, `insights_sync_interval_min INTEGER NOT NULL DEFAULT 30`, `backfill_interval_min INTEGER NOT NULL DEFAULT 30`, `updated_by UUID REFERENCES public.profiles(id)`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Crea `public.meta_conversion_events`: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `workspace_key TEXT NOT NULL DEFAULT 'rsd-default'`, `organization_id UUID`, `lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE`, `stage_id UUID REFERENCES meta_funnel_stages(id) ON DELETE SET NULL`, `stage_group_key TEXT NOT NULL`, `crm_status TEXT NOT NULL`, `meta_event_name TEXT NOT NULL`, `event_id TEXT NOT NULL UNIQUE`, `meta_leadgen_id TEXT`, `dataset_id TEXT`, `event_time TIMESTAMPTZ NOT NULL`, `event_value NUMERIC(12,2)`, `event_currency TEXT DEFAULT 'USD'`, `status TEXT NOT NULL DEFAULT 'pending'` (`'internal_recorded' | 'pending' | 'processing' | 'sent' | 'accepted' | 'retry_pending' | 'rejected_permanent' | 'skipped_ineligible'`), `ineligible_reason TEXT`, `attempts INTEGER NOT NULL DEFAULT 0`, `max_attempts INTEGER NOT NULL DEFAULT 5`, `next_retry_at TIMESTAMPTZ DEFAULT now()`, `locked_at TIMESTAMPTZ`, `locked_by TEXT`, `last_attempt_at TIMESTAMPTZ`, `accepted_at TIMESTAMPTZ`, `last_http_status INTEGER`, `last_error_code TEXT`, `last_error_message TEXT`, `last_meta_response JSONB`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
  - Restricción de unicidad idempotente para etapas no repetibles:
    ```sql
    CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_conv_lead_stage_group
      ON public.meta_conversion_events (lead_id, stage_group_key);
    ```
  - Índice parcial de alto rendimiento para el worker de cola:
    ```sql
    CREATE INDEX IF NOT EXISTS idx_meta_conv_queue_ready
      ON public.meta_conversion_events (next_retry_at ASC)
      WHERE status IN ('pending', 'retry_pending');
    ```
- Crea `public.meta_event_logs`: `id`, `conversion_event_id UUID NOT NULL REFERENCES meta_conversion_events(id) ON DELETE CASCADE`, `attempt_number INTEGER NOT NULL`, `request_payload_sanitized JSONB NOT NULL` (hashes únicamente, nunca PII en claro ni token), `http_status INTEGER`, `response_body JSONB`, `fbtrace_id TEXT`, `is_transient_error BOOLEAN`, `error_message TEXT`, `duration_ms INTEGER`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Crea **Trigger `AFTER INSERT OR UPDATE OF status ON public.leads`** (`private.enqueue_meta_conversion_on_lead_change()`):
  - Se ejecuta en la misma transacción que cualquier cambio de estado en `public.leads` (Kanban drag-and-drop, `LeadDetailSheet`, `bookMeetingSlotAction`, `createDemoAction`, `acceptProposalAndCreateProjectAction`, `convertLeadToClientAction`).
  - Verifica si el lead tiene `meta_leadgen_id IS NOT NULL` (o atribución Meta) y `meta_opt_out = false`.
  - Consulta `meta_funnel_stages` para `NEW.status`.
  - Si la etapa existe y `is_enabled = true`, inserta en `meta_conversion_events` con `ON CONFLICT (lead_id, stage_group_key) DO NOTHING`, calculando `event_id = 'rsd_' || lead_id || '_' || stage_group_key` y adjuntando valor real si `send_value = true` (desde la propuesta aceptada / proyecto asociado si existe).
  - Si `meta_leadgen_id IS NULL` y no hay identificadores válidos, o supera el umbral o `meta_opt_out = true`, registra como `'skipped_ineligible'` con `ineligible_reason` transparente (nunca se envía a Meta ni falla el `UPDATE` comercial).
- Crea RPC `private.claim_meta_conversion_events(p_batch_size INT, p_worker_id TEXT)` usando `FOR UPDATE SKIP LOCKED` (y recuperación de locks huérfanos > 5 minutos).

### Migración 5 — `*_meta_rls_grants_and_views.sql` (Seguridad transversal y analítica)
- Reafirma `ENABLE ROW LEVEL SECURITY` en todas las tablas `meta_*`.
- Aplica explícitamente `REVOKE ALL ON ... FROM PUBLIC, anon, authenticated;` y `GRANT` mínimos:
  - **Tablas de secretos (`meta_connections`, `meta_oauth_states`, `meta_assets`):** `GRANT ALL` exclusivamente a `service_role`. `anon` y `authenticated` sin acceso directo (ni siquiera `SELECT`).
  - **Tablas operativas y métricas (`meta_ad_accounts`, `meta_campaigns`, `meta_ad_sets`, `meta_ads`, `meta_forms`, `meta_insights_daily`, `meta_webhook_events`, `meta_lead_submissions`, `meta_sync_logs`, `meta_funnel_stages`, `meta_capi_settings`, `meta_conversion_events`, `meta_event_logs`, `meta_advisor_rotation`):**
    - `GRANT ALL` a `service_role`.
    - `GRANT SELECT` a `authenticated` con política RLS `USING ((select private.get_verified_user_role()) = 'admin')`.
    - Excepción controlada para asesores comerciales (`comercial`): `SELECT` en `meta_campaigns`, `meta_ad_sets`, `meta_ads` (solo nombres/estados para contexto de sus leads) y `meta_lead_submissions` únicamente para filas cuyo `lead_id` corresponda a leads visibles por ellos, **sin acceso** a logs CAPI, configuración, webhooks ni tokens.
    - Escritura (`INSERT`/`UPDATE`/`DELETE`) sobre tablas de configuración (`meta_funnel_stages`, `meta_capi_settings`, `meta_advisor_rotation`) restringida exclusivamente a `(select private.get_verified_user_role()) = 'admin'` (o vía Server Actions administrativas que validan rol y operan con `service_role`).
- Crea vistas analíticas con `WITH (security_invoker = true)` (PostgreSQL 17, nunca bypasean RLS):
  - `public.v_meta_campaign_attribution`: cruza `meta_campaigns` + `meta_insights_daily` + `leads` + `demos` + `proposals` + `clients` + `projects` + `payments (status = 'Confirmado')` para alimentar el dashboard y detalle de campañas con queries eficientes sin N+1.

---

## 6. Resumen de Índices Críticos Planificados

| Tabla | Índice | Propósito |
| :--- | :--- | :--- |
| `leads` | `uq_leads_meta_leadgen_id` (partial unique) | Deduplicación O(1) por `leadgen_id` |
| `leads` | `idx_leads_source_campaign_id`, `idx_leads_source_ad_id` (partial) | Joins rápidos de atribución por campaña y anuncio |
| `leads` | `idx_leads_normalized_email`, `idx_leads_normalized_phone` (partial) | Deduplicación rápida por contacto |
| `meta_webhook_events` | `uq_meta_webhook_idempotency_key`, `idx_meta_webhook_retry` (partial) | Idempotencia webhook y reintentos |
| `meta_lead_submissions` | `uq_meta_submissions_leadgen_id`, `idx_meta_submissions_lead_id`, `idx_meta_submissions_campaign` | Trazabilidad multi-formulario y panel de leads publicitarios |
| `meta_insights_daily` | `uq_meta_insights_entity_day`, `idx_meta_insights_date_level`, `idx_meta_insights_campaign_date` | Series temporales y filtros por fecha/campaña/adset/ad |
| `meta_conversion_events` | `uq_meta_conv_event_id`, `uq_meta_conv_lead_stage_group`, `idx_meta_conv_queue_ready` (partial), `idx_meta_conv_status_created` | Cola `SKIP LOCKED`, idempotencia y panel CAPI |
| `meta_event_logs` | `idx_meta_event_logs_event_created` | Inspección rápida de intentos por evento |
| `meta_sync_logs` | `idx_meta_sync_logs_job_started` | Panel de salud de sincronización |

---

## 7. Estrategia de Reversibilidad y Validación Previa a Despliegue

1. **Reversibilidad:** Cada migración irá acompañada de su bloque documentado de rollback seguro (`DROP VIEW`, `DROP TRIGGER`, `DROP FUNCTION`, `DROP TABLE meta_*`, `ALTER TABLE public.leads DROP COLUMN IF EXISTS ...`) que nunca afecta tablas o datos preexistentes del CRM.
2. **Validación antes de aplicar en remoto:**
   - Probar todas las migraciones en base de datos de desarrollo/staging o rama de Supabase (`supabase db push --dry-run` / `supabase db advisors` / MCP `get_advisors`).
   - Verificar que no existan advertencias de seguridad (tablas sin RLS, vistas sin `security_invoker`, funciones `SECURITY DEFINER` sin `search_path`).
   - Sincronizar `types/database.types.ts` y registrar cada migración en `AUDITORIA.md` conforme al protocolo de `ANTIGRAVITY.md`.
