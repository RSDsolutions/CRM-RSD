-- =============================================================
-- MIGRACIÓN META 05: POLÍTICAS RLS GRANULARES Y VISTAS ANALÍTICAS SEGURAS
-- RSD Solutions CRM — Módulo RSD Advertising
-- Todas las políticas usan (select private.get_verified_user_role()) cacheado
-- y las vistas utilizan security_invoker = true (PostgreSQL 17).
-- =============================================================

-- 1. Políticas RLS para tablas de solo lectura (admin completo; comercial lectura limitada de contexto)
DROP POLICY IF EXISTS "meta_ad_accounts_select_admin" ON public.meta_ad_accounts;
CREATE POLICY "meta_ad_accounts_select_admin"
  ON public.meta_ad_accounts FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_campaigns_select_admin_or_comercial" ON public.meta_campaigns;
CREATE POLICY "meta_campaigns_select_admin_or_comercial"
  ON public.meta_campaigns FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

DROP POLICY IF EXISTS "meta_ad_sets_select_admin_or_comercial" ON public.meta_ad_sets;
CREATE POLICY "meta_ad_sets_select_admin_or_comercial"
  ON public.meta_ad_sets FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

DROP POLICY IF EXISTS "meta_ads_select_admin_or_comercial" ON public.meta_ads;
CREATE POLICY "meta_ads_select_admin_or_comercial"
  ON public.meta_ads FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

DROP POLICY IF EXISTS "meta_forms_select_admin_or_comercial" ON public.meta_forms;
CREATE POLICY "meta_forms_select_admin_or_comercial"
  ON public.meta_forms FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) IN ('admin', 'comercial'));

DROP POLICY IF EXISTS "meta_insights_daily_select_admin" ON public.meta_insights_daily;
CREATE POLICY "meta_insights_daily_select_admin"
  ON public.meta_insights_daily FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_webhook_events_select_admin" ON public.meta_webhook_events;
CREATE POLICY "meta_webhook_events_select_admin"
  ON public.meta_webhook_events FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_lead_submissions_select_role_scoped" ON public.meta_lead_submissions;
CREATE POLICY "meta_lead_submissions_select_role_scoped"
  ON public.meta_lead_submissions FOR SELECT TO authenticated
  USING (
    (SELECT private.get_verified_user_role()) = 'admin'
    OR (
      (SELECT private.get_verified_user_role()) = 'comercial'
      AND EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = meta_lead_submissions.lead_id
          AND (l.assigned_to_user_id = (SELECT auth.uid()) OR l.assigned_to_user_id IS NULL)
      )
    )
  );

DROP POLICY IF EXISTS "meta_sync_logs_select_admin" ON public.meta_sync_logs;
CREATE POLICY "meta_sync_logs_select_admin"
  ON public.meta_sync_logs FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_conversion_events_select_admin" ON public.meta_conversion_events;
CREATE POLICY "meta_conversion_events_select_admin"
  ON public.meta_conversion_events FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_event_logs_select_admin" ON public.meta_event_logs;
CREATE POLICY "meta_event_logs_select_admin"
  ON public.meta_event_logs FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

-- 2. Políticas RLS para tablas administrables por admin (una sola política FOR ALL para evitar multiple_permissive_policies)
DROP POLICY IF EXISTS "meta_funnel_stages_select_admin" ON public.meta_funnel_stages;
DROP POLICY IF EXISTS "meta_funnel_stages_write_admin" ON public.meta_funnel_stages;
CREATE POLICY "meta_funnel_stages_admin_all"
  ON public.meta_funnel_stages FOR ALL TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_capi_settings_select_admin" ON public.meta_capi_settings;
CREATE POLICY "meta_capi_settings_select_admin"
  ON public.meta_capi_settings FOR SELECT TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_capi_settings_update_admin" ON public.meta_capi_settings;
CREATE POLICY "meta_capi_settings_update_admin"
  ON public.meta_capi_settings FOR UPDATE TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

DROP POLICY IF EXISTS "meta_advisor_rotation_select_admin" ON public.meta_advisor_rotation;
DROP POLICY IF EXISTS "meta_advisor_rotation_write_admin" ON public.meta_advisor_rotation;
CREATE POLICY "meta_advisor_rotation_admin_all"
  ON public.meta_advisor_rotation FOR ALL TO authenticated
  USING ((SELECT private.get_verified_user_role()) = 'admin')
  WITH CHECK ((SELECT private.get_verified_user_role()) = 'admin');

-- 3. Vistas analíticas seguras con security_invoker = true (respetan RLS)
CREATE OR REPLACE VIEW public.v_meta_campaign_attribution
WITH (security_invoker = true)
AS
WITH insight_agg AS (
  SELECT
    i.meta_campaign_id,
    SUM(i.spend) AS total_spend,
    SUM(i.impressions) AS total_impressions,
    SUM(i.reach) AS total_reach,
    SUM(i.clicks) AS total_clicks,
    SUM(i.meta_leads_count) AS total_meta_leads
  FROM public.meta_insights_daily i
  WHERE i.entity_level = 'campaign'
    AND i.meta_campaign_id IS NOT NULL
  GROUP BY i.meta_campaign_id
),
demos_by_lead AS (
  SELECT lead_id, COUNT(DISTINCT id) AS demos_count
  FROM public.demos
  WHERE lead_id IS NOT NULL
  GROUP BY lead_id
),
proposals_by_lead AS (
  SELECT
    lead_id,
    COUNT(DISTINCT id) AS proposals_count,
    COALESCE(SUM(total) FILTER (WHERE status = 'Aceptada'), 0) AS contracted_revenue
  FROM public.proposals
  WHERE lead_id IS NOT NULL
  GROUP BY lead_id
),
payments_by_lead AS (
  SELECT
    COALESCE(c.lead_id, l.id) AS lead_id,
    COALESCE(SUM(pay.amount) FILTER (WHERE pay.status = 'Confirmado'), 0) AS collected_revenue
  FROM public.payments pay
  INNER JOIN public.clients c ON c.id = pay.client_id
  LEFT JOIN public.leads l ON l.client_id = c.id AND c.lead_id IS NULL
  WHERE COALESCE(c.lead_id, l.id) IS NOT NULL
  GROUP BY COALESCE(c.lead_id, l.id)
),
lead_agg AS (
  SELECT
    l.source_campaign_id AS meta_campaign_id,
    COUNT(DISTINCT l.id) AS crm_leads_count,
    COUNT(DISTINCT l.id) FILTER (WHERE l.status::TEXT <> 'Nuevo') AS contacted_count,
    COUNT(DISTINCT l.id) FILTER (WHERE l.status::TEXT IN ('Diagnóstico', 'Demo', 'Feedback Demo', 'Propuesta', 'Negociación', 'Aprobado', 'Convertido', 'Cerrado-Ganado')) AS qualified_count,
    COALESCE(SUM(COALESCE(dl.demos_count, 0)), 0) AS demos_count,
    COALESCE(SUM(COALESCE(pl.proposals_count, 0)), 0) AS proposals_count,
    COUNT(DISTINCT COALESCE(l.client_id, c.id)) FILTER (WHERE COALESCE(l.client_id, c.id) IS NOT NULL) AS clients_count,
    COALESCE(SUM(COALESCE(pl.contracted_revenue, 0)), 0) AS contracted_revenue,
    COALESCE(SUM(COALESCE(payl.collected_revenue, 0)), 0) AS collected_revenue
  FROM public.leads l
  LEFT JOIN public.clients c ON c.lead_id = l.id
  LEFT JOIN demos_by_lead dl ON dl.lead_id = l.id
  LEFT JOIN proposals_by_lead pl ON pl.lead_id = l.id
  LEFT JOIN payments_by_lead payl ON payl.lead_id = l.id
  WHERE l.source_campaign_id IS NOT NULL
  GROUP BY l.source_campaign_id
)
SELECT
  mc.id,
  mc.ad_account_id,
  mc.meta_campaign_id,
  mc.name,
  mc.objective,
  mc.status,
  mc.effective_status,
  mc.daily_budget,
  mc.lifetime_budget,
  mc.last_synced_at,
  COALESCE(ia.total_spend, 0)::NUMERIC(14,4) AS meta_spend,
  COALESCE(ia.total_impressions, 0)::BIGINT AS meta_impressions,
  COALESCE(ia.total_reach, 0)::BIGINT AS meta_reach,
  COALESCE(ia.total_clicks, 0)::BIGINT AS meta_clicks,
  COALESCE(ia.total_meta_leads, 0)::BIGINT AS meta_leads,
  COALESCE(la.crm_leads_count, 0)::BIGINT AS crm_leads,
  COALESCE(la.contacted_count, 0)::BIGINT AS crm_contacted,
  COALESCE(la.qualified_count, 0)::BIGINT AS crm_qualified,
  COALESCE(la.demos_count, 0)::BIGINT AS crm_demos,
  COALESCE(la.proposals_count, 0)::BIGINT AS crm_proposals,
  COALESCE(la.clients_count, 0)::BIGINT AS crm_clients,
  COALESCE(la.contracted_revenue, 0)::NUMERIC(14,2) AS crm_contracted_revenue,
  COALESCE(la.collected_revenue, 0)::NUMERIC(14,2) AS crm_collected_revenue
FROM public.meta_campaigns mc
LEFT JOIN insight_agg ia ON ia.meta_campaign_id = mc.meta_campaign_id
LEFT JOIN lead_agg la ON la.meta_campaign_id = mc.meta_campaign_id;

REVOKE ALL ON public.v_meta_campaign_attribution FROM PUBLIC, anon;
GRANT SELECT ON public.v_meta_campaign_attribution TO authenticated, service_role;
