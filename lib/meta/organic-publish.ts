import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { DEFAULT_WORKSPACE_KEY } from './config';
import { metaGraphRequest, MetaGraphApiError } from './graph-client';
import { getActiveConnectionWithToken, getPageAccessToken } from './tokens';
import { sanitizeForLog } from './hashing';
import { validateOrganicPublishInput } from './organic-helpers';
import type { OrganicMediaItem, OrganicPost } from '@/types/database.types';

async function resolveOrganicContext(workspaceKey = DEFAULT_WORKSPACE_KEY) {
  const active = await getActiveConnectionWithToken(workspaceKey);
  if (!active) {
    throw new Error(
      'No existe una conexión activa con Meta. Conéctala primero en /advertising/integraciones.'
    );
  }

  const admin = createAdminClient();
  const [{ data: settings }, { data: assets }] = await Promise.all([
    admin
      .from('meta_capi_settings')
      .select('allow_meta_writes')
      .eq('workspace_key', workspaceKey)
      .maybeSingle(),
    admin
      .from('meta_assets')
      .select('id, asset_type, meta_asset_id, name, metadata')
      .eq('workspace_key', workspaceKey),
  ]);

  const pageAsset = (assets || []).find((a) => a.asset_type === 'page');
  const igAsset = (assets || []).find((a) => a.asset_type === 'instagram_account');

  const pageId = pageAsset?.meta_asset_id || null;
  const igUserId =
    igAsset?.meta_asset_id ||
    ((pageAsset?.metadata as Record<string, unknown> | null)?.instagram_business_account_id as
      | string
      | undefined) ||
    null;

  const pageTokenInfo = pageId ? await getPageAccessToken(pageId, workspaceKey) : null;
  const scopes = active.connection.granted_scopes || [];

  return {
    admin,
    active,
    allowMetaWrites: settings?.allow_meta_writes !== false,
    pageId,
    pageName: pageAsset?.name || 'Página de Facebook',
    pageToken: pageTokenInfo?.token || active.accessToken,
    igUserId,
    igUsername: igAsset?.name || 'Instagram Business',
    canPublishFacebook: Boolean(pageId) && (scopes.length === 0 || scopes.includes('pages_manage_posts')),
    canPublishInstagram:
      Boolean(igUserId) && (scopes.length === 0 || scopes.includes('instagram_content_publish')),
  };
}

function formatOrganicError(err: unknown): string {
  if (err instanceof MetaGraphApiError) {
    const codePart = err.code ? ` (Meta code ${err.code}${err.subcode ? `/${err.subcode}` : ''})` : '';
    return sanitizeForLog(`${err.message}${codePart}`);
  }
  return sanitizeForLog(err instanceof Error ? err.message : 'Error publicando contenido en Meta.');
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIgContainerReady(containerId: string, accessToken: string, maxAttempts = 12) {
  for (let i = 0; i < maxAttempts; i++) {
    const check = await metaGraphRequest<{ status_code?: string; status?: string }>(`/${containerId}`, {
      method: 'GET',
      accessToken,
      params: { fields: 'status_code,status' },
      timeoutMs: 12_000,
    });
    const code = check.data?.status_code;
    if (code === 'FINISHED' || code === 'PUBLISHED') return;
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Instagram rechazó el contenedor multimedia (${check.data?.status || code}).`);
    }
    await sleep(3000);
  }
  throw new Error(
    'Instagram sigue procesando el archivo multimedia (timeout). Intenta publicar de nuevo en unos segundos.'
  );
}

/**
 * Publica contenido orgánico en la Página de Facebook conectada usando Meta Graph API v26.0.
 */
async function publishToFacebookPage(params: {
  pageId: string;
  pageToken: string;
  format: OrganicPost['format'];
  fullCaption: string;
  mediaItems: OrganicMediaItem[];
  linkUrl?: string | null;
  title?: string;
}): Promise<{ postId: string; permalink: string | null }> {
  let postId = '';

  if (params.format === 'text') {
    const body: Record<string, unknown> = { message: params.fullCaption };
    if (params.linkUrl?.trim()) body.link = params.linkUrl.trim();
    const res = await metaGraphRequest<{ id?: string }>(`/${params.pageId}/feed`, {
      method: 'POST',
      accessToken: params.pageToken,
      body,
      timeoutMs: 25_000,
    });
    postId = res.data?.id || '';
  } else if (params.format === 'single_image') {
    const res = await metaGraphRequest<{ id?: string; post_id?: string }>(`/${params.pageId}/photos`, {
      method: 'POST',
      accessToken: params.pageToken,
      body: {
        url: params.mediaItems[0].url,
        caption: params.fullCaption,
        published: true,
      },
      timeoutMs: 30_000,
    });
    postId = res.data?.post_id || res.data?.id || '';
  } else if (params.format === 'carousel') {
    const attachedMedia: Array<{ media_fbid: string }> = [];
    for (let i = 0; i < params.mediaItems.length; i++) {
      const item = params.mediaItems[i];
      if (item.media_type !== 'image') continue;
      const photoRes = await metaGraphRequest<{ id?: string }>(`/${params.pageId}/photos`, {
        method: 'POST',
        accessToken: params.pageToken,
        body: {
          url: item.url,
          published: false,
        },
        timeoutMs: 25_000,
      });
      if (photoRes.data?.id) {
        attachedMedia.push({ media_fbid: photoRes.data.id });
      }
    }
    if (attachedMedia.length === 0) {
      throw new Error('No se pudieron subir imágenes válidas para el carrusel en Facebook.');
    }
    const feedRes = await metaGraphRequest<{ id?: string }>(`/${params.pageId}/feed`, {
      method: 'POST',
      accessToken: params.pageToken,
      body: {
        message: params.fullCaption,
        attached_media: attachedMedia,
      },
      timeoutMs: 30_000,
    });
    postId = feedRes.data?.id || '';
  } else if (params.format === 'reel_video') {
    const video = params.mediaItems.find((m) => m.media_type === 'video') || params.mediaItems[0];
    const vidRes = await metaGraphRequest<{ id?: string }>(`/${params.pageId}/videos`, {
      method: 'POST',
      accessToken: params.pageToken,
      body: {
        file_url: video.url,
        description: params.fullCaption,
        title: (params.title || 'RSD Solutions').slice(0, 100),
      },
      timeoutMs: 45_000,
    });
    postId = vidRes.data?.id || '';
  }

  if (!postId) {
    throw new Error('Facebook no devolvió un ID de publicación confirmado.');
  }

  let permalink: string | null = null;
  try {
    const metaInfo = await metaGraphRequest<{ permalink_url?: string }>(`/${postId}`, {
      method: 'GET',
      accessToken: params.pageToken,
      params: { fields: 'permalink_url' },
      timeoutMs: 10_000,
    });
    const rawPermalink = metaInfo.data?.permalink_url || null;
    permalink = rawPermalink
      ? rawPermalink.startsWith('http')
        ? rawPermalink
        : `https://www.facebook.com${rawPermalink.startsWith('/') ? '' : '/'}${rawPermalink}`
      : `https://www.facebook.com/${postId}`;
  } catch {
    permalink = `https://www.facebook.com/${postId}`;
  }

  return { postId, permalink };
}

/**
 * Publica contenido orgánico en la Cuenta de Instagram Business conectada (IG Graph Container API v26.0).
 */
async function publishToInstagramBusiness(params: {
  igUserId: string;
  accessToken: string;
  format: OrganicPost['format'];
  fullCaption: string;
  mediaItems: OrganicMediaItem[];
}): Promise<{ mediaId: string; permalink: string | null }> {
  let creationId = '';

  if (params.format === 'single_image') {
    const containerRes = await metaGraphRequest<{ id?: string }>(`/${params.igUserId}/media`, {
      method: 'POST',
      accessToken: params.accessToken,
      body: {
        image_url: params.mediaItems[0].url,
        caption: params.fullCaption,
      },
      timeoutMs: 30_000,
    });
    creationId = containerRes.data?.id || '';
  } else if (params.format === 'carousel') {
    const childIds: string[] = [];
    for (let i = 0; i < params.mediaItems.length; i++) {
      const item = params.mediaItems[i];
      const childBody: Record<string, unknown> = {
        is_carousel_item: true,
      };
      if (item.media_type === 'video') {
        childBody.media_type = 'VIDEO';
        childBody.video_url = item.url;
      } else {
        childBody.image_url = item.url;
      }
      const childRes = await metaGraphRequest<{ id?: string }>(`/${params.igUserId}/media`, {
        method: 'POST',
        accessToken: params.accessToken,
        body: childBody,
        timeoutMs: 30_000,
      });
      if (!childRes.data?.id) {
        throw new Error(`Instagram no creó el contenedor del elemento #${i + 1} del carrusel.`);
      }
      if (item.media_type === 'video') {
        await waitForIgContainerReady(childRes.data.id, params.accessToken);
      }
      childIds.push(childRes.data.id);
    }

    const parentRes = await metaGraphRequest<{ id?: string }>(`/${params.igUserId}/media`, {
      method: 'POST',
      accessToken: params.accessToken,
      body: {
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        caption: params.fullCaption,
      },
      timeoutMs: 30_000,
    });
    creationId = parentRes.data?.id || '';
  } else if (params.format === 'reel_video') {
    const video = params.mediaItems.find((m) => m.media_type === 'video') || params.mediaItems[0];
    const reelRes = await metaGraphRequest<{ id?: string }>(`/${params.igUserId}/media`, {
      method: 'POST',
      accessToken: params.accessToken,
      body: {
        media_type: 'REELS',
        video_url: video.url,
        caption: params.fullCaption,
        share_to_feed: true,
      },
      timeoutMs: 45_000,
    });
    creationId = reelRes.data?.id || '';
    if (creationId) {
      await waitForIgContainerReady(creationId, params.accessToken, 15);
    }
  } else {
    throw new Error('Instagram no soporta publicaciones de solo texto.');
  }

  if (!creationId) {
    throw new Error('Instagram no devolvió un creation_id válido.');
  }

  const publishRes = await metaGraphRequest<{ id?: string }>(`/${params.igUserId}/media_publish`, {
    method: 'POST',
    accessToken: params.accessToken,
    body: { creation_id: creationId },
    timeoutMs: 30_000,
  });

  const mediaId = publishRes.data?.id || '';
  if (!mediaId) {
    throw new Error('Instagram no confirmó la publicación del contenedor.');
  }

  let permalink: string | null = null;
  try {
    const info = await metaGraphRequest<{ permalink?: string }>(`/${mediaId}`, {
      method: 'GET',
      accessToken: params.accessToken,
      params: { fields: 'permalink' },
      timeoutMs: 10_000,
    });
    permalink = info.data?.permalink || null;
  } catch {
    permalink = null;
  }

  return { mediaId, permalink };
}

/**
 * Publica un registro de `organic_posts` en Facebook, Instagram o ambos,
 * registrando auditoría inmutable y actualizando estado real según respuesta confirmada de Meta.
 */
export async function publishOrganicPostToMeta(params: {
  actorUserId: string;
  postId: string;
}) {
  const ctx = await resolveOrganicContext();
  if (!ctx.allowMetaWrites) {
    return {
      success: false,
      error:
        'Las escrituras hacia Meta están desactivadas en /advertising/configuracion. Actívalas para publicar contenido.',
    };
  }

  const { data: postRow } = await ctx.admin
    .from('organic_posts')
    .select('*')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY)
    .eq('id', params.postId)
    .maybeSingle();

  if (!postRow) {
    return { success: false, error: 'Publicación orgánica no encontrada.' };
  }

  const post = postRow as unknown as OrganicPost;
  const validation = validateOrganicPublishInput({
    channel: post.channel,
    format: post.format,
    caption: post.caption,
    hashtags: post.hashtags,
    mediaItems: post.media_items,
  });

  if (!validation.valid) {
    return { success: false, error: validation.errors.join(' ') };
  }

  const publishFb = post.channel === 'facebook' || post.channel === 'both';
  const publishIg = post.channel === 'instagram' || post.channel === 'both';

  let fbPostId = post.fb_post_id;
  let fbPermalink = post.fb_permalink;
  let fbError: string | null = null;

  let igMediaId = post.ig_media_id;
  let igPermalink = post.ig_permalink;
  let igError: string | null = null;

  if (publishFb && !fbPostId) {
    if (!ctx.canPublishFacebook || !ctx.pageId) {
      fbError = 'Falta Página de Facebook conectada o permiso pages_manage_posts.';
    } else {
      try {
        const res = await publishToFacebookPage({
          pageId: ctx.pageId,
          pageToken: ctx.pageToken,
          format: post.format,
          fullCaption: validation.fullCaption,
          mediaItems: validation.normalizedMedia,
          linkUrl: post.link_url,
          title: post.title,
        });
        fbPostId = res.postId;
        fbPermalink = res.permalink;
      } catch (err) {
        fbError = formatOrganicError(err);
      }
    }
  }

  if (publishIg && !igMediaId) {
    if (!ctx.canPublishInstagram || !ctx.igUserId) {
      igError = 'Falta cuenta de Instagram Business vinculada o permiso instagram_content_publish.';
    } else {
      try {
        const res = await publishToInstagramBusiness({
          igUserId: ctx.igUserId,
          accessToken: ctx.active.accessToken,
          format: post.format,
          fullCaption: validation.fullCaption,
          mediaItems: validation.normalizedMedia,
        });
        igMediaId = res.mediaId;
        igPermalink = res.permalink;
      } catch (err) {
        igError = formatOrganicError(err);
      }
    }
  }

  const fbOk = !publishFb || Boolean(fbPostId);
  const igOk = !publishIg || Boolean(igMediaId);
  const anyPublished = Boolean(fbPostId) || Boolean(igMediaId);

  const nextStatus: OrganicPost['status'] =
    fbOk && igOk ? 'publicado' : anyPublished ? 'parcial' : 'error';

  await ctx.admin
    .from('organic_posts')
    .update({
      status: nextStatus,
      published_at: anyPublished ? post.published_at || new Date().toISOString() : null,
      fb_post_id: fbPostId,
      fb_permalink: fbPermalink,
      fb_publish_error: fbError,
      ig_media_id: igMediaId,
      ig_permalink: igPermalink,
      ig_publish_error: igError,
    })
    .eq('id', post.id);

  await ctx.admin.from('meta_write_audit_logs').insert([
    {
      workspace_key: DEFAULT_WORKSPACE_KEY,
      actor_user_id: params.actorUserId,
      action_type: 'publish_organic_post',
      entity_type: 'organic_post',
      target_meta_id: fbPostId || igMediaId || null,
      entity_name: post.title,
      after_state: {
        channel: post.channel,
        format: post.format,
        status: nextStatus,
        fb_post_id: fbPostId,
        ig_media_id: igMediaId,
      },
      meta_response: { fb_permalink: fbPermalink, ig_permalink: igPermalink },
      status: nextStatus === 'error' ? 'failed' : 'succeeded',
      error_message: [fbError, igError].filter(Boolean).join(' | ') || null,
    },
  ]);

  if (nextStatus === 'error') {
    return {
      success: false,
      error: [fbError && `Facebook: ${fbError}`, igError && `Instagram: ${igError}`]
        .filter(Boolean)
        .join(' · '),
    };
  }

  return {
    success: true,
    status: nextStatus,
    fbPostId,
    fbPermalink,
    igMediaId,
    igPermalink,
    warning:
      nextStatus === 'parcial'
        ? [fbError && `Facebook falló: ${fbError}`, igError && `Instagram falló: ${igError}`]
            .filter(Boolean)
            .join(' · ')
        : undefined,
  };
}

/**
 * Sincroniza publicaciones recientes y métricas orgánicas reales desde Facebook Page e Instagram Business.
 */
export async function syncOrganicSocialInsights() {
  const ctx = await resolveOrganicContext();
  const nowIso = new Date().toISOString();
  let fbCount = 0;
  let igCount = 0;
  const errors: string[] = [];

  // Mapear posts locales por fb_post_id / ig_media_id para enlazarlos automáticamente
  const { data: localPosts } = await ctx.admin
    .from('organic_posts')
    .select('id, fb_post_id, ig_media_id')
    .eq('workspace_key', DEFAULT_WORKSPACE_KEY);

  const fbMap = new Map<string, string>();
  const igMap = new Map<string, string>();
  for (const lp of localPosts || []) {
    if (lp.fb_post_id) fbMap.set(lp.fb_post_id, lp.id);
    if (lp.ig_media_id) igMap.set(lp.ig_media_id, lp.id);
  }

  if (ctx.pageId) {
    try {
      const fbRes = await metaGraphRequest<{
        data?: Array<{
          id: string;
          message?: string;
          created_time?: string;
          permalink_url?: string;
          full_picture?: string;
          shares?: { count?: number };
          likes?: { summary?: { total_count?: number } };
          comments?: { summary?: { total_count?: number } };
        }>;
      }>(`/${ctx.pageId}/posts`, {
        method: 'GET',
        accessToken: ctx.pageToken,
        params: {
          fields:
            'id,message,created_time,permalink_url,full_picture,shares,likes.summary(true),comments.summary(true)',
          limit: 25,
        },
        timeoutMs: 20_000,
      });

      const rows = (fbRes.data?.data || []).map((p) => ({
        workspace_key: DEFAULT_WORKSPACE_KEY,
        platform: 'facebook' as const,
        external_post_id: p.id,
        organic_post_id: fbMap.get(p.id) || null,
        media_type: p.full_picture ? 'PHOTO_OR_VIDEO' : 'TEXT',
        caption_preview: (p.message || '').slice(0, 280),
        permalink: p.permalink_url || null,
        thumbnail_url: p.full_picture || null,
        published_at: p.created_time || null,
        likes_count: p.likes?.summary?.total_count ?? 0,
        comments_count: p.comments?.summary?.total_count ?? 0,
        shares_count: p.shares?.count ?? 0,
        raw_metrics: p,
        last_synced_at: nowIso,
      }));

      if (rows.length > 0) {
        await ctx.admin
          .from('organic_social_snapshots')
          .upsert(rows, { onConflict: 'workspace_key,platform,external_post_id' });
        fbCount = rows.length;
      }
    } catch (err) {
      errors.push(`Facebook: ${formatOrganicError(err)}`);
    }
  }

  if (ctx.igUserId) {
    try {
      const igRes = await metaGraphRequest<{
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          permalink?: string;
          media_url?: string;
          thumbnail_url?: string;
          timestamp?: string;
          like_count?: number;
          comments_count?: number;
        }>;
      }>(`/${ctx.igUserId}/media`, {
        method: 'GET',
        accessToken: ctx.active.accessToken,
        params: {
          fields:
            'id,caption,media_type,permalink,media_url,thumbnail_url,timestamp,like_count,comments_count',
          limit: 25,
        },
        timeoutMs: 20_000,
      });

      const rows = (igRes.data?.data || []).map((m) => ({
        workspace_key: DEFAULT_WORKSPACE_KEY,
        platform: 'instagram' as const,
        external_post_id: m.id,
        organic_post_id: igMap.get(m.id) || null,
        media_type: m.media_type || 'IMAGE',
        caption_preview: (m.caption || '').slice(0, 280),
        permalink: m.permalink || null,
        thumbnail_url: m.thumbnail_url || m.media_url || null,
        published_at: m.timestamp || null,
        likes_count: m.like_count ?? 0,
        comments_count: m.comments_count ?? 0,
        shares_count: 0,
        raw_metrics: m,
        last_synced_at: nowIso,
      }));

      if (rows.length > 0) {
        await ctx.admin
          .from('organic_social_snapshots')
          .upsert(rows, { onConflict: 'workspace_key,platform,external_post_id' });
        igCount = rows.length;
      }
    } catch (err) {
      errors.push(`Instagram: ${formatOrganicError(err)}`);
    }
  }

  return {
    success: errors.length === 0 || fbCount > 0 || igCount > 0,
    fbCount,
    igCount,
    errors,
  };
}

export async function getOrganicConnectionSummary() {
  try {
    const ctx = await resolveOrganicContext();
    return {
      connected: true,
      allowMetaWrites: ctx.allowMetaWrites,
      pageId: ctx.pageId,
      pageName: ctx.pageName,
      canPublishFacebook: ctx.canPublishFacebook,
      igUserId: ctx.igUserId,
      igUsername: ctx.igUsername,
      canPublishInstagram: ctx.canPublishInstagram,
    };
  } catch {
    return {
      connected: false,
      allowMetaWrites: false,
      pageId: null,
      pageName: null,
      canPublishFacebook: false,
      igUserId: null,
      igUsername: null,
      canPublishInstagram: false,
    };
  }
}
