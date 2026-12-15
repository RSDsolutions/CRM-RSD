'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { MetaAd } from '@/types/database.types';
import {
  createMetaAdWithCreativeAction,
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
} from 'lucide-react';

export interface AdWithMetrics extends MetaAd {
  campaignName: string;
  adsetName: string;
  metrics: {
    spend: number;
    impressions: number;
    clicks: number;
    metaLeads: number;
  };
}

export function AdsView({
  ads,
  writeContext,
}: {
  ads: AdWithMetrics[];
  writeContext: MarketingWriteContextData;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isUploading, setIsUploading] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    metaAdSetId: writeContext.adSets[0]?.meta_adset_id || '',
    adName: '',
    imageHash: '',
    primaryText: '',
    headline: '',
    description: '',
    destinationUrl: 'https://rsdsolutions.lat',
    callToActionType: 'LEARN_MORE' as MetaCtaType,
    leadGenFormId: writeContext.forms[0]?.meta_form_id || '',
    pageId: writeContext.pages[0]?.meta_asset_id || '',
    instagramActorId: writeContext.instagramAccounts[0]?.meta_asset_id || '',
  });

  const [statusConfirm, setStatusConfirm] = useState<{
    ad: AdWithMetrics;
    nextStatus: 'ACTIVE' | 'PAUSED';
  } | null>(null);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setPreviewUrl(URL.createObjectURL(file));
    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const selectedAcc = writeContext.adAccounts.find((a) => a.is_selected) || writeContext.adAccounts[0];
      if (selectedAcc) fd.append('adAccountDbId', selectedAcc.id);

      const res = await uploadMetaAdImageAction(fd);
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
      setIsUploading(false);
    }
  };

  const handleCreateAd = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createMetaAdWithCreativeAction({
        metaAdSetId: createForm.metaAdSetId,
        adName: createForm.adName,
        imageHash: createForm.imageHash,
        primaryText: createForm.primaryText,
        headline: createForm.headline,
        description: createForm.description || null,
        destinationUrl: createForm.destinationUrl || null,
        callToActionType: createForm.callToActionType,
        leadGenFormId: createForm.leadGenFormId.trim() || null,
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

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-black text-white tracking-tight">Anuncios y Creatividades</h1>
            <Badge variant={writeContext.allowMetaWrites ? 'emerald' : 'amber'} size="sm">
              <ShieldCheck className="w-3 h-3 mr-1" />
              {writeContext.allowMetaWrites ? 'Creación + Subida Creativos Activa' : 'Solo Lectura'}
            </Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Sube imágenes directo a Meta Ad Images, arma creativos (copy, titular, CTA y formulario Lead Ads) y pausa/activa anuncios.
          </p>
        </div>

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
          description="Crea tu primer anuncio con imagen creativa desde aquí o sincroniza tus campañas en Integraciones."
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
                  <th className="px-3 py-3 text-left">Formulario</th>
                  <th className="px-3 py-3 text-right">Inversión</th>
                  <th className="px-3 py-3 text-right">Clics</th>
                  <th className="px-3 py-3 text-right">Leads Meta</th>
                  <th className="px-4 py-3 text-right">Acciones Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {ads.map((ad) => {
                  const st = ad.effective_status || ad.status || 'UNKNOWN';
                  const isActive = st === 'ACTIVE';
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
                        <Badge variant={isActive ? 'emerald' : st === 'PAUSED' ? 'amber' : 'slate'} size="sm" dot>
                          {st}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                        {ad.meta_form_id || '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-white">
                        ${ad.metrics.spend.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-300">
                        {ad.metrics.clicks.toLocaleString('es-EC')}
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

      {/* MODAL CREAR ANUNCIO + SUBIR IMAGEN */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 space-y-4 my-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">Crear Anuncio y Creatividad en Meta</h2>
                <p className="text-[11px] text-slate-400">
                  Paso 1: sube la imagen a Meta · Paso 2: completa el copy y crea el anuncio en estado <strong className="text-amber-300">PAUSED</strong>.
                </p>
              </div>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAd} className="space-y-4 text-xs">
              {/* Subida de imagen */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-indigo-400" /> 1. Imagen Creativa (JPG / PNG / WEBP · máx. 8 MB)
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Se sube directamente a <code className="text-slate-300">/adimages</code> en tu cuenta publicitaria y devuelve el <code className="text-slate-300">image_hash</code> oficial.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploading ? 'Subiendo...' : 'Subir Imagen'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isUploading}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  {previewUrl && (
                    <div className="rounded-lg overflow-hidden border border-slate-800 bg-slate-900 aspect-square max-h-28 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={previewUrl} alt="Vista previa creativo" className="object-cover w-full h-full" />
                    </div>
                  )}
                  <div className={previewUrl ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Image Hash de Meta (se llena al subir o pega uno existente) *
                    </label>
                    <div className="relative">
                      <input
                        required
                        value={createForm.imageHash}
                        onChange={(e) => setCreateForm({ ...createForm, imageHash: e.target.value })}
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

              {/* Configuración del anuncio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Conjunto de Anuncios (Ad Set) *
                  </label>
                  <select
                    required
                    value={createForm.metaAdSetId}
                    onChange={(e) => setCreateForm({ ...createForm, metaAdSetId: e.target.value })}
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
                    placeholder="Ej. AD-01 - Dolor Excel Manual - Estático"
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
                    Cuenta Instagram (opcional)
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
                  rows={3}
                  value={createForm.primaryText}
                  onChange={(e) => setCreateForm({ ...createForm, primaryText: e.target.value })}
                  placeholder="¿Sigues llevando inventario, ventas y cobranzas en Excel? Desarrollamos software a medida para negocios en Ecuador..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Titular (Headline) *
                  </label>
                  <input
                    required
                    minLength={3}
                    value={createForm.headline}
                    onChange={(e) => setCreateForm({ ...createForm, headline: e.target.value })}
                    placeholder="Agenda un Diagnóstico Gratuito"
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
                    placeholder="Software 100% a medida · RSD Solutions"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    <option value="SIGN_UP">Registrarte</option>
                    <option value="CONTACT_US">Contáctanos</option>
                    <option value="APPLY_NOW">Postular / Solicitar</option>
                    <option value="SEND_WHATSAPP_MESSAGE">Enviar mensaje WhatsApp</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Lead Form ID (opcional Lead Ads)
                  </label>
                  <input
                    list="rsd-lead-forms-list"
                    value={createForm.leadGenFormId}
                    onChange={(e) => setCreateForm({ ...createForm, leadGenFormId: e.target.value })}
                    placeholder="ID de formulario instantáneo"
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
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    URL destino / Web
                  </label>
                  <input
                    type="url"
                    value={createForm.destinationUrl}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, destinationUrl: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isPending}
                  disabled={!createForm.imageHash.trim() || isUploading}
                >
                  Crear Anuncio en Meta (PAUSED)
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN ESTADO */}
      {statusConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Confirmar cambio de anuncio</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Cambiar <strong className="text-white">{statusConfirm.ad.name}</strong> a{' '}
                  <strong className={statusConfirm.nextStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}>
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
