import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY, getMetaEnvReadiness, MetaEnvReadiness } from './config';
import { getMetaConnectionPublic, verifyActiveTokenHealth } from './tokens';
import { MetaConnectionPublic, MetaSyncLog } from '@/types/database.types';

export interface IntegrationHealthAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  actionHref: string;
}

export interface MetaIntegrationHealthSnapshot {
  env: MetaEnvReadiness;
  connection: MetaConnectionPublic | null;
  lastSyncAt: string | null;
  lastWebhookAt: string | null;
  lastLeadCapturedAt: string | null;
  lastConversionSentAt: string | null;
  counts: {
    pendingEvents: number;
    retryEvents: number;
    acceptedEvents: number;
    rejectedEvents: number;
    failedWebhooks24h: number;
    selectedPages: number;
    subscribedPages: number;
    selectedAdAccounts: number;
  };
  recentSyncLogs: MetaSyncLog[];
  alerts: IntegrationHealthAlert[];
}

/**
 * Construye el panel completo de salud y observabilidad de la integración Meta Ads & CAPI CRM.
 */
export async function getMetaIntegrationHealth(
  workspaceKey = DEFAULT_WORKSPACE_KEY
): Promise<MetaIntegrationHealthSnapshot> {
  const env = getMetaEnvReadiness();

  if (!env.hasSupabaseServiceRole) {
    return {
      env,
      connection: null,
      lastSyncAt: null,
      lastWebhookAt: null,
      lastLeadCapturedAt: null,
      lastConversionSentAt: null,
      counts: {
        pendingEvents: 0,
        retryEvents: 0,
        acceptedEvents: 0,
        rejectedEvents: 0,
        failedWebhooks24h: 0,
        selectedPages: 0,
        subscribedPages: 0,
        selectedAdAccounts: 0,
      },
      recentSyncLogs: [],
      alerts: [
        {
          id: 'missing_service_role',
          severity: 'critical',
          title: 'Falta SUPABASE_SERVICE_ROLE_KEY',
          message:
            'Configura SUPABASE_SERVICE_ROLE_KEY en variables de entorno de servidor (Vercel / .env.local) para activar Webhooks, OAuth y Cola CAPI.',
          actionHref: '/advertising/integraciones',
        },
      ],
    };
  }

  const admin = createAdminClient();
  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();

  const [
    connection,
    { data: recentSyncLogs },
    { data: lastWebhook },
    { data: lastSubmission },
    { data: lastConv },
    { data: convRows },
    { count: failedWebhooks24h },
    { data: pageAssets },
    { count: selectedAdAccounts },
  ] = await Promise.all([
    getMetaConnectionPublic(workspaceKey),
    admin
      .from('meta_sync_logs')
      .select('*')
      .eq('workspace_key', workspaceKey)
      .order('started_at', { ascending: false })
      .limit(15),
    admin
      .from('meta_webhook_events')
      .select('received_at')
      .eq('workspace_key', workspaceKey)
      .order('received_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('meta_lead_submissions')
      .select('created_at')
      .eq('workspace_key', workspaceKey)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('meta_conversion_events')
      .select('last_attempt_at')
      .eq('workspace_key', workspaceKey)
      .not('last_attempt_at', 'is', null)
      .order('last_attempt_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('meta_conversion_events')
      .select('status')
      .eq('workspace_key', workspaceKey),
    admin
      .from('meta_webhook_events')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_key', workspaceKey)
      .eq('status', 'failed')
      .gte('received_at', since24h),
    admin
      .from('meta_assets')
      .select('is_selected, webhook_subscribed')
      .eq('workspace_key', workspaceKey)
      .eq('asset_type', 'page'),
    admin
      .from('meta_ad_accounts')
      .select('*', { count: 'exact', head: true })
      .eq('workspace_key', workspaceKey)
      .eq('is_selected', true),
  ]);

  const counts = {
    pendingEvents: 0,
    retryEvents: 0,
    acceptedEvents: 0,
    rejectedEvents: 0,
    failedWebhooks24h: failedWebhooks24h || 0,
    selectedPages: (pageAssets || []).filter((p) => p.is_selected).length,
    subscribedPages: (pageAssets || []).filter((p) => p.webhook_subscribed).length,
    selectedAdAccounts: selectedAdAccounts || 0,
  };

  for (const row of convRows || []) {
    if (row.status === 'pending') counts.pendingEvents += 1;
    else if (row.status === 'retry_pending') counts.retryEvents += 1;
    else if (row.status === 'accepted' || row.status === 'sent') counts.acceptedEvents += 1;
    else if (row.status === 'rejected_permanent') counts.rejectedEvents += 1;
  }

  const syncLogs = (recentSyncLogs as MetaSyncLog[]) || [];
  const lastSuccessSync = syncLogs.find((l) => l.status === 'success' || l.status === 'partial');
  const lastSyncAt = lastSuccessSync?.finished_at || lastSuccessSync?.started_at || null;

  const alerts: IntegrationHealthAlert[] = [];

  if (!env.allCoreConfigured) {
    alerts.push({
      id: 'incomplete_env',
      severity: 'warning',
      title: 'Variables de entorno de Meta incompletas',
      message:
        'Completa META_APP_ID, META_APP_SECRET, META_REDIRECT_URI, META_WEBHOOK_VERIFY_TOKEN, META_TOKEN_ENCRYPTION_KEY y CRON_SECRET en Vercel.',
      actionHref: '/advertising/integraciones',
    });
  }

  if (!connection || connection.status === 'disconnected') {
    alerts.push({
      id: 'meta_disconnected',
      severity: 'critical',
      title: 'Meta Ads desconectado',
      message: 'Conecta la cuenta de Meta Business (OAuth o System User Token) para activar la captura de leads e Insights.',
      actionHref: '/advertising/integraciones',
    });
  } else if (connection.status === 'expired' || connection.status === 'revoked' || connection.status === 'error') {
    alerts.push({
      id: 'meta_token_invalid',
      severity: 'critical',
      title: `Token de Meta ${connection.status === 'revoked' ? 'revocado' : 'inválido/expirado'}`,
      message:
        connection.last_error_message ||
        'La credencial de Meta dejó de ser válida. Reconecta la integración inmediatamente.',
      actionHref: '/advertising/integraciones',
    });
  } else if (connection.status === 'expiring_soon') {
    alerts.push({
      id: 'meta_token_expiring',
      severity: 'warning',
      title: 'Token de Meta próximo a vencer',
      message: 'Renueva el token OAuth o migra a un System User Token para evitar interrupciones.',
      actionHref: '/advertising/integraciones',
    });
  }

  if (counts.failedWebhooks24h > 0) {
    alerts.push({
      id: 'webhooks_failing',
      severity: 'critical',
      title: `${counts.failedWebhooks24h} webhook(s) fallidos en las últimas 24 h`,
      message: 'Revisa el log de webhooks y ejecuta una sincronización de respaldo de leads.',
      actionHref: '/advertising/integraciones',
    });
  }

  if (counts.pendingEvents + counts.retryEvents >= 20) {
    alerts.push({
      id: 'capi_backlog',
      severity: 'warning',
      title: `Cola CAPI acumulada (${counts.pendingEvents + counts.retryEvents} eventos)`,
      message: 'Existen eventos comerciales pendientes o en reintento esperando entrega a Meta.',
      actionHref: '/advertising/conversiones',
    });
  }

  if (counts.rejectedEvents > 0) {
    alerts.push({
      id: 'capi_rejections',
      severity: 'warning',
      title: `${counts.rejectedEvents} evento(s) CAPI rechazados por Meta`,
      message: 'Inspecciona el código de error devuelto por Meta en el panel de Conversiones.',
      actionHref: '/advertising/conversiones',
    });
  }

  if (connection?.status === 'active' && lastSyncAt) {
    const hoursSinceSync = (Date.now() - new Date(lastSyncAt).getTime()) / 3600_000;
    if (hoursSinceSync > 6) {
      alerts.push({
        id: 'sync_stalled',
        severity: 'warning',
        title: 'Sincronización detenida hace más de 6 horas',
        message: 'Verifica la ejecución de los Cron Jobs en Vercel o lanza una sincronización manual.',
        actionHref: '/advertising/integraciones',
      });
    }
  }

  return {
    env,
    connection,
    lastSyncAt,
    lastWebhookAt: lastWebhook?.received_at || null,
    lastLeadCapturedAt: lastSubmission?.created_at || null,
    lastConversionSentAt: lastConv?.last_attempt_at || null,
    counts,
    recentSyncLogs: syncLogs,
    alerts,
  };
}

/**
 * Ejecutado por cron `/api/cron/meta/health-check`: valida token contra Meta y notifica a administradores si hay alertas críticas.
 */
export async function runMetaHealthCheckJob(workspaceKey = DEFAULT_WORKSPACE_KEY) {
  const admin = createAdminClient();
  const startedAt = Date.now();

  const tokenHealth = await verifyActiveTokenHealth(workspaceKey);
  const snapshot = await getMetaIntegrationHealth(workspaceKey);

  const criticalAlerts = snapshot.alerts.filter((a) => a.severity === 'critical');

  if (criticalAlerts.length > 0) {
    const { data: admins } = await admin
      .from('profiles')
      .select('id')
      .eq('role', 'admin');

    for (const adm of admins || []) {
      await admin.from('notifications').insert([
        {
          user_id: adm.id,
          title: `Alerta crítica RSD Advertising: ${criticalAlerts[0].title}`,
          message: criticalAlerts.map((a) => `${a.title}: ${a.message}`).join(' | ').slice(0, 500),
          type: 'meta_alert',
          link_url: '/advertising/integraciones',
        },
      ]);
    }
  }

  await admin.from('meta_sync_logs').insert([
    {
      workspace_key: workspaceKey,
      job_type: 'token_health',
      trigger_source: 'cron',
      status: tokenHealth.isValid ? 'success' : 'failed',
      error_message: tokenHealth.errorMessage || null,
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
    },
  ]);

  return {
    tokenHealth,
    criticalAlertsCount: criticalAlerts.length,
    totalAlertsCount: snapshot.alerts.length,
  };
}
