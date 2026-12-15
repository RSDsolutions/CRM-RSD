'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/utils/supabase/admin';
import { getVerifiedAuthContext, requireVerifiedAdmin } from '@/utils/auth/server-role';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { uploadMetaAdImageToApi } from '@/lib/meta/marketing-write';
import type { MarketingCreativeAsset } from '@/types/database.types';

const BUCKET_NAME = 'marketing-creatives';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function revalidateCreativePaths() {
  revalidatePath('/advertising/creativos');
  revalidatePath('/advertising/marketing');
  revalidatePath('/advertising/anuncios');
}

function getExtensionFromMime(mime: string, fallbackName: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg') return 'jpg';
  const ext = fallbackName.split('.').pop()?.toLowerCase() || 'png';
  return ['png', 'jpg', 'jpeg', 'webp'].includes(ext) ? ext : 'png';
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

export async function uploadCreativeAssetAction(formData: FormData): Promise<{
  success: boolean;
  asset?: MarketingCreativeAsset;
  metaSynced?: boolean;
  metaWarning?: string;
  error?: string;
}> {
  const auth = await requireVerifiedAdmin();
  const file = formData.get('file');
  const slotCode = String(formData.get('slotCode') || '').trim();
  const adGroupCode = String(formData.get('adGroupCode') || 'CUSTOM').trim();
  const adFormatRaw = String(formData.get('adFormat') || 'carousel_slide').trim();
  const slideOrder = Math.max(1, Number(formData.get('slideOrder') || 1) || 1);
  const title = String(formData.get('title') || slotCode || 'Creativo RSD').trim();
  const dimensionsHint = String(formData.get('dimensionsHint') || '').trim() || null;
  const notes = String(formData.get('notes') || '').trim() || null;
  const syncToMeta = String(formData.get('syncToMeta') || 'true') !== 'false';

  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: 'Selecciona un archivo de imagen válido (PNG, JPG o WEBP).' };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { success: false, error: 'La imagen supera el máximo permitido de 8 MB.' };
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { success: false, error: 'Formato no permitido. Usa PNG, JPG o WEBP.' };
  }
  if (!slotCode || !/^[A-Za-z0-9_-]{2,80}$/.test(slotCode)) {
    return { success: false, error: 'Código de slot inválido.' };
  }

  const adFormat: 'carousel_slide' | 'single_image' | 'custom' =
    adFormatRaw === 'single_image' || adFormatRaw === 'custom' ? adFormatRaw : 'carousel_slide';

  const ext = getExtensionFromMime(file.type, file.name);
  const storagePath = `${DEFAULT_WORKSPACE_KEY}/${slotCode}.${ext}`;
  const admin = createAdminClient();

  try {
    const buffer = Buffer.from(await file.arrayBuffer());

    // Si existía un archivo anterior con distinta extensión en ese mismo slot, limpiarlo
    const { data: prev } = await admin
      .from('marketing_creative_assets')
      .select('storage_path')
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('slot_code', slotCode)
      .maybeSingle();

    if (prev?.storage_path && prev.storage_path !== storagePath) {
      await admin.storage.from(BUCKET_NAME).remove([prev.storage_path]);
    }

    const { error: uploadErr } = await admin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadErr) {
      return { success: false, error: `Error guardando imagen en Storage: ${uploadErr.message}` };
    }

    const { data: pub } = admin.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
    const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;

    let metaImageHash: string | null = null;
    let metaImageUrl: string | null = null;
    let metaSyncedAt: string | null = null;
    let metaWarning: string | undefined;

    if (syncToMeta) {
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
          'Guardado en CRM, pero Meta no devolvió image_hash todavía. Puedes reintentar con "Subir a Meta".';
      }
    }

    const { data: saved, error: dbErr } = await admin
      .from('marketing_creative_assets')
      .upsert(
        {
          workspace_key: DEFAULT_WORKSPACE_KEY,
          slot_code: slotCode,
          ad_group_code: adGroupCode,
          ad_format: adFormat,
          slide_order: slideOrder,
          title,
          dimensions_hint: dimensionsHint,
          storage_path: storagePath,
          public_url: publicUrl,
          filename: file.name || `${slotCode}.${ext}`,
          mime_type: file.type,
          file_size_bytes: file.size,
          meta_image_hash: metaImageHash,
          meta_image_url: metaImageUrl,
          meta_synced_at: metaSyncedAt,
          notes,
          uploaded_by: auth.user.id,
        },
        { onConflict: 'workspace_key,slot_code' }
      )
      .select('*')
      .single();

    if (dbErr) {
      return { success: false, error: `Imagen subida pero error guardando registro: ${dbErr.message}` };
    }

    revalidateCreativePaths();
    return {
      success: true,
      asset: saved as MarketingCreativeAsset,
      metaSynced: Boolean(metaImageHash),
      metaWarning,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error inesperado subiendo creativo.',
    };
  }
}

export async function syncCreativeAssetToMetaAction(assetId: string): Promise<{
  success: boolean;
  imageHash?: string;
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

  const { error } = await admin
    .from('marketing_creative_assets')
    .delete()
    .eq('id', asset.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidateCreativePaths();
  return { success: true };
}
