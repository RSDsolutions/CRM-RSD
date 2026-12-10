# Auditoría Técnica y Funcional del CRM Existente — Integración Meta Ads (RSD Advertising)

**Empresa:** RSDSOLUTIONS S.A.S. (Ecuador)  
**Repositorio auditado:** `RSDsolutions/CRM-RSD` (rama `main`, commit `2aa103c`)  
**Fecha de auditoría:** 2026-12-10  
**Alcance:** Auditoría integral de código fuente, arquitectura Next.js, esquema PostgreSQL/Supabase, políticas RLS/RBAC y flujo comercial real, previa al diseño e implementación del módulo **RSD Advertising**.

> **Fuente de verdad:** Todos los hallazgos de este documento se derivan exclusivamente de la inspección directa del código fuente y las 15 migraciones SQL en `supabase/migrations/` (más `supabase/schema.sql`), sin asumir correspondencia con documentación previa.

---

## 1. Arquitectura Actual

### 1.1 Stack real verificado (`package.json` y `package-lock.json`)

| Capa | Paquete | Rango en `package.json` | Versión exacta en `package-lock.json` | Observaciones |
| :--- | :--- | :--- | :--- | :--- |
| Framework | `next` | `^14.2.24` | `14.2.35` | App Router, Server Components, Server Actions. **Sin API Routes (`app/api/` no existe).** |
| UI Runtime | `react` / `react-dom` | `^18.3.1` | `18.3.1` | — |
| Lenguaje | `typescript` | `^5.7.3` | `5.9.3` | `strict: true` habilitado en `tsconfig.json`. |
| Base de Datos / Auth | `@supabase/supabase-js` | `^2.48.1` | `2.116.0` | Solo clientes `anon` (browser y SSR cookies). **No existe cliente `service_role`.** |
| SSR Cookies | `@supabase/ssr` | `^0.5.2` | `0.5.2` | Sesión por cookies HTTP-only gestionada en `middleware.ts` y `utils/supabase/server.ts`. |
| Estilos | `tailwindcss` | `^3.4.17` | `3.4.19` | Tema oscuro fijo (`<html className="dark">`, fondo `#020617` `slate-950`, acentos `indigo`/`violet`). |
| Iconos | `lucide-react` | `^0.475.0` | `0.475.0` | — |
| Formularios / Validación | `react-hook-form`, `zod`, `@hookform/resolvers` | `^7.54.2`, `^3.24.2`, `^3.10.0` | `7.88.0`, `3.25.76`, `3.10.0` | Zod ya forma parte del stack principal. |
| Drag & Drop | `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | `^6.3.1`, `^10.0.0`, `^3.2.2` | Instaladas | Usado en `KanbanBoard`. |
| Fechas | `date-fns` | `^4.1.0` | `4.4.0` | Zona horaria operativa `America/Bogota` / Ecuador (`UTC-5`). |
| Gráficos / Charts | *Ninguna* | — | — | **No hay librería de gráficos instalada** (ej. Recharts). |
| Testing | *Ninguna* | — | — | **No hay framework de pruebas** (ni Vitest, ni Jest, ni Playwright) ni scripts `test` en `package.json`. |
| Supabase Edge Functions | *Ninguna* | — | — | No existe `supabase/functions/`. |
| Cron / Jobs | *Ninguno* | — | — | No existe `vercel.json` ni `pg_cron` configurado en migraciones. |

### 1.2 Patrón de comunicación y renderizado

- **Layout raíz (`app/layout.tsx`):** Envuelve toda la aplicación con `<AppShell>` (`components/shell/app-shell.tsx`), un layout persistente con barra lateral colapsable, cabecera sticky con breadcrumbs, paleta de comandos `⌘K`, campana de notificaciones y menú de perfil.
  - *Nota:* Existe `components/navbar.tsx` como componente legado **no importado en ningún archivo** del proyecto. Toda nueva navegación debe integrarse en `AppShell` y `CommandMenu`.
- **Middleware (`middleware.ts`):** Intercepta todas las rutas salvo `_next/static`, `_next/image`, `favicon.ico` e imágenes estáticas. Si el usuario no está autenticado y la ruta no empieza por `/login`, realiza `NextResponse.redirect('/login')`.
- **Acceso a datos híbrido (hallazgo crítico):**
  - La mayoría de escrituras ocurren en **Server Actions** (`app/actions/*.ts`, 25 archivos) usando `utils/supabase/server.ts` (anon key + cookies del usuario).
  - **Excepciones relevantes en cliente:** `components/kanban/kanban-board.tsx` (línea 224) y `components/kanban/lead-detail-sheet.tsx` (líneas 393 y 418) ejecutan `.from('leads').update(...)` **directamente desde el navegador** con `utils/supabase/client.ts`, sin pasar por Server Actions.
- **Proyecto Supabase remoto documentado:** Según `AUDITORIA.md`, el proyecto remoto es `gzgdilrlzqitsprhqcld` (`CRM-RSD`, `us-east-1`, PostgreSQL 17). Localmente `supabase/config.toml` declara `project_id = "CRM-RSD"`, `major_version = 17` y `schema_paths = []` (flujo de migraciones imperativas en `supabase/migrations/`).

---

## 2. Estructura de Carpetas

```text
CRM-RSD/
├── app/
│   ├── layout.tsx                        # RootLayout (dark mode + AppShell)
│   ├── globals.css                       # Dark Slate (#020617) + scrollbar custom
│   ├── page.tsx                          # Ruta '/' -> Pipeline Kanban de Leads
│   ├── login/page.tsx                    # Login Supabase Auth (email/password)
│   ├── nuevo-lead/page.tsx               # Wizard de 4 pestañas para ingreso de prospectos
│   ├── (dashboard)/
│   │   ├── leads/page.tsx                # Directorio tabular de Leads
│   │   ├── agenda/page.tsx               # Agenda semanal compartida de Robinson
│   │   ├── tareas/page.tsx               # Tablero de tareas
│   │   ├── recursos/page.tsx             # Kits comerciales y PDFs (Storage bucket 'resources')
│   │   ├── dashboard/page.tsx            # Dashboard ejecutivo (solo admin)
│   │   ├── clientes/                     # page.tsx, nuevo/page.tsx, [id]/page.tsx (Perfil 360°)
│   │   ├── comercial/
│   │   │   ├── demos/                    # page.tsx, nuevo/page.tsx, [id]/page.tsx
│   │   │   └── propuestas/               # page.tsx, nueva/page.tsx, [id]/page.tsx
│   │   └── proyectos/                    # page.tsx, nuevo/page.tsx, [id]/page.tsx
│   └── actions/                          # 25 Server Actions de negocio
│       ├── leads.ts, clients.ts, activities.ts, tasks.ts, agenda.ts
│       ├── diagnostics.ts, dna.ts, feasibility.ts
│       ├── demos.ts, proposals.ts, projects.ts, milestones.ts, scope-changes.ts
│       ├── qa.ts, deliveries.ts, acceptances.ts, training.ts
│       ├── payments.ts, maintenance.ts, renewals.ts, support.ts
│       ├── retention-referrals.ts, resources.ts, notifications.ts, dashboard.ts
├── components/
│   ├── shell/                            # app-shell.tsx, command-menu.tsx
│   ├── ui/                               # badge.tsx, button.tsx, card.tsx, empty-state.tsx, skeleton.tsx
│   ├── dashboard/                        # executive-dashboard-view.tsx, metric-card.tsx
│   ├── kanban/                           # kanban-board.tsx, lead-card.tsx, lead-detail-sheet.tsx
│   ├── leads/, agenda/, clients/, demos/, diagnostics/, notifications/, projects/, proposals/, recursos/, tasks/
│   └── navbar.tsx                        # Legado (sin referencias)
├── types/database.types.ts               # Contratos TypeScript (985 líneas)
├── utils/
│   ├── auth/roles.ts                     # Helpers de RBAC en cliente/servidor
│   └── supabase/                         # client.ts (browser), server.ts (SSR cookies)
├── middleware.ts                         # Guard global de autenticación
└── supabase/
    ├── config.toml                       # Config CLI (PostgreSQL 17)
    ├── schema.sql                        # Esquema inicial (solo tabla leads base)
    └── migrations/                       # 15 migraciones SQL versionadas (20260921..20261014)
```

---

## 3. Tablas Relevantes (Esquema Real de Supabase)

Se auditaron `supabase/schema.sql` y las 15 migraciones SQL. El esquema actual consta de **25 tablas en `public`**, **2 tipos `ENUM`**, **2 secuencias**, **3 funciones PL/pgSQL** y **1 bucket de Storage (`resources`)**.

### 3.1 Tipos ENUM y funciones globales

- **`software_type_enum`**: `'Web App'`, `'Mobile App'`, `'E-commerce'`, `'ERP/CRM'`, `'Landing Page'`, `'Otro'`.
- **`lead_status_enum`**: `'Nuevo'`, `'Contactado'`, `'Diagnóstico'`, `'Demo'`, `'Feedback Demo'`, `'Cita Agendada'` (legacy), `'Propuesta'`, `'Negociación'`, `'Aprobado'`, `'Convertido'`, `'Cerrado-Ganado'` (legacy), `'Cerrado-Perdido'` (legacy), `'Perdido'`.
- **Funciones existentes:**
  - `public.handle_updated_at()` — Trigger `BEFORE UPDATE` genérico para `updated_at`.
  - `public.get_user_role()` — `SECURITY DEFINER`, retorna `COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'comercial')`.
  - `public.handle_audit_log()` — `SECURITY DEFINER`, inserta diferencias `old_values`/`new_values`/`changed_fields` en `public.audit_logs`.
  - `public.handle_new_user()` — Trigger sobre `auth.users` que crea la fila en `public.profiles`.
  - `public.book_meeting_slot(...)` — `SECURITY DEFINER`, reserva atómica de citas con bloqueo `SELECT ... FOR UPDATE` sobre `public.profiles`.

### 3.2 Inventario de tablas existentes y relevancia para Meta Ads

| Tabla | Clave Primaria / FKs principales | Campos relevantes para RSD Advertising | Reutilización |
| :--- | :--- | :--- | :--- |
| `public.profiles` | `id` (`= auth.users.id`) | `full_name`, `role`, `email`, `avatar_url` | **Reutilizable:** Fuente de asesores comerciales (`role IN ('admin','comercial')`) para asignación y permisos. |
| `public.leads` | `id UUID`, `client_id UUID` (sin FK física), `assigned_to_user_id UUID` (sin FK física) | `company_name` (`NOT NULL`), `contact_name` (`NOT NULL`), `software_type` (`NOT NULL`), `interaction_log` (`NOT NULL`), `status` (`lead_status_enum`), `assigned_to` (`TEXT NOT NULL`), `phone`, `email`, `lead_source` (`TEXT`), `campaign` (`TEXT`), `priority`, `converted_at`, `niche`, `city`, `province`, `main_need`, `problem_description`, `next_action`, `next_followup_date`, `is_archived` | **Extender (aditiva):** Entidad central del prospecto. Ya posee `lead_source` y `campaign`; añadir columnas de atribución estructurada de Meta (sin duplicar `lead_source`). |
| `public.activities` | `lead_id`, `client_id`, `project_id`, `user_id -> profiles` | `activity_type`, `activity_date`, `summary`, `result`, `next_step`, `next_followup_date`, `status` | **Reutilizable:** Registrar captación automática desde Meta y re-captaciones de contactos duplicados sin crear clientes repetidos. |
| `public.tasks` | `assigned_to -> profiles`, `lead_id`, `client_id`, `project_id` | `title`, `category`, `priority`, `status`, `due_date` | **Reutilizable:** Crear tarea automática de primer contacto cuando llega un lead de Meta. |
| `public.notifications` | `user_id -> auth.users` | `title`, `message`, `type`, `link_url`, `is_read` | **Reutilizable:** Notificar al asesor asignado (y al admin ante alertas de integración Meta). |
| `public.meetings` | `host_id`, `advisor_id`, `lead_id`, `client_id`, `project_id` | `meeting_type`, `start_time`, `status` | **Reutilizable (lectura):** Medición de diagnósticos agendados/realizados por campaña. |
| `public.diagnostics` | `lead_id`, `client_id`, `meeting_id` | `status`, `preliminary_feasibility`, `requires_demo` | **Reutilizable (lectura):** Señal de calificación real del prospecto. |
| `public.demos` | `lead_id`, `client_id`, `diagnostic_id` | `status`, `approval_status`, `presented_at`, `client_feedback_decision`, `agreed_price` | **Reutilizable (lectura):** Métrica de Demos por campaña/anuncio y disparador potencial de CAPI. |
| `public.proposals` | `lead_id`, `demo_id`, `client_id` | `proposal_number`, `total`, `currency`, `status`, `robinson_approval_status`, `sent_at`, `accepted_at` | **Reutilizable (lectura):** Valor cotizado/aceptado para pipeline atribuido y señal de conversión. |
| `public.clients` | `lead_id -> leads` | `company_name`, `email`, `phone`, `whatsapp`, `status`, `converted_at`, `assigned_to` | **Reutilizable (lectura + deduplicación):** Verificación de contacto existente en deduplicación y cálculo de CAC/tasa de conversión. |
| `public.client_contacts` | `client_id -> clients` | `full_name`, `email`, `phone`, `whatsapp`, `is_primary` | **Reutilizable (deduplicación):** Detectar contactos existentes pertenecientes a un cliente ya convertido. |
| `public.projects` | `client_id -> clients`, `proposal_id`, `demo_id` | `project_code`, `price`, `currency`, `status`, `commercial_advisor_id` | **Reutilizable (lectura):** Valor contratado atribuible por campaña. |
| `public.payments` | `project_id`, `proposal_id`, `client_id` | `amount`, `currency`, `payment_type`, `status` (`Confirmado`), `payment_date` | **Reutilizable (lectura):** Fuente de verdad para **Ingresos Confirmados** y cálculo de **ROAS interno**. |
| `public.lost_opportunities` | `lead_id -> leads` | `loss_reason`, `stage_lost`, `do_not_contact` | **Reutilizable (lectura/cumplimiento):** Análisis de calidad de campañas y respeto a `do_not_contact` (LOPDP). |
| `public.audit_logs` | `table_name`, `record_id`, `action`, `user_id` | `old_values`, `new_values`, `changed_fields` | **Reutilizable:** Auditoría automática en tablas operativas de Meta (nunca en tablas con tokens cifrados para no volcar secretos a `audit_logs`). |
| Otras 10 tablas (`company_dna`, `feasibility_reviews`, `demo_feedback`, `demo_files`, `ai_usage_windows`, `project_milestones`, `scope_change_requests`, `project_deliveries`, `project_acceptances`, `maintenance_contracts`, `maintenance_events`, `renewals`, `qa_test_cases`, `training_sessions`, `support_tickets`, `referrals`, `availability_blocks`, `weekly_schedules`, `resources`) | Varias | Ciclo técnico y post-venta | **Sin impacto:** Se mantienen intactas. |

---

## 4. Relaciones Comerciales

Cadena de trazabilidad real implementada en PostgreSQL:

```mermaid
flowchart LR
    L["leads (id, status, assigned_to, client_id)"] --> M["meetings (lead_id)"]
    L --> DG["diagnostics (lead_id, meeting_id)"]
    L --> DNA["company_dna (lead_id)"]
    L --> D["demos (lead_id, client_id)"]
    L --> P["proposals (lead_id, demo_id, client_id)"]
    L --> C["clients (lead_id)"]
    C --> CC["client_contacts (client_id)"]
    C --> PR["projects (client_id, proposal_id, demo_id)"]
    PR --> PAY["payments (project_id, proposal_id, client_id)"]
    L --> ACT["activities (lead_id, client_id)"]
    L --> T["tasks (lead_id, assigned_to)"]
    L --> LO["lost_opportunities (lead_id)"]
```

Observaciones críticas sobre relaciones existentes:
1. **`leads.client_id`** no tiene restricción `FOREIGN KEY` en SQL (la FK existe en sentido inverso: `clients.lead_id -> leads(id) ON DELETE SET NULL`).
2. **`leads.assigned_to`** es `TEXT NOT NULL` (nombre legible, ej. `"Robinson Solórzano"`) usado en filtros del Kanban, `LeadCard` y `LeadsView`; **`leads.assigned_to_user_id`** es `UUID` nullable sin FK física. En `updateLeadDetailsAction`, al cambiar `assigned_to` no se sincroniza `assigned_to_user_id`.
3. **Ruta hacia ingresos reales (ROAS):** `meta_campaigns` → `meta_ad_sets` → `meta_ads` → `meta_lead_submissions` → `leads` → `clients` → `projects` → `payments (status = 'Confirmado')` (y complementariamente `proposals (status = 'Aceptada')` para valor contratado).

---

## 5. Flujo Actual de Leads

### 5.1 Puntos de entrada actuales
- **Único punto actual:** Formulario manual `/nuevo-lead` (`app/nuevo-lead/page.tsx`) que invoca `createEnrichedLeadAction` (`app/actions/leads.ts`).
- Validación preventiva de duplicados manual: `checkLeadDuplicatesAction(phone, email)` compara coincidencia exacta en `leads.phone` e insensible a mayúsculas (`ilike`) en `leads.email`. **No normaliza teléfonos** (ej. `+593 99...` vs `099...` no hacen match) ni verifica `clients` o `client_contacts`.
- Al crear un lead, se registra automáticamente una entrada en `activities` (`activity_type: 'Nota interna'`).

### 5.2 Transiciones de estado reales (todos los puntos de mutación)

| Punto en el código | Mecanismo | Estados que escribe |
| :--- | :--- | :--- |
| `components/kanban/kanban-board.tsx` | **Cliente directo** (`supabase.from('leads').update`) | Cualquier columna visible del Kanban (`Nuevo`, `Contactado`, `Diagnóstico`, `Demo`, `Feedback Demo`, `Propuesta`, `Negociación`, `Aprobado`, `Convertido`, `Cerrado-Perdido`) |
| `components/kanban/lead-detail-sheet.tsx` | **Cliente directo** (`supabase.from('leads').update`) | Cualquier valor de `LeadStatus` |
| `app/actions/leads.ts` (`updateLeadDetailsAction`) | Server Action | `payload.status` |
| `app/actions/agenda.ts` (`bookMeetingSlotAction`) | Server Action + RPC | `'Diagnóstico'` (si `meeting_type === 'Diagnóstico'`) |
| `app/actions/diagnostics.ts` (`saveDiagnosticAction`) | Server Action | `'Diagnóstico'` (si `status === 'Completado'`) |
| `app/actions/demos.ts` (`createDemoAction`) | Server Action | `'Demo'` |
| `app/actions/proposals.ts` (`acceptProposalAndCreateProjectAction`) | Server Action | `'Convertido'` (crea `clients` y `projects`) |
| `app/actions/clients.ts` (`convertLeadToClientAction`) | Server Action | **`'Cerrado-Ganado'`** (inconsistencia con `'Convertido'` mostrado optimistamente en `LeadDetailSheet`) |
| `app/actions/retention-referrals.ts` (`recordLostOpportunityAction`) | Server Action | **`'Perdido'`** (inconsistencia con la columna `'Cerrado-Perdido'` del Kanban) |

### 5.3 Asignación de asesores y "turnos"
- **Hallazgo real:** **NO existe ningún motor de turnos / round-robin implementado** en el código ni en SQL.
- Lo que sí existe y debe aprovecharse:
  - Tabla `public.profiles` con roles `'admin'`, `'comercial'`, `'tecnico'`, `'soporte'`.
  - `getComercialAdvisorsAction()` que consulta `profiles` con `role IN ('admin', 'comercial')`.
  - `notifications` y `tasks` para notificar y asignar seguimiento inmediato al asesor.
  - `weekly_schedules` y `availability_blocks` existen exclusivamente para la agenda de citas de Robinson Solórzano (`/agenda`), no para rotación de leads.

---

## 6. Sistema de Permisos (RBAC y RLS)

### 6.1 Implementación actual
- **Roles definidos (`types/database.types.ts` y `utils/auth/roles.ts`):** `admin`, `comercial`, `tecnico`, `soporte`.
- **Resolución de rol:**
  - En Frontend/Server (`utils/auth/roles.ts`): `user.user_metadata?.role` (fallback `'comercial'`).
  - En SQL (`public.get_user_role()`): `COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'comercial')`.
  - En `/dashboard` (`app/(dashboard)/dashboard/page.tsx`): Llama a `supabase.rpc('get_user_role')` y redirige a `/` si `!== 'admin'`.
- **Políticas RLS vigentes:**
  - Todas las 25 tablas tienen `ENABLE ROW LEVEL SECURITY`.
  - Sin embargo, casi todas las tablas comerciales (`leads`, `clients`, `demos`, `proposals`, `projects`, `payments`, `activities`, `tasks`, `meetings`, etc.) permiten **`SELECT`, `INSERT` y `UPDATE` a cualquier usuario `authenticated` con `USING (true)`** y solo restringen `DELETE` a `get_user_role() = 'admin'`.
  - Excepciones con mayor control: `audit_logs` (`SELECT` solo `admin`), `availability_blocks` y `weekly_schedules` (escritura solo `admin`), `notifications` (`SELECT`/`UPDATE` propios o `admin`).

---

## 7. Componentes Reutilizables

Componentes existentes listos para reutilizarse en **RSD Advertising** manteniendo coherencia estética (*Dark Slate* `slate-950` / `slate-900` / `indigo-500` / `violet-600`):

- **Shell y Navegación:**
  - `components/shell/app-shell.tsx`: Permite añadir una nueva sección `RSD Advertising` en `NAV_SECTIONS`, breadcrumbs y soporte de visibilidad por rol.
  - `components/shell/command-menu.tsx`: Permite registrar atajos `⌘K` para subsecciones de Advertising.
  - `components/notifications/notifications-bell.tsx`: Consume `public.notifications` — reutilizable directamente para alertas de nuevos leads de Meta y fallos de integración.
- **Primitivas UI (`components/ui/`):**
  - `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` (`card.tsx`)
  - `Button` con variantes `primary`, `secondary`, `outline`, `ghost`, `destructive`, `success` y estado `isLoading` (`button.tsx`)
  - `Badge` con variantes semánticas (`indigo`, `emerald`, `amber`, `rose`, `cyan`, `purple`, `slate`) y `dot` (`badge.tsx`)
  - `EmptyState` (`empty-state.tsx`) y `Skeleton` (`skeleton.tsx`)
- **Métricas y Ficha de Lead:**
  - `components/dashboard/metric-card.tsx`: Tarjeta KPI interactiva con colores, estado `urgency` y navegación por `href`.
  - `components/kanban/lead-detail-sheet.tsx`: Ficha lateral reutilizable desde la vista "Leads publicitarios" para abrir el registro comercial existente sin duplicar pantallas (extendible con un bloque de solo lectura "Atribución Meta Ads").

---

## 8. Riesgos Técnicos

| Severidad | Riesgo detectado | Evidencia en código | Impacto y mitigación para RSD Advertising |
| :---: | :--- | :--- | :--- |
| **CRÍTICO** | **Escalada de privilegios vía `user_metadata`** | `utils/auth/roles.ts:16` y `public.get_user_role()` leen `user_metadata.role` (editable por el propio usuario vía `supabase.auth.updateUser`). Además `profiles_update_own_or_admin` permite actualizar `profiles.role` propio. | Para todo el módulo **RSD Advertising** (y como endurecimiento recomendado), **NO confiar en `user_metadata`**. Crear función segura `private.get_verified_user_role()` respaldada por `public.profiles.role` (protegida con trigger contra auto-modificación de `role`) o `app_metadata`, y proteger tablas de secretos exclusivamente con `service_role`. |
| **CRÍTICO** | **Middleware bloquea Webhooks y Crons externos** | `middleware.ts:42-46` redirige toda petición sin sesión a `/login` (HTTP 307). | Excluir explícitamente `/api/webhooks/meta` y `/api/cron/meta/*` de la redirección a `/login`; validar autenticidad criptográfica (`X-Hub-Signature-256` y `CRON_SECRET`) dentro de cada Route Handler. |
| **CRÍTICO** | **Mutaciones directas de `leads` desde navegador** | `kanban-board.tsx:224` y `lead-detail-sheet.tsx:418` hacen `UPDATE public.leads` directo vía SDK cliente, con RLS `USING (true)`. | 1) Un asesor podría sobrescribir columnas de atribución Meta (`meta_leadgen_id`, `source_campaign_id`) -> mitigar con **trigger `BEFORE UPDATE`** que bloquee alteración de columnas de atribución salvo `service_role`. 2) Si CAPI dependiera de Server Actions, el drag-and-drop del Kanban no dispararía conversiones -> mitigar usando **trigger PostgreSQL `AFTER UPDATE`** en `leads` para encolar eventos atómicamente en `meta_conversion_events`. |
| **ALTO** | **Cambio disruptivo de Supabase Data API (30 Oct 2026)** | Desde el 30/10/2026 Supabase deshabilitó `GRANT` automáticos en tablas nuevas creadas en `public`. | Toda nueva migración DEBE declarar explícitamente `REVOKE ALL FROM PUBLIC, anon, authenticated` y `GRANT` mínimos exactos a `service_role` y/o `authenticated` según la tabla. |
| **ALTO** | **Campos `NOT NULL` en `public.leads` frente a formularios incompletos de Meta** | `leads.company_name`, `leads.contact_name`, `leads.software_type`, `leads.interaction_log` y `leads.assigned_to` son `NOT NULL`. | Los Instant Forms de Meta no siempre incluyen nombre de empresa ni tipo de software. El normalizador de leads deberá aplicar fallbacks seguros y trazables (ej. `company_name = nombre_empresa || "Empresa por confirmar — " + contact_name`, `software_type = inferido || 'Otro'`, `assigned_to = asesor asignado`). |
| **ALTO** | **Exposición de tokens o PII en `audit_logs`** | `handle_audit_log()` guarda `to_jsonb(NEW)` completo. | **NUNCA** adjuntar `handle_audit_log()` a tablas que almacenen tokens cifrados (`meta_connections`, `meta_assets`) ni volcar tokens en `meta_sync_logs` o `meta_event_logs`. Usar auditoría específica sin secretos. |
| **MEDIO** | **Inconsistencias preexistentes en el CRM** | 1) `dashboard.ts:67` consulta `leads.is_first_contacted` (columna inexistente en migraciones). 2) `demos.ts:401-404` inserta `scope_summary`/`deliverables`/`amount` en `proposals` (columnas inexistentes en DDL de `proposals`). 3) `convertLeadToClientAction` escribe `'Cerrado-Ganado'` mientras `acceptProposalAndCreateProjectAction` escribe `'Convertido'`. 4) `recordLostOpportunityAction` escribe `'Perdido'` vs columna Kanban `'Cerrado-Perdido'`. | Documentar sin romper compatibilidad. El mapeo de CAPI y métricas de conversión del CRM deben contemplar tanto `'Convertido'` como `'Cerrado-Ganado'` (y ambos estados perdidos `'Cerrado-Perdido'` / `'Perdido'`) para no perder atribución real. |
| **MEDIO** | **Desfase entre `lead_source` en formulario vs tipos** | `/nuevo-lead` usa `'Meta/Facebook'` por defecto, mientras `types/database.types.ts` define `'Facebook Ads' | 'Instagram Ads'`. | Estandarizar atribución usando el nuevo campo `source_platform` (`'facebook' | 'instagram' | 'meta' | ...`) y poblar `lead_source` coherentemente (`'Facebook Ads'` / `'Instagram Ads'`) al ingestar desde Meta, manteniendo compatibilidad con leads históricos. |

---

## 9. Limitaciones Encontradas

1. **Sin infraestructura de API Routes (`app/api/`):** Debe crearse desde cero siguiendo Next.js 14 App Router Route Handlers (`route.ts`), cuidando `export const runtime = 'nodejs'` (necesario para `crypto` HMAC-SHA256 / AES-256-GCM) y `export const dynamic = 'force-dynamic'`.
2. **Sin cliente Supabase administrativo (`service_role`):** Los webhooks, crons y workers de cola operan sin sesión de usuario; debe crearse `utils/supabase/admin.ts` estrictamente de servidor (`import 'server-only'`) usando `SUPABASE_SERVICE_ROLE_KEY`.
3. **Sin motor de ejecución programada (Cron) en el repositorio:** No existe `vercel.json` ni `pg_cron` configurado. Deberá definirse el scheduler según el entorno real de despliegue (Vercel Cron Jobs y/o Supabase `pg_cron` + Edge Functions).
4. **Sin librería de visualización de gráficos:** El dashboard actual usa solo tarjetas KPI y grillas numéricas. Para los gráficos de RSD Advertising (inversión/día, leads/día, CPL histórico, embudo comercial, comparativa de campañas) conviene incorporar `recharts` (compatible con React 18 y Tailwind dark mode) o gráficos SVG livianos.
5. **Sin suite de pruebas automatizadas:** Se requiere añadir Vitest (pruebas unitarias y de integración de servicios, webhooks, deduplicación, cifrado y CAPI) y Playwright/tests de endpoints para Fase 10.
6. **Acceso al proyecto Supabase remoto `CRM-RSD` (`gzgdilrlzqitsprhqcld`):** El entorno actual no cuenta con `.env.local` ni tiene el proyecto `gzgdilrlzqitsprhqcld` vinculado en la sesión MCP actual (solo figuran proyectos no relacionados). Se requerirá confirmación/credenciales del entorno de desarrollo/staging antes de ejecutar migraciones.
7. **Sin sistema de turnos de asignación de leads:** Debe incorporarse una extensión ligera sobre `profiles` (lista de asesores activos en rotación + puntero atómico round-robin) sin crear un segundo directorio de usuarios.

---

## 10. Propuesta de Integración de Alto Nivel

1. **Reutilización máxima sin duplicación:**
   - **Leads:** Reutilizar `public.leads` con columnas aditivas de atribución Meta protegidas por trigger `BEFORE UPDATE`, más `meta_lead_submissions` como historial inmutable de captaciones (permite múltiples formularios por un mismo contacto sin duplicar `leads` ni `clients`).
   - **Seguimiento y Asignación:** Reutilizar `public.profiles` (con configuración ligera de turno round-robin), `public.activities`, `public.tasks` y `public.notifications`.
   - **Conversión e Ingresos:** Reutilizar `demos`, `proposals`, `clients`, `projects` y `payments` para calcular métricas reales de negocio (CPL, CAC, tasa de conversión y ROAS interno).
   - **UI/UX:** Integrar la sección **RSD Advertising** en `AppShell` y `CommandMenu`, reutilizando `Card`, `Button`, `Badge`, `MetricCard`, `EmptyState` y `LeadDetailSheet`.
2. **Aislamiento estricto del dominio Meta (`lib/meta/` + `app/api/` + `supabase/migrations/`):**
   - Servicios modulares puros en servidor (`lib/meta/`): `config`, `crypto`, `graph-client`, `oauth`, `assets`, `webhooks`, `lead-sync`, `deduplication`, `assignment`, `insights`, `capi-crm`, `queue-worker`, `monitoring`.
   - Tablas nuevas con prefijo `meta_*` y credenciales cifradas (`AES-256-GCM`) en esquema/políticas de acceso exclusivo `service_role`.
   - Captura automática de cambios comerciales mediante trigger PostgreSQL sobre `public.leads` (y opcionalmente `proposals`/`payments`) alimentando una cola transaccional (`meta_conversion_events` procesada con `FOR UPDATE SKIP LOCKED`), desacoplando por completo la operación comercial de la disponibilidad de Meta.
3. **Evolución futura hacia multiempresa (sin implementar multi-tenant hoy):**
   - Incluir columna nullable `organization_id UUID DEFAULT NULL` (o `workspace_key TEXT NOT NULL DEFAULT 'rsd-default'`) en las nuevas tablas `meta_*`, con índices diseñados para particionar fácilmente por organización en el futuro sin sobrecargar la operación interna actual de RSD Solutions.

---

*Siguiente documento:* [`docs/META_CRM_ARCHITECTURE.md`](./META_CRM_ARCHITECTURE.md)
