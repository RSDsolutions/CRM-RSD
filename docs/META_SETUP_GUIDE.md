# Guía de Configuración de Meta — RSD Advertising (Meta Ads, Lead Ads & CAPI CRM)

**Empresa:** RSDSOLUTIONS S.A.S.  
**Versión objetivo de Meta Graph / Marketing API:** `v26.0` (configurable en `META_GRAPH_API_VERSION`).

---

## 1. Crear y Configurar la App en Meta for Developers

1. Ingresa a [https://developers.facebook.com/apps](https://developers.facebook.com/apps) y crea una App de tipo **Business** vinculada al **Business Portfolio** verificado de **RSDSOLUTIONS S.A.S.**
2. En **Configuración de la app → Básica**:
   - Copia `Identificador de la app` → `META_APP_ID`.
   - Copia `Clave secreta de la app` → `META_APP_SECRET` (solo servidor, nunca en código fuente).
   - Agrega el dominio de producción de Vercel en **Dominios de la app** (ej. `crm-rsd.vercel.app`).
   - Agrega la URL pública de **Política de Privacidad** y **Condiciones del Servicio** (requisito obligatorio de Meta y LOPDP Ecuador).
3. Agrega los productos:
   - **Facebook Login for Business** (OAuth Redirect URI: `https://<tu-dominio>/api/meta/oauth/callback`).
   - **Marketing API**.
   - **Webhooks**.

---

## 2. Permisos Requeridos (Principio de Mínimo Privilegio)

| Permiso | Uso en RSD Advertising |
| :--- | :--- |
| `pages_show_list` | Listar páginas de RSD administradas. |
| `pages_read_engagement` | Metadatos de página requeridos por Lead Ads. |
| `pages_manage_metadata` | Suscribir la página al webhook `leadgen` (`subscribed_apps`). |
| `pages_manage_ads` | Consultar formularios instantáneos (`leadgen_forms`). |
| `leads_retrieval` | Recuperar datos del prospecto vía `GET /{leadgen_id}` y respaldo `/{form_id}/leads`. |
| `ads_read` | Leer campañas, conjuntos, anuncios e Insights en modo **solo lectura**. |

> **Nota:** No se solicita `ads_management` en esta fase porque el módulo de campañas opera estrictamente en modo consulta.

---

## 3. Configurar Webhooks para Meta Lead Ads (`leadgen`)

1. En **Meta for Developers → Webhooks**, selecciona el objeto **Page**.
2. Haz clic en **Suscribirse a este objeto**:
   - **URL de devolución de llamada:** `https://<tu-dominio>/api/webhooks/meta`
   - **Token de verificación:** el mismo valor configurado en `META_WEBHOOK_VERIFY_TOKEN` en Vercel.
3. Una vez verificado el reto `GET`, activa la suscripción al campo **`leadgen`**.
4. **Paso crítico (Leads Access Manager):**
   - Ve a **Meta Business Suite → Configuración del negocio → Integraciones → Acceso a clientes potenciales (Leads Access)**.
   - Selecciona la Página de Facebook de RSD Solutions.
   - En la pestaña **CRM**, asigna explícitamente tu App (y el System User si usas token de sistema). Sin este paso, Meta devolverá error de permisos al consultar `/{leadgen_id}`.
5. Finalmente, en el CRM (`/advertising/integraciones`), pulsa **Suscribir Webhook** junto a la Página de RSD (esto ejecuta `POST /{page_id}/subscribed_apps?subscribed_fields=leadgen`).

---

## 4. Crear System User Token (Recomendado para Producción Interna)

Para evitar que los webhooks o crons fallen si un administrador cambia su contraseña de Facebook o tras 90 días de inactividad OAuth:

1. En **Meta Business Settings → Usuarios → Usuarios del sistema (System Users)**, crea un System User con rol **Administrador** (ej. `RSD CRM Integration`).
2. Asígnale los activos de RSD Solutions:
   - **Página de Facebook** (permiso administrar/leads/anuncios).
   - **Cuenta Publicitaria** (ver rendimiento / campañas).
   - **Dataset de CRM** (administración de eventos).
3. Pulsa **Generar nuevo token**, selecciona tu App de Meta, marca **Nunca caduca** y selecciona únicamente los 6 permisos mínimos listados en la Sección 2.
4. En el CRM (`/advertising/integraciones`), pega el token en **Conexión alternativa: System User Token** y haz clic en **Validar y Guardar**. El CRM lo verifica contra `/debug_token`, lo cifra con `AES-256-GCM` y descubre automáticamente las páginas y cuentas publicitarias.

---

## 5. Configurar Meta Conversions API para CRM

1. En **Meta Events Manager → Conectar orígenes de datos**, elige **CRM**.
2. Crea o selecciona un **Dataset dedicado para CRM** (separado del Pixel web para evitar contaminación de señales).
3. Copia el **Dataset ID** numérico.
4. Para pruebas iniciales, abre la pestaña **Probar eventos (Test Events)** en Events Manager y copia el **Test Event Code** (ej. `TEST12345`).
5. En el CRM (`/advertising/configuracion`):
   - Ingresa el **Meta CRM Dataset ID**.
   - Mantén `lead_event_source = RSD Solutions CRM`.
   - Activa **Modo Test Events** y pega el `Test Event Code` para verificar el primer envío real desde `/advertising/conversiones`.
   - Verifica en Events Manager que el evento llega con `action_source = system_generated`, `event_source = crm` y `lead_id` coincidente.
   - Desactiva **Modo Test Events** al pasar a producción.

### Requisitos de Meta para Optimización "Conversion Leads"
- Utilizar formularios nativos de **Lead Ads (Instant Forms)**.
- Volumen recomendado por Meta: ~200 leads/mes para aprendizaje estable.
- La etapa objetivo (ej. `QualifiedLead` = etapa **Diagnóstico** en RSD) debe ocurrir dentro de los **28 días** posteriores a la captación del lead y mantener una tasa de conversión entre **1 % y 40 %**.
- Enviar todas las etapas habilitadas de forma continua (el cron de Vercel procesa la cola cada 10 minutos).
