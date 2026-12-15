import type { OrganicChannel, OrganicFormat, OrganicMediaItem } from '@/types/database.types';

/**
 * Combina caption + hashtags en el texto final que se publica en Facebook e Instagram.
 */
export function buildFullOrganicCaption(params: {
  caption: string;
  hashtags?: string | null;
}): string {
  const cleanCaption = params.caption.trim();
  const cleanTags = (params.hashtags || '').trim();
  if (!cleanTags) return cleanCaption;
  return `${cleanCaption}\n\n${cleanTags}`.trim();
}

export interface OrganicPublishValidation {
  valid: boolean;
  errors: string[];
  normalizedMedia: OrganicMediaItem[];
  fullCaption: string;
}

/**
 * Valida reglas reales de Meta Graph API v26.0 para publicación orgánica en Facebook e Instagram:
 * - Instagram SIEMPRE exige al menos 1 imagen o video HTTPS público (no acepta posts de solo texto).
 * - Carrusel requiere 2 a 10 elementos multimedia HTTPS.
 * - Reel/Video requiere 1 archivo de video HTTPS.
 * - Facebook soporta solo texto, 1 imagen, múltiples imágenes (carrusel/álbum) o 1 video.
 */
export function validateOrganicPublishInput(input: {
  channel: OrganicChannel;
  format: OrganicFormat;
  caption: string;
  hashtags?: string | null;
  mediaItems?: OrganicMediaItem[] | null;
}): OrganicPublishValidation {
  const errors: string[] = [];
  const fullCaption = buildFullOrganicCaption({
    caption: input.caption || '',
    hashtags: input.hashtags,
  });

  if (fullCaption.length < 3) {
    errors.push('Escribe un copy de al menos 3 caracteres antes de publicar.');
  }
  if (fullCaption.length > 2200 && (input.channel === 'instagram' || input.channel === 'both')) {
    errors.push(
      `El texto total (${fullCaption.length} caracteres) supera el límite oficial de Instagram (2,200 caracteres).`
    );
  }

  const normalizedMedia = (input.mediaItems || []).filter(
    (item) => typeof item?.url === 'string' && item.url.trim().startsWith('https://')
  );

  const needsInstagram = input.channel === 'instagram' || input.channel === 'both';

  if (input.format === 'text') {
    if (needsInstagram) {
      errors.push(
        'Instagram no permite publicaciones de solo texto. Cambia el canal a Facebook o adjunta una imagen/video.'
      );
    }
  } else if (input.format === 'single_image') {
    if (normalizedMedia.length < 1 || normalizedMedia[0].media_type !== 'image') {
      errors.push('El formato Imagen Estática requiere adjuntar al menos 1 imagen HTTPS válida.');
    }
  } else if (input.format === 'carousel') {
    if (normalizedMedia.length < 2 || normalizedMedia.length > 10) {
      errors.push('Un Carrusel requiere entre 2 y 10 elementos multimedia HTTPS.');
    }
  } else if (input.format === 'reel_video') {
    const firstVideo = normalizedMedia.find((m) => m.media_type === 'video');
    if (!firstVideo) {
      errors.push('El formato Reel / Video requiere adjuntar un archivo de video MP4/MOV válido.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalizedMedia,
    fullCaption,
  };
}
