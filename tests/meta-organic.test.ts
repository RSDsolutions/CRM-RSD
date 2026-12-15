import { describe, it, expect } from 'vitest';
import {
  buildFullOrganicCaption,
  validateOrganicPublishInput,
} from '@/lib/meta/organic-helpers';

describe('Meta Organic Social Publishing Validation (FB + IG v26.0)', () => {
  it('combines caption and hashtags cleanly', () => {
    expect(
      buildFullOrganicCaption({
        caption: 'Demo en 48h sin anticipo.',
        hashtags: '#RSDSolutions #Ecuador',
      })
    ).toBe('Demo en 48h sin anticipo.\n\n#RSDSolutions #Ecuador');
  });

  it('blocks text-only posts when Instagram is selected', () => {
    const res = validateOrganicPublishInput({
      channel: 'both',
      format: 'text',
      caption: 'Texto de prueba para redes sociales',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.join(' ')).toContain('Instagram no permite publicaciones de solo texto');
  });

  it('allows text-only posts when channel is Facebook only', () => {
    const res = validateOrganicPublishInput({
      channel: 'facebook',
      format: 'text',
      caption: '¿Sabías que entregamos tu sistema de citas en 72 horas a contraentrega?',
    });
    expect(res.valid).toBe(true);
  });

  it('requires 2-10 HTTPS media items for carousel and 1 video for reel_video', () => {
    const badCarousel = validateOrganicPublishInput({
      channel: 'both',
      format: 'carousel',
      caption: 'Carrusel educativo RSD',
      mediaItems: [{ url: 'https://cdn.example.com/1.jpg', media_type: 'image' }],
    });
    expect(badCarousel.valid).toBe(false);

    const goodReel = validateOrganicPublishInput({
      channel: 'instagram',
      format: 'reel_video',
      caption: 'Mira tu CRM en acción',
      mediaItems: [{ url: 'https://cdn.example.com/demo.mp4', media_type: 'video' }],
    });
    expect(goodReel.valid).toBe(true);
  });
});
