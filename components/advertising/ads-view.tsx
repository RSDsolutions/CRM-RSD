'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MarketingCreativeAsset, MetaAd } from '@/types/database.types';
import { R3_CREATIVE_BLUEPRINTS } from '@/lib/marketing/creatives-catalog';
import {
  createMetaAdWithCreativeAction,
  createMetaLeadFormAction,
  MarketingWriteContextData,
  updateMetaAdAction,
  uploadMetaAdImageAction,
} from '@/app/actions/meta-marketing';
import type { MetaCtaType } from '@/lib/meta/marketing-guardrails';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Image as ImageIcon,
  Plus,
  Play,
  Pause,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  X,
  Layers,
  MessageSquare,
  FileSpreadsheet,
  Trash2,
  Video,
} from 'lucide-react';

export interface AdWithMetrics extends MetaAd {
  campaignName: string;
  adsetName: string;
  metrics: {
    spend: number;
    impressions: number;
    clicks: number;
    metaLeads: number;
    waConversations?: number;
  };
}

interface CarouselSlideDraft {
  id: string;
  imageHash: string;
  previewUrl: string | null;
  headline: string;
  description: string;
  isUploading: boolean;
}

const DEFAULT_WA_WELCOME =
  '¡Hola! Qué gusto saludarte 👋 Para mostrarte justo lo que necesitas sin hacerte perder tiempo: ¿de qué rubro es tu negocio y qué es lo que más te quita tiempo hoy (citas, seguimiento de clientes o pedidos)?';

function makeEmptySlide(idx: number): CarouselSlideDraft {
  return {
    id: `slide-${Date.now()}-${idx}`,
    imageHash: '',
    previewUrl: null,
    headline: '',
    description: '',
    isUploading: false,
  };
}

export function AdsView({
  ads,
  writeContext,
  creativeAssets = [],
}: {
  ads: AdWithMetrics[];
  writeContext: MarketingWriteContextData;
  creativeAssets?: MarketingCreativeAsset[];
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isUploadingSingle, setIsUploadingSingle] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [showCreateFormModal, setShowCreateFormModal] = useState(false);
  const [creativeFormat, setCreativeFormat] = useState<'single' | 'carousel' | 'video'>('video');
  const [destinationMode, setDestinationMode] = useState<'whatsapp' | 'lead_form' | 'website'>(
    'whatsapp'
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    metaAdSetId: writeContext.adSets[0]?.meta_adset_id || '',
    adName: '',
    imageHash: '',
    videoId: '',
    videoThumbnailUrl: '',
    primaryText: '',
    headline: '',
    description: '',
    destinationUrl: '',
    callToActionType: 'WHATSAPP_MESSAGE' as MetaCtaType,
    leadGenFormId: writeContext.forms[0]?.meta_form_id || '',
    whatsappWelcomeMessage: DEFAULT_WA_WELCOME,
    pageId: writeContext.pages[0]?.meta_asset_id || '',
    instagramActorId: writeContext.instagramAccounts[0]?.meta_asset_id || '',
  });

  const [slides, setSlides] = useState<CarouselSlideDraft[]>([
    makeEmptySlide(1),
    makeEmptySlide(2),
    makeEmptySlide(3),
    makeEmptySlide(4),
  ]);

  const [leadFormDraft, setLeadFormDraft] = useState({
    pageId: writeContext.pages[0]?.meta_asset_id || '',
    name: 'RSD_R3_Diagnostico_48h_EC',
    privacyPolicyUrl: 'https://crm-rsd.vercel.app/privacidad',
    introTitle: 'Diagnóstico Gratis + Demo en 48h',
    introBody:
      'Cuéntanos brevemente tu negocio. Te mostramos una demo funcional personalizada en 48h, entregamos en 72h y pagas 100% a contraentrega (desde $175 citas/CRM).',
  });

  const [statusConfirm, setStatusConfirm] = useState<{
    ad: AdWithMetrics;
    nextStatus: 'ACTIVE' | 'PAUSED';
  } | null>(null);

  const switchDestination = (mode: 'whatsapp' | 'lead_form' | 'website') => {
    setDestinationMode(mode);
    setCreateForm((prev) => ({
      ...prev,
      callToActionType:
        mode === 'whatsapp'
          ? 'WHATSAPP_MESSAGE'
          : mode === 'lead_form'
            ? 'GET_QUOTE'
            : 'LEARN_MORE',
      leadGenFormId: mode === 'lead_form' ? prev.leadGenFormId || writeContext.forms[0]?.meta_form_id || '' : '',
    }));
  };

  const applyBlueprintFromLibrary = (adGroupCode: string) => {
    const bp = R3_CREATIVE_BLUEPRINTS.find((b) => b.adGroupCode === adGroupCode);
    if (!bp) return;
    const bySlot = new Map(creativeAssets.map((a) => [a.slot_code, a]));
    const isCarouselBp = bp.slots.length > 1;
    const onlySlot = bp.slots[0];
    const onlyAsset = onlySlot ? bySlot.get(onlySlot.slotCode) : undefined;
    const isVideoBp =
      !isCarouselBp &&
      (onlyAsset?.media_type === 'video' || bp.recommendedFormat === 'video');

    setCreativeFormat(isCarouselBp ? 'carousel' : isVideoBp ? 'video' : 'single');
    switchDestination(bp.campaignChannel);

    if (isCarouselBp) {
      setSlides(
        bp.slots.map((slot, idx) => {
          const asset = bySlot.get(slot.slotCode);
          return {
            id: `bp-${slot.slotCode}-${idx}`,
            imageHash: asset?.meta_image_hash || '',
            previewUrl: asset?.public_url || null,
            headline: slot.metaSlideHeadline,
            description: slot.metaSlideDescription,
            isUploading: false,
          };
        })
      );
      setPreviewUrl(null);
      setCreateForm((prev) => ({
        ...prev,
        adName: bp.adGroupCode,
        imageHash: '',
        videoId: '',
        videoThumbnailUrl: '',
        primaryText: bp.primaryText,
        headline: bp.headline,
        description: bp.description,
      }));
    } else if (isVideoBp) {
      setPreviewUrl(onlyAsset?.public_url || null);
      setCreateForm((prev) => ({
        ...prev,
        adName: bp.adGroupCode,
        imageHash: onlyAsset?.meta_image_hash || '',
        videoId: onlyAsset?.meta_video_id || '',
        videoThumbnailUrl: onlyAsset?.thumbnail_url || '',
        primaryText: bp.primaryText,
        headline: bp.headline,
        description: bp.description,
      }));
    } else {
      setPreviewUrl(onlyAsset?.public_url || null);
      setCreateForm((prev) => ({
        ...prev,
        adName: bp.adGroupCode,
        imageHash: onlyAsset?.meta_image_hash || '',
        videoId: '',
        videoThumbnailUrl: '',
        primaryText: bp.primaryText,
        headline: bp.headline,
        description: bp.description,
      }));
    }

    const loadedCount = bp.slots.filter((s) => {
      const a = bySlot.get(s.slotCode);
      return Boolean(a?.meta_image_hash || a?.meta_video_id);
    }).length;
    setFeedback({
      type: loadedCount === bp.slots.length ? 'ok' : 'err',
      text:
        loadedCount === bp.slots.length
          ? `Plantilla "${bp.adGroupCode}" cargada con ${loadedCount}/${bp.slots.length} creativos listos en Meta.`
          : `Plantilla "${bp.adGroupCode}" cargada (${loadedCount}/${bp.slots.length} listos en Meta). Sube el archivo faltante en /advertising/creativos.`,
    });
  };

  const uploadFileToMeta = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const selectedAcc =
      writeContext.adAccounts.find((a) => a.is_selected) || writeContext.adAccounts[0];
    if (selectedAcc) fd.append('adAccountDbId', selectedAcc.id);
    return uploadMetaAdImageAction(fd);
  };

  const handleSingleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setPreviewUrl(URL.createObjectURL(file));
    setIsUploadingSingle(true);
    try {
      const res = await uploadFileToMeta(file);
      if (res.success && 'imageHash' in res && res.imageHash) {
        setCreateForm((prev) => ({ ...prev, imageHash: res.imageHash! }));
        setFeedback({
          type: 'ok',
          text: `Imagen subida a Meta correctamente (image_hash: ${res.imageHash.slice(0, 14)}…).`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: ('error' in res && res.error) || 'No se pudo subir la imagen a Meta.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error subiendo imagen.',
      });
    } finally {
      setIsUploadingSingle(false);
    }
  };

  const handleSlideImageUpload = async (slideIndex: number, file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    const localUrl = URL.createObjectURL(file);
    setSlides((prev) =>
      prev.map((s, idx) =>
        idx === slideIndex ? { ...s, previewUrl: localUrl, isUploading: true } : s
      )
    );
    try {
      const res = await uploadFileToMeta(file);
      if (res.success && 'imageHash' in res && res.imageHash) {
        setSlides((prev) =>
          prev.map((s, idx) =>
            idx === slideIndex ? { ...s, imageHash: res.imageHash!, isUploading: false } : s
          )
        );
        setFeedback({
          type: 'ok',
          text: `Lámina #${slideIndex + 1} subida a Meta (hash: ${res.imageHash.slice(0, 12)}…).`,
        });
      } else {
        setSlides((prev) =>
          prev.map((s, idx) => (idx === slideIndex ? { ...s, isUploading: false } : s))
        );
        setFeedback({
          type: 'err',
          text: ('error' in res && res.error) || `Error subiendo lámina #${slideIndex + 1}.`,
        });
      }
    } catch (err) {
      setSlides((prev) =>
        prev.map((s, idx) => (idx === slideIndex ? { ...s, isUploading: false } : s))
      );
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : `Error subiendo lámina #${slideIndex + 1}.`,
      });
    }
  };

  const handleCreateAd = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const preparedSlides =
      creativeFormat === 'carousel'
        ? slides
            .filter((s) => s.imageHash.trim())
            .map((s) => ({
              imageHash: s.imageHash.trim(),
              headline: s.headline.trim() || createForm.headline.trim(),
              description: s.description.trim() || createForm.description.trim() || null,
            }))
        : undefined;

    startTransition(async () => {
      const res = await createMetaAdWithCreativeAction({
        metaAdSetId: createForm.metaAdSetId,
        adName: createForm.adName,
        imageHash: creativeFormat !== 'carousel' ? createForm.imageHash || null : null,
        videoId: creativeFormat === 'video' ? createForm.videoId.trim() || null : null,
        videoThumbnailUrl:
          creativeFormat === 'video' ? createForm.videoThumbnailUrl.trim() || null : null,
        carouselCards: preparedSlides,
        primaryText: createForm.primaryText,
        headline:
          createForm.headline.trim() ||
          preparedSlides?.[0]?.headline ||
          'RSD Solutions · Demo en 48h',
        description: createForm.description || null,
        destinationUrl: destinationMode === 'website' ? createForm.destinationUrl || null : null,
        callToActionType: createForm.callToActionType,
        leadGenFormId: destinationMode === 'lead_form' ? createForm.leadGenFormId.trim() || null : null,
        whatsappWelcomeMessage:
          destinationMode === 'whatsapp' ? createForm.whatsappWelcomeMessage.trim() || null : null,
        pageId: createForm.pageId || null,
        instagramActorId: createForm.instagramActorId || null,
      });

      if (res.success && 'metaAdId' in res) {
        setShowCreate(false);
        setPreviewUrl(null);
        setCreateForm((prev) => ({
          ...prev,
          adName: '',
          imageHash: '',
          primaryText: '',
          headline: '',
          description: '',
        }));
        setSlides([makeEmptySlide(1), makeEmptySlide(2), makeEmptySlide(3), makeEmptySlide(4)]);
        setFeedback({
          type: 'ok',
          text: `Anuncio "${res.name}" creado en Meta en estado PAUSED (Ad ID: ${res.metaAdId}).`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: 'err',
          text: ('error' in res && res.error) || 'No se pudo crear el anuncio.',
        });
      }
    });
  };

  const handleCreateLeadForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createMetaLeadFormAction({
        pageId: leadFormDraft.pageId,
        name: leadFormDraft.name,
        privacyPolicyUrl: leadFormDraft.privacyPolicyUrl,
        introTitle: leadFormDraft.introTitle,
        introBody: leadFormDraft.introBody,
        customQuestions: [
          {
            key: 'business_type',
            label: '¿Qué tipo de negocio tienes?',
            options: [
              'Estética / Clínica / Tatuajes / Citas',
              'Servicios técnicos / Taller / Campo',
              'Panadería / Comercio / Ventas',
              'Otro negocio',
            ],
          },
          {
            key: 'main_need',
            label: '¿Qué necesitas ordenar primero?',
            options: [
              'Sistema de citas ($175 contraentrega)',
              'CRM para no perder clientes ni ventas',
              'Control de órdenes o pedidos',
              'Página web básica (desde $125)',
            ],
          },
        ],
      });

      if (res.success && 'metaFormId' in res) {
        setShowCreateFormModal(false);
        setCreateForm((prev) => ({ ...prev, leadGenFormId: res.metaFormId! }));
        setFeedback({
          type: 'ok',
          text: `Formulario Instantáneo "${res.name}" creado en Meta (ID: ${res.metaFormId}). Ya puedes seleccionarlo en tus anuncios Lead Ads.`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: 'err',
          text: ('error' in res && res.error) || 'No se pudo crear el formulario en Meta.',
        });
      }
    });
  };

  const handleConfirmStatus = () => {
    if (!statusConfirm) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateMetaAdAction({
        metaAdId: statusConfirm.ad.meta_ad_id,
        status: statusConfirm.nextStatus,
      });
      if (res.success) {
        setFeedback({
          type: 'ok',
          text: `Anuncio "${statusConfirm.ad.name}" cambiado a ${statusConfirm.nextStatus}.`,
        });
        setStatusConfirm(null);
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Error cambiando estado del anuncio.' });
        setStatusConfirm(null);
      }
    });
  };

  const anySlideUploading = slides.some((s) => s.isUploading);
  const validSlidesCount = slides.filter((s) => s.imageHash.trim()).length;
  const canSubmitAd =
    creativeFormat === 'video'
      ? Boolean(createForm.videoId.trim())
      : creativeFormat === 'carousel'
      ? validSlidesCount >= 2 && !anySlideUploading
      : Boolean(createForm.imageHash.trim()) && !isUploadingSingle;

  const uploadedVideos = creativeAssets.filter((a) => a.media_type === 'video' && a.meta_video_id);
  const uploadedImages = creativeAssets.filter((a) => a.media_type !== 'video' && a.meta_image_hash);

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-black text-white tracking-tight">
              Anuncios y Creatividades
            </h1>
            <Badge variant={writeContext.allowMetaWrites ? 'emerald' : 'amber'} size="sm">
              <ShieldCheck className="w-3 h-3 mr-1" />
              {writeContext.allowMetaWrites
                ? 'Imagen Única + Carrusel + WhatsApp + Lead Forms'
                : 'Solo Lectura'}
            </Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Sube imágenes o carruseles directo a Meta Ad Images, configura Click-to-WhatsApp con
            mensaje anti-abandono o Formularios Instantáneos (todo nace en PAUSED).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/advertising/creativos">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Upload className="w-3.5 h-3.5 text-emerald-400" />}
            >
              Subir Creativos ({creativeAssets.length})
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            disabled={!writeContext.allowMetaWrites || writeContext.pages.length === 0}
            leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-indigo-400" />}
            onClick={() => setShowCreateFormModal(true)}
          >
            Crear Formulario Lead Ads
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!writeContext.allowMetaWrites || writeContext.adSets.length === 0}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => setShowCreate(true)}
          >
            Nuevo Anuncio + Creativo
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {ads.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title="Sin anuncios sincronizados"
          description="Crea tu primer anuncio con imagen o carrusel desde aquí o sincroniza tus campañas en Integraciones."
          action={{ label: 'Ir a Integraciones', href: '/advertising/integraciones' }}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <th className="px-4 py-3 text-left">Anuncio</th>
                  <th className="px-4 py-3 text-left">Conjunto / Campaña</th>
                  <th className="px-3 py-3 text-left">Estado</th>
                  <th className="px-3 py-3 text-right">Inversión</th>
                  <th className="px-3 py-3 text-right">Clics</th>
                  <th className="px-3 py-3 text-right">Conv. WA</th>
                  <th className="px-3 py-3 text-right">$/Conv WA</th>
                  <th className="px-3 py-3 text-right">Leads Form</th>
                  <th className="px-4 py-3 text-right">Acciones Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {ads.map((ad) => {
                  const st = ad.effective_status || ad.status || 'UNKNOWN';
                  const isActive = st === 'ACTIVE';
                  const waConvs = ad.metrics.waConversations || 0;
                  const costPerWa = waConvs > 0 ? ad.metrics.spend / waConvs : null;
                  return (
                    <tr key={ad.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{ad.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">ID: {ad.meta_ad_id}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-200">{ad.adsetName}</p>
                        <p className="text-[10px] text-slate-500">{ad.campaignName}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={isActive ? 'emerald' : st === 'PAUSED' ? 'amber' : 'slate'}
                          size="sm"
                          dot
                        >
                          {st}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-white">
                        ${ad.metrics.spend.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-300">
                        {ad.metrics.clicks.toLocaleString('es-EC')}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-300">{waConvs}</td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {costPerWa !== null ? `$${costPerWa.toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-indigo-300">
                        {ad.metrics.metaLeads}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {writeContext.allowMetaWrites && st !== 'ARCHIVED' && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setStatusConfirm({
                                ad,
                                nextStatus: isActive ? 'PAUSED' : 'ACTIVE',
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                              isActive
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                            }`}
                          >
                            {isActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            {isActive ? 'Pausar' : 'Activar'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODAL CREAR ANUNCIO + CREATIVO (IMAGEN ÚNICA O CARRUSEL + WHATSAPP / LEAD FORM) */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4 my-0 sm:my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">
                  Crear Anuncio y Creatividad en Meta (v26.0)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Soporta Carrusel (2–5 láminas) o Imagen Única, Click-to-WhatsApp con mensaje
                  anti-abandono y Formularios Lead Ads. Todo nace en{' '}
                  <strong className="text-amber-300">PAUSED</strong>.
                </p>
              </div>
              <button
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAd} className="space-y-4 text-xs">
              {/* Autocompletar 1 clic desde Biblioteca de Creativos Subidos */}
              <div className="p-3 rounded-xl bg-indigo-500/[0.07] border border-indigo-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-indigo-200 text-[11px]">
                    Cargar plantilla R3 + imágenes subidas en 1 clic
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Autocompleta láminas, image_hash, copy, titular y mensaje WhatsApp desde /advertising/creativos.
                  </p>
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) applyBlueprintFromLibrary(e.target.value);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-indigo-500/40 text-white text-[11px] font-semibold"
                >
                  <option value="">Elegir anuncio R3...</option>
                  {R3_CREATIVE_BLUEPRINTS.map((bp) => {
                    const readyCount = bp.slots.filter((s) =>
                      creativeAssets.some(
                        (a) => a.slot_code === s.slotCode && (a.meta_image_hash || a.meta_video_id)
                      )
                    ).length;
                    return (
                      <option key={bp.adGroupCode} value={bp.adGroupCode}>
                        {bp.adGroupCode} ({readyCount}/{bp.slots.length} en Meta)
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Selectores rápidos de Formato y Destino */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Formato Creativo (Sin límites)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCreativeFormat('video')}
                      className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 border ${
                        creativeFormat === 'video'
                          ? 'bg-purple-500/20 border-purple-500/50 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      Video
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreativeFormat('carousel')}
                      className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 border ${
                        creativeFormat === 'carousel'
                          ? 'bg-indigo-500/20 border-indigo-500/50 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Carrusel
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreativeFormat('single')}
                      className={`px-2 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 border ${
                        creativeFormat === 'single'
                          ? 'bg-indigo-500/20 border-indigo-500/50 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Estático
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Destino de Conversión
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => switchDestination('whatsapp')}
                      className={`px-2 py-1.5 rounded-lg font-semibold border ${
                        destinationMode === 'whatsapp'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDestination('lead_form')}
                      className={`px-2 py-1.5 rounded-lg font-semibold border ${
                        destinationMode === 'lead_form'
                          ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Lead Form
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDestination('website')}
                      className={`px-2 py-1.5 rounded-lg font-semibold border ${
                        destinationMode === 'website'
                          ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Web URL
                    </button>
                  </div>
                </div>
              </div>

              {/* Subida / Selección de Creativo: Video, Carrusel o Estático */}
              {creativeFormat === 'video' ? (
                <div className="p-4 rounded-xl bg-purple-500/[0.06] border border-purple-500/25 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">
                        <Video className="w-3.5 h-3.5 text-purple-400" /> Video Creativo (Meta video_id · Reels 9:16 / Feed)
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Sube videos MP4/MOV hasta 50 MB en <Link href="/advertising/creativos" className="text-purple-300 underline">/advertising/creativos</Link> y selecciónalos aquí al instante.
                      </p>
                    </div>
                    {uploadedVideos.length > 0 && (
                      <select
                        value={createForm.videoId}
                        onChange={(e) => {
                          const chosen = uploadedVideos.find((v) => v.meta_video_id === e.target.value);
                          setCreateForm((prev) => ({
                            ...prev,
                            videoId: e.target.value,
                            videoThumbnailUrl: chosen?.thumbnail_url || prev.videoThumbnailUrl,
                          }));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-purple-500/40 text-white text-[11px]"
                      >
                        <option value="">Elegir video subido ({uploadedVideos.length})</option>
                        {uploadedVideos.map((v) => (
                          <option key={v.id} value={v.meta_video_id!}>
                            {v.slot_code} · {v.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-1">
                        Meta Video ID *
                      </label>
                      <input
                        required={creativeFormat === 'video'}
                        value={createForm.videoId}
                        onChange={(e) => setCreateForm({ ...createForm, videoId: e.target.value })}
                        placeholder="Ej. 123456789012345"
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-1">
                        Portada / Miniatura (image_hash opcional)
                      </label>
                      <select
                        value={createForm.imageHash}
                        onChange={(e) => setCreateForm({ ...createForm, imageHash: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white text-[11px]"
                      >
                        <option value="">Usar miniatura automática de Meta</option>
                        {uploadedImages.map((img) => (
                          <option key={img.id} value={img.meta_image_hash!}>
                            {img.slot_code} · {img.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : creativeFormat === 'carousel' ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-indigo-400" /> Láminas del Carrusel
                        (mínimo 2 · recomendado 4 · 1080×1080 px)
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Sube cada lámina directo a Meta <code className="text-slate-300">/adimages</code>{' '}
                        ({validSlidesCount} de {slides.length} listas).
                      </p>
                    </div>
                    {slides.length < 5 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => setSlides((prev) => [...prev, makeEmptySlide(prev.length + 1)])}
                      >
                        + Lámina
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {slides.map((slide, idx) => (
                      <div
                        key={slide.id}
                        className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                      >
                        <div className="sm:col-span-2 flex items-center gap-2">
                          <span className="text-[10px] font-black text-indigo-300 w-5">#{idx + 1}</span>
                          {slide.previewUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={slide.previewUrl}
                              alt={`Lámina ${idx + 1}`}
                              className="w-12 h-12 rounded-lg object-cover border border-slate-700"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-slate-950 border border-dashed border-slate-700 flex items-center justify-center text-slate-600">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                        </div>

                        <div className="sm:col-span-4 space-y-1">
                          <input
                            value={slide.headline}
                            onChange={(e) =>
                              setSlides((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, headline: e.target.value } : s
                                )
                              )
                            }
                            placeholder={`Titular lámina #${idx + 1} *`}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-[11px]"
                          />
                          <input
                            value={slide.description}
                            onChange={(e) =>
                              setSlides((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, description: e.target.value } : s
                                )
                              )
                            }
                            placeholder="Subtítulo breve (opcional)"
                            className="w-full px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 text-[10px]"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <input
                            value={slide.imageHash}
                            onChange={(e) =>
                              setSlides((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, imageHash: e.target.value } : s
                                )
                              )
                            }
                            placeholder="image_hash (se llena al subir)"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 font-mono text-[10px]"
                          />
                        </div>

                        <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer text-[10px]">
                            <Upload className="w-3 h-3" />
                            <span>{slide.isUploading ? '...' : 'Subir'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={slide.isUploading}
                              onChange={(e) => handleSlideImageUpload(idx, e.target.files?.[0])}
                              className="hidden"
                            />
                          </label>
                          {slides.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSlides((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                              title="Quitar lámina"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-indigo-400" /> Imagen Creativa Única
                        (1080×1350 px · JPG/PNG/WEBP · máx. 8 MB)
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Se sube directo a <code className="text-slate-300">/adimages</code> y devuelve
                        el <code className="text-slate-300">image_hash</code> oficial.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingSingle ? 'Subiendo...' : 'Subir Imagen'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={isUploadingSingle}
                        onChange={handleSingleImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    {previewUrl && (
                      <div className="rounded-lg overflow-hidden border border-slate-800 bg-slate-900 aspect-square max-h-28 flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewUrl}
                          alt="Vista previa creativo"
                          className="object-cover w-full h-full"
                        />
                      </div>
                    )}
                    <div className={previewUrl ? 'sm:col-span-2' : 'sm:col-span-3'}>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        Image Hash de Meta *
                      </label>
                      <div className="relative">
                        <input
                          required={creativeFormat === 'single'}
                          value={createForm.imageHash}
                          onChange={(e) =>
                            setCreateForm({ ...createForm, imageHash: e.target.value })
                          }
                          placeholder="Ej. a1b2c3d4e5f6..."
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white font-mono text-[11px]"
                        />
                        {createForm.imageHash && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 absolute right-2.5 top-2" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Configuración general del anuncio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Conjunto de Anuncios (Ad Set) *
                  </label>
                  <select
                    required
                    value={createForm.metaAdSetId}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, metaAdSetId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    {writeContext.adSets.map((s) => (
                      <option key={s.meta_adset_id} value={s.meta_adset_id}>
                        {s.name} ({s.effective_status || s.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Nombre interno del anuncio *
                  </label>
                  <input
                    required
                    minLength={3}
                    value={createForm.adName}
                    onChange={(e) => setCreateForm({ ...createForm, adName: e.target.value })}
                    placeholder="Ej. R3_CITAS_175_Carrusel"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Página de Facebook
                  </label>
                  <select
                    value={createForm.pageId}
                    onChange={(e) => setCreateForm({ ...createForm, pageId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    {writeContext.pages.map((p) => (
                      <option key={p.meta_asset_id} value={p.meta_asset_id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Cuenta Instagram
                  </label>
                  <select
                    value={createForm.instagramActorId}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, instagramActorId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="">Solo Facebook / automático</option>
                    {writeContext.instagramAccounts.map((ig) => (
                      <option key={ig.meta_asset_id} value={ig.meta_asset_id}>
                        @{ig.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Texto principal (Copy del anuncio) *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={4}
                  value={createForm.primaryText}
                  onChange={(e) => setCreateForm({ ...createForm, primaryText: e.target.value })}
                  placeholder="Copia aquí el texto principal aprobado de tu Centro de Marketing IA..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Titular general {creativeFormat === 'single' ? '*' : '(fallback de láminas)'}
                  </label>
                  <input
                    required={creativeFormat === 'single'}
                    minLength={3}
                    value={createForm.headline}
                    onChange={(e) => setCreateForm({ ...createForm, headline: e.target.value })}
                    placeholder="Sistema de Citas a Medida · $175"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Descripción breve (opcional)
                  </label>
                  <input
                    value={createForm.description}
                    onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                    placeholder="Demo en 48h · Entrega en 72h · Contraentrega"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              {/* Configuración específica según destino */}
              {destinationMode === 'whatsapp' && (
                <div className="p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25 space-y-2">
                  <label className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" /> Mensaje de Bienvenida en WhatsApp
                    (Anti-Abandono · page_welcome_message)
                  </label>
                  <textarea
                    rows={2}
                    value={createForm.whatsappWelcomeMessage}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, whatsappWelcomeMessage: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                  />
                  <p className="text-[10px] text-slate-400">
                    Usa CTA nativo <code className="text-emerald-300">WHATSAPP_MESSAGE</code> sin
                    depender de un sitio web activo.
                  </p>
                </div>
              )}

              {destinationMode === 'lead_form' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-indigo-500/[0.06] border border-indigo-500/25">
                  <div>
                    <label className="block text-[11px] font-semibold text-indigo-200 mb-1">
                      Formulario Instantáneo (Lead Form ID) *
                    </label>
                    <input
                      required
                      list="rsd-lead-forms-list"
                      value={createForm.leadGenFormId}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, leadGenFormId: e.target.value })
                      }
                      placeholder="Selecciona o pega el Form ID"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                    <datalist id="rsd-lead-forms-list">
                      {writeContext.forms.map((f) => (
                        <option key={f.meta_form_id} value={f.meta_form_id}>
                          {f.name}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-indigo-200 mb-1">
                      Botón CTA
                    </label>
                    <select
                      value={createForm.callToActionType}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          callToActionType: e.target.value as MetaCtaType,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    >
                      <option value="GET_QUOTE">Cotizar / Solicitar</option>
                      <option value="SIGN_UP">Registrarte</option>
                      <option value="LEARN_MORE">Más información</option>
                      <option value="APPLY_NOW">Solicitar diagnóstico</option>
                    </select>
                  </div>
                </div>
              )}

              {destinationMode === 'website' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      URL destino HTTPS *
                    </label>
                    <input
                      required
                      type="url"
                      value={createForm.destinationUrl}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, destinationUrl: e.target.value })
                      }
                      placeholder="https://rsdsolutions.lat"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Botón CTA
                    </label>
                    <select
                      value={createForm.callToActionType}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          callToActionType: e.target.value as MetaCtaType,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    >
                      <option value="LEARN_MORE">Más información</option>
                      <option value="GET_QUOTE">Cotizar</option>
                      <option value="CONTACT_US">Contáctanos</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCreate(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isPending}
                  disabled={!canSubmitAd}
                >
                  Crear Anuncio en Meta (PAUSED)
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CREAR FORMULARIO INSTANTÁNEO LEAD ADS */}
      {showCreateFormModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">
                  Crear Formulario Instantáneo Lead Ads
                </h2>
                <p className="text-[11px] text-slate-400">
                  Incluye Nombre, WhatsApp, Correo + 2 preguntas filtro (Tipo de negocio + Qué
                  necesitas ordenar) para conectar el Webhook y CAPI CRM.
                </p>
              </div>
              <button
                onClick={() => setShowCreateFormModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLeadForm} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Página de Facebook *
                </label>
                <select
                  required
                  value={leadFormDraft.pageId}
                  onChange={(e) => setLeadFormDraft({ ...leadFormDraft, pageId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  {writeContext.pages.map((p) => (
                    <option key={p.meta_asset_id} value={p.meta_asset_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Nombre del formulario *
                </label>
                <input
                  required
                  value={leadFormDraft.name}
                  onChange={(e) => setLeadFormDraft({ ...leadFormDraft, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  URL Política de Privacidad pública (LOPDP Ecuador) *
                </label>
                <input
                  required
                  type="url"
                  value={leadFormDraft.privacyPolicyUrl}
                  onChange={(e) =>
                    setLeadFormDraft({ ...leadFormDraft, privacyPolicyUrl: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Título de presentación
                </label>
                <input
                  value={leadFormDraft.introTitle}
                  onChange={(e) =>
                    setLeadFormDraft({ ...leadFormDraft, introTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Texto de presentación
                </label>
                <textarea
                  rows={2}
                  value={leadFormDraft.introBody}
                  onChange={(e) =>
                    setLeadFormDraft({ ...leadFormDraft, introBody: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCreateFormModal(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isPending}>
                  Crear Formulario en Meta
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN ESTADO */}
      {statusConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Confirmar cambio de anuncio</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Cambiar <strong className="text-white">{statusConfirm.ad.name}</strong> a{' '}
                  <strong
                    className={
                      statusConfirm.nextStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'
                    }
                  >
                    {statusConfirm.nextStatus}
                  </strong>{' '}
                  en Meta Ads.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStatusConfirm(null)}>
                Cancelar
              </Button>
              <Button variant="primary" size="sm" isLoading={isPending} onClick={handleConfirmStatus}>
                Confirmar {statusConfirm.nextStatus}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
