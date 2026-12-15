'use client';

import { useState, useTransition } from 'react';
import {
  MetaAdAccount,
  MetaAssetPublic,
  MetaSupabaseCronStatus,
  MetaWebhookEvent,
} from '@/types/database.types';
import type { MetaIntegrationHealthSnapshot } from '@/lib/meta/monitoring';
import {
  activateSupabaseCronJobsAction,
  connectSystemUserTokenAction,
  disconnectMetaAction,
  pauseSupabaseCronJobsAction,
  refreshMetaAssetsAction,
  subscribePageWebhookAction,
  toggleAdAccountSelectionAction,
  triggerManualSyncAction,
  verifyMetaTokenHealthAction,
} from '@/app/actions/meta-advertising';
import {
  HelpGuideDialogButton,
  HelpInfoButton,
  type HelpOptionSpec,
} from '@/components/advertising/help-info-dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Plug,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
  Webhook,
  Unplug,
  KeyRound,
  AlertTriangle,
  Database,
  Clock,
  Play,
  Pause,
} from 'lucide-react';

const INTEGRATIONS_HELP: Record<string, HelpOptionSpec> = {
  verify_token: {
    id: 'verify_token',
    category: 'Conexión Meta',
    title: 'Verificar Token',
    whatIs:
      'Consulta en vivo a Meta Graph API (/debug_token) para comprobar que tu token guardado sigue vigente, sin revocación y con permisos activos.',
    howToUse:
      'Úsalo si notas que las campañas dejaron de sincronizarse o después de cambiar permisos en Meta Business Portfolio.',
    recommended: 'Ejecútalo una vez al mes o si aparece alguna alerta de sincronización.',
  },
  disconnect_meta: {
    id: 'disconnect_meta',
    category: 'Conexión Meta',
    title: 'Desconectar Meta Ads',
    whatIs:
      'Marca la integración como desconectada y elimina los tokens cifrados de la base de datos.',
    howToUse:
      'Úsalo únicamente si vas a cambiar de App de Meta, rotar el Business Portfolio o revocar el acceso del CRM.',
    caution:
      'Detiene la sincronización de campañas, los webhooks de leads y el envío de conversiones CAPI hasta volver a conectar.',
  },
  meta_connection: {
    id: 'meta_connection',
    category: 'Conexión Meta',
    title: 'Conexión con Meta (OAuth vs System User)',
    whatIs:
      'Es la llave criptográfica que autoriza al CRM a leer métricas, capturar formularios Lead Ads, crear borradores de campañas y enviar eventos CAPI.',
    howToUse:
      'Todos los tokens se cifran en backend con AES-256-GCM y jamás viajan al navegador.',
    recommended:
      'Para operación interna de RSD usa System User Token (no expira cada 60 días y ya está activo actualmente).',
  },
  oauth_connect: {
    id: 'oauth_connect',
    category: 'Conexión Meta',
    title: 'Conectar vía Meta OAuth',
    whatIs:
      'Abre el inicio de sesión oficial de Facebook en el navegador para autorizar el CRM con tu usuario personal administrador.',
    howToUse:
      'Alternativa cuando no se usa System User. Requiere que el dominio de producción (crm-rsd.vercel.app) esté en "Dominios de la app" de Meta Developers.',
    caution:
      'Los tokens OAuth de usuario vencen cada ~60 días; si ya tienes System User activo, no necesitas usar OAuth.',
  },
  refresh_assets: {
    id: 'refresh_assets',
    category: 'Conexión Meta',
    title: 'Refrescar Activos',
    whatIs:
      'Vuelve a consultar a Meta todas las Páginas de Facebook, cuentas de Instagram y Cuentas Publicitarias a las que el token tiene acceso.',
    howToUse:
      'Presiónalo cuando agregues una nueva página, conectes una cuenta de Instagram nueva o asignes otra cuenta publicitaria al System User.',
  },
  system_user_token: {
    id: 'system_user_token',
    category: 'Conexión Meta',
    title: 'System User Token (Recomendado interno)',
    whatIs:
      'Token permanente generado desde Meta Business Portfolio → Usuarios del sistema. No depende de contraseñas personales ni expira a los 60 días.',
    howToUse:
      'Al pegarlo aquí, el CRM lo valida primero contra Meta, verifica sus permisos (ads_management, leads_retrieval, pages_manage_ads) y lo guarda cifrado.',
    recommended:
      'Mantener el System User Token activo con permisos sobre la página RSD Solutions Ec y la cuenta publicitaria RSD.',
  },
  env_health: {
    id: 'env_health',
    category: 'Servidor & Seguridad',
    title: 'Salud del Entorno y Variables del Servidor',
    whatIs:
      'Muestra únicamente si cada variable secreta existe en Vercel (verde = lista, rojo = faltante), sin mostrar jamás su valor real.',
    howToUse:
      'Si alguna aparece en rojo, agrégala en Vercel → Settings → Environment Variables y redespliega.',
    recommended: 'Las 7 variables deben permanecer en verde para que webhooks, cifrado y cron jobs funcionen.',
  },
  telemetry: {
    id: 'telemetry',
    category: 'Observabilidad',
    title: 'Telemetría en Tiempo Real',
    whatIs:
      'Indica las fechas reales de la última sincronización de campañas/métricas, el último webhook leadgen recibido, el último lead capturado y el último evento CAPI enviado.',
    howToUse:
      'Nota clave para RSD: las campañas Click-to-WhatsApp NO disparan el webhook leadgen (por eso puede aparecer "Ninguno" mientras solo corras WhatsApp). Al lanzar Campaña 2 (Formulario Instantáneo), verás llegar aquí los webhooks y eventos CAPI.',
  },
  sync_campaigns: {
    id: 'sync_campaigns',
    category: 'Sincronización Manual',
    title: 'Sync Campañas',
    whatIs:
      'Descarga desde Meta la estructura actualizada de Campañas, Conjuntos de Anuncios (Ad Sets) y Anuncios de las cuentas activas.',
    howToUse:
      'Úsalo si creaste, renombraste o pausaste algo directamente en Meta Ads Manager y quieres verlo de inmediato en el CRM sin esperar 30 minutos.',
  },
  sync_insights_recent: {
    id: 'sync_insights_recent',
    category: 'Sincronización Manual',
    title: 'Sync Insights (3d)',
    whatIs:
      'Actualiza el gasto, impresiones, clics, conversaciones de WhatsApp y leads de los últimos 3 días para reflejar ajustes recientes de atribución de Meta.',
    howToUse: 'Se ejecuta automáticamente cada 30 min vía cron; úsalo manual si quieres datos al minuto.',
  },
  sync_insights_historical: {
    id: 'sync_insights_historical',
    category: 'Sincronización Manual',
    title: 'Sync Histórico (30d)',
    whatIs:
      'Re-descarga los últimos 30 días completos de métricas diarias de todas las campañas, conjuntos y anuncios.',
    howToUse:
      'Útil al conectar una cuenta nueva o si quieres asegurar que todo el mes en el dashboard coincide al centavo con Meta Ads Manager.',
  },
  lead_backfill: {
    id: 'lead_backfill',
    category: 'Sincronización Manual',
    title: 'Recuperar Leads Pendientes',
    whatIs:
      'Respaldo anti-pérdidas: consulta directamente los formularios de Meta de los últimos días e importa cualquier lead que no haya entrado por webhook (sin duplicar los existentes).',
    howToUse:
      'Corre automáticamente cada 30 minutos; úsalo manualmente si sospechas que un formulario no disparó webhook en tiempo real.',
  },
  pages_webhook: {
    id: 'pages_webhook',
    category: 'Webhooks Lead Ads',
    title: 'Páginas de Facebook (Webhooks leadgen)',
    whatIs:
      'Suscribe tu Página de Facebook al evento "leadgen" para que Meta notifique en tiempo real a /api/webhooks/meta cada vez que alguien envía un Formulario Instantáneo.',
    howToUse:
      'Al pulsar "Suscribir / Re-suscribir", el CRM también sincroniza la lista de formularios instantáneos creados en esa página.',
    recommended: 'Mantener RSD Solutions Ec en estado verde "Suscrita".',
  },
  ad_accounts: {
    id: 'ad_accounts',
    category: 'Cuentas Publicitarias',
    title: 'Cuentas Publicitarias Vinculadas',
    whatIs:
      'Selecciona qué cuenta publicitaria de Meta Ads se sincroniza periódicamente y se usa por defecto al subir imágenes o crear campañas desde el CRM.',
    howToUse:
      'Marca la casilla de la cuenta oficial de RSD (act_2477123076144953). Si desmarcas una cuenta, deja de sincronizarse.',
    recommended: 'Dejar marcada únicamente la cuenta activa de RSD (USD · America/Guayaquil).',
  },
  pg_cron: {
    id: 'pg_cron',
    category: 'Automatización',
    title: 'Tareas Programadas (Supabase pg_cron + Vault)',
    whatIs:
      'Programa 6 tareas automáticas directamente dentro de Supabase que llaman a tu CRM en Vercel cada 10–30 min, cada 6h y diario (sin depender del límite de Vercel Hobby).',
    howToUse:
      'Los 6 jobs cubren: (1) sync_campaigns cada 30m, (2) sync_insights_recent cada 30m, (3) backfill_leads cada 30m, (4) process_conversions CAPI cada 10m, (5) health_check cada 6h y (6) sync_insights_historical diario. La URL y el CRON_SECRET se cifran en Supabase Vault.',
    recommended: 'Mantener 6/6 Jobs Activos apuntando a https://crm-rsd.vercel.app.',
    caution:
      'Si cambias de dominio en Vercel o rotas CRON_SECRET, actualiza la URL aquí y pulsa "Reprogramar 6 Crons".',
  },
  sync_history: {
    id: 'sync_history',
    category: 'Auditoría',
    title: 'Historial de Sincronizaciones y Webhooks',
    whatIs:
      'Registro técnico de cada ejecución automática o manual (cuántos registros se trajeron y guardaron) y de cada notificación webhook recibida de Meta.',
    howToUse:
      'Revisa estas dos tablas si algo aparece en "failed" para ver el error exacto reportado por Meta sin ocultarlo.',
  },
};

const ENV_HELP: Record<string, HelpOptionSpec> = {
  SUPABASE_SERVICE_ROLE_KEY: {
    id: 'env_srk',
    category: 'Variable de Servidor',
    title: 'SUPABASE_SERVICE_ROLE_KEY',
    whatIs:
      'Clave administrativa de servidor de Supabase que permite al backend procesar webhooks, crons y tokens cifrados sin depender de una sesión de navegador.',
    howToUse: 'Se configura únicamente en Vercel (nunca con prefijo NEXT_PUBLIC_).',
    caution: 'Jamás debe exponerse en el navegador ni subirse a GitHub.',
  },
  META_APP_ID: {
    id: 'env_app_id',
    category: 'Variable de Servidor',
    title: 'META_APP_ID',
    whatIs: 'Identificador numérico público de tu aplicación creada en Meta for Developers.',
    howToUse: 'Lo usa el CRM para iniciar OAuth y verificar que los tokens pertenezcan a tu App.',
  },
  META_APP_SECRET: {
    id: 'env_app_secret',
    category: 'Variable de Servidor',
    title: 'META_APP_SECRET',
    whatIs: 'Clave secreta de tu App en Meta Developers.',
    howToUse:
      'Sirve para verificar la firma criptográfica X-Hub-Signature-256 de todos los webhooks entrantes e intercambiar códigos OAuth.',
    caution: 'Sin esta clave el CRM rechaza cualquier webhook para protegerte contra falsificaciones.',
  },
  META_REDIRECT_URI: {
    id: 'env_redirect',
    category: 'Variable de Servidor',
    title: 'META_REDIRECT_URI',
    whatIs: 'URL exacta de retorno tras iniciar sesión con Meta OAuth.',
    howToUse: 'Debe coincidir exactamente con la URL configurada en Meta Developers → Facebook Login.',
    recommended: 'https://crm-rsd.vercel.app/api/meta/oauth/callback',
  },
  META_WEBHOOK_VERIFY_TOKEN: {
    id: 'env_verify_token',
    category: 'Variable de Servidor',
    title: 'META_WEBHOOK_VERIFY_TOKEN',
    whatIs: 'Palabra secreta que Meta valida una vez (petición GET) cuando configuras el Webhook en Meta Developers.',
    howToUse: 'Debe ser idéntica en Vercel y en el campo "Token de verificación" de Meta Developers.',
  },
  META_TOKEN_ENCRYPTION_KEY: {
    id: 'env_enc_key',
    category: 'Variable de Servidor',
    title: 'META_TOKEN_ENCRYPTION_KEY',
    whatIs: 'Llave AES-256-GCM de 32 bytes usada para cifrar y descifrar los tokens de Meta en Supabase.',
    howToUse: 'Garantiza que ningún token se guarde en texto plano en la base de datos.',
    caution: 'Si la cambias sin usar META_TOKEN_ENCRYPTION_KEY_PREVIOUS, tendrás que volver a guardar el System User Token.',
  },
  CRON_SECRET: {
    id: 'env_cron_secret',
    category: 'Variable de Servidor',
    title: 'CRON_SECRET',
    whatIs:
      'Token secreto compartido entre Supabase Vault (pg_cron), Vercel y tu script local de sincronización del IDE (/api/marketing/sync).',
    howToUse: 'Autentica criptográficamente los 6 crons automáticos y las actualizaciones del Hub de Marketing IA.',
  },
};

export function IntegrationsPanelView({
  health,
  assets,
  adAccounts,
  recentWebhooks,
  cronStatus,
  oauthBanner,
}: {
  health: MetaIntegrationHealthSnapshot;
  assets: MetaAssetPublic[];
  adAccounts: MetaAdAccount[];
  recentWebhooks: MetaWebhookEvent[];
  cronStatus: MetaSupabaseCronStatus;
  oauthBanner?: { type: 'ok' | 'err'; text: string } | null;
}) {
  const [sysToken, setSysToken] = useState('');
  const [businessName, setBusinessName] = useState('RSDSOLUTIONS S.A.S.');
  const [cronBaseUrl, setCronBaseUrl] = useState(
    cronStatus.app_base_url || cronStatus.detected_app_base_url || ''
  );
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    oauthBanner || null
  );
  const [isPending, startTransition] = useTransition();

  const pages = assets.filter((a) => a.asset_type === 'page');

  const runAction = (
    fn: () => Promise<{ success?: boolean; error?: string; summary?: string }>,
    successDefault: string
  ) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success === false) {
          setFeedback({ type: 'err', text: res.error || 'Error ejecutando operación.' });
        } else {
          setFeedback({ type: 'ok', text: res.summary || successDefault });
        }
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Error inesperado.',
        });
      }
    });
  };

  const envItems = [
    { key: 'SUPABASE_SERVICE_ROLE_KEY', ok: health.env.hasSupabaseServiceRole },
    { key: 'META_APP_ID', ok: health.env.hasMetaAppId },
    { key: 'META_APP_SECRET', ok: health.env.hasMetaAppSecret },
    { key: 'META_REDIRECT_URI', ok: health.env.hasMetaRedirectUri },
    { key: 'META_WEBHOOK_VERIFY_TOKEN', ok: health.env.hasWebhookVerifyToken },
    { key: 'META_TOKEN_ENCRYPTION_KEY', ok: health.env.hasTokenEncryptionKey },
    { key: 'CRON_SECRET', ok: health.env.hasCronSecret },
  ];

  const guideItems: HelpOptionSpec[] = [
    INTEGRATIONS_HELP.meta_connection,
    INTEGRATIONS_HELP.system_user_token,
    INTEGRATIONS_HELP.env_health,
    INTEGRATIONS_HELP.telemetry,
    INTEGRATIONS_HELP.pages_webhook,
    INTEGRATIONS_HELP.ad_accounts,
    INTEGRATIONS_HELP.pg_cron,
    INTEGRATIONS_HELP.sync_history,
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Integraciones & Salud de Meta Ads
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Conexión OAuth / System User cifrada (AES-256-GCM), suscripción de páginas al webhook{' '}
            <code className="text-slate-300">leadgen</code> y observabilidad en tiempo real. Toca
            cualquier <strong className="text-indigo-300">(?)</strong> para ver su explicación.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <HelpGuideDialogButton
            guideTitle="Guía Completa — Integraciones & Salud de Meta Ads"
            guideSubtitle="Explicación clara de cada conexión, variable, botón de sincronización, webhook y cron automático."
            items={guideItems}
          />
          {health.connection && health.connection.status !== 'disconnected' && (
            <>
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isPending}
                  leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}
                  onClick={() =>
                    runAction(
                      () => verifyMetaTokenHealthAction(),
                      'Estado del token verificado contra Meta Graph API.'
                    )
                  }
                >
                  Verificar Token
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.verify_token} compact />
              </div>
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="destructive"
                  size="sm"
                  isLoading={isPending}
                  leftIcon={<Unplug className="w-3.5 h-3.5" />}
                  onClick={() => {
                    if (!confirm('¿Desconectar Meta Ads y revocar los tokens almacenados?')) return;
                    runAction(() => disconnectMetaAction(), 'Integración Meta desconectada limpiamente.');
                  }}
                >
                  Desconectar
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.disconnect_meta} compact />
              </div>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Estado de Conexión + Variables de Entorno */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-indigo-400" />
                <span>Conexión con Meta</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.meta_connection} />
              </CardTitle>
              <CardDescription>
                Los tokens se cifran en backend y jamás se exponen al navegador.
              </CardDescription>
            </div>
            <Badge
              variant={
                health.connection?.status === 'active'
                  ? 'emerald'
                  : health.connection?.status === 'expiring_soon'
                  ? 'amber'
                  : 'rose'
              }
              dot
            >
              {health.connection?.status || 'disconnected'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {health.connection && health.connection.status !== 'disconnected' ? (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <p className="text-white font-bold">
                  {health.connection.meta_user_name || 'Cuenta Meta'} (
                  {health.connection.connection_mode})
                </p>
                <p className="text-slate-400">
                  App ID:{' '}
                  <span className="font-mono text-slate-300">{health.connection.meta_app_id}</span>
                </p>
                <p className="text-slate-400">
                  Expira:{' '}
                  <span className="font-mono text-slate-300">
                    {health.connection.token_expires_at
                      ? new Date(health.connection.token_expires_at).toLocaleString('es-EC')
                      : 'Sin expiración fija (System User)'}
                  </span>
                </p>
                {health.connection.granted_scopes.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {health.connection.granted_scopes.map((s) => (
                      <Badge key={s} variant="slate" size="sm">
                        {s}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-400">
                Conecta tu cuenta mediante OAuth interactivo o registra un System User Token
                permanente de Meta Business Portfolio.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5">
                <a
                  href="/api/meta/oauth/start"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20"
                >
                  <Plug className="w-3.5 h-3.5" /> Conectar vía Meta OAuth
                </a>
                <HelpInfoButton spec={INTEGRATIONS_HELP.oauth_connect} compact />
              </div>
              {health.connection?.status === 'active' && (
                <div className="inline-flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    isLoading={isPending}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() =>
                      runAction(
                        async () => {
                          const r = await refreshMetaAssetsAction();
                          return 'pages' in r && r.success
                            ? {
                                success: true,
                                summary: `Activos actualizados: ${r.pages} páginas, ${r.adAccounts} cuentas.`,
                              }
                            : r;
                        },
                        'Activos actualizados.'
                      )
                    }
                  >
                    Refrescar Activos
                  </Button>
                  <HelpInfoButton spec={INTEGRATIONS_HELP.refresh_assets} compact />
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-violet-400" />
                <span>Conexión alternativa: System User Token (Recomendado interno)</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.system_user_token} compact />
              </p>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Nombre Business Portfolio"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white"
              />
              <input
                type="password"
                value={sysToken}
                onChange={(e) => setSysToken(e.target.value)}
                placeholder="Pegar System User Access Token (validado contra Meta y cifrado al guardar)"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
              />
              <Button
                variant="secondary"
                size="sm"
                isLoading={isPending}
                disabled={sysToken.trim().length < 20}
                onClick={() =>
                  runAction(async () => {
                    const res = await connectSystemUserTokenAction(sysToken, businessName);
                    if (res.success) setSysToken('');
                    return res.success
                      ? {
                          success: true,
                          summary: `System User conectado: ${res.assetsSummary?.pages ?? 0} páginas, ${res.assetsSummary?.adAccounts ?? 0} cuentas.`,
                        }
                      : res;
                  }, 'System User conectado.')
                }
              >
                Validar y Guardar System User Token
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Checklist de entorno + Salud */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <span>Salud del Entorno y Telemetría</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.env_health} />
              </CardTitle>
              <CardDescription>
                Estado real de variables del servidor y últimas ejecuciones
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {envItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-[10px] text-slate-300 truncate">{item.key}</span>
                    {ENV_HELP[item.key] && <HelpInfoButton spec={ENV_HELP[item.key]} compact />}
                  </div>
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <span>Últimas señales recibidas</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.telemetry} compact />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <p className="text-slate-500">Última sincronización</p>
                  <p className="font-mono text-white mt-0.5">
                    {health.lastSyncAt
                      ? new Date(health.lastSyncAt).toLocaleString('es-EC')
                      : 'Nunca'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <p className="text-slate-500">Último Webhook recibido</p>
                  <p className="font-mono text-white mt-0.5">
                    {health.lastWebhookAt
                      ? new Date(health.lastWebhookAt).toLocaleString('es-EC')
                      : 'Ninguno'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <p className="text-slate-500">Último Lead capturado</p>
                  <p className="font-mono text-white mt-0.5">
                    {health.lastLeadCapturedAt
                      ? new Date(health.lastLeadCapturedAt).toLocaleString('es-EC')
                      : 'Ninguno'}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <p className="text-slate-500">Último Evento CAPI enviado</p>
                  <p className="font-mono text-white mt-0.5">
                    {health.lastConversionSentAt
                      ? new Date(health.lastConversionSentAt).toLocaleString('es-EC')
                      : 'Ninguno'}
                  </p>
                </div>
              </div>
            </div>

            {/* Botones de sincronización manual */}
            <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="xs"
                  isLoading={isPending}
                  onClick={() =>
                    runAction(() => triggerManualSyncAction('campaigns'), 'Campañas sincronizadas.')
                  }
                >
                  Sync Campañas
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.sync_campaigns} compact />
              </div>
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="xs"
                  isLoading={isPending}
                  onClick={() =>
                    runAction(
                      () => triggerManualSyncAction('insights_recent'),
                      'Insights recientes (3d) sincronizados.'
                    )
                  }
                >
                  Sync Insights (3d)
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.sync_insights_recent} compact />
              </div>
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="xs"
                  isLoading={isPending}
                  onClick={() =>
                    runAction(
                      () => triggerManualSyncAction('insights_historical'),
                      'Insights históricos (30d) sincronizados.'
                    )
                  }
                >
                  Sync Histórico (30d)
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.sync_insights_historical} compact />
              </div>
              <div className="inline-flex items-center gap-1">
                <Button
                  variant="secondary"
                  size="xs"
                  isLoading={isPending}
                  onClick={() =>
                    runAction(
                      () => triggerManualSyncAction('lead_backfill'),
                      'Respaldo de leads completado.'
                    )
                  }
                >
                  Recuperar Leads Pendientes
                </Button>
                <HelpInfoButton spec={INTEGRATIONS_HELP.lead_backfill} compact />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Páginas y Cuentas Publicitarias */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Webhook className="w-4 h-4 text-emerald-400" />
                <span>Páginas de Facebook (Webhooks leadgen)</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.pages_webhook} />
              </CardTitle>
              <CardDescription>
                Suscribe las páginas oficiales de RSD para recibir leads instantáneos.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {pages.length === 0 ? (
              <p className="text-slate-500">
                Sin páginas autorizadas aún. Conecta Meta y refresca activos.
              </p>
            ) : (
              pages.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{p.name}</p>
                    <p className="text-[10px] font-mono text-slate-500">
                      Page ID: {p.meta_asset_id}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {p.webhook_subscribed ? (
                      <Badge variant="emerald" size="sm" dot>
                        Suscrita
                      </Badge>
                    ) : (
                      <Badge variant="slate" size="sm">
                        Sin suscribir
                      </Badge>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      isLoading={isPending}
                      onClick={() =>
                        runAction(async () => {
                          const r = await subscribePageWebhookAction(p.meta_asset_id);
                          return 'formsSynced' in r && r.success
                            ? {
                                success: true,
                                summary: `Página ${p.name} suscrita a leadgen (${r.formsSynced} formularios sincronizados).`,
                              }
                            : r;
                        }, 'Página suscrita.')
                      }
                    >
                      {p.webhook_subscribed ? 'Re-suscribir' : 'Suscribir Webhook'}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Database className="w-4 h-4 text-indigo-400" />
                <span>Cuentas Publicitarias Vinculadas</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.ad_accounts} />
              </CardTitle>
              <CardDescription>
                Activa las cuentas publicitarias de RSD que se sincronizan y administran desde el CRM.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {adAccounts.length === 0 ? (
              <p className="text-slate-500">Sin cuentas publicitarias descubiertas todavía.</p>
            ) : (
              adAccounts.map((acc) => (
                <label
                  key={acc.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer hover:border-slate-700"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{acc.name}</p>
                    <p className="text-[10px] font-mono text-slate-500">
                      {acc.meta_ad_account_id} · {acc.currency} · {acc.timezone_name || 'UTC-5'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={acc.is_selected}
                    disabled={isPending}
                    onChange={(e) =>
                      runAction(
                        () => toggleAdAccountSelectionAction(acc.id, e.target.checked),
                        'Selección de cuenta actualizada.'
                      )
                    }
                    className="w-4 h-4 rounded border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                </label>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Automatización de Cron Jobs vía Supabase pg_cron + Vault (Vercel Hobby compatible) */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-400" />
                <span>Tareas Programadas (Supabase pg_cron + Vault)</span>
                <HelpInfoButton spec={INTEGRATIONS_HELP.pg_cron} />
              </CardTitle>
              <CardDescription>
                Compatible con Vercel Hobby: los 6 jobs (cada 10–30 min, cada 6 h y diario) se
                ejecutan desde Supabase sin depender del límite de crons de Vercel.
              </CardDescription>
            </div>
            <Badge variant={cronStatus.configured ? 'emerald' : 'amber'} size="sm">
              {cronStatus.configured
                ? `${cronStatus.active_jobs_count}/6 Jobs Activos`
                : `${cronStatus.active_jobs_count}/6 Pendiente`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-end">
            <div className="flex-1 space-y-1">
              <label className="text-[11px] font-semibold text-slate-300 block">
                URL pública HTTPS de producción en Vercel
              </label>
              <input
                type="url"
                value={cronBaseUrl}
                onChange={(e) => setCronBaseUrl(e.target.value)}
                placeholder="https://tu-crm.vercel.app"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 font-mono text-xs"
              />
              <p className="text-[10px] text-slate-500">
                Al activar, el servidor guarda esta URL y el{' '}
                <code className="text-slate-300">CRON_SECRET</code> cifrados en Supabase Vault
                (nunca en el navegador ni en texto plano en{' '}
                <code className="text-slate-300">cron.job</code>).
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="primary"
                size="sm"
                isLoading={isPending}
                disabled={!health.env.hasCronSecret || !health.env.hasSupabaseServiceRole}
                leftIcon={<Play className="w-3.5 h-3.5" />}
                onClick={() =>
                  runAction(async () => {
                    const r = await activateSupabaseCronJobsAction(cronBaseUrl);
                    return r.success
                      ? {
                          success: true,
                          summary: `${r.jobsCount || 6} cron jobs activados en Supabase apuntando a ${r.appBaseUrl}.`,
                        }
                      : r;
                  }, 'Cron jobs activados en Supabase.')
                }
              >
                {cronStatus.configured ? 'Reprogramar 6 Crons' : 'Activar 6 Crons en 1 clic'}
              </Button>
              {cronStatus.active_jobs_count > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isPending}
                  leftIcon={<Pause className="w-3.5 h-3.5" />}
                  onClick={() =>
                    runAction(async () => {
                      const r = await pauseSupabaseCronJobsAction();
                      return r.success
                        ? {
                            success: true,
                            summary: `${r.unscheduledCount || 0} cron jobs pausados en Supabase.`,
                          }
                        : r;
                    }, 'Cron jobs pausados.')
                  }
                >
                  Pausar Crons
                </Button>
              )}
            </div>
          </div>

          {!health.env.hasCronSecret && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
              Configura la variable <code className="font-mono">CRON_SECRET</code> (mín. 16
              caracteres) en Vercel antes de activar los crons en Supabase.
            </div>
          )}

          {cronStatus.error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px]">
              {cronStatus.error}
            </div>
          )}

          {cronStatus.jobs.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="px-3 py-2 text-left">Job (pg_cron)</th>
                    <th className="px-3 py-2 text-left">Expresión</th>
                    <th className="px-3 py-2 text-left">Estado</th>
                    <th className="px-3 py-2 text-right">Última ejecución</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {cronStatus.jobs.map((job) => (
                    <tr key={job.jobname}>
                      <td className="px-3 py-2 font-mono text-slate-200">{job.jobname}</td>
                      <td className="px-3 py-2 font-mono text-indigo-300">{job.schedule}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            job.last_status === 'failed'
                              ? 'rose'
                              : job.active
                              ? 'emerald'
                              : 'amber'
                          }
                          size="sm"
                        >
                          {job.last_status || (job.active ? 'activo' : 'pausado')}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-500">
                        {job.last_run_at
                          ? new Date(job.last_run_at).toLocaleString('es-EC')
                          : 'Pendiente'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Logs recientes de sincronización y webhooks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span>Historial de Sincronizaciones</span>
              <HelpInfoButton spec={INTEGRATIONS_HELP.sync_history} />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="px-4 py-2.5 text-left">Job</th>
                    <th className="px-3 py-2.5 text-left">Estado</th>
                    <th className="px-3 py-2.5 text-right">Registros</th>
                    <th className="px-4 py-2.5 text-right">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {health.recentSyncLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-500">
                        Sin ejecuciones registradas aún.
                      </td>
                    </tr>
                  ) : (
                    health.recentSyncLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2 font-mono text-slate-200">{log.job_type}</td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              log.status === 'success'
                                ? 'emerald'
                                : log.status === 'failed'
                                ? 'rose'
                                : 'amber'
                            }
                            size="sm"
                          >
                            {log.status}
                          </Badge>
                          {log.error_message && (
                            <p
                              className="text-[10px] text-rose-400 truncate max-w-[180px] mt-0.5"
                              title={log.error_message}
                            >
                              {log.error_message}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-300">
                          {log.records_upserted}/{log.records_fetched}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-slate-500">
                          {new Date(log.started_at).toLocaleString('es-EC')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <span>Últimos Webhooks Recibidos</span>
              <HelpInfoButton spec={INTEGRATIONS_HELP.pages_webhook} />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <th className="px-4 py-2.5 text-left">Leadgen ID</th>
                    <th className="px-3 py-2.5 text-left">Estado</th>
                    <th className="px-3 py-2.5 text-right">Intentos</th>
                    <th className="px-4 py-2.5 text-right">Recibido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentWebhooks.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-500">
                        Sin notificaciones webhook recibidas todavía.
                      </td>
                    </tr>
                  ) : (
                    recentWebhooks.map((wh) => (
                      <tr key={wh.id}>
                        <td className="px-4 py-2 font-mono text-slate-200">
                          {wh.meta_leadgen_id || '—'}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              wh.status === 'processed' || wh.status === 'duplicate'
                                ? 'emerald'
                                : wh.status === 'failed'
                                ? 'rose'
                                : 'amber'
                            }
                            size="sm"
                          >
                            {wh.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-400">
                          {wh.attempts}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-slate-500">
                          {new Date(wh.received_at).toLocaleString('es-EC')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Aviso de seguridad */}
      <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex items-start gap-3 text-xs text-slate-400">
        <AlertTriangle className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
        <p>
          Endpoint público de Webhook para configurar en Meta Developers:{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-950 text-indigo-300 border border-slate-800">
            /api/webhooks/meta
          </code>{' '}
          (objeto <strong className="text-white">Page</strong>, campo{' '}
          <strong className="text-white">leadgen</strong>). Toda petición POST exige firma válida{' '}
          <code className="text-slate-200">X-Hub-Signature-256</code>.
        </p>
      </div>
    </div>
  );
}
