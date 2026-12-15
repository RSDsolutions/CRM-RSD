'use server';

import { revalidatePath } from 'next/cache';
import { getVerifiedAuthContext } from '@/utils/auth/server-role';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from '@/lib/meta/config';
import { publishOrganicPostToMeta, syncOrganicSocialInsights } from '@/lib/meta/organic-publish';
import type {
  OrganicChannel,
  OrganicFormat,
  OrganicMediaItem,
  OrganicPostStatus,
} from '@/types/database.types';

const BUCKET = 'marketing-creatives';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const ALLOWED_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEOS = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

async function requireAdmin() {
  const auth = await getVerifiedAuthContext();
  if (!auth) throw new Error('Sesión expirada. Inicia sesión nuevamente.');
  if (auth.role !== 'admin') {
    throw new Error('Solo el rol Administrador puede editar o publicar contenido orgánico.');
  }
  return auth;
}

function revalidateOrganicRoutes() {
  revalidatePath('/organic');
  revalidatePath('/organic/estrategia');
  revalidatePath('/organic/publicaciones');
  revalidatePath('/organic/metricas');
}

export async function createOrganicMediaSignedUploadAction(input: {
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}) {
  try {
    await requireAdmin();
    const isVideo = ALLOWED_VIDEOS.has(input.mimeType);
    const isImage = ALLOWED_IMAGES.has(input.mimeType);
    if (!isVideo && !isImage) {
      return {
        success: false,
        error: 'Formato no soportado. Usa PNG/JPG/WEBP (imágenes) o MP4/MOV/WEBM (videos).',
      };
    }
    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (input.fileSizeBytes <= 0 || input.fileSizeBytes > maxBytes) {
      return {
        success: false,
        error: isVideo
          ? 'El video supera el máximo permitido de 50 MB.'
          : 'La imagen supera el máximo permitido de 8 MB.',
      };
    }

    const cleanName = input.filename
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    const storagePath = `${DEFAULT_WORKSPACE_KEY}/organic/${Date.now()}_${cleanName}`;
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(storagePath);
    if (error || !data?.signedUrl) {
      return {
        success: false,
        error: error?.message || 'No se pudo generar URL de carga segura.',
      };
    }

    const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(storagePath);
    return {
      success: true,
      signedUrl: data.signedUrl,
      storagePath,
      publicUrl: pub.publicUrl,
      mediaType: (isVideo ? 'video' : 'image') as 'image' | 'video',
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error preparando subida multimedia.',
    };
  }
}

export async function saveOrganicPostAction(input: {
  id?: string;
  title: string;
  pillarId?: string | null;
  pillarCode?: string | null;
  channel: OrganicChannel;
  format: OrganicFormat;
  status: OrganicPostStatus;
  targetVertical?: string | null;
  weekNumber?: number | null;
  daySlot?: string | null;
  hook?: string | null;
  caption: string;
  hashtags?: string | null;
  ctaText?: string | null;
  visualBrief?: string | null;
  videoScript?: string | null;
  mediaItems?: OrganicMediaItem[];
  linkUrl?: string | null;
  scheduledFor?: string | null;
}) {
  try {
    const auth = await requireAdmin();
    if (!input.title.trim() || input.title.trim().length < 3) {
      return { success: false, error: 'El título debe tener al menos 3 caracteres.' };
    }

    const admin = createAdminClient();
    const payload = {
      workspace_key: DEFAULT_WORKSPACE_KEY,
      pillar_id: input.pillarId || null,
      pillar_code: input.pillarCode || null,
      title: input.title.trim(),
      channel: input.channel,
      format: input.format,
      status: input.status,
      target_vertical: input.targetVertical?.trim() || null,
      week_number: input.weekNumber ?? null,
      day_slot: input.daySlot?.trim() || null,
      hook: input.hook?.trim() || null,
      caption: input.caption.trim(),
      hashtags: input.hashtags?.trim() || null,
      cta_text: input.ctaText?.trim() || null,
      visual_brief: input.visualBrief?.trim() || null,
      video_script: input.videoScript?.trim() || null,
      media_items: input.mediaItems || [],
      link_url: input.linkUrl?.trim() || null,
      scheduled_for: input.scheduledFor || null,
    };

    if (input.id) {
      const { error } = await admin
        .from('organic_posts')
        .update(payload)
        .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
        .eq('id', input.id);
      if (error) return { success: false, error: error.message };
    } else {
      const { error } = await admin.from('organic_posts').insert([
        {
          ...payload,
          source: 'crm_manual',
          created_by: auth.user.id,
        },
      ]);
      if (error) return { success: false, error: error.message };
    }

    revalidateOrganicRoutes();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error guardando publicación orgánica.',
    };
  }
}

export async function deleteOrganicPostAction(postId: string) {
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const { error } = await admin
      .from('organic_posts')
      .delete()
      .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
      .eq('id', postId);
    if (error) return { success: false, error: error.message };
    revalidateOrganicRoutes();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error eliminando publicación.',
    };
  }
}

export async function publishOrganicPostNowAction(postId: string) {
  try {
    const auth = await requireAdmin();
    const res = await publishOrganicPostToMeta({
      actorUserId: auth.user.id,
      postId,
    });
    revalidateOrganicRoutes();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error publicando en redes sociales.',
    };
  }
}

export async function syncOrganicInsightsAction() {
  try {
    await requireAdmin();
    const res = await syncOrganicSocialInsights();
    revalidateOrganicRoutes();
    return res;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error sincronizando métricas orgánicas.',
    };
  }
}
