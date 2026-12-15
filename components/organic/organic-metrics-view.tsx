'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { OrganicSocialSnapshot, UserRole } from '@/types/database.types';
import { syncOrganicInsightsAction } from '@/app/actions/organic-social';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  RefreshCw,
  Heart,
  MessageCircle,
  Share2,
  ExternalLink,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface OrganicConnectionSummary {
  connected: boolean;
  pageName: string | null;
  igUsername: string | null;
  canPublishFacebook: boolean;
  canPublishInstagram: boolean;
}

export function OrganicMetricsView({
  role,
  connection,
  snapshots,
}: {
  role: UserRole;
  connection: OrganicConnectionSummary;
  snapshots: OrganicSocialSnapshot[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [platformFilter, setPlatformFilter] = useState<'all' | 'facebook' | 'instagram'>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const filtered = snapshots.filter((s) =>
    platformFilter === 'all' ? true : s.platform === platformFilter
  );

  const fbPosts = snapshots.filter((s) => s.platform === 'facebook');
  const igPosts = snapshots.filter((s) => s.platform === 'instagram');
  const totalLikes = filtered.reduce((acc, s) => acc + (s.likes_count || 0), 0);
  const totalComments = filtered.reduce((acc, s) => acc + (s.comments_count || 0), 0);
  const totalShares = filtered.reduce((acc, s) => acc + (s.shares_count || 0), 0);

  const handleSync = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await syncOrganicInsightsAction();
      if (!res.success) {
        setFeedback({
          type: 'err',
          msg: ('error' in res && res.error) || ('errors' in res && res.errors?.join(' · ')) || 'No se pudo sincronizar.',
        });
      } else {
        const fbCount = 'fbCount' in res ? res.fbCount : 0;
        const igCount = 'igCount' in res ? res.igCount : 0;
        setFeedback({
          type: 'ok',
          msg: `Sincronización completada: ${fbCount} posts de Facebook y ${igCount} posts de Instagram actualizados desde Meta Graph API.`,
        });
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <Badge variant="purple">Métricas Orgánicas Reales</Badge>
            <Badge variant="indigo">FB: {fbPosts.length} posts</Badge>
            <Badge variant="emerald">IG: {igPosts.length} posts</Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Rendimiento Orgánico en Facebook e Instagram
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Lectura directa desde Meta Graph API para {connection.pageName || 'Facebook Page'} y @
            {(connection.igUsername || 'rsdsolutions.ec').replace(/^@/, '')}.
          </p>
        </div>

        {role === 'admin' && (
          <Button
            variant="primary"
            size="sm"
            onClick={handleSync}
            disabled={isPending}
            leftIcon={<RefreshCw className={`w-4 h-4 ${isPending ? 'animate-spin' : ''}`} />}
          >
            {isPending ? 'Sincronizando...' : 'Sincronizar desde Meta'}
          </Button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Posts Sincronizados</p>
            <p className="text-2xl font-black text-white mt-1">{filtered.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Me Gusta / Reacciones</p>
            <p className="text-2xl font-black text-rose-300 mt-1">{totalLikes}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Comentarios</p>
            <p className="text-2xl font-black text-indigo-300 mt-1">{totalComments}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Compartidos (FB)</p>
            <p className="text-2xl font-black text-emerald-300 mt-1">{totalShares}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros + Lista */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-fuchsia-400" />
              Historial de Publicaciones en Redes
            </CardTitle>
            <CardDescription>
              Haz clic en &ldquo;Sincronizar desde Meta&rdquo; para actualizar interacciones reales
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                ['all', 'Todos'],
                ['facebook', 'Facebook'],
                ['instagram', 'Instagram'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPlatformFilter(k)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  platformFilter === k
                    ? 'bg-fuchsia-500/20 border-fuchsia-500/40 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 space-y-2">
              <p>Aún no hay métricas orgánicas sincronizadas en esta vista.</p>
              {role === 'admin' && (
                <p className="text-slate-500">
                  Pulsa <strong>&ldquo;Sincronizar desde Meta&rdquo;</strong> para traer las
                  publicaciones existentes de tu Página de Facebook e Instagram.
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col justify-between"
                >
                  {item.thumbnail_url && (
                    <div className="aspect-video bg-slate-900 overflow-hidden border-b border-slate-800">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbnail_url}
                        alt="Miniatura publicación orgánica"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={item.platform === 'instagram' ? 'purple' : 'indigo'}>
                          {item.platform === 'instagram' ? 'Instagram' : 'Facebook'}
                        </Badge>
                        <span className="text-[10px] text-slate-500">
                          {item.published_at
                            ? new Date(item.published_at).toLocaleDateString('es-EC')
                            : 'Sin fecha'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 line-clamp-3">
                        {item.caption_preview || '(Publicación sin texto)'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3 text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5 text-rose-400" /> {item.likes_count}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageCircle className="w-3.5 h-3.5 text-indigo-400" />{' '}
                          {item.comments_count}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Share2 className="w-3.5 h-3.5 text-emerald-400" /> {item.shares_count}
                        </span>
                      </div>
                      {item.permalink && (
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-fuchsia-300 hover:text-fuchsia-200 font-semibold inline-flex items-center gap-1"
                        >
                          Abrir <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
