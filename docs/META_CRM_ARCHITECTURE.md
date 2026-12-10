# Arquitectura del Módulo RSD Advertising — Integración Meta Ads & Conversions API para CRM

**Empresa:** RSDSOLUTIONS S.A.S.  
**Módulo:** RSD Advertising (integrado en `RSDsolutions/CRM-RSD`)  
**Versión de Meta Graph / Marketing API objetivo:** `v26.0` (configurable vía `META_GRAPH_API_VERSION`; versión más reciente disponible en diciembre 2026: `v27.0` lanzada el 04/11/2026; `v26.0` lanzada el 29/07/2026; `v25.0` vigente hasta 29/07/2028).  
**Fecha:** 2026-12-10

---

## 1. Visión General y Flujo Bidireccional

**RSD Advertising** extiende el CRM existente de RSD Solutions sin duplicar módulos comerciales, logrando trazabilidad punta a punta:

**ANUNCIO (Meta) → LEAD (Instant Form) → CONTACTO → CALIFICACIÓN / DIAGNÓSTICO → DEMO → PROPUESTA → VENTA (Pago) → SEÑAL CAPI CRM → OPTIMIZACIÓN META**

```mermaid
flowchart TD
    subgraph META["Meta Ecosystem (Graph & Marketing API v26.0+)"]
        FBIG["Facebook / Instagram Lead Ads"]
        WH_META["Meta Webhooks (leadgen)"]
        GRAPH["Meta Graph API (/{leadgen_id}, /{form_id}/leads)"]
        MKT["Meta Marketing API (Campaigns, AdSets, Ads, Insights)"]
        CAPI["Meta Conversions API for CRM (/{dataset_id}/events)"]
    end

    subgraph BACKEND["RSD Backend (Next.js 14 Route Handlers + Server Services)"]
        WH_EP["/api/webhooks/meta (GET verify + POST HMAC-SHA256)"]
        OAUTH_EP["/api/meta/oauth/* (Start, Callback, Disconnect)"]
        CRON_EP["/api/cron/meta/* (Sync Insights, Backup Leads, Process CAPI Queue)"]
        SVC_LEAD["Lead Capture + Normalizer + Deduplication + Assignment"]
        SVC_INS["Campaign & Insights Sync (Rate-Limit Aware)"]
        SVC_CAPI["CAPI CRM Worker (SKIP LOCKED + Retries)"]
    end

    subgraph DB["Supabase PostgreSQL 17"]
        META_SEC["meta_connections & tokens cifrados (service_role only)"]
        META_RAW["meta_webhook_events & meta_lead_submissions"]
        CRM_CORE["CRM Existente: leads, activities, tasks, notifications, demos, proposals, clients, projects, payments"]
        TRG["Triggers PostgreSQL: Guard Atribución + Enqueue CAPI"]
        QUEUE["meta_conversion_events (Cola transaccional)"]
        META_ADS["meta_campaigns, meta_ad_sets, meta_ads, meta_forms, meta_insights_daily"]
    end

    subgraph UI["RSD Advertising UI (AppShell /advertising/*)"]
        DASH["Resumen, Campañas, Conjuntos, Anuncios, Leads, Atribución, Conversiones, Integraciones, Config"]
    end

    FBIG --> WH_META
    WH_META -->|"POST firmado"| WH_EP
    WH_EP -->|"Persiste evento + ACK 200"| META_RAW
    WH_EP -->|"Procesamiento asíncrono / Worker"| SVC_LEAD
    SVC_LEAD -->|"GET /{leadgen_id}"| GRAPH
    SVC_LEAD --> CRM_CORE
    SVC_LEAD --> META_RAW

    CRON_EP --> SVC_INS
    SVC_INS -->|"GET campaigns/adsets/ads/insights"| MKT
    SVC_INS --> META_ADS

    CRM_CORE -->|"Cambio de estado (Kanban o Server Action)"| TRG
    TRG -->|"Encola evento idempotente"| QUEUE

    CRON_EP --> SVC_CAPI
    QUEUE -->|"FOR UPDATE SKIP LOCKED"| SVC_CAPI
    SVC_CAPI -->|"POST action_source=system_generated, event_source=crm"| CAPI

    DB --> UI
    OAUTH_EP --> META_SEC
```

### Principios Arquitectónicos Obligatorios
1. **Desacoplamiento total de la sesión del usuario:** Webhooks, sincronización de campañas/métricas y despacho de conversiones operan exclusivamente en backend con `service_role` (cliente `utils/supabase/admin.ts` con `import 'server-only'`).
2. **La operación comercial nunca depende de Meta:** Cambiar el estado de un lead o registrar una venta escribe primero en PostgreSQL; el envío a Meta CAPI es 100 % asíncrono vía cola persistente con reintentos.
3. **Captura universal de transiciones comerciales:** Dado que `KanbanBoard` y `LeadDetailSheet` actualizan `public.leads` directamente desde el cliente Supabase, el encolamiento de eventos CAPI se dispara desde un **trigger PostgreSQL `AFTER UPDATE` sobre `public.leads`** (y opcionalmente `proposals`/`payments`), garantizando cero pérdidas de eventos.
4. **Cero exposición de secretos:** Los tokens de Meta jamás salen del backend; se cifran en reposo (`AES-256-GCM`) y sus tablas tienen revocados todos los permisos a `anon` y `authenticated`.
5. **Preparado para multiempresa sin sobre-ingeniería:** Todas las nuevas tablas `meta_*` incluyen `workspace_key TEXT NOT NULL DEFAULT 'rsd-default'` y `organization_id UUID NULL` para permitir particionamiento futuro sin complejizar el uso interno actual de RSDSOLUTIONS S.A.S.

---

## 2. Descomposición en los 10 Módulos de RSD Advertising

| # | Módulo | Responsabilidad Principal | Ubicación Propuesta |
| :-: | :--- | :--- | :--- |
| **1** | **Meta Authentication** | Flujo OAuth 2.0 con `state` firmado/almacenado, intercambio por token de larga duración (60 días) y Page Access Tokens, soporte opcional de System User Token para servidor interno, detección de expiración/revocación (`debug_token`) y desconexión limpia. | `lib/meta/oauth.ts`, `lib/meta/tokens.ts`, `lib/meta/crypto.ts`, `app/api/meta/oauth/*` |
| **2** | **Meta Assets** | Descubrimiento y selección de Business Portfolios, Páginas de Facebook/Instagram de RSD, Cuentas Publicitarias (`act_*`), Formularios Instantáneos (`leadgen_forms`) y Datasets/Pixels dedicados a CRM; suscripción explícita de páginas al webhook `leadgen` (`POST /{page_id}/subscribed_apps`). | `lib/meta/assets.ts`, `app/actions/meta-assets.ts` |
| **3** | **Meta Lead Capture** | Recepción segura de webhooks (`GET` verificación + `POST` HMAC-SHA256 sobre cuerpo crudo), consulta a Graph API (`/{leadgen_id}`), normalización tolerante a formularios dinámicos, deduplicación en 4 niveles, creación/actualización en `public.leads`, asignación round-robin sobre `profiles`, creación de `activities`/`tasks`/`notifications` y sincronización de respaldo (`/{form_id}/leads`). | `lib/meta/webhooks.ts`, `lib/meta/lead-capture.ts`, `lib/meta/lead-normalizer.ts`, `lib/meta/deduplication.ts`, `lib/meta/assignment.ts`, `app/api/webhooks/meta/route.ts` |
| **4** | **Meta Ads Insights** | Sincronización de métricas diarias desde Marketing API (`impressions`, `reach`, `frequency`, `spend`, `clicks`, `ctr`, `cpc`, `cpm`, `actions`, `cost_per_action_type`, leads) con paginación por cursor, ventana histórica configurable y respeto activo a headers `x-business-use-case-usage` y `x-ad-account-usage`. | `lib/meta/insights.ts`, `lib/meta/rate-limit.ts` |
| **5** | **Meta Campaign Management (Solo Lectura)** | Sincronización jerárquica `Cuenta → Campaña → Conjunto de anuncios → Anuncio` y formularios asociados. Estricto modo **lectura** en fase inicial (sin mutaciones de presupuestos ni encendido/apagado de campañas). | `lib/meta/campaigns.ts` |
| **6** | **Meta Attribution** | Cruce entre datos de Meta (`meta_insights_daily`, `meta_lead_submissions`) y el embudo comercial real de RSD (`leads`, `meetings`, `demos`, `proposals`, `clients`, `projects`, `payments`), separando estrictamente **métricas nativas de Meta** de **KPIs internos calculados por RSD** (CPL, CAC, Tasa de Conversión, ROAS Contratado y ROAS Cobrado). | `lib/meta/attribution.ts`, `app/actions/meta-analytics.ts` |
| **7** | **Meta Conversions API for CRM** | Construcción y envío de payloads compatibles con **Conversions API for CRM** (`POST /{version}/{dataset_id}/events`, `action_source: "system_generated"`, `custom_data.event_source: "crm"`, `custom_data.lead_event_source: "RSD Solutions CRM"`, `user_data.lead_id` sin hash + `em`/`ph` hasheados SHA-256 opcionales bajo base legal). | `lib/meta/capi-crm.ts`, `lib/meta/hashing.ts` |
| **8** | **Conversion Event Queue** | Mapeo administrable de estados CRM (`meta_funnel_stages`), encolamiento atómico vía trigger SQL con restricción de unicidad e idempotencia (`event_id`), procesamiento concurrente seguro (`FOR UPDATE SKIP LOCKED`), reintentos con backoff exponencial, clasificación de errores transitorios vs permanentes y log de respuestas Meta. | `lib/meta/conversion-queue.ts`, `app/api/cron/meta/process-conversions/route.ts` |
| **9** | **Advertising Dashboard** | Interfaz integrada en `AppShell` bajo la sección **RSD Advertising** (`/advertising/*`) con 9 subsecciones: Resumen, Campañas, Conjuntos, Anuncios, Leads publicitarios, Atribución, Conversiones, Integraciones y Configuración. | `app/(dashboard)/advertising/**`, `components/advertising/**` |
| **10** | **Integration Monitoring** | Salud de conexión, inspección periódica de validez de tokens, último webhook recibido, último lead recuperado, último evento CAPI enviado, backlog de cola, tasa de fallos, logs estructurados sin PII ni secretos, y generación automática de alertas en `public.notifications` para administradores. | `lib/meta/monitoring.ts`, `app/actions/meta-monitoring.ts` |

---

## 3. Separación de Servicios Backend (`lib/meta/`)

```text
lib/
└── meta/
    ├── config.ts               # Validación estricta Zod de env vars (fail-fast seguro)
    ├── types.ts                # Contratos TS internos y esquemas de respuesta Graph/Marketing API
    ├── crypto.ts               # Cifrado AES-256-GCM con versión de clave (key_version) para rotación
    ├── graph-client.ts         # Cliente HTTP tipado (timeouts, paginación, parseo de errores Meta y headers BUC)
    ├── rate-limit.ts           # Lectura de x-business-use-case-usage / x-ad-account-usage y backoff
    ├── oauth.ts                # Generación URL OAuth, state CSRF firmado (HMAC + DB nonce), exchange code -> long-lived token
    ├── tokens.ts               # Obtención descifrada en servidor, debug_token, detección de expiración/revocación
    ├── assets.ts               # Sync de páginas, ad accounts, datasets y suscripción subscribed_apps
    ├── webhooks.ts             # Verificación GET hub.verify_token y POST X-Hub-Signature-256 (timingSafeEqual)
    ├── lead-normalizer.ts      # Mapeo flexible de field_data (ES/EN) + normalización E.164 Ecuador (+593) y email
    ├── deduplication.ts        # Motor de coincidencia en 4 prioridades (leadgen_id -> client_contacts/clients -> email -> phone)
    ├── assignment.ts           # Asignación atómica round-robin sobre public.profiles (admin/comercial activos)
    ├── lead-capture.ts         # Orquestador: GET /{leadgen_id} -> normalizar -> deduplicar -> crear/vincular lead + activity + task + notification
    ├── lead-backfill.ts        # Sincronización de respaldo vía /{form_id}/leads para leads perdidos en últimos N días
    ├── campaigns.ts            # Sync jerárquica de ad accounts, campaigns, ad sets, ads y leadgen_forms
    ├── insights.ts             # Sync diaria e histórica de /{act_id}/insights (niveles campaign/adset/ad)
    ├── attribution.ts          # Motor de cálculo de KPIs CRM (CPL, CAC, Conv%, ROAS Cobrado/Contratado) y ventana de atribución
    ├── hashing.ts              # Normalización estricta y SHA-256 según especificación Meta CAPI (em, ph, fn, ln, ct, country)
    ├── capi-crm.ts             # Constructor y emisor de payloads Conversions API for CRM (incluye soporte test_event_code)
    ├── conversion-queue.ts     # Worker SKIP LOCKED, clasificación de errores transitorios/permanentes y política de reintentos
    └── monitoring.ts           # Checks de salud, métricas de observabilidad y alertas administrativas en public.notifications
```

---

## 4. Autenticación Meta, Tokens y Matriz de Permisos (Mínimo Privilegio)

### 4.1 Estrategia de Tokens y Seguridad
1. **Flujo OAuth 2.0 (administrado desde `/advertising/integraciones` por rol `admin`):**
   - `GET /api/meta/oauth/start`: Valida sesión y rol `admin` verificado en BD; genera un `state` criptográfico aleatorio (32 bytes) almacenado en `meta_oauth_states` con TTL de 10 minutos y vinculado al `user_id`; redirige al diálogo OAuth de Meta (`https://www.facebook.com/{version}/dialog/oauth`).
   - `GET /api/meta/oauth/callback`: Valida `state` de un solo uso y expiración; intercambia `code` por short-lived User Access Token; lo intercambia vía `oauth/access_token?grant_type=fb_exchange_token` por un **Long-Lived User Access Token** (~60 días); obtiene los **Page Access Tokens** vía `GET /me/accounts` y guarda todos los tokens **cifrados con AES-256-GCM** en `meta_connections` / `meta_assets`.
2. **Limitación crítica documentada de tokens de usuario vs System User Token:**
   - Aunque los Page Access Tokens derivados de un User Token de larga duración figuran como "Never expires", **se revocan automáticamente** si el usuario cambia su contraseña, pierde permisos en la Página o tras **90 días de inactividad** en la app (*Data Access Expiration*).
   - **Recomendación para producción interna de RSD Solutions:** Soportar **ambos modos**:
     - *Modo OAuth Administrativo* (flujo interactivo desde el CRM para descubrir activos y renovar).
     - *Modo System User Token* (creado en Meta Business Portfolio → *Users → System Users*, asignado a la Página, Cuenta Publicitaria y Dataset CRM de RSD Solutions) — **no expira ni depende de contraseñas humanas**, ideal para webhooks y crons desatendidos.
3. **Cifrado y Rotación de Claves:**
   - Algoritmo: **AES-256-GCM** (`crypto.createCipheriv('aes-256-gcm', key, iv)`), IV aleatorio de 12 bytes por secreto y `authTag` de 16 bytes.
   - Formato persistido: `v1:<iv_base64>:<tag_base64>:<ciphertext_base64>` junto con columna `encryption_key_version SMALLINT NOT NULL DEFAULT 1`.
   - Clave maestra: `META_TOKEN_ENCRYPTION_KEY` (32 bytes en hex/base64, únicamente en variables de entorno de servidor).
   - Rotación: Se soporta `META_TOKEN_ENCRYPTION_KEY_PREVIOUS` para descifrar registros con `v(n-1)` y re-cifrar en caliente con un comando/endpoint administrativo sin perder conexión.

### 4.2 Matriz de Permisos (Principio de Mínimo Privilegio)

> **Actualización Meta Mayo 2026:** Meta renombró *Ads Management Standard Access* a **Marketing API Access Tier** (*Limited access* y *Full access*), reduciendo el umbral de autoaprobación a 500 llamadas válidas en 15 días con tasa de error < 15 %.

| Permiso | Propósito exacto en RSD Advertising | ¿Cuándo solicitarlo? | Nivel / Revisión Meta |
| :--- | :--- | :--- | :--- |
| `pages_show_list` | Listar las páginas de Facebook administradas por RSD para seleccionarlas. | Fase 2 (OAuth inicial) | Standard/Limited suficiente para activos propios del Business Portfolio; Advanced/Full + App Review solo para terceros. |
| `pages_read_engagement` | Requisito acompañante de Meta para leer metadatos de páginas y leads asociados. | Fase 2 / Fase 3 | Standard para activos propios; App Review para Live multi-cliente. |
| `pages_manage_metadata` | Suscribir la Página al webhook `leadgen` (`POST /{page_id}/subscribed_apps`). | Fase 3 (Webhooks) | Standard para activos propios; App Review si se expone a clientes externos. |
| `pages_manage_ads` | Leer formularios instantáneos (`/{page_id}/leadgen_forms`) y habilitar recuperación de leads de anuncios de la Página. | Fase 3 (Lead Ads) | Requiere permiso en Página + asignación en *Leads Access Manager*. |
| `leads_retrieval` | Consultar `GET /{leadgen_id}` y `GET /{form_id}/leads` para recuperar respuestas de prospectos. | Fase 3 (Lead Ads) | **Crítico:** Requiere asignación explícita de la App/System User en **Meta Business Suite → Leads Access Manager**. En modo Development solo recibe leads de testers/admins; para leads reales públicos requiere **App Live + permisos aprobados (o App de tipo Business con activos propios verificados según política vigente de Meta)**. |
| `ads_read` | Leer cuentas publicitarias, campañas, conjuntos, anuncios e Insights (`/insights`) en modo **solo lectura**. | Fase 4 (Insights) | **Mínimo privilegio preferido** sobre `ads_management` mientras el módulo sea solo lectura. |
| `ads_management` | *NO solicitar inicialmente* salvo si se requiere leer metadatos de anuncios bloqueados por `ads_read` o cuando se apruebe un futuro módulo de escritura (pausar/presupuesto). | Diferido / Condicional | Exige mayor alcance y evaluación de tier Marketing API. |
| `business_management` | Solo si se requiere enumerar Business Portfolios y Datasets CAPI vía API; si el `dataset_id` se configura manualmente o vía System User, puede omitirse en la primera iteración. | Opcional / Fase 5 | Evaluar según acceso del Business Portfolio de RSD. |

---

## 5. Arquitectura de Webhooks y Captura de Leads (Meta → RSD CRM)

### 5.1 Endpoint `/api/webhooks/meta` (`app/api/webhooks/meta/route.ts`)
- **Runtime:** `export const runtime = 'nodejs'` y `export const dynamic = 'force-dynamic'`.
- **Exención en `middleware.ts`:** Excluido de redirección a `/login`; autenticado únicamente por secretos criptográficos de Meta.
- **`GET /api/webhooks/meta` (Verificación):**
  1. Valida `hub.mode === 'subscribe'`, existencia de `hub.challenge` y comparación en tiempo constante (`crypto.timingSafeEqual`) de `hub.verify_token` contra `META_WEBHOOK_VERIFY_TOKEN`.
  2. Responde `200 OK` con `text/plain` conteniendo el `hub.challenge` exacto, o `403 Forbidden` sin filtrar detalles.
- **`POST /api/webhooks/meta` (Recepción):**
  1. Lee el cuerpo original crudo (`const rawBody = await request.text()`) **antes** de parsear JSON.
  2. Verifica obligatoriamente la cabecera `X-Hub-Signature-256` (`sha256=<hmac>`) calculada con `META_APP_SECRET` sobre `rawBody` usando `crypto.timingSafeEqual`. Si falla → `401 Unauthorized` y registro de intento rechazado (sin PII).
  3. Valida la estructura con Zod (`object === 'page'`, `entry[].changes[]` con `field === 'leadgen'`).
  4. Calcula una `idempotency_key` determinista por cambio (`sha256(page_id + ':' + leadgen_id + ':' + created_time)`).
  5. Persiste el evento en `meta_webhook_events` (`ON CONFLICT (idempotency_key) DO NOTHING`) con estado `'received'`.
  6. **Respuesta rápida (< 5 s obligatoria por Meta):** Si la ejecución local/inline puede superar timeout o fallar por Graph API, procesa el lead inmediatamente con timeout acotado (ej. 3.5 s) o delega al worker de cola (`meta_webhook_events` con `status IN ('received', 'retry_pending')`), devolviendo `200 OK` una vez persistido el evento de forma durable para evitar reenvíos masivos de Meta. Si la persistencia falla, devuelve `500` para que Meta reintente.

### 5.2 Recuperación, Normalización y Deduplicación de Leads
1. **Recuperación Graph API:**
   `GET https://graph.facebook.com/{version}/{leadgen_id}?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform` usando el Page Access Token (o System User Token) descifrado de la Página correspondiente.
2. **Normalización flexible (`lead-normalizer.ts`):**
   - Mapea claves estándar y variantes en español/inglés (`full_name`, `first_name`, `last_name`, `nombre`, `email`, `correo`, `phone_number`, `telefono`, `whatsapp`, `company_name`, `empresa`, `negocio`, `city`, `ciudad`, preguntas personalizadas de necesidad/presupuesto).
   - Normaliza correo (`trim().toLowerCase()`) y teléfono a formato **E.164 Ecuador** (ej. `0991234567` → `+593991234567`, limpiando espacios/guiones).
   - Aplica valores por defecto seguros para columnas `NOT NULL` de `public.leads` (`company_name`, `contact_name`, `software_type`, `interaction_log`, `assigned_to`) preservando todas las preguntas/respuestas originales en `meta_lead_submissions.raw_field_data`.
3. **Motor de Deduplicación en 4 prioridades (`deduplication.ts`):**
   - **Prioridad 1 — `meta_leadgen_id` exacto:** Si ya existe en `meta_lead_submissions` → operación idempotente, no duplica nada.
   - **Prioridad 2 — Cliente o contacto existente (`clients` / `client_contacts`):** Busca por email normalizado o teléfono normalizado (últimos 9–10 dígitos / E.164). Si el contacto ya pertenece a un cliente existente:
     - **NO crea un nuevo cliente ni sobrescribe datos existentes.**
     - Registra el nuevo envío en `meta_lead_submissions` (`match_type = 'existing_client'`, `is_duplicate = true`), vincula al `lead_id`/`client_id` existente y registra una nueva entrada en `public.activities` + notificación al asesor responsable ("Cliente existente llenó nuevo formulario Meta").
   - **Prioridad 3 — Lead existente por email normalizado (`leads.email`):** Si existe un lead activo o reciente con ese email:
     - Conserva historial e identificadores originales (`first-touch attribution`), registra la nueva captación en `meta_lead_submissions` (`match_type = 'existing_lead_email'`), enriquece únicamente campos actualmente `NULL` del lead (regla: **nunca sobrescribir datos útiles no vacíos**) y crea una actividad en `public.activities` + tarea de seguimiento si el lead estaba inactivo/perdido.
   - **Prioridad 4 — Lead existente por teléfono normalizado (`leads.phone`):** Misma regla no destructiva que Prioridad 3 (`match_type = 'existing_lead_phone'`).
   - **Sin coincidencia:** Crea el nuevo registro en `public.leads` con atribución completa, registra `meta_lead_submissions` (`match_type = 'new_lead'`), asigna asesor mediante round-robin sobre `profiles`, crea actividad inicial en `activities`, crea tarea de seguimiento inmediato en `tasks` y envía alerta en `notifications`.

### 5.3 Sincronización de Respaldo (Backfill)
Meta retiene los leads de Instant Forms por **90 días** y advierte que webhooks individuales pueden perderse por caídas temporales de red. El job programado `/api/cron/meta/backfill-leads`:
- Consulta periódicamente `GET /{form_id}/leads?filtering=[{"field":"time_created","operator":"GREATER_THAN","value":<unix_ts>}]` para cada formulario activo en `meta_forms`.
- Reprocesa también filas de `meta_webhook_events` en estado `'retry_pending'` o `'failed'` recuperable.
- Reutiliza el mismo motor idempotente `lead-capture.ts`, garantizando cero duplicados.

---

## 6. Arquitectura de Meta Ads Insights y Métricas Comerciales

### 6.1 Jerarquía y Sincronización
- **Jerarquía persistida:** `meta_ad_accounts` → `meta_campaigns` → `meta_ad_sets` → `meta_ads` (+ `meta_forms` vinculados a página/anuncios).
- **Insights diarios (`meta_insights_daily`):** Granularidad por `(ad_account_id, entity_level, meta_entity_id, date_start)` para los niveles `campaign`, `adset` y `ad`.
- **Campos recuperados de Meta:** `impressions`, `reach`, `frequency`, `spend`, `clicks`, `inline_link_clicks`, `ctr`, `cpc`, `cpm`, `actions` (JSONB crudo), `cost_per_action_type` (JSONB crudo), más columnas extraídas `meta_leads_count` (ej. `lead` / `onsite_conversion.lead_grouped`) y `meta_form_submissions_count` sin asumir que todas existen para cada objetivo de campaña.
- **Control de Rate Limits (BUC):** `graph-client.ts` inspecciona `x-business-use-case-usage` y `x-ad-account-usage` en cada respuesta. Si `call_count`, `total_cputime` o `total_time` superan **75 %**, aplica throttling preventivo; ante códigos `80000`, `80004`, `17` o `613`, respeta `estimated_time_to_regain_access` y programa reintento sin saturar la cuenta.
- **Frecuencias configurables (en `meta_sync_schedules` / cron):**
  - Estructura de campañas/conjuntos/anuncios: cada **30 minutos**.
  - Insights recientes (últimos 3 días, para capturar reatribuciones de Meta): cada **30 minutos**.
  - Respaldo de leads (`backfill-leads`): cada **30 minutos** (y manual desde UI).
  - Reconciliación histórica (últimos 28–30 días): **1 vez al día** (madrugada UTC-5).
  - Mecanismo de ejecución: **Vercel Cron Jobs** (o **Supabase `pg_cron` + `pg_net`** invocando `/api/cron/meta/*` con cabecera `Authorization: Bearer <CRON_SECRET>`). Nunca depende de sesiones abiertas en el navegador.

### 6.2 Separación Estricta: Métricas Oficiales de Meta vs KPIs Internos del CRM

| Categoría | Indicador | Fórmula / Fuente | Notas de Transparencia y Ventana |
| :--- | :--- | :--- | :--- |
| **Oficial Meta** | Inversión (`Spend`), Impresiones, Alcance, Frecuencia, Clics, CTR, CPC, CPM, Leads reportados por Meta | Directo de `meta_insights_daily` (Marketing API) | Etiquetado en UI con badge *"Dato oficial Meta"*. |
| **Calculado CRM (RSD)** | **Leads CRM atribuidos** | `COUNT(DISTINCT leads.id)` con `source_campaign_id` / `meta_leadgen_id` en el rango | Puede diferir de Leads Meta por deduplicación de contactos repetidos. |
| **Calculado CRM (RSD)** | **CPL (Costo por Lead)** | $\text{Inversión Meta} / \text{Leads CRM atribuidos}$ (y paralelamente CPL Meta = $\text{Inversión} / \text{Leads Meta}$) | Se muestra claramente la base usada; `N/A` si divisor es `0`. |
| **Calculado CRM (RSD)** | **CAC (Costo de Adquisición de Cliente)** | $\text{Inversión Meta} / \text{Clientes convertidos atribuidos}$ | Un cliente cuenta si `clients.lead_id` apunta a un lead atribuido a Meta. |
| **Calculado CRM (RSD)** | **Tasa de Conversión** | $(\text{Clientes atribuidos} / \text{Leads CRM atribuidos}) \times 100$ | Medida por cohorte de captación (fecha del lead) o fecha de conversión, seleccionable en filtro. |
| **Calculado CRM (RSD)** | **Ingresos Atribuidos** | Dos vistas transparentes: (a) **Cobrado:** `SUM(payments.amount)` con `status = 'Confirmado'`; (b) **Contratado:** `SUM(proposals.total)` aceptadas o `projects.price` | Nunca se presenta como "Purchase ROAS oficial de Meta". |
| **Calculado CRM (RSD)** | **ROAS Calculado (CRM)** | $\text{Ingresos Atribuidos (Cobrado o Contratado)} / \text{Inversión Meta}$ | Etiquetado explícitamente como **"ROAS calculado por CRM"** con ventana documentada (**cohorte de captación sin límite / 90 días / 28 días configurable**). |

---

## 7. Arquitectura de Meta Conversions API para CRM (RSD CRM → Meta)

### 7.1 Diferenciación Crítica vs CAPI Web (Pixel)
Esta integración implementa **exclusivamente Meta Conversions API for CRM (Conversion Leads Optimization)**, NO eventos web del Pixel:
- **Endpoint oficial:** `POST https://graph.facebook.com/{META_GRAPH_API_VERSION}/{DATASET_ID}/events` (sobre un **Dataset dedicado a CRM** creado en Meta Events Manager, separado del Pixel web).
- **Parámetros obligatorios del estándar CRM:**
  - `action_source`: **`"system_generated"`** (fijo).
  - `custom_data.event_source`: **`"crm"`** (fijo).
  - `custom_data.lead_event_source`: **`"RSD Solutions CRM"`** (consistente).
  - `event_name`: Nombre de etapa de embudo CRM consistente configurado en `meta_funnel_stages`.
  - `event_time`: Timestamp Unix en segundos del cambio de etapa (validado: `>= meta_created_time`, nunca futuro, y dentro de la ventana aceptada de 7 días de carga; Meta optimiza Conversion Leads cuando la transición ocurre dentro de los **28 días** desde la captación del lead).
  - `event_id`: Identificador único determinista por `(lead_id, crm_stage_key, occurrence_seq)` para deduplicación e idempotencia.
  - `user_data.lead_id`: El **Meta Leadgen ID de 15–17 dígitos sin hash** (`leads.meta_leadgen_id`), transmitido como string numérico para evitar pérdida de precisión en enteros > `2^53 - 1` en JavaScript.
  - `user_data.em` / `user_data.ph` (opcional/respaldo): SHA-256 sobre email normalizado y teléfono E.164 solo si está habilitado en configuración y el prospecto no ha ejercido oposición/eliminación bajo LOPDP.
  - `custom_data.value` y `custom_data.currency` (`"USD"`): Incluidos únicamente en eventos de cierre económico (`Venta concretada` / `Propuesta aceptada`) cuando exista monto real verificado en `proposals`/`payments` (nunca montos inventados).
  - `test_event_code`: Soportado únicamente en modo pruebas/sandbox configurado en administración; omitido siempre en producción.
- **No se envían** `event_source_url`, `client_user_agent` ni cookies `_fbp`/`_fbc` inventadas.

### 7.2 Mapeo Propuesto del Embudo Comercial Real de RSD Solutions

Basado en los estados reales de `lead_status_enum` auditados en PostgreSQL (administrable desde `meta_funnel_stages`, sin enviar estados no habilitados):

| Etapa Comercial RSD (Real en BD) | ¿Elegible por defecto para CAPI CRM? | `meta_event_name` propuesto (consistente) | Notas de Negocio y Optimización Meta |
| :--- | :---: | :--- | :--- |
| `Nuevo` (captado por Lead Ad) | **Sí** (etapa inicial de referencia) | `LeadReceived` | Meta recomienda enviar la recepción inicial en CRM para medir integridad del embudo (100 % base). |
| `Contactado` | **Sí** | `Contacted` | Señal temprana de contacto efectivo. |
| `Diagnóstico` | **Sí** (candidata ideal para optimización) | `QualifiedLead` | En RSD, agendar/completar Diagnóstico con Robinson equivale a **Prospecto Calificado** (suele caer dentro de 28 días y tasa 1–40 % exigida por Meta). |
| `Demo` / `Feedback Demo` | **Sí** | `DemoCompleted` | Señal de alta intención comercial. |
| `Propuesta` | **Sí** | `ProposalSent` | Oportunidad comercial formalizada con presupuesto. |
| `Negociación` / `Aprobado` | Configurable (desactivado por defecto para evitar ruido) | `OpportunityNegotiation` | Opcional según volumen de RSD. |
| `Convertido` / `Cerrado-Ganado` | **Sí** (con `value` + `currency: USD` si existe) | `ConvertedCustomer` | Venta concretada; unifica ambos estados (`Convertido` y legacy `Cerrado-Ganado`) con la misma clave lógica para impedir envíos duplicados. |
| `Cerrado-Perdido` / `Perdido` | Configurable (opcional para señal negativa `Disqualified`) | `Disqualified` | Solo si se habilita explícitamente; no habilitado por defecto hasta validar estrategia en Events Manager. |

### 7.3 Garantía de Idempotencia, Cola y Reintentos
1. **Unicidad:** `meta_conversion_events` tiene índice único parcial `(lead_id, stage_key)` (para etapas de ocurrencia única por lead, evitando que mover una tarjeta Kanban de `Diagnóstico` → `Contactado` → `Diagnóstico` genere envíos duplicados).
2. **Estados estrictos del evento:** `internal_recorded` → `pending` → `processing` → `sent` → `accepted` (únicamente cuando Meta responde HTTP 200 con `events_received >= 1`) | `retry_pending` | `rejected_permanent` | `skipped_ineligible`. **Jamás marcar como `accepted` o `sent` sin confirmación real de Meta.**
3. **Política de reintentos:**
   - Errores transitorios (`HTTP 429`, `5xx`, timeouts, rate limits Meta `80000`/`17`/`613`): Reintento con backoff exponencial (`1m → 5m → 15m → 1h → 4h`, máximo 5 intentos).
   - Errores permanentes (`HTTP 400` con `lead_id` inválido, `event_time` > 7 días, token revocado `190`, permisos faltantes `200`/`10`): No reintentar en bucle; pasar a `rejected_permanent` (o `paused_auth_error` si es token) y disparar notificación al `admin`.
4. **Concurrencia:** El worker reclama lotes atómicamente con función RPC PostgreSQL usando `FOR UPDATE SKIP LOCKED`.

---

## 8. Interfaz de Usuario — Integración en `AppShell`

Se mantiene la estética **Dark Slate** (`bg-slate-950`, tarjetas `bg-slate-900 border-slate-800/80 rounded-2xl`, acentos `indigo-500`/`violet-600`, `lucide-react`) sin alterar ningún módulo comercial existente.

### 8.1 Navegación en `components/shell/app-shell.tsx`
Se agregará una sección dedicada **`RSD Advertising`** en `NAV_SECTIONS` (con visibilidad diferenciada por rol: `admin` accede a todas las subsecciones; `comercial` accede a *Leads publicitarios* y vista de solo lectura limitada según política RBAC; `tecnico`/`soporte` sin acceso):

| Subsección | Ruta App Router | Acceso por Rol | Propósito |
| :--- | :--- | :--- | :--- |
| 1. Resumen | `/advertising` | `admin` | KPIs oficiales Meta + KPIs CRM RSD, gráficos (inversión/día, leads/día, CPL histórico, embudo comercial, comparativa campañas) y filtros globales. |
| 2. Campañas | `/advertising/campanas` y `/advertising/campanas/[id]` | `admin` | Tabla de campañas (solo lectura), métricas Meta + atribución CRM (CPL, CAC, Clientes, Ingresos, ROAS calculado) y vista detalle. |
| 3. Conjuntos de anuncios | `/advertising/conjuntos` | `admin` | Desglose por Ad Set, estado, presupuesto disponible, público resumido y rendimiento. |
| 4. Anuncios | `/advertising/anuncios` | `admin` | Rendimiento por creatividad/anuncio y leads generados por cada anuncio. |
| 5. Leads publicitarios | `/advertising/leads` | `admin`, `comercial` | Directorio filtrado por campaña/anuncio/formulario, indicador de duplicados, asesor asignado y apertura directa de `LeadDetailSheet` existente. |
| 6. Atribución | `/advertising/atribucion` | `admin` | Recorrido completo Anuncio → Lead → Diagnóstico → Demo → Propuesta → Venta, rendimiento por asesor y desglose de ventanas de atribución. |
| 7. Conversiones (CAPI) | `/advertising/conversiones` | `admin` | Panel independiente de cola CAPI CRM: pendientes, enviados, aceptados, rechazados, errores, intentos, payload sanitizado y respuesta de Meta; acción de reprocesar fallos recuperables. |
| 8. Integraciones & Salud | `/advertising/integraciones` | `admin` | Conexión OAuth / System User, selección de Páginas, Ad Accounts y Dataset CRM, suscripción Webhooks, estado de sincronización y alertas de salud. |
| 9. Configuración | `/advertising/configuracion` | `admin` | Mapeo de etapas CRM → eventos Meta (`meta_funnel_stages`), frecuencias de sincronización, modo `test_event_code`, reglas de asignación round-robin y políticas LOPDP (hash PII / consentimiento). |

### 8.2 Enriquecimiento no invasivo de componentes existentes
- **`LeadDetailSheet`:** Añadir un bloque compacto de solo lectura *"Origen Publicitario (Meta Ads)"* visible solo cuando `lead.meta_leadgen_id` o `lead.source_platform` existan, mostrando campaña, conjunto, anuncio, formulario y fecha de captación (campos inmutables para asesores).
- **`CommandMenu` (`⌘K`):** Añadir atajos rápidos a las rutas principales de `/advertising/*`.

---

## 9. Seguridad, RBAC y Protección de Datos (LOPDP Ecuador)

1. **Corrección del modelo RBAC para el módulo publicitario:**
   - No confiar en `user_metadata.role` (editable por el usuario en Supabase Auth).
   - Crear función segura `private.get_verified_role()` que consulta `public.profiles.role` y añadir un trigger en `public.profiles` que impida a cualquier usuario no-admin cambiar su propia columna `role` (sin romper flujos existentes de edición de perfil).
   - Todas las rutas `/api/meta/*` y Server Actions de administración validan rol verificado en servidor antes de cualquier operación.
2. **Protección de Integridad de Atribución:**
   - Trigger `BEFORE UPDATE` sobre `public.leads` bloquea la modificación de columnas `meta_*` y `source_*` desde cualquier sesión `authenticated` (solo `service_role` puede establecerlas).
3. **Seguridad de Endpoints y Anti-Replay:**
   - `X-Hub-Signature-256` obligatoria sobre `rawBody` con comparación en tiempo constante (`timingSafeEqual`).
   - Protección anti-replay en OAuth (`state` de un solo uso con expiración) y deduplicación por `idempotency_key` en webhooks.
   - Rate limiting en endpoints públicos (`/api/webhooks/meta`) y administrativos (`/api/meta/*`).
4. **Cumplimiento LOPDP (Ley Orgánica de Protección de Datos Personales — Ecuador):**
   - **Base legal y transparencia:** Los Instant Forms de Meta deben incluir enlace a la Política de Privacidad de RSDSOLUTIONS S.A.S. declarando el tratamiento comercial y medición publicitaria.
   - **Minimización de datos:** Almacenar solo campos necesarios para gestión comercial; no registrar correos, teléfonos ni tokens en logs técnicos (`meta_sync_logs`, `meta_event_logs`, consola del servidor).
   - **Derecho de oposición y eliminación (ARCO / `do_not_contact`):**
     - Respetar `lost_opportunities.do_not_contact = true` y un flag `meta_opt_out` en `leads`: si el titular solicita supresión u oposición, **se bloquea el envío de eventos CAPI** y se provee procedimiento administrativo para anonimizar PII en `meta_lead_submissions.raw_field_data` y `meta_conversion_events` preservando estadísticas agregadas anónimas.
   - **Envío de PII hasheada a Meta:** Configurable (`send_hashed_pii`, por defecto conservador cuando exista `lead_id`), aplicando SHA-256 únicamente tras normalización estricta y únicamente cuando el lead cuente con base legal activa.

---

## 10. Dependencias Técnicas, Variables de Entorno y Pruebas

### 10.1 Dependencias nuevas a evaluar (sin actualizar Next.js, React ni Supabase)
- `server-only`: Garantiza en tiempo de compilación que `utils/supabase/admin.ts` y `lib/meta/*` nunca se importen en Client Components.
- `recharts` (compatible con React 18): Gráficos responsivos en Dark Slate para el dashboard publicitario.
- `vitest` + `@vitest/coverage-v8` (solo `devDependencies`): Suite de pruebas unitarias y de integración para OAuth, HMAC webhooks, normalización, deduplicación, cifrado AES-256-GCM, CAPI CRM y seguridad RBAC.

### 10.2 Variables de Entorno requeridas (`.env.example` futuro)
```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Meta App & Graph API (solo servidor - NUNCA usar prefijo NEXT_PUBLIC_)
META_APP_ID=
META_APP_SECRET=
META_GRAPH_API_VERSION=v26.0
META_REDIRECT_URI=
META_WEBHOOK_VERIFY_TOKEN=
META_TOKEN_ENCRYPTION_KEY=
META_TOKEN_ENCRYPTION_KEY_PREVIOUS=

# Meta CAPI for CRM & Cron Security (solo servidor)
META_CAPI_LEAD_EVENT_SOURCE=RSD Solutions CRM
CRON_SECRET=
```

### 10.3 Requisitos Manuales en Meta (para activar entorno real)
1. Crear/configurar App de tipo **Business** en [Meta for Developers](https://developers.facebook.com/) vinculada al Business Portfolio verificado de **RSDSOLUTIONS S.A.S.**
2. Obtener `META_APP_ID` y `META_APP_SECRET`, configurar dominio de aplicación, Política de Privacidad (URL pública) y Redirect URI OAuth (`/api/meta/oauth/callback`).
3. Configurar producto **Webhooks** (objeto `Page`, campo `leadgen`) apuntando a `https://<dominio-produccion>/api/webhooks/meta` con `META_WEBHOOK_VERIFY_TOKEN`.
4. En **Meta Business Suite → Configuración → Integraciones → Acceso a clientes potenciales (Leads Access Manager)**, asignar explícitamente la App / System User con permisos sobre las Páginas de RSD.
5. En **Meta Events Manager**, crear un **Dataset dedicado para CRM** (separado del Pixel web), conectar la integración **Conversions API for CRM** y obtener el `DATASET_ID` (y `TEST_EVENT_CODE` temporal para validación).
6. Opcional recomendado para producción desatendida: crear un **System User** en Business Portfolio, asignarle la Página, Cuenta Publicitaria y Dataset CRM, y generar un token permanente con permisos mínimos (`leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `ads_read`).
7. Completar verificación de negocio / App Review si la App necesita pasar a modo **Live** para recibir leads públicos según las políticas de acceso vigentes de Meta.

---

*Siguiente documento:* [`docs/META_CRM_DATABASE.md`](./META_CRM_DATABASE.md)
