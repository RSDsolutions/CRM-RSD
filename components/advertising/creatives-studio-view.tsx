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
  deleteCreativeAssetAction,
  syncCreativeAssetToMetaAction,
  uploadCreativeAssetAction,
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
  Image as ImageIcon,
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
} from 'lucide-react';

const STUDIO_HELP: Record<string, HelpOptionSpec> = {
  how_it_works: {
    id: 'studio_how',
    category: 'Estudio de Creativos',
    title: '¿Cómo funciona la carga de creativos?',
    whatIs:
      'Es tu espacio dedicado para subir, guardar y previsualizar las 14 imágenes de la Estrategia R3 (o creativos libres) antes de crear los anuncios en Meta Ads.',
    howToUse:
      'Al subir una imagen en su casilla correspondiente, el CRM la guarda permanentemente en Supabase Storage y la sube automáticamente a tu cuenta publicitaria de Meta (/adimages) para obtener su image_hash oficial.',
    recommended:
      'Sube las imágenes en PNG o JPG (máx. 8 MB): 1080×1080 px para los 3 carruseles de WhatsApp y 1080×1350 px (4:5) para los 2 estáticos de Lead Form.',
  },
  auto_sync_meta: {
    id: 'studio_sync',
    category: 'Integración Meta',
    title: 'Sincronización automática a Meta (/adimages)',
    whatIs:
      'Cada vez que subes un archivo aquí, además de guardarlo en el CRM, se envía a la biblioteca de imágenes de tu cuenta publicitaria act_2477123076144953 para generar el image_hash.',
    howToUse:
      'Esto NO publica ningún anuncio ni genera gasto alguno. Solo deja las imágenes listas para que en /advertising/anuncios puedas armar cada anuncio en 1 clic.',
  },
  custom_upload: {
    id: 'studio_custom',
    category: 'Creativo Extra',
    title: 'Subir Creativo Libre / Extra',
    whatIs:
      'Te permite subir cualquier imagen adicional (nuevas pruebas, remarketing, promociones o verticales extra) fuera de los 14 espacios predefinidos de R3.',
    howToUse: 'Asigna un código corto (ej. RMK-01 o TEST-CITAS) y sube el archivo.',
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
  const [filter, setFilter] = useState<'all' | 'pending' | 'uploaded' | 'whatsapp' | 'lead_form'>(
    'all'
  );
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  // Modal subir creativo libre
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customForm, setCustomForm] = useState({
    slotCode: '',
    title: '',
    adGroupCode: 'EXTRA_CREATIVES',
    dimensionsHint: '1080×1350 px (4:5)',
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
    () => assets.filter((a) => Boolean(a.meta_image_hash)).length,
    [assets]
  );

  const progressPct = Math.round((uploadedRequiredCount / TOTAL_R3_REQUIRED_SLOTS) * 100);

  const handleSlotUpload = async (slot: CreativeSlotBlueprint, file: File | undefined) => {
    if (!file || !isAdmin) return;
    setFeedback(null);
    setUploadingSlot(slot.slotCode);

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('slotCode', slot.slotCode);
      fd.append('adGroupCode', slot.adGroupCode);
      fd.append('adFormat', slot.adFormat);
      fd.append('slideOrder', String(slot.slideOrder));
      fd.append('title', `${slot.slotCode} · ${slot.label}`);
      fd.append('dimensionsHint', slot.dimensions);
      fd.append('syncToMeta', 'true');

      const res = await uploadCreativeAssetAction(fd);
      if (res.success && res.asset) {
        setAssets((prev) => {
          const without = prev.filter((x) => x.slot_code !== res.asset!.slot_code);
          return [...without, res.asset!];
        });
        if (res.metaSynced) {
          setFeedback({
            type: 'ok',
            text: `${slot.slotCode} subido al CRM y sincronizado a Meta (hash: ${res.asset.meta_image_hash?.slice(0, 12)}…).`,
          });
        } else {
          setFeedback({
            type: 'warn',
            text: res.metaWarning || `${slot.slotCode} guardado en el CRM (pendiente sync a Meta).`,
          });
        }
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || `No se pudo subir ${slot.slotCode}.` });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error subiendo imagen.',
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
      setFeedback({ type: 'err', text: 'Indica un código válido (ej. RMK-01 o EXTRA-CITAS).' });
      return;
    }

    setUploadingSlot(cleanCode);
    try {
      const fd = new FormData();
      fd.append('file', customFile);
      fd.append('slotCode', cleanCode);
      fd.append('adGroupCode', customForm.adGroupCode.trim() || 'EXTRA_CREATIVES');
      fd.append('adFormat', 'custom');
      fd.append('slideOrder', '1');
      fd.append('title', customForm.title.trim() || cleanCode);
      fd.append('dimensionsHint', customForm.dimensionsHint);
      fd.append('notes', customForm.notes);
      fd.append('syncToMeta', 'true');

      const res = await uploadCreativeAssetAction(fd);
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
          dimensionsHint: '1080×1350 px (4:5)',
          notes: '',
        });
        setFeedback({
          type: res.metaSynced ? 'ok' : 'warn',
          text: res.metaSynced
            ? `Creativo libre "${cleanCode}" subido al CRM y sincronizado a Meta.`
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
        if (res.success && res.imageHash) {
          setAssets((prev) =>
            prev.map((a) =>
              a.id === asset.id
                ? { ...a, meta_image_hash: res.imageHash!, meta_synced_at: new Date().toISOString() }
                : a
            )
          );
          setFeedback({
            type: 'ok',
            text: `${asset.slot_code} sincronizado a Meta correctamente (hash: ${res.imageHash.slice(0, 12)}…).`,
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
    if (!confirm(`¿Eliminar la imagen de ${asset.slot_code}? Podrás volver a subir otra cuando quieras.`)) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteCreativeAssetAction(asset.id);
      if (res.success) {
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
        setFeedback({ type: 'ok', text: `Imagen de ${asset.slot_code} eliminada.` });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'No se pudo eliminar el creativo.' });
      }
    });
  };

  const filteredGroups = useMemo(() => {
    return R3_CREATIVE_BLUEPRINTS.filter((g) => {
      if (filter === 'whatsapp' && g.campaignChannel !== 'whatsapp') return false;
      if (filter === 'lead_form' && g.campaignChannel !== 'lead_form') return false;
      if (filter === 'pending') {
        return g.slots.some((s) => !assetBySlot.has(s.slotCode));
      }
      if (filter === 'uploaded') {
        return g.slots.some((s) => assetBySlot.has(s.slotCode));
      }
      return true;
    });
  }, [assetBySlot, filter]);

  return (
    <div className="space-y-6 pb-12">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="indigo">Estudio de Creativos R3</Badge>
            <Badge variant={uploadedRequiredCount === TOTAL_R3_REQUIRED_SLOTS ? 'emerald' : 'amber'}>
              {uploadedRequiredCount} / {TOTAL_R3_REQUIRED_SLOTS} imágenes R3 subidas
            </Badge>
            <Badge variant="purple">{syncedMetaCount} listas en Meta (/adimages)</Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-2">
            <span>Subir y Gestionar Creativos Publicitarios</span>
            <HelpInfoButton spec={STUDIO_HELP.how_it_works} />
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-3xl">
            Sube aquí cada lámina e imagen estática según su guía exacta. Al subirla se guarda en el
            CRM y se sincroniza automáticamente con Meta Ads para obtener su{' '}
            <code className="text-indigo-300">image_hash</code> (sin activar campañas ni generar gasto).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <HelpGuideDialogButton
            guideTitle="Guía — Estudio de Carga de Creativos"
            guideSubtitle="Cómo subir tus 14 piezas de la Estrategia R3 y dejarlas listas en Meta Ads."
            items={[STUDIO_HELP.how_it_works, STUDIO_HELP.auto_sync_meta, STUDIO_HELP.custom_upload]}
          />
          {isAdmin && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setShowCustomModal(true)}
            >
              Subir Creativo Libre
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

      {/* Barra de Progreso + Filtros */}
      <Card className="border-slate-800 bg-slate-900/60">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">Progreso de Creativos Estrategia R3:</span>
              <span className="text-indigo-300 font-semibold">
                {uploadedRequiredCount} de {TOTAL_R3_REQUIRED_SLOTS} ({progressPct}%)
              </span>
              <HelpInfoButton spec={STUDIO_HELP.auto_sync_meta} compact />
            </div>
            <span className="text-[11px] text-slate-400">
              Formatos: PNG / JPG / WEBP · máx. 8 MB · Logo oficial RSD intacto
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {(
              [
                ['all', `Todos (${R3_CREATIVE_BLUEPRINTS.length} anuncios)`],
                ['pending', 'Con pendientes'],
                ['uploaded', 'Con imágenes subidas'],
                ['whatsapp', 'Campaña 1 · WhatsApp (3 Carruseles)'],
                ['lead_form', 'Campaña 2 · Lead Form (2 Estáticos)'],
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

      {/* Grupos de los 5 Anuncios R3 con sus 14 Slots */}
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
                      <Badge variant="slate">{group.formatLabel}</Badge>
                      <Badge variant={isGroupComplete ? 'emerald' : 'amber'}>
                        {uploadedInGroup}/{group.slots.length}{' '}
                        {isGroupComplete ? 'Completo' : 'Pendiente'}
                      </Badge>
                    </div>
                    <CardTitle className="text-base sm:text-lg text-white">{group.title}</CardTitle>
                    <CardDescription className="text-xs text-slate-400">
                      <strong className="text-slate-300">Público:</strong> {group.segment} ·{' '}
                      <span className="font-mono text-indigo-300">{group.adGroupCode}</span>
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <CopyChip text={group.aiPrompt} label="Copiar Prompt IA" />
                    <CopyChip
                      text={`${group.primaryText}\n\nTitular: ${group.headline}\nDescripción: ${group.description}`}
                      label="Copiar Copy Anuncio"
                    />
                  </div>
                </div>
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
                          {/* Header del Slot */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-black text-indigo-300">
                              {slot.slotCode}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md">
                              {slot.dimensions}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-white leading-snug">{slot.label}</p>

                          {/* Preview o Zona de Subida */}
                          {uploaded ? (
                            <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900 aspect-square group">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={uploaded.public_url}
                                alt={uploaded.title}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute top-2 left-2">
                                {uploaded.meta_image_hash ? (
                                  <Badge variant="emerald" size="sm">
                                    <CheckCircle2 className="w-3 h-3 mr-1" /> Meta OK
                                  </Badge>
                                ) : (
                                  <Badge variant="amber" size="sm">
                                    <Clock className="w-3 h-3 mr-1" /> Solo CRM
                                  </Badge>
                                )}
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
                                ) : (
                                  <Upload className="w-5 h-5" />
                                )}
                              </div>
                              <p className="text-xs font-bold text-white">
                                {isUploading ? 'Subiendo a CRM + Meta...' : 'Subir imagen aquí'}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                PNG / JPG / WEBP · {slot.dimensions}
                              </p>
                              {isAdmin && (
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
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

                          {/* Instrucciones Exactas de Qué Va en Esta Imagen */}
                          <div className="space-y-1.5 text-[11px] leading-relaxed">
                            <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                              <span className="text-[10px] font-bold uppercase text-indigo-300 block mb-0.5">
                                Texto en imagen:
                              </span>
                              <p className="text-slate-200">{slot.exactTextOnImage}</p>
                            </div>
                            <p className="text-slate-400 text-[10px]">
                              <strong className="text-slate-300">Visual:</strong> {slot.visualGuide}
                            </p>
                          </div>
                        </div>

                        {/* Acciones del Slot */}
                        {isAdmin && (
                          <div className="pt-2 border-t border-slate-800/80 space-y-2">
                            {uploaded ? (
                              <>
                                {uploaded.meta_image_hash && (
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-lg">
                                    <span className="truncate">
                                      hash: {uploaded.meta_image_hash}
                                    </span>
                                    <CopyChip text={uploaded.meta_image_hash} label="Hash" />
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>{isUploading ? 'Subiendo...' : 'Reemplazar'}</span>
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      disabled={isUploading}
                                      onChange={(e) => {
                                        handleSlotUpload(slot, e.target.files?.[0]);
                                        e.target.value = '';
                                      }}
                                      className="hidden"
                                    />
                                  </label>
                                  {!uploaded.meta_image_hash && (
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
                                <Upload className="w-3.5 h-3.5" />
                                <span>{isUploading ? 'Subiendo...' : `Subir ${slot.slotCode}`}</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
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

      {/* Creativos Libres / Extra */}
      {customAssets.length > 0 && (
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              Creativos Libres / Adicionales ({customAssets.length})
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Imágenes adicionales subidas fuera de los 14 slots estándar de R3.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {customAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
              >
                <div className="aspect-square rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.public_url} alt={asset.title} className="w-full h-full object-cover" />
                </div>
                <div>
                  <p className="font-mono text-xs font-bold text-indigo-300">{asset.slot_code}</p>
                  <p className="text-xs font-semibold text-white truncate">{asset.title}</p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={asset.meta_image_hash ? 'emerald' : 'amber'} size="sm">
                    {asset.meta_image_hash ? 'Meta OK' : 'Solo CRM'}
                  </Badge>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      {!asset.meta_image_hash && (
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
            ))}
          </CardContent>
        </Card>
      )}

      {/* Modal Subir Creativo Libre */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-400" /> Subir Creativo Libre / Extra
                </h2>
                <p className="text-[11px] text-slate-400">
                  Se guarda en el CRM y se sincroniza a Meta Ad Images automáticamente.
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
                  placeholder="Ej. RMK-01 o TEST-CITAS-V2"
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
                  placeholder="Ej. Remarketing Demo 48h Estático"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Archivo de imagen (PNG / JPG / WEBP · máx. 8 MB) *
                </label>
                <input
                  required
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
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
                  Subir Creativo
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
