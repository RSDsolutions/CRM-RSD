'use client';

import Link from 'next/link';
import type {
  OrganicContentPillar,
  OrganicPost,
  OrganicSocialSnapshot,
  UserRole,
} from '@/types/database.types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CalendarDays,
  CheckCircle2,
  FilePenLine,
  Sparkles,
  TrendingUp,
  Video,
  Layers,
  Image as ImageIcon,
  FileText,
  ArrowRight,
  ExternalLink,
  AlertCircle,
  Heart,
  MessageCircle,
  Share2,
} from 'lucide-react';

interface OrganicConnectionSummary {
  connected: boolean;
  allowMetaWrites: boolean;
  pageId: string | null;
  pageName: string | null;
  canPublishFacebook: boolean;
  igUserId: string | null;
  igUsername: string | null;
  canPublishInstagram: boolean;
}

const FORMAT_META = {
  reel_video: { label: 'Reel / Video', icon: Video, badge: 'purple' as const },
  carousel: { label: 'Carrusel', icon: Layers, badge: 'indigo' as const },
  single_image: { label: 'Estático', icon: ImageIcon, badge: 'emerald' as const },
  text: { label: 'Texto FB', icon: FileText, badge: 'slate' as const },
};

const STATUS_BADGE: Record<
  OrganicPost['status'],
  { label: string; variant: 'slate' | 'amber' | 'indigo' | 'emerald' | 'rose' }
> = {
  borrador: { label: 'Borrador', variant: 'slate' },
  listo: { label: 'Listo', variant: 'indigo' },
  programado: { label: 'Programado', variant: 'amber' },
  publicado: { label: 'Publicado', variant: 'emerald' },
  parcial: { label: 'Parcial', variant: 'amber' },
  error: { label: 'Con error', variant: 'rose' },
  archivado: { label: 'Archivado', variant: 'slate' },
};

export function OrganicOverviewView({
  role,
  connection,
  pillars,
  posts,
  snapshots,
}: {
  role: UserRole;
  connection: OrganicConnectionSummary;
  pillars: OrganicContentPillar[];
  posts: OrganicPost[];
  snapshots: OrganicSocialSnapshot[];
}) {
  const publishedCount = posts.filter((p) => p.status === 'publicado' || p.status === 'parcial').length;
  const readyCount = posts.filter((p) => p.status === 'listo' || p.status === 'programado').length;
  const draftCount = posts.filter((p) => p.status === 'borrador').length;

  const totalInteractions = snapshots.reduce(
    (sum, s) => sum + (s.likes_count || 0) + (s.comments_count || 0) + (s.shares_count || 0),
    0
  );

  // Agrupar calendario por semana (1..4 + Sin semana)
  const weeksMap = new Map<number, OrganicPost[]>();
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const w = p.week_number || 0;
    const arr = weeksMap.get(w) || [];
    arr.push(p);
    weeksMap.set(w, arr);
  }
  const weekKeys = Array.from(weeksMap.keys()).sort((a, b) => {
    if (a === 0) return 1;
    if (b === 0) return -1;
    return a - b;
  });

  const pillarByCode = new Map<string, OrganicContentPillar>();
  for (let i = 0; i < pillars.length; i++) {
    pillarByCode.set(pillars[i].code, pillars[i]);
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <Badge variant="purple">Contenido Orgánico · FB + IG</Badge>
            <Badge variant={connection.canPublishFacebook ? 'emerald' : 'rose'}>
              {connection.canPublishFacebook
                ? `FB: ${connection.pageName || 'Conectado'}`
                : 'FB sin permiso'}
            </Badge>
            <Badge variant={connection.canPublishInstagram ? 'emerald' : 'amber'}>
              {connection.canPublishInstagram
                ? `IG: @${(connection.igUsername || 'rsdsolutions.ec').replace(/^@/, '')}`
                : 'IG sin permiso'}
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Calendario Editorial & Publicación Orgánica
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            Espacio independiente de Meta Ads para planificar pilares, gestionar copies/guiones y
            publicar directamente en tu Página de Facebook e Instagram Business.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/organic/estrategia">
            <Button variant="outline" size="sm" leftIcon={<Sparkles className="w-4 h-4" />}>
              Ver Estrategia
            </Button>
          </Link>
          <Link href="/organic/publicaciones">
            <Button variant="primary" size="sm" leftIcon={<FilePenLine className="w-4 h-4" />}>
              {role === 'admin' ? 'Estudio & Publicar' : 'Ver Publicaciones'}
            </Button>
          </Link>
        </div>
      </div>

      {!connection.allowMetaWrites && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            Las escrituras en Meta están desactivadas en{' '}
            <Link href="/advertising/configuracion" className="underline font-bold">
              Sistema Meta → Configuración
            </Link>
            . Actívalas cuando quieras publicar directo a Facebook o Instagram.
          </div>
        </div>
      )}

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Piezas en Calendario</p>
            <p className="text-2xl font-black text-white mt-1">{posts.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {draftCount} borrador · {readyCount} listas
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Publicadas desde CRM</p>
            <p className="text-2xl font-black text-emerald-400 mt-1">{publishedCount}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Confirmadas por Meta API</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Pilares Activos</p>
            <p className="text-2xl font-black text-fuchsia-300 mt-1">{pillars.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Meta: 4 posts/semana</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-slate-400">Interacciones Sincronizadas</p>
            <p className="text-2xl font-black text-indigo-300 mt-1">{totalInteractions}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {snapshots.length} posts medidos FB/IG
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Calendario Editorial por Semanas */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-fuchsia-400" />
              Plan Editorial Mensual (4 Semanas · 3–4 Publicaciones/Semana)
            </CardTitle>
            <CardDescription>
              Cada tarjeta ya trae hook, copy, hashtags y brief visual. Entra al Estudio para adjuntar
              tu archivo (o reutilizar un creativo de Ads) y publicar en 1 clic.
            </CardDescription>
          </div>
          <Link href="/organic/publicaciones">
            <Button variant="ghost" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
              Abrir todas
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="space-y-6">
          {weekKeys.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Aún no hay publicaciones cargadas en el calendario. Crea la primera en{' '}
              <Link href="/organic/publicaciones" className="text-fuchsia-300 underline font-semibold">
                Publicaciones & Copies
              </Link>
              .
            </div>
          ) : (
            weekKeys.map((weekNum) => {
              const items = weeksMap.get(weekNum) || [];
              return (
                <div key={weekNum} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">
                      {weekNum > 0 ? `Semana ${weekNum}` : 'Publicaciones Ad-hoc / Libres'}
                    </h3>
                    <span className="text-[11px] text-slate-400">{items.length} publicaciones</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {items.map((post) => {
                      const fmt = FORMAT_META[post.format] || FORMAT_META.single_image;
                      const FmtIcon = fmt.icon;
                      const st = STATUS_BADGE[post.status] || STATUS_BADGE.borrador;
                      const pillar = post.pillar_code ? pillarByCode.get(post.pillar_code) : null;
                      const mediaCount = Array.isArray(post.media_items) ? post.media_items.length : 0;

                      return (
                        <div
                          key={post.id}
                          className="rounded-xl bg-slate-950 border border-slate-800 hover:border-fuchsia-500/40 transition-colors p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {post.day_slot && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                                    {post.day_slot}
                                  </span>
                                )}
                                <Badge variant={fmt.badge}>
                                  <FmtIcon className="w-3 h-3 mr-1 inline" />
                                  {fmt.label}
                                </Badge>
                              </div>
                              <Badge variant={st.variant}>{st.label}</Badge>
                            </div>

                            <div>
                              <h4 className="text-sm font-bold text-white leading-snug">
                                {post.post_code ? `${post.post_code} · ` : ''}
                                {post.title}
                              </h4>
                              {pillar && (
                                <p className="text-[11px] text-fuchsia-300/90 font-medium mt-0.5">
                                  Pilar: {pillar.name}
                                </p>
                              )}
                            </div>

                            {post.hook && (
                              <p className="text-xs text-slate-300 italic line-clamp-2">
                                &ldquo;{post.hook}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-400">
                              {post.channel === 'both'
                                ? 'FB + IG'
                                : post.channel === 'facebook'
                                  ? 'Facebook'
                                  : 'Instagram'}{' '}
                              · {mediaCount > 0 ? `${mediaCount} archivo(s)` : 'Sin media aún'}
                            </span>
                            <Link
                              href={`/organic/publicaciones?edit=${post.id}`}
                              className="inline-flex items-center gap-1 text-fuchsia-300 hover:text-fuchsia-200 font-semibold"
                            >
                              Abrir
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Últimas publicaciones sincronizadas desde redes */}
      {snapshots.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Últimas Publicaciones en Vivo (Facebook e Instagram)
              </CardTitle>
              <CardDescription>
                Datos reales sincronizados desde Meta Graph API
              </CardDescription>
            </div>
            <Link href="/organic/metricas">
              <Button variant="ghost" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                Ver Métricas
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {snapshots.slice(0, 6).map((snap) => (
              <div
                key={snap.id}
                className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={snap.platform === 'instagram' ? 'purple' : 'indigo'}>
                    {snap.platform === 'instagram' ? 'Instagram' : 'Facebook'}
                  </Badge>
                  {snap.permalink && (
                    <a
                      href={snap.permalink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
                    >
                      Ver post
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <p className="text-xs text-slate-300 line-clamp-2">
                  {snap.caption_preview || '(Sin texto)'}
                </p>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Heart className="w-3 h-3 text-rose-400" /> {snap.likes_count}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MessageCircle className="w-3 h-3 text-indigo-400" /> {snap.comments_count}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Share2 className="w-3 h-3 text-emerald-400" /> {snap.shares_count}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
