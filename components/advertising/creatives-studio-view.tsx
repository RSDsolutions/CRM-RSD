'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MarketingCreativeAsset, UserRole } from '@/types/database.types';
import {
  R3_CREATIVE_BLUEPRINTS,
  TOTAL_R3_REQUIRED_SLOTS,
  type CreativeSlotBlueprint,
} from '@/lib/marketing/creatives-catalog';
import {
  createCreativeSignedUploadAction,
  deleteCreativeAssetAction,
  finalizeCreativeAssetAction,
  syncCreativeAssetToMetaAction,
} from '@/app/actions/marketing-creatives';
import {
  HelpGuideDialogButton,
  HelpInfoButton,
  type HelpOptionSpec,
} from '@/components/advertising/help-info-dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Upload,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Sparkles,
  Layers,
  ArrowRight,
  Plus,
  X,
  AlertCircle,
  MessageSquare,
  FileSpreadsheet,
  Video,
  Image as ImageIcon,
  Film,
} from 'lucide-react';

const STUDIO_HELP: Record<string, HelpOptionSpec> = {
  how_it_works: {
    id: 'studio_how',
    category: 'Estudio Multiformato',
    title: 'Estudio de Creativos: Estáticos, Carruseles y Videos (sin límite)',
    whatIs:
      'Espacio dedicado para subir, reproducir, organizar y sincronizar imágenes (PNG/JPG/WEBP hasta 8 MB) y videos (MP4/MOV/WEBM hasta 50 MB) con Meta Ads.',
    howToUse:
      'La subida va directo a Supabase Storage (evitando límites de tamaño de servidor) y luego se sincroniza automáticamente con Meta (/adimages para imágenes y /advideos para videos).',
    recommended:
      'Catálogo completo R3 v2.2 con 8 anuncios (17 piezas): 2 Videos Reels 9:16 + 3 Carruseles de 4 láminas (Citas, CRM/Campo y Panaderías) + 3 Estáticos 4:5 (Panaderías, Citas y CRM), más carga libre ilimitada.',
  },
  auto_sync_meta: {
    id: 'studio_sync',
    category: 'Integración Meta',
    title: 'Sincronización automática a Meta (/adimages y /advideos)',
    whatIs:
      'Las imágenes generan un meta_image_hash y los videos generan un meta_video_id oficial en tu cuenta publicitaria act_2477123076144953.',
    howToUse:
      'Esto NO activa campañas ni gasta dinero. Solo deja todo precargado para armar cada anuncio en 1 clic en /advertising/anuncios.',
  },
  budget_6_rule: {
    id: 'studio_budget6',
    category: 'Estrategia $6/día + Poda',
    title: 'Cómo probar los 8 anuncios con tope $6.00/día y desactivar los que no rindan',
    whatIs:
      'Con $6.00/día ($4 WhatsApp + $2 Lead Form) y presupuesto CBO, Meta reparte el gasto entre tus Videos, Carruseles y Estáticos según interacción real.',
    howToUse:
      'A los 5–7 días revisas $/Conv WA y CPL en /advertising/anuncios y desactivas en 1 clic los anuncios sin resultados o con costo >2x, concentrando los $6/día en los ganadores.',
  },
};

function CopyChip({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          // ignore
        }
      }}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-indigo-500/20 text-slate-200 hover:text-indigo-200 border border-slate-700 hover:border-indigo-500/40 text-[11px] font-semibold transition-colors"
    >
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? 'Copiado' : label}</span>
    </button>
  );
}

function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('video/')) return resolve(null);
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? Number(video.duration.toFixed(1)) : null;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });
}

async function uploadDirectToStorageAndFinalize(params: {
  file: File;
  slotCode: string;
  adGroupCode: string;
  preferredAdFormat: 'carousel_slide' | 'single_image' | 'video' | 'custom';
  slideOrder: number;
  title: string;
  dimensionsHint?: string | null;
  notes?: string | null;
}) {
  const { file } = params;
  const signedRes = await createCreativeSignedUploadAction({
    slotCode: params.slotCode,
    mimeType: file.type,
    filename: file.name,
    fileSizeBytes: file.size,
  });

  if (!signedRes.success || !signedRes.signedUrl || !signedRes.storagePath || !signedRes.publicUrl) {
    return { success: false, error: signedRes.error || 'Error preparando subida.' };
  }

  const putRes = await fetch(signedRes.signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
      'x-upsert': 'true',
    },
    body: file,
  });

  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    return {
      success: false,
      error: `Error subiendo archivo directo a Storage (HTTP ${putRes.status}): ${errText.slice(0, 160)}`,
    };
  }

  const mediaType = signedRes.mediaType || (file.type.startsWith('video/') ? 'video' : 'image');
  const durationSeconds = mediaType === 'video' ? await readVideoDuration(file) : null;
  const resolvedFormat: 'carousel_slide' | 'single_image' | 'video' | 'custom' =
    mediaType === 'video'
      ? 'video'
      : params.preferredAdFormat === 'video'
      ? 'single_image'
      : params.preferredAdFormat;

  return finalizeCreativeAssetAction({
    slotCode: params.slotCode,
    adGroupCode: params.adGroupCode,
    adFormat: resolvedFormat,
    mediaType,
    slideOrder: params.slideOrder,
    title: params.title,
    dimensionsHint: params.dimensionsHint,
    storagePath: signedRes.storagePath,
    publicUrl: signedRes.publicUrl,
    durationSeconds,
    filename: file.name,
    mimeType: file.type,
    fileSizeBytes: file.size,
    notes: params.notes,
    syncToMeta: true,
  });
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function CreativesStudioView({
  initialAssets,
  role,
}: {
  initialAssets: MarketingCreativeAsset[];
  role: UserRole;
}) {
  const router = useRouter();
  const isAdmin = role === 'admin';
  const [assets, setAssets] = useState<MarketingCreativeAsset[]>(initialAssets);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<
    'all' | 'video' | 'carousel' | 'static' | 'pending' | 'uploaded'
  >('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  // Modal subir creativo libre (Imagen, Video o Lámina extra sin límite)
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customForm, setCustomForm] = useState({
    slotCode: '',
    title: '',
    adGroupCode: 'EXTRA_CREATIVES',
    adFormat: 'video' as 'video' | 'single_image' | 'carousel_slide' | 'custom',
    notes: '',
  });
  const [customFile, setCustomFile] = useState<File | null>(null);

  const assetBySlot = useMemo(() => {
    const map = new Map<string, MarketingCreativeAsset>();
    for (const a of assets) map.set(a.slot_code, a);
    return map;
  }, [assets]);

  const knownSlotCodes = useMemo(() => {
    const set = new Set<string>();
    for (const group of R3_CREATIVE_BLUEPRINTS) {
      for (const s of group.slots) set.add(s.slotCode);
    }
    return set;
  }, []);

  const customAssets = useMemo(
    () => assets.filter((a) => !knownSlotCodes.has(a.slot_code)),
    [assets, knownSlotCodes]
  );

  const uploadedRequiredCount = useMemo(() => {
    let count = 0;
    for (const code of Array.from(knownSlotCodes)) {
      if (assetBySlot.has(code)) count++;
    }
    return count;
  }, [assetBySlot, knownSlotCodes]);

  const syncedMetaCount = useMemo(
    () => assets.filter((a) => Boolean(a.meta_image_hash || a.meta_video_id)).length,
    [assets]
  );

  const videosCount = useMemo(() => assets.filter((a) => a.media_type === 'video').length, [assets]);

  const progressPct = Math.round((uploadedRequiredCount / TOTAL_R3_REQUIRED_SLOTS) * 100);

  const handleSlotUpload = async (slot: CreativeSlotBlueprint, file: File | undefined) => {
    if (!file || !isAdmin) return;
    setFeedback(null);
    setUploadingSlot(slot.slotCode);

    try {
      const res = await uploadDirectToStorageAndFinalize({
        file,
        slotCode: slot.slotCode,
        adGroupCode: slot.adGroupCode,
        preferredAdFormat: slot.adFormat,
        slideOrder: slot.slideOrder,
        title: `${slot.slotCode} · ${slot.label}`,
        dimensionsHint: slot.dimensions,
      });

      if (res.success && res.asset) {
        setAssets((prev) => {
          const without = prev.filter((x) => x.slot_code !== res.asset!.slot_code);
          return [...without, res.asset!];
        });
        if (res.metaSynced) {
          const metaRef = res.asset.meta_video_id
            ? `video_id: ${res.asset.meta_video_id}`
            : `hash: ${res.asset.meta_image_hash?.slice(0, 12)}…`;
          setFeedback({
            type: 'ok',
            text: `${slot.slotCode} subido al CRM y sincronizado a Meta (${metaRef}).`,
          });
        } else {
          setFeedback({
            type: 'warn',
            text: res.metaWarning || `${slot.slotCode} guardado en el CRM (pendiente sync Meta).`,
          });
        }
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || `No se pudo subir ${slot.slotCode}.` });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error subiendo archivo.',
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customFile || !isAdmin) return;
    setFeedback(null);
    const cleanCode = customForm.slotCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '-');
    if (cleanCode.length < 2) {
      setFeedback({ type: 'err', text: 'Indica un código válido (ej. VID-PAN-01 o RMK-01).' });
      return;
    }

    setUploadingSlot(cleanCode);
    try {
      const res = await uploadDirectToStorageAndFinalize({
        file: customFile,
        slotCode: cleanCode,
        adGroupCode: customForm.adGroupCode.trim() || 'EXTRA_CREATIVES',
        preferredAdFormat: customForm.adFormat,
        slideOrder: 1,
        title: customForm.title.trim() || cleanCode,
        dimensionsHint: customFile.type.startsWith('video/') ? 'Video MP4/MOV' : 'Imagen PNG/JPG',
        notes: customForm.notes,
      });

      if (res.success && res.asset) {
        setAssets((prev) => {
          const without = prev.filter((x) => x.slot_code !== res.asset!.slot_code);
          return [res.asset!, ...without];
        });
        setShowCustomModal(false);
        setCustomFile(null);
        setCustomForm({
          slotCode: '',
          title: '',
          adGroupCode: 'EXTRA_CREATIVES',
          adFormat: 'video',
          notes: '',
        });
        setFeedback({
          type: res.metaSynced ? 'ok' : 'warn',
          text: res.metaSynced
            ? `Creativo "${cleanCode}" subido al CRM y sincronizado a Meta.`
            : res.metaWarning || `Creativo "${cleanCode}" guardado en el CRM.`,
        });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo subir el creativo.' });
      }
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRetryMetaSync = (asset: MarketingCreativeAsset) => {
    setFeedback(null);
    setSyncingId(asset.id);
    startTransition(async () => {
      try {
        const res = await syncCreativeAssetToMetaAction(asset.id);
        if (res.success && (res.imageHash || res.videoId)) {
          setAssets((prev) =>
            prev.map((a) =>
              a.id === asset.id
                ? {
                    ...a,
                    meta_image_hash: res.imageHash ?? a.meta_image_hash,
                    meta_video_id: res.videoId ?? a.meta_video_id,
                    thumbnail_url: res.thumbnailUrl ?? a.thumbnail_url,
                    meta_synced_at: new Date().toISOString(),
                  }
                : a
            )
          );
          setFeedback({
            type: 'ok',
            text: `${asset.slot_code} sincronizado a Meta (${res.videoId ? `video_id: ${res.videoId}` : `hash: ${res.imageHash?.slice(0, 12)}…`}).`,
          });
          router.refresh();
        } else {
          setFeedback({ type: 'err', text: res.error || 'Error sincronizando a Meta.' });
        }
      } finally {
        setSyncingId(null);
      }
    });
  };

  const handleDeleteAsset = (asset: MarketingCreativeAsset) => {
    if (
      !confirm(
        `¿Eliminar el archivo de ${asset.slot_code}? Podrás volver a subir imagen o video cuando quieras.`
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteCreativeAssetAction(asset.id);
      if (res.success) {
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
        setFeedback({ type: 'ok', text: `Archivo de ${asset.slot_code} eliminado.` });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo eliminar el creativo.' });
      }
    });
  };

  const filteredGroups = useMemo(() => {
    return R3_CREATIVE_BLUEPRINTS.filter((g) => {
      if (filter === 'video' && g.recommendedFormat !== 'video') return false;
      if (filter === 'carousel' && g.recommendedFormat !== 'carousel') return false;
      if (filter === 'static' && g.recommendedFormat !== 'static') return false;
      if (filter === 'pending') return g.slots.some((s) => !assetBySlot.has(s.slotCode));
      if (filter === 'uploaded') return g.slots.some((s) => assetBySlot.has(s.slotCode));
      return true;
    });
  }, [assetBySlot, filter]);

  return (
    <div className="space-y-6 pb-12">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="indigo">Estudio Multiformato R3 v2.1 · Tope $6/día</Badge>
            <Badge variant={uploadedRequiredCount === TOTAL_R3_REQUIRED_SLOTS ? 'emerald' : 'amber'}>
              {uploadedRequiredCount} / {TOTAL_R3_REQUIRED_SLOTS} piezas base subidas
            </Badge>
            <Badge variant="purple">
              {videosCount} videos · {syncedMetaCount} listos en Meta
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-2">
            <span>Subir Creativos: Videos, Carruseles y Estáticos</span>
            <HelpInfoButton spec={STUDIO_HELP.how_it_works} />
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-3xl">
            Sube <strong>Videos (MP4 / MOV / WEBM hasta 50 MB)</strong>,{' '}
            <strong>Carruseles</strong> o <strong>Estáticos (PNG / JPG / WEBP hasta 8 MB)</strong>{' '}
            sin restricción de formato. Todo se guarda en el CRM y se sincroniza con Meta (
            <code className="text-indigo-300">/advideos</code> y{' '}
            <code className="text-indigo-300">/adimages</code>) sin activar campañas ni gastar dinero.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <HelpGuideDialogButton
            guideTitle="Guía — Estudio Multiformato (Video, Carrusel, Estático)"
            guideSubtitle="Cómo aprovechar al máximo tu presupuesto de $6/día probando los 3 formatos sin fragmentar."
            items={[STUDIO_HELP.how_it_works, STUDIO_HELP.budget_6_rule, STUDIO_HELP.auto_sync_meta]}
          />
          {isAdmin && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setShowCustomModal(true)}
            >
              Subir Video / Imagen Extra
            </Button>
          )}
          {isAdmin && (
            <Link href="/advertising/anuncios">
              <Button variant="primary" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                Ir a Crear Anuncios
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Progreso + Disciplina $6/día + Filtros */}
      <Card className="border-slate-800 bg-slate-900/60">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-white">Catálogo Completo R3 v2.2 ($6.00/día):</span>
              <span className="text-indigo-300 font-semibold">
                {uploadedRequiredCount} de {TOTAL_R3_REQUIRED_SLOTS} piezas ({progressPct}%)
              </span>
              <span className="text-slate-400">
                ({R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'video').length} Videos Reels +{' '}
                {R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'carousel').length} Carruseles 4L +{' '}
                {R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'static').length} Estáticos 4:5)
              </span>
              <HelpInfoButton spec={STUDIO_HELP.budget_6_rule} compact />
            </div>
            <span className="text-[11px] text-emerald-300 font-medium">
              Acepta Video (50 MB) o Imagen (8 MB) · Desactiva los que no rindan en 5–7 días
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {(
              [
                ['all', `Todos (${R3_CREATIVE_BLUEPRINTS.length} anuncios)`],
                [
                  'video',
                  `Videos Reels 9:16 (${R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'video').length})`,
                ],
                [
                  'carousel',
                  `Carruseles 1:1 (${R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'carousel').length})`,
                ],
                [
                  'static',
                  `Estáticos 4:5 (${R3_CREATIVE_BLUEPRINTS.filter((g) => g.recommendedFormat === 'static').length})`,
                ],
                ['pending', 'Con pendientes'],
                ['uploaded', 'Con subidos'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                  filter === key
                    ? 'bg-indigo-500/20 border-indigo-500/50 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : feedback.type === 'warn'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Grupos de los 5 Anuncios R3 Multiformato */}
      <div className="space-y-6">
        {filteredGroups.map((group) => {
          const uploadedInGroup = group.slots.filter((s) => assetBySlot.has(s.slotCode)).length;
          const isGroupComplete = uploadedInGroup === group.slots.length;

          return (
            <Card key={group.adGroupCode} className="border-slate-800 bg-slate-900/60 overflow-hidden">
              <CardHeader className="border-b border-slate-800/80 bg-slate-950/50">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 w-full">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={group.campaignChannel === 'whatsapp' ? 'emerald' : 'indigo'}>
                        {group.campaignChannel === 'whatsapp' ? (
                          <MessageSquare className="w-3 h-3 mr-1" />
                        ) : (
                          <FileSpreadsheet className="w-3 h-3 mr-1" />
                        )}
                        {group.budgetLabel}
                      </Badge>
                      <Badge
                        variant={
                          group.recommendedFormat === 'video'
                            ? 'purple'
                            : group.recommendedFormat === 'carousel'
                            ? 'indigo'
                            : 'slate'
                        }
                      >
                        {group.recommendedFormat === 'video' ? (
                          <Film className="w-3 h-3 mr-1" />
                        ) : group.recommendedFormat === 'carousel' ? (
                          <Layers className="w-3 h-3 mr-1" />
                        ) : (
                          <ImageIcon className="w-3 h-3 mr-1" />
                        )}
                        {group.formatLabel}
                      </Badge>
                      <Badge variant={isGroupComplete ? 'emerald' : 'amber'}>
                        {uploadedInGroup}/{group.slots.length}{' '}
                        {isGroupComplete ? 'Listo' : 'Pendiente'}
                      </Badge>
                    </div>
                    <CardTitle className="text-base sm:text-lg text-white">{group.title}</CardTitle>
                    <CardDescription className="text-xs text-slate-400">
                      <strong className="text-slate-300">Público:</strong> {group.segment} ·{' '}
                      <span className="font-mono text-indigo-300">{group.adGroupCode}</span>
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {group.videoScript && (
                      <CopyChip text={group.videoScript} label="Copiar Guion Video" />
                    )}
                    <CopyChip text={group.aiPrompt} label="Copiar Prompt IA" />
                    <CopyChip
                      text={`${group.primaryText}\n\nTitular: ${group.headline}\nDescripción: ${group.description}`}
                      label="Copiar Copy Anuncio"
                    />
                  </div>
                </div>

                {group.videoScript && (
                  <div className="mt-3 rounded-xl bg-purple-500/[0.06] border border-purple-500/25 p-3 text-[11px] text-slate-200 whitespace-pre-line leading-relaxed">
                    <span className="font-bold text-purple-300 flex items-center gap-1.5 mb-1">
                      <Video className="w-3.5 h-3.5" /> Guion Exacto del Video (25–30 segundos):
                    </span>
                    {group.videoScript}
                  </div>
                )}
              </CardHeader>

              <CardContent className="pt-5">
                <div
                  className={`grid grid-cols-1 ${
                    group.slots.length > 1 ? 'md:grid-cols-2 xl:grid-cols-4' : 'max-w-xl'
                  } gap-4`}
                >
                  {group.slots.map((slot) => {
                    const uploaded = assetBySlot.get(slot.slotCode);
                    const isUploading = uploadingSlot === slot.slotCode;
                    const isSyncing = uploaded && syncingId === uploaded.id;
                    const isUploadedVideo = uploaded?.media_type === 'video';
                    const isMetaReady = Boolean(uploaded?.meta_image_hash || uploaded?.meta_video_id);

                    return (
                      <div
                        key={slot.slotCode}
                        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                          uploaded
                            ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                            : 'border-slate-800 bg-slate-950/60'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-black text-indigo-300">
                              {slot.slotCode}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md">
                              {slot.dimensions}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-white leading-snug">{slot.label}</p>

                          {/* Preview de Video/Imagen o Zona de Subida */}
                          {uploaded ? (
                            <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950 aspect-square flex items-center justify-center">
                              {isUploadedVideo ? (
                                <video
                                  src={uploaded.public_url}
                                  poster={uploaded.thumbnail_url || undefined}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  className="w-full h-full object-contain bg-black"
                                />
                              ) : (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={uploaded.public_url}
                                  alt={uploaded.title}
                                  className="w-full h-full object-cover"
                                />
                              )}
                              <div className="absolute top-2 left-2 flex items-center gap-1">
                                {isMetaReady ? (
                                  <Badge variant="emerald" size="sm">
                                    <CheckCircle2 className="w-3 h-3 mr-1" />
                                    {isUploadedVideo ? 'Meta Video OK' : 'Meta OK'}
                                  </Badge>
                                ) : (
                                  <Badge variant="amber" size="sm">
                                    <Clock className="w-3 h-3 mr-1" /> Solo CRM
                                  </Badge>
                                )}
                              </div>
                              <div className="absolute bottom-2 right-2 bg-slate-950/85 border border-slate-700 px-2 py-0.5 rounded text-[10px] font-mono text-slate-200">
                                {formatFileSize(uploaded.file_size_bytes)}
                                {uploaded.duration_seconds ? ` · ${uploaded.duration_seconds}s` : ''}
                              </div>
                            </div>
                          ) : (
                            <label
                              className={`rounded-xl border-2 border-dashed border-slate-700 hover:border-indigo-500/70 bg-slate-900/70 hover:bg-indigo-500/[0.06] aspect-square flex flex-col items-center justify-center p-4 text-center gap-2 transition-all ${
                                isAdmin ? 'cursor-pointer' : 'opacity-60'
                              }`}
                            >
                              <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
                                {isUploading ? (
                                  <RefreshCw className="w-5 h-5 animate-spin" />
                                ) : slot.recommendedMedia === 'video' ? (
                                  <Video className="w-5 h-5" />
                                ) : (
                                  <Upload className="w-5 h-5" />
                                )}
                              </div>
                              <p className="text-xs font-bold text-white">
                                {isUploading
                                  ? 'Subiendo a Storage + Meta...'
                                  : slot.recommendedMedia === 'video'
                                  ? 'Subir Video MP4/MOV (o Imagen)'
                                  : 'Subir Imagen (o Video MP4)'}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                Video máx. 50 MB · Imagen máx. 8 MB
                              </p>
                              {isAdmin && (
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                                  disabled={isUploading}
                                  onChange={(e) => {
                                    handleSlotUpload(slot, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                  className="hidden"
                                />
                              )}
                            </label>
                          )}

                          {/* Instrucciones */}
                          <div className="space-y-1.5 text-[11px] leading-relaxed">
                            <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                              <span className="text-[10px] font-bold uppercase text-indigo-300 block mb-0.5">
                                Contenido exacto:
                              </span>
                              <p className="text-slate-200">{slot.exactTextOnImage}</p>
                            </div>
                            <p className="text-slate-400 text-[10px]">
                              <strong className="text-slate-300">Visual:</strong> {slot.visualGuide}
                            </p>
                          </div>
                        </div>

                        {/* Acciones */}
                        {isAdmin && (
                          <div className="pt-2 border-t border-slate-800/80 space-y-2">
                            {uploaded ? (
                              <>
                                {(uploaded.meta_video_id || uploaded.meta_image_hash) && (
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-lg">
                                    <span className="truncate">
                                      {uploaded.meta_video_id
                                        ? `video_id: ${uploaded.meta_video_id}`
                                        : `hash: ${uploaded.meta_image_hash}`}
                                    </span>
                                    <CopyChip
                                      text={uploaded.meta_video_id || uploaded.meta_image_hash || ''}
                                      label="ID"
                                    />
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>{isUploading ? 'Subiendo...' : 'Reemplazar'}</span>
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                                      disabled={isUploading}
                                      onChange={(e) => {
                                        handleSlotUpload(slot, e.target.files?.[0]);
                                        e.target.value = '';
                                      }}
                                      className="hidden"
                                    />
                                  </label>
                                  {!isMetaReady && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="xs"
                                      isLoading={Boolean(isSyncing)}
                                      onClick={() => handleRetryMetaSync(uploaded)}
                                    >
                                      Subir a Meta
                                    </Button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleDeleteAsset(uploaded)}
                                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-400 hover:border-rose-500/40"
                                    title="Eliminar creativo"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            ) : (
                              <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer shadow-sm">
                                {slot.recommendedMedia === 'video' ? (
                                  <Video className="w-3.5 h-3.5" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>{isUploading ? 'Subiendo...' : `Subir ${slot.slotCode}`}</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                                  disabled={isUploading}
                                  onChange={(e) => {
                                    handleSlotUpload(slot, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                  className="hidden"
                                />
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Creativos Libres / Extra (Sin límite de cantidad o formato) */}
      {customAssets.length > 0 && (
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              Biblioteca Libre — Videos, Estáticos y Láminas Extra ({customAssets.length})
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Puedes subir todos los videos, estáticos o carruseles adicionales que quieras para rotar
              anuncios cuando necesites refrescar creativos.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {customAssets.map((asset) => {
              const isVid = asset.media_type === 'video';
              const ready = Boolean(asset.meta_video_id || asset.meta_image_hash);
              return (
                <div
                  key={asset.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
                >
                  <div className="aspect-square rounded-lg overflow-hidden border border-slate-800 bg-black flex items-center justify-center">
                    {isVid ? (
                      <video
                        src={asset.public_url}
                        poster={asset.thumbnail_url || undefined}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={asset.public_url}
                        alt={asset.title}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-mono text-xs font-bold text-indigo-300">{asset.slot_code}</p>
                      <Badge variant={isVid ? 'purple' : 'slate'} size="sm">
                        {isVid ? 'Video' : 'Imagen'}
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold text-white truncate mt-0.5">{asset.title}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={ready ? 'emerald' : 'amber'} size="sm">
                      {ready ? 'Meta OK' : 'Solo CRM'}
                    </Badge>
                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        {!ready && (
                          <Button
                            variant="secondary"
                            size="xs"
                            isLoading={syncingId === asset.id}
                            onClick={() => handleRetryMetaSync(asset)}
                          >
                            Sync Meta
                          </Button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteAsset(asset)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Modal Subir Video / Imagen Extra */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <Video className="w-4 h-4 text-purple-400" /> Subir Video o Imagen Extra
                </h2>
                <p className="text-[11px] text-slate-400">
                  Sin límite de creativos: MP4 / MOV / WEBM (hasta 50 MB) o PNG / JPG / WEBP (hasta 8 MB).
                </p>
              </div>
              <button
                onClick={() => setShowCustomModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCustomSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Código único *
                </label>
                <input
                  required
                  value={customForm.slotCode}
                  onChange={(e) => setCustomForm({ ...customForm, slotCode: e.target.value })}
                  placeholder="Ej. VID-PAN-01, CAR-CITAS-S1 o RMK-VIDEO"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Título descriptivo *
                </label>
                <input
                  required
                  value={customForm.title}
                  onChange={(e) => setCustomForm({ ...customForm, title: e.target.value })}
                  placeholder="Ej. Video Reels Panadería Demo 48h"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Tipo de uso
                </label>
                <select
                  value={customForm.adFormat}
                  onChange={(e) =>
                    setCustomForm({
                      ...customForm,
                      adFormat: e.target.value as 'video' | 'single_image' | 'carousel_slide' | 'custom',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="video">Video Reels / Feed (MP4/MOV)</option>
                  <option value="single_image">Imagen Estática (4:5 o 1:1)</option>
                  <option value="carousel_slide">Lámina para Carrusel</option>
                  <option value="custom">Otro creativo</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Archivo (Video MP4/MOV/WEBM hasta 50 MB · Imagen PNG/JPG/WEBP hasta 8 MB) *
                </label>
                <input
                  required
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                  onChange={(e) => setCustomFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCustomModal(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={Boolean(uploadingSlot)}
                  disabled={!customFile}
                >
                  Subir y Sincronizar con Meta
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
