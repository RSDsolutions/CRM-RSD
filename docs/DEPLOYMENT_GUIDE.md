# Guía de Despliegue — CRM RSD Solutions + RSD Advertising (Vercel + Supabase)

**Repositorio:** `RSDsolutions/CRM-RSD`  
**Base de datos Supabase objetivo:** `https://mykibexkxpclvpqyfzzv.supabase.co` (`CRM-META`, PostgreSQL 17, `ACTIVE_HEALTHY`)  
**Plataforma de despliegue:** Vercel (Hobby o Pro, Next.js 14 App Router) + Supabase `pg_cron` / `pg_net` / Vault

---

## 1. Verificación de Base de Datos (Supabase `CRM-META`)

Todas las migraciones del CRM base y las 5 migraciones incrementales de **RSD Advertising** (`supabase/migrations/20261210000001..000005_*.sql`) han sido aplicadas y verificadas en `mykibexkxpclvpqyfzzv`:
- Tablas de secretos (`meta_connections`, `meta_oauth_states`, `meta_assets`) con RLS habilitado y todos los privilegios revocados para `anon` y `authenticated` (acceso exclusivo `service_role`).
- Trigger `BEFORE UPDATE` en `public.leads` protegiendo la inmutabilidad de atribución Meta.
- Trigger `AFTER INSERT OR UPDATE OF status` en `public.leads` encolando eventos CAPI CRM de forma atómica e idempotente.
- Trigger `BEFORE UPDATE` en `public.profiles` bloqueando escalada de privilegios en `role`.
- Vista analítica `public.v_meta_campaign_attribution` con `security_invoker = true`.

---

## 2. Variables de Entorno en Vercel (Settings → Environment Variables)

Configura todas las variables siguientes en Vercel (**Production** y **Preview**). **Nunca** uses prefijo `NEXT_PUBLIC_` en claves privadas ni de Meta:

| Variable | Alcance | Descripción / Generación |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público | `https://mykibexkxpclvpqyfzzv.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público | Clave `anon` / publishable del proyecto `CRM-META` en Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Solo Servidor** | Clave `service_role` / secret del proyecto `CRM-META` (para Webhooks, OAuth, Crons y CAPI) |
| `META_APP_ID` | **Solo Servidor** | App ID de Meta for Developers |
| `META_APP_SECRET` | **Solo Servidor** | App Secret de Meta (validación `X-Hub-Signature-256` y OAuth) |
| `META_GRAPH_API_VERSION` | **Solo Servidor** | `v26.0` |
| `META_REDIRECT_URI` | **Solo Servidor** | `https://<tu-dominio-vercel>/api/meta/oauth/callback` |
| `META_WEBHOOK_VERIFY_TOKEN` | **Solo Servidor** | Cadena aleatoria ≥ 16 caracteres (debe coincidir con Meta Webhooks) |
| `META_TOKEN_ENCRYPTION_KEY` | **Solo Servidor** | Clave AES-256-GCM de 32 bytes (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `META_TOKEN_ENCRYPTION_KEY_PREVIOUS` | **Solo Servidor** *(opcional)* | Clave anterior únicamente durante ventanas de rotación |
| `META_CAPI_LEAD_EVENT_SOURCE` | **Solo Servidor** | `RSD Solutions CRM` |
| `CRON_SECRET` | **Solo Servidor** | Secreto Bearer para Vercel Cron (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |

> En Supabase (**Authentication → URL Configuration**), agrega la URL de Vercel en **Site URL** y **Redirect URLs**.

---

## 3. Tareas Programadas (Vercel Hobby + Supabase `pg_cron` / `pg_net` / Vault)

El archivo [`vercel.json`](../vercel.json) se mantiene con `"crons": []` para desplegar sin errores en **Vercel Hobby** (que bloquea crons sub-diarios o más de 2 crons).

En su lugar, la migración `supabase/migrations/20261212000001_meta_supabase_pg_cron.sql` (ya aplicada en `CRM-META`) habilita `pg_cron` y `pg_net` y programa los **6 jobs desatendidos** leyendo la URL base y `CRON_SECRET` desde **Supabase Vault** en tiempo de ejecución (nunca en texto plano dentro de `cron.job`):

| Job (`pg_cron`) | Ruta en Vercel | Frecuencia | Función |
| :--- | :--- | :---: | :--- |
| `rsd_meta_process_conversions` | `/api/cron/meta/process-conversions` | Cada 10 min (`*/10 * * * *`) | Despacha cola CAPI CRM con `FOR UPDATE SKIP LOCKED` y reintentos. |
| `rsd_meta_backfill_leads` | `/api/cron/meta/backfill-leads` | Cada 30 min (`*/30 * * * *`) | Reprocesa webhooks pendientes y ejecuta backfill `/{form_id}/leads`. |
| `rsd_meta_sync_campaigns` | `/api/cron/meta/sync-campaigns` | Cada 30 min (`*/30 * * * *`) | Sincroniza cuentas, campañas, conjuntos y anuncios (solo lectura). |
| `rsd_meta_sync_insights_recent` | `/api/cron/meta/sync-insights?mode=recent` | Cada 30 min (`*/30 * * * *`) | Sincroniza Insights diarios de los últimos 3 días. |
| `rsd_meta_sync_insights_historical` | `/api/cron/meta/sync-insights?mode=historical` | Diario 08:00 UTC (`0 8 * * *`) | Reconciliación histórica de Insights (últimos 30 días). |
| `rsd_meta_health_check` | `/api/cron/meta/health-check` | Cada 6 horas (`0 */6 * * *`) | Verifica salud del token vía `/debug_token` y genera alertas en `notifications`. |

### Activación en 1 clic tras desplegar en Vercel
1. Verifica que `SUPABASE_SERVICE_ROLE_KEY` y `CRON_SECRET` estén configurados en Vercel.
2. Ingresa como `admin` a `/advertising/integraciones`.
3. En la tarjeta **Tareas Programadas (Supabase pg_cron + Vault)**, confirma tu URL HTTPS de producción (autodetectada desde Vercel) y haz clic en **Activar 6 Crons en 1 clic**.

---

## 4. Rotación de Clave de Cifrado (`META_TOKEN_ENCRYPTION_KEY`)

1. Copia el valor actual de `META_TOKEN_ENCRYPTION_KEY` a `META_TOKEN_ENCRYPTION_KEY_PREVIOUS`.
2. Genera una nueva clave de 32 bytes y asígnala a `META_TOKEN_ENCRYPTION_KEY`.
3. Redespliega en Vercel. Al primer acceso a los tokens (o al pulsar **Verificar Token** en `/advertising/integraciones`), el sistema descifra con la clave previa y re-cifra automáticamente cada registro con la nueva clave incrementando `encryption_key_version`.
4. Una vez verificados todos los activos, elimina `META_TOKEN_ENCRYPTION_KEY_PREVIOUS`.

---

## 5. Checklist Post-Despliegue

- [ ] Crear el usuario administrador en Supabase Auth y verificar `role = 'admin'` en `public.profiles`.
- [ ] Confirmar en `/advertising/integraciones` que todas las variables de entorno aparezcan en verde y pulsar **Activar 6 Crons en 1 clic** para programar `pg_cron` + Vault en Supabase.
- [ ] Conectar Meta vía OAuth o System User Token, seleccionar Cuentas Publicitarias y suscribir la Página al webhook `leadgen`.
- [ ] Probar verificación del webhook desde Meta Developers y enviar un lead de prueba con **Lead Ads Testing Tool**.
- [ ] Confirmar creación automática del lead en `/advertising/leads`, asignación round-robin, actividad, tarea y notificación.
- [ ] Configurar Dataset ID y `test_event_code` en `/advertising/configuracion`, mover el lead de prueba a **Diagnóstico** en el Kanban y confirmar recepción en **Meta Events Manager → Test Events**.
- [ ] Desactivar **Modo Test Events** para operación en producción.
