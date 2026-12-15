'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/utils/supabase/admin';
import { getVerifiedAuthContext, requireVerifiedAdmin } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import {
  uploadMetaAdImageToApi,
  uploadMetaAdVideoByUrlToApi,
} from '@/lib/meta/marketing-write';
import type { MarketingCreativeAsset } from '@/types/database.types';

const BUCKET_NAME = 'marketing-creatives';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB (subida directa a Supabase Storage)
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

function revalidateCreativePaths() {
  revalidatePath('/advertising/creativos');
  revalidatePath('/advertising/marketing');
  revalidatePath('/advertising/anuncios');
}

function getExtensionFromMime(mime: string, fallbackName: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
    case 'video/mp4':
      return 'mp4';
    case 'video/quicktime':
      return 'mov';
    case 'video/webm':
      return 'webm';
    default: {
      const ext = fallbackName.split('.').pop()?.toLowerCase() || 'png';
      return ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'mov', 'webm'].includes(ext) ? ext : 'png';
    }
  }
}

export async function listCreativeAssetsAction(): Promise<MarketingCreativeAsset[]> {
  const auth = await getVerifiedAuthContext();
  if (!auth || (auth.role !== 'admin' && auth.role !== 'comercial')) {
    throw new Error('Acceso no autorizado a la Biblioteca de Creativos.');
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('marketing_creative_assets')
    .select('*')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .order('ad_group_code', { ascending: true })
    .order('slide_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Error cargando creativos: ${error.message}`);
  }
  return (data || []) as MarketingCreativeAsset[];
}

/**
 * Paso 1 (Subida directa para imágenes y videos hasta 50 MB sin tocar el límite de 4.5 MB de Vercel).
 */
export async function createCreativeSignedUploadAction(input: {
  slotCode: string;
  mimeType: string;
  filename: string;
  fileSizeBytes: number;
}): Promise<{
  success: boolean;
  signedUrl?: string;
  token?: string;
  storagePath?: string;
  publicUrl?: string;
  mediaType?: 'image' | 'video';
  error?: string;
}> {
  await requireVerifiedAdmin();
  const slotCode = input.slotCode.trim();
  if (!slotCode || !/^[A-Za-z0-9_-]{2,80}$/.test(slotCode)) {
    return { success: false, error: 'Código de slot inválido.' };
  }

  const isVideo = ALLOWED_VIDEO_MIMES.has(input.mimeType);
  const isImage = ALLOWED_IMAGE_MIMES.has(input.mimeType);
  if (!isVideo && !isImage) {
    return {
      success: false,
      error: 'Formato no permitido. Usa PNG, JPG, WEBP para imágenes o MP4, MOV, WEBM para videos.',
    };
  }

  const maxAllowed = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (input.fileSizeBytes <= 0 || input.fileSizeBytes > maxAllowed) {
    return {
      success: false,
      error: isVideo
        ? 'El video supera el límite máximo permitido de 50 MB.'
        : 'La imagen supera el límite máximo permitido de 8 MB.',
    };
  }

  const ext = getExtensionFromMime(input.mimeType, input.filename);
  const storagePath = `${DEFAULT_WORKSPACE_KEY}/${slotCode}.${ext}`;
  const admin = createAdminClient();

  const { data: prev } = await admin
    .from('marketing_creative_assets')
    .select('storage_path')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('slot_code', slotCode)
    .maybeSingle();

  if (prev?.storage_path && prev.storage_path !== storagePath) {
    await admin.storage.from(BUCKET_NAME).remove([prev.storage_path]);
  }

  const { data, error } = await admin.storage
    .from(BUCKET_NAME)
    .createSignedUploadUrl(storagePath, { upsert: true });

  if (error || !data?.signedUrl) {
    return {
      success: false,
      error: `No se pudo preparar la subida a Storage: ${error?.message || 'desconocido'}`,
    };
  }

  const { data: pub } = admin.storage.from(BUCKET_NAME).getPublicUrl(storagePath);

  return {
    success: true,
    signedUrl: data.signedUrl,
    token: data.token,
    storagePath,
    publicUrl: pub.publicUrl,
    mediaType: isVideo ? 'video' : 'image',
  };
}

/**
 * Paso 2 (Tras subida directa a Supabase Storage): persiste el registro y sincroniza con Meta (/adimages o /advideos).
 */
export async function finalizeCreativeAssetAction(input: {
  slotCode: string;
  adGroupCode: string;
  adFormat: 'carousel_slide' | 'single_image' | 'video' | 'custom';
  mediaType: 'image' | 'video';
  slideOrder: number;
  title: string;
  dimensionsHint?: string | null;
  storagePath: string;
  publicUrl: string;
  durationSeconds?: number | null;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  notes?: string | null;
  syncToMeta?: boolean;
}): Promise<{
  success: boolean;
  asset?: MarketingCreativeAsset;
  metaSynced?: boolean;
  metaWarning?: string;
  error?: string;
}> {
  const auth = await requireVerifiedAdmin();
  const admin = createAdminClient();

  const versionedPublicUrl = `${input.publicUrl.split('?')[0]}?v=${Date.now()}`;
  const syncToMeta = input.syncToMeta !== false;

  let metaImageHash: string | null = null;
  let metaImageUrl: string | null = null;
  let metaVideoId: string | null = null;
  let thumbnailUrl: string | null = null;
  let metaSyncedAt: string | null = null;
  let metaWarning: string | undefined;

  if (syncToMeta) {
    if (input.mediaType === 'video') {
      const metaRes = await uploadMetaAdVideoByUrlToApi({
        actorUserId: auth.user.id,
        fileUrl: input.publicUrl.split('?')[0],
        title: input.title || input.slotCode,
      });
      if (metaRes.success && 'videoId' in metaRes && metaRes.videoId) {
        metaVideoId = metaRes.videoId;
        thumbnailUrl = metaRes.thumbnailUrl || null;
        metaSyncedAt = new Date().toISOString();
      } else {
        metaWarning =
          ('error' in metaRes && metaRes.error) ||
          'Video guardado en CRM, pero Meta aún no devolvió video_id. Puedes reintentar con "Subir a Meta".';
      }
    } else {
      const { data: blob, error: dlErr } = await admin.storage
        .from(BUCKET_NAME)
        .download(input.storagePath);
      if (!dlErr && blob) {
        const file = new File([blob], input.filename || `${input.slotCode}.png`, {
          type: input.mimeType || 'image/png',
        });
        const metaRes = await uploadMetaAdImageToApi({
          actorUserId: auth.user.id,
          file,
        });
        if (metaRes.success && 'imageHash' in metaRes && metaRes.imageHash) {
          metaImageHash = metaRes.imageHash;
          metaImageUrl = metaRes.imageUrl || null;
          metaSyncedAt = new Date().toISOString();
        } else {
          metaWarning =
            ('error' in metaRes && metaRes.error) ||
            'Imagen guardada en CRM, pero Meta no devolvió image_hash todavía.';
        }
      } else {
        metaWarning = 'Imagen guardada en Storage; usa "Subir a Meta" para sincronizar el hash.';
      }
    }
  }

  const { data: saved, error: dbErr } = await admin
    .from('marketing_creative_assets')
    .upsert(
      {
        workspace_key: DEFAULT_WORKSPACE_KEY,
        slot_code: input.slotCode.trim(),
        ad_group_code: input.adGroupCode.trim() || 'CUSTOM',
        ad_format: input.adFormat,
        media_type: input.mediaType,
        slide_order: Math.max(1, input.slideOrder || 1),
        title: input.title.trim() || input.slotCode.trim(),
        dimensions_hint: input.dimensionsHint || null,
        storage_path: input.storagePath,
        public_url: versionedPublicUrl,
        thumbnail_url: thumbnailUrl,
        duration_seconds: input.durationSeconds ?? null,
        filename: input.filename,
        mime_type: input.mimeType,
        file_size_bytes: input.fileSizeBytes,
        meta_image_hash: metaImageHash,
        meta_image_url: metaImageUrl,
        meta_video_id: metaVideoId,
        meta_synced_at: metaSyncedAt,
        notes: input.notes || null,
        uploaded_by: auth.user.id,
      },
      { onConflict: 'workspace_key,slot_code' }
    )
    .select('*')
    .single();

  if (dbErr) {
    return { success: false, error: `Archivo subido pero error guardando registro: ${dbErr.message}` };
  }

  revalidateCreativePaths();
  return {
    success: true,
    asset: saved as MarketingCreativeAsset,
    metaSynced: Boolean(metaImageHash || metaVideoId),
    metaWarning,
  };
}

export async function syncCreativeAssetToMetaAction(assetId: string): Promise<{
  success: boolean;
  imageHash?: string;
  videoId?: string;
  thumbnailUrl?: string | null;
  error?: string;
}> {
  const auth = await requireVerifiedAdmin();
  const admin = createAdminClient();

  const { data: asset, error: findErr } = await admin
    .from('marketing_creative_assets')
    .select('*')
    .eq('id', assetId)
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .maybeSingle();

  if (findErr || !asset) {
    return { success: false, error: 'Creativo no encontrado en el CRM.' };
  }

  if (asset.media_type === 'video' || ALLOWED_VIDEO_MIMES.has(asset.mime_type)) {
    const cleanUrl = String(asset.public_url || '').split('?')[0];
    const metaRes = await uploadMetaAdVideoByUrlToApi({
      actorUserId: auth.user.id,
      fileUrl: cleanUrl,
      title: asset.title || asset.slot_code,
    });
    if (!metaRes.success || !('videoId' in metaRes) || !metaRes.videoId) {
      return {
        success: false,
        error: ('error' in metaRes && metaRes.error) || 'Meta no devolvió video_id.',
      };
    }

    await admin
      .from('marketing_creative_assets')
      .update({
        meta_video_id: metaRes.videoId,
        thumbnail_url: metaRes.thumbnailUrl || asset.thumbnail_url || null,
        meta_synced_at: new Date().toISOString(),
      })
      .eq('id', asset.id);

    revalidateCreativePaths();
    return {
      success: true,
      videoId: metaRes.videoId,
      thumbnailUrl: metaRes.thumbnailUrl || null,
    };
  }

  const { data: blob, error: dlErr } = await admin.storage
    .from(BUCKET_NAME)
    .download(asset.storage_path);

  if (dlErr || !blob) {
    return {
      success: false,
      error: `No se pudo leer la imagen desde Storage: ${dlErr?.message || 'vacío'}`,
    };
  }

  const file = new File([blob], asset.filename || `${asset.slot_code}.png`, {
    type: asset.mime_type || 'image/png',
  });

  const metaRes = await uploadMetaAdImageToApi({
    actorUserId: auth.user.id,
    file,
  });

  if (!metaRes.success || !('imageHash' in metaRes) || !metaRes.imageHash) {
    return {
      success: false,
      error: ('error' in metaRes && metaRes.error) || 'Meta no devolvió image_hash.',
    };
  }

  await admin
    .from('marketing_creative_assets')
    .update({
      meta_image_hash: metaRes.imageHash,
      meta_image_url: metaRes.imageUrl || null,
      meta_synced_at: new Date().toISOString(),
    })
    .eq('id', asset.id);

  revalidateCreativePaths();
  return { success: true, imageHash: metaRes.imageHash };
}

export async function deleteCreativeAssetAction(assetId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  await requireVerifiedAdmin();
  const admin = createAdminClient();

  const { data: asset } = await admin
    .from('marketing_creative_assets')
    .select('id, storage_path')
    .eq('id', assetId)
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .maybeSingle();

  if (!asset) {
    return { success: false, error: 'Creativo no encontrado.' };
  }

  if (asset.storage_path) {
    await admin.storage.from(BUCKET_NAME).remove([asset.storage_path]);
  }

  const { error } = await admin.from('marketing_creative_assets').delete().eq('id', asset.id);
  if (error) {
    return { success: false, error: error.message };
  }

  revalidateCreativePaths();
  return { success: true };
}
