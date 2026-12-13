# CRM RSD Solutions + RSD Advertising (Meta Ads & CAPI CRM)

Plataforma interna de gestión comercial, producción de software y control publicitario bidireccional con Meta Ads para **RSDSOLUTIONS S.A.S.**

## Stack Tecnológico
- **Framework:** Next.js 14.2.35 (App Router, React 18, TypeScript estricto)
- **Estilos & Visualización:** Tailwind CSS (Dark Slate), Lucide Icons, Recharts
- **Base de Datos & Auth:** Supabase (PostgreSQL 17, Row Level Security, RBAC verificado, `pg_cron`, `pg_net`, Supabase Vault)
- **Formularios & Drag & Drop:** React Hook Form + Zod, `@dnd-kit/core`
- **Pruebas:** Vitest (`npm test`)

---

## Módulos Principales

- **Comercial:** Pipeline Kanban (`/`), Directorio de Leads (`/leads`), Registro Enriquecido (`/nuevo-lead`), Agenda Atómica (`/agenda`), Demos (`/comercial/demos`) y Propuestas (`/comercial/propuestas`).
- **RSD Advertising (`/advertising`):** Integración bidireccional con Meta Graph/Marketing API `v26.0`:
  - OAuth / System User Token cifrado con `AES-256-GCM` y rotación de claves.
  - Webhooks de Meta Lead Ads (`/api/webhooks/meta`) con firma `X-Hub-Signature-256`, deduplicación de 4 niveles y asignación automática round-robin.
  - Sincronización solo lectura de Campañas, Conjuntos, Anuncios e Insights diarios.
  - **Meta Conversions API para CRM** con cola transaccional idempotente (`FOR UPDATE SKIP LOCKED`), reintentos y cumplimiento LOPDP Ecuador.
- **Clientes & Producción:** Cartera 360° (`/clientes`), Proyectos de Software (`/proyectos`), Tareas (`/tareas`), Recursos (`/recursos`) y Dashboard Ejecutivo (`/dashboard`).

---

## 1. Configuración Local

```bash
npm ci
cp .env.example .env.local
```

Completa las variables definidas en [`.env.example`](./.env.example). Todas las migraciones SQL versionadas residen en [`supabase/migrations/`](./supabase/migrations/) (en orden cronológico desde `20260920000000_base_leads_schema.sql`).

```bash
npm test
npm run dev
```

---

## 2. Despliegue en Vercel (Hobby o Pro) + Supabase Cron

1. Importa el repositorio `RSDsolutions/CRM-RSD` en [Vercel](https://vercel.com).
2. Configura las variables de entorno descritas en [`docs/DEPLOYMENT_GUIDE.md`](./docs/DEPLOYMENT_GUIDE.md).
3. El archivo [`vercel.json`](./vercel.json) es 100% compatible con **Vercel Hobby** (sin crons sub-diarios que bloqueen el despliegue). Los 6 jobs programados se ejecutan desde **Supabase (`pg_cron` + `pg_net` + Vault)** y se activan en 1 clic desde `/advertising/integraciones`.
4. Sigue [`docs/META_SETUP_GUIDE.md`](./docs/META_SETUP_GUIDE.md) para registrar el webhook y conectar tus activos en Meta Developers.
