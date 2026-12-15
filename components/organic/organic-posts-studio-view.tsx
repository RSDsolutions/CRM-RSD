'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type {
  MarketingCreativeAsset,
  OrganicChannel,
  OrganicContentPillar,
  OrganicFormat,
  OrganicMediaItem,
  OrganicPost,
  OrganicPostStatus,
  UserRole,
} from '@/types/database.types';
import {
  createOrganicMediaSignedUploadAction,
  deleteOrganicPostAction,
  publishOrganicPostNowAction,
  saveOrganicPostAction,
} from '@/app/actions/organic-social';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Plus,
  Send,
  Copy,
  Check,
  Edit3,
  Trash2,
  Video,
  Layers,
  Image as ImageIcon,
  FileText,
  Upload,
  X,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Search,
  FolderOpen,
  Sparkles,
  Loader2,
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

const FORMAT_LABELS: Record<OrganicFormat, string> = {
  reel_video: 'Reel / Video',
  carousel: 'Carrusel',
  single_image: 'Estático',
  text: 'Solo Texto (FB)',
};

const CHANNEL_LABELS: Record<OrganicChannel, string> = {
  both: 'Facebook + Instagram',
  facebook: 'Solo Facebook',
  instagram: 'Solo Instagram',
};

const STATUS_META: Record<
  OrganicPostStatus,
  { label: string; variant: 'slate' | 'indigo' | 'amber' | 'emerald' | 'rose' }
> = {
  borrador: { label: 'Borrador', variant: 'slate' },
  listo: { label: 'Listo para publicar', variant: 'indigo' },
  programado: { label: 'Programado', variant: 'amber' },
  publicado: { label: 'Publicado', variant: 'emerald' },
  parcial: { label: 'Publicado parcial', variant: 'amber' },
  error: { label: 'Error al publicar', variant: 'rose' },
  archivado: { label: 'Archivado', variant: 'slate' },
};

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1600);
        } catch {
          // ignore
        }
      }}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-fuchsia-500/20 border border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
    >
      {ok ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      {ok ? 'Copiado' : label}
    </button>
  );
}

interface EditorState {
  id?: string;
  title: string;
  pillarId: string;
  pillarCode: string;
  channel: OrganicChannel;
  format: OrganicFormat;
  status: OrganicPostStatus;
  targetVertical: string;
  weekNumber: string;
  daySlot: string;
  hook: string;
  caption: string;
  hashtags: string;
  ctaText: string;
  visualBrief: string;
  videoScript: string;
  mediaItems: OrganicMediaItem[];
  linkUrl: string;
}

const EMPTY_EDITOR: EditorState = {
  title: '',
  pillarId: '',
  pillarCode: '',
  channel: 'both',
  format: 'single_image',
  status: 'borrador',
  targetVertical: 'Todo Ecuador',
  weekNumber: '1',
  daySlot: 'Lunes',
  hook: '',
  caption: '',
  hashtags: '#RSDSolutions #SoftwareAMedida #Ecuador #NegociosEcuador #EmprendedoresEcuador',
  ctaText: 'Comenta DEMO o escríbenos por WhatsApp',
  visualBrief: '',
  videoScript: '',
  mediaItems: [],
  linkUrl: '',
};

export function OrganicPostsStudioView({
  role,
  connection,
  pillars,
  posts,
  creativeLibrary,
}: {
  role: UserRole;
  connection: OrganicConnectionSummary;
  pillars: OrganicContentPillar[];
  posts: OrganicPost[];
  creativeLibrary: MarketingCreativeAsset[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = role === 'admin';

  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState('');
  const [pillarFilter, setPillarFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState<'all' | OrganicFormat>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrganicPostStatus>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<EditorState>(EMPTY_EDITOR);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);

  const [publishConfirm, setPublishConfirm] = useState<OrganicPost | null>(null);

  const openEditorForPost = (post: OrganicPost) => {
    setForm({
      id: post.id,
      title: post.title,
      pillarId: post.pillar_id || '',
      pillarCode: post.pillar_code || '',
      channel: post.channel,
      format: post.format,
      status: post.status,
      targetVertical: post.target_vertical || '',
      weekNumber: post.week_number ? String(post.week_number) : '',
      daySlot: post.day_slot || '',
      hook: post.hook || '',
      caption: post.caption || '',
      hashtags: post.hashtags || '',
      ctaText: post.cta_text || '',
      visualBrief: post.visual_brief || '',
      videoScript: post.video_script || '',
      mediaItems: Array.isArray(post.media_items) ? post.media_items : [],
      linkUrl: post.link_url || '',
    });
    setShowLibraryPicker(false);
    setEditorOpen(true);
  };

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId) return;
    const found = posts.find((p) => p.id === editId);
    if (found) openEditorForPost(found);
  }, [searchParams, posts]);

  const pillarMap = useMemo(() => {
    const m = new Map<string, OrganicContentPillar>();
    for (let i = 0; i < pillars.length; i++) {
      m.set(pillars[i].code, pillars[i]);
    }
    return m;
  }, [pillars]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (pillarFilter !== 'all' && p.pillar_code !== pillarFilter) return false;
      if (formatFilter !== 'all' && p.format !== formatFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.post_code || ''} ${p.title} ${p.hook || ''} ${p.caption} ${p.target_vertical || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, search, pillarFilter, formatFilter, statusFilter]);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    setFeedback(null);
    const added: OrganicMediaItem[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const signed = await createOrganicMediaSignedUploadAction({
          filename: file.name,
          mimeType: file.type,
          fileSizeBytes: file.size,
        });
        if (!signed.success || !('signedUrl' in signed) || !signed.signedUrl) {
          throw new Error(('error' in signed && signed.error) || `Error preparando ${file.name}`);
        }
        const putRes = await fetch(signed.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error(`Error subiendo ${file.name} a Storage (HTTP ${putRes.status}).`);
        }
        added.push({
          url: signed.publicUrl!,
          media_type: signed.mediaType!,
          filename: file.name,
          storage_path: signed.storagePath,
        });
      }

      setForm((prev) => ({
        ...prev,
        mediaItems: [...prev.mediaItems, ...added].slice(0, 10),
      }));
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Error subiendo archivo multimedia.',
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSave = () => {
    setFeedback(null);
    startTransition(async () => {
      const selectedPillar = pillars.find((p) => p.id === form.pillarId || p.code === form.pillarCode);
      const res = await saveOrganicPostAction({
        id: form.id,
        title: form.title,
        pillarId: selectedPillar?.id || null,
        pillarCode: selectedPillar?.code || form.pillarCode || null,
        channel: form.channel,
        format: form.format,
        status: form.status,
        targetVertical: form.targetVertical || null,
        weekNumber: form.weekNumber ? Number(form.weekNumber) : null,
        daySlot: form.daySlot || null,
        hook: form.hook || null,
        caption: form.caption,
        hashtags: form.hashtags || null,
        ctaText: form.ctaText || null,
        visualBrief: form.visualBrief || null,
        videoScript: form.videoScript || null,
        mediaItems: form.mediaItems,
        linkUrl: form.linkUrl || null,
      });

      if (!res.success) {
        setFeedback({ type: 'err', msg: res.error || 'No se pudo guardar.' });
      } else {
        setEditorOpen(false);
        setFeedback({ type: 'ok', msg: 'Publicación orgánica guardada correctamente.' });
        router.refresh();
      }
    });
  };

  const handleDelete = (post: OrganicPost) => {
    if (!window.confirm(`¿Eliminar "${post.title}" del calendario orgánico?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteOrganicPostAction(post.id);
      if (!res.success) {
        setFeedback({ type: 'err', msg: res.error || 'No se pudo eliminar.' });
      } else {
        setFeedback({ type: 'ok', msg: 'Publicación eliminada.' });
        router.refresh();
      }
    });
  };

  const handleConfirmPublish = () => {
    if (!publishConfirm) return;
    const target = publishConfirm;
    setFeedback(null);
    startTransition(async () => {
      const res = await publishOrganicPostNowAction(target.id);
      setPublishConfirm(null);
      if (!res.success) {
        setFeedback({
          type: 'err',
          msg: ('error' in res && res.error) || 'No se pudo publicar en redes.',
        });
      } else {
        const warn = 'warning' in res && res.warning ? ` (${res.warning})` : '';
        setFeedback({
          type: 'ok',
          msg: `¡Publicado en redes! "${target.title}" confirmado por Meta Graph API.${warn}`,
        });
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <Badge variant="purple">Estudio Orgánico · Publicador Directo</Badge>
            <Badge variant="slate">{posts.length} publicaciones</Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Publicaciones, Copies & Publicador FB / IG
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Edita copies, sube imágenes (8 MB) o videos/Reels (50 MB), reutiliza creativos de Meta
            Ads y publica directo a Facebook e Instagram con confirmación.
          </p>
        </div>

        {isAdmin && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setForm({
                ...EMPTY_EDITOR,
                pillarId: pillars[0]?.id || '',
                pillarCode: pillars[0]?.code || '',
              });
              setShowLibraryPicker(false);
              setEditorOpen(true);
            }}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Nueva Publicación
          </Button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtros */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar título, hook o copy..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500"
            />
          </div>
          <select
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          >
            <option value="all">Todos los pilares</option>
            {pillars.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as 'all' | OrganicFormat)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          >
            <option value="all">Todos los formatos</option>
            <option value="reel_video">Reel / Video</option>
            <option value="carousel">Carrusel</option>
            <option value="single_image">Estático</option>
            <option value="text">Solo Texto (FB)</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OrganicPostStatus)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          >
            <option value="all">Todos los estados</option>
            <option value="borrador">Borrador</option>
            <option value="listo">Listo para publicar</option>
            <option value="programado">Programado</option>
            <option value="publicado">Publicado</option>
            <option value="parcial">Parcial</option>
            <option value="error">Con error</option>
          </select>
        </CardContent>
      </Card>

      {/* Lista de Publicaciones */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredPosts.map((post) => {
          const st = STATUS_META[post.status] || STATUS_META.borrador;
          const pillar = post.pillar_code ? pillarMap.get(post.pillar_code) : null;
          const media = Array.isArray(post.media_items) ? post.media_items : [];
          const fullText = [post.caption, post.hashtags].filter(Boolean).join('\n\n');

          return (
            <Card key={post.id} className="border-slate-800 flex flex-col justify-between">
              <CardHeader>
                <div className="space-y-1.5 w-full">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {post.week_number && (
                        <Badge variant="slate">
                          Sem {post.week_number}
                          {post.day_slot ? ` · ${post.day_slot}` : ''}
                        </Badge>
                      )}
                      <Badge
                        variant={
                          post.format === 'reel_video'
                            ? 'purple'
                            : post.format === 'carousel'
                              ? 'indigo'
                              : 'emerald'
                        }
                      >
                        {post.format === 'reel_video' && <Video className="w-3 h-3 mr-1 inline" />}
                        {post.format === 'carousel' && <Layers className="w-3 h-3 mr-1 inline" />}
                        {post.format === 'single_image' && (
                          <ImageIcon className="w-3 h-3 mr-1 inline" />
                        )}
                        {post.format === 'text' && <FileText className="w-3 h-3 mr-1 inline" />}
                        {FORMAT_LABELS[post.format]}
                      </Badge>
                      <Badge variant="slate">{CHANNEL_LABELS[post.channel]}</Badge>
                    </div>
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>

                  <CardTitle className="text-base">
                    {post.post_code ? `${post.post_code} · ` : ''}
                    {post.title}
                  </CardTitle>
                  {pillar && (
                    <CardDescription className="text-fuchsia-300/90">
                      Pilar: {pillar.name}
                      {post.target_vertical ? ` · Rubro: ${post.target_vertical}` : ''}
                    </CardDescription>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-3 text-xs flex-1 flex flex-col justify-between">
                <div className="space-y-3">
                  {post.hook && (
                    <div className="p-2.5 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/20 text-fuchsia-100">
                      <span className="text-[10px] font-bold uppercase text-fuchsia-300 block mb-0.5">
                        Hook (Primeros 3 segundos / Primera línea)
                      </span>
                      {post.hook}
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Copy listo para publicar
                      </span>
                      <CopyBtn text={fullText} label="Copiar copy + tags" />
                    </div>
                    <p className="text-slate-200 whitespace-pre-line leading-relaxed max-h-40 overflow-y-auto">
                      {post.caption}
                    </p>
                    {post.hashtags && (
                      <p className="text-[11px] text-indigo-300/90 break-words pt-1 border-t border-slate-800/80">
                        {post.hashtags}
                      </p>
                    )}
                  </div>

                  {post.video_script && (
                    <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/20 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase text-purple-300">
                          Guion de Video / Reel
                        </span>
                        <CopyBtn text={post.video_script} label="Copiar guion" />
                      </div>
                      <p className="text-slate-300 whitespace-pre-line leading-relaxed">
                        {post.video_script}
                      </p>
                    </div>
                  )}

                  {post.visual_brief && (
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-slate-400">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                        Brief Visual / Qué diseñar o grabar
                      </span>
                      {post.visual_brief}
                    </div>
                  )}

                  {/* Vista previa de media adjunta */}
                  {media.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {media.map((m, idx) => (
                        <div
                          key={`${m.url}-${idx}`}
                          className="rounded-lg overflow-hidden border border-slate-800 bg-slate-950 aspect-square relative"
                        >
                          {m.media_type === 'video' ? (
                            <video
                              src={m.url}
                              controls
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={m.url}
                              alt={m.filename || `Media ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl border border-dashed border-slate-800 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                      <span>Sin archivo adjunto aún (puedes subir uno o elegir de Creativos Ads).</span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditorForPost(post)}
                          className="text-fuchsia-300 hover:text-fuchsia-200 font-semibold shrink-0"
                        >
                          Adjuntar
                        </button>
                      )}
                    </div>
                  )}

                  {/* Enlaces publicados / errores */}
                  {(post.fb_permalink || post.ig_permalink) && (
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      {post.fb_permalink && (
                        <a
                          href={post.fb_permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-semibold"
                        >
                          Ver en Facebook <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {post.ig_permalink && (
                        <a
                          href={post.ig_permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/30 text-fuchsia-200 font-semibold"
                        >
                          Ver en Instagram <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {(post.fb_publish_error || post.ig_publish_error) && (
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 space-y-1">
                      {post.fb_publish_error && <p>FB: {post.fb_publish_error}</p>}
                      {post.ig_publish_error && <p>IG: {post.ig_publish_error}</p>}
                    </div>
                  )}
                </div>

                {/* Acciones */}
                {isAdmin && (
                  <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditorForPost(post)}
                        leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                      >
                        Editar / Media
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(post)}
                        leftIcon={<Trash2 className="w-3.5 h-3.5 text-rose-400" />}
                      >
                        Eliminar
                      </Button>
                    </div>

                    {post.status !== 'publicado' && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isPending || !connection.allowMetaWrites}
                        onClick={() => setPublishConfirm(post)}
                        leftIcon={<Send className="w-3.5 h-3.5" />}
                      >
                        Publicar ahora
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* ─── MODAL CREAR / EDITAR PUBLICACIÓN ─── */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-3xl rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-fuchsia-400" />
                  {form.id ? 'Editar Publicación Orgánica' : 'Nueva Publicación Orgánica'}
                </h2>
                <p className="text-xs text-slate-400">
                  Guarda en borrador/listo sin publicar. Nada sale a FB/IG hasta que pulses &ldquo;Publicar ahora&rdquo;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Título editorial *
                  </label>
                  <input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Ej. Cómo funciona nuestro Sistema de Citas en 20s"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Pilar</label>
                  <select
                    value={form.pillarCode}
                    onChange={(e) => {
                      const found = pillars.find((p) => p.code === e.target.value);
                      setForm({
                        ...form,
                        pillarCode: e.target.value,
                        pillarId: found?.id || '',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="">Sin pilar</option>
                    {pillars.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Canal</label>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm({ ...form, channel: e.target.value as OrganicChannel })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="both">Facebook + Instagram</option>
                    <option value="facebook">Solo Facebook Page</option>
                    <option value="instagram">Solo Instagram Business</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Formato</label>
                  <select
                    value={form.format}
                    onChange={(e) => setForm({ ...form, format: e.target.value as OrganicFormat })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="single_image">Imagen Estática (4:5 o 1:1)</option>
                    <option value="carousel">Carrusel (2–10 imágenes)</option>
                    <option value="reel_video">Reel / Video (MP4/MOV ≤50 MB)</option>
                    <option value="text">Solo Texto (Solo Facebook)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Estado</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as OrganicPostStatus })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="borrador">Borrador</option>
                    <option value="listo">Listo para publicar</option>
                    <option value="programado">Programado</option>
                    <option value="archivado">Archivado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Semana</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={form.weekNumber}
                    onChange={(e) => setForm({ ...form, weekNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Día</label>
                  <input
                    value={form.daySlot}
                    onChange={(e) => setForm({ ...form, daySlot: e.target.value })}
                    placeholder="Lunes / Miércoles / Viernes"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Rubro / Vertical</label>
                  <input
                    value={form.targetVertical}
                    onChange={(e) => setForm({ ...form, targetVertical: e.target.value })}
                    placeholder="Citas / CRM / Panaderías"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Hook (Gancho inicial)
                </label>
                <input
                  value={form.hook}
                  onChange={(e) => setForm({ ...form, hook: e.target.value })}
                  placeholder="Frase que detiene el scroll en 2 segundos"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Copy principal de la publicación *
                </label>
                <textarea
                  rows={5}
                  value={form.caption}
                  onChange={(e) => setForm({ ...form, caption: e.target.value })}
                  placeholder="Escribe aquí el texto que se publicará en Facebook / Instagram..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">Hashtags</label>
                <input
                  value={form.hashtags}
                  onChange={(e) => setForm({ ...form, hashtags: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Brief Visual (Qué diseñar)
                  </label>
                  <textarea
                    rows={3}
                    value={form.visualBrief}
                    onChange={(e) => setForm({ ...form, visualBrief: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Guion de Video / Reel (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={form.videoScript}
                    onChange={(e) => setForm({ ...form, videoScript: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              {/* Multimedia: Subir nuevo O reutilizar de Creativos Ads */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <span className="font-bold text-white block">
                      Archivos Multimedia ({form.mediaItems.length}/10)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Sube imágenes (≤8 MB) o videos MP4/MOV (≤50 MB), o reutiliza de tu Estudio de
                      Creativos.
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold text-xs">
                      {uploadingMedia ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {uploadingMedia ? 'Subiendo...' : 'Subir archivo(s)'}
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                        className="hidden"
                        disabled={uploadingMedia}
                        onChange={(e) => handleFileUpload(e.target.files)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowLibraryPicker((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
                      {showLibraryPicker ? 'Ocultar Biblioteca Ads' : `Elegir de Creativos (${creativeLibrary.length})`}
                    </button>
                  </div>
                </div>

                {form.mediaItems.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {form.mediaItems.map((m, idx) => (
                      <div
                        key={`${m.url}-${idx}`}
                        className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-900 aspect-square"
                      >
                        {m.media_type === 'video' ? (
                          <video src={m.url} className="w-full h-full object-cover" />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.url} alt="" className="w-full h-full object-cover" />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              mediaItems: prev.mediaItems.filter((_, i) => i !== idx),
                            }))
                          }
                          className="absolute top-1 right-1 p-1 rounded-md bg-slate-950/90 text-rose-300 hover:text-white"
                          title="Quitar"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {showLibraryPicker && (
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2 max-h-56 overflow-y-auto">
                    <p className="text-[11px] font-bold text-indigo-300">
                      Haz clic en cualquier creativo ya subido para adjuntarlo a este post orgánico:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {creativeLibrary.map((asset) => {
                        const already = form.mediaItems.some((m) => m.url === asset.public_url);
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => {
                              if (already) return;
                              setForm((prev) => ({
                                ...prev,
                                mediaItems: [
                                  ...prev.mediaItems,
                                  {
                                    url: asset.public_url,
                                    media_type: asset.media_type,
                                    filename: asset.filename,
                                    asset_id: asset.id,
                                  },
                                ].slice(0, 10),
                              }));
                            }}
                            className={`text-left p-1.5 rounded-lg border transition-colors ${
                              already
                                ? 'border-emerald-500/60 bg-emerald-500/10'
                                : 'border-slate-800 hover:border-fuchsia-500/50 bg-slate-950'
                            }`}
                          >
                            <div className="aspect-square rounded overflow-hidden bg-slate-900 mb-1">
                              {asset.media_type === 'video' ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-purple-300 text-[10px] p-1 text-center">
                                  <Video className="w-5 h-5 mb-1" />
                                  VIDEO
                                </div>
                              ) : (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={asset.public_url}
                                  alt={asset.slot_code}
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </div>
                            <p className="text-[10px] font-bold text-white truncate">
                              {asset.slot_code}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditorOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isPending || uploadingMedia}
                onClick={handleSave}
              >
                {isPending ? 'Guardando...' : 'Guardar Publicación'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL CONFIRMACIÓN EXPLÍCITA DE PUBLICACIÓN EN REDES ─── */}
      {publishConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-fuchsia-500/15 text-fuchsia-300 shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">Confirmar Publicación en Redes</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Esta acción publicará en vivo a través de Meta Graph API v26.0. No genera gasto
                  publicitario (contenido orgánico).
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
              <p>
                <span className="text-slate-400">Publicación:</span>{' '}
                <strong className="text-white">{publishConfirm.title}</strong>
              </p>
              <p>
                <span className="text-slate-400">Destino:</span>{' '}
                <strong className="text-fuchsia-300">{CHANNEL_LABELS[publishConfirm.channel]}</strong>
              </p>
              <p>
                <span className="text-slate-400">Formato:</span>{' '}
                <strong className="text-white">{FORMAT_LABELS[publishConfirm.format]}</strong> (
                {Array.isArray(publishConfirm.media_items) ? publishConfirm.media_items.length : 0}{' '}
                archivo(s))
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setPublishConfirm(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isPending}
                onClick={handleConfirmPublish}
                leftIcon={<Send className="w-3.5 h-3.5" />}
              >
                {isPending ? 'Publicando...' : 'Sí, publicar ahora'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
