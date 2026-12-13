import { describe, expect, it, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectProductionAppBaseUrl,
  validatePublicHttpsOrigin,
} from '@/lib/meta/supabase-cron';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('Supabase pg_cron URL validation & Vercel Hobby compatibility', () => {
  it('accepts valid HTTPS production origins and strips trailing paths/slashes', () => {
    expect(validatePublicHttpsOrigin('https://crm-rsd.vercel.app/')).toEqual({
      origin: 'https://crm-rsd.vercel.app',
    });
    expect(validatePublicHttpsOrigin('crm.rsdsolutions.lat/api/webhooks/meta')).toEqual({
      origin: 'https://crm.rsdsolutions.lat',
    });
  });

  it('rejects non-HTTPS, localhost, and private/metadata SSRF hosts', () => {
    expect(validatePublicHttpsOrigin('http://crm-rsd.vercel.app').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://localhost:3000').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://127.0.0.1').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://169.254.169.254').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://192.168.1.10').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://10.0.0.5').origin).toBeNull();
    expect(validatePublicHttpsOrigin('https://user:pass@crm-rsd.vercel.app').origin).toBeNull();
  });

  it('auto-detects production base URL from Vercel or META_REDIRECT_URI env vars', () => {
    delete process.env.APP_BASE_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'crm-rsd.vercel.app';
    expect(detectProductionAppBaseUrl()).toBe('https://crm-rsd.vercel.app');

    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    process.env.META_REDIRECT_URI = 'https://crm.rsdsolutions.lat/api/meta/oauth/callback';
    expect(detectProductionAppBaseUrl()).toBe('https://crm.rsdsolutions.lat');
  });

  it('keeps vercel.json 100% compatible with Vercel Hobby plan (no sub-daily crons)', () => {
    const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json');
    const parsed = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8')) as {
      crons?: Array<{ path: string; schedule: string }>;
    };
    const crons = parsed.crons ?? [];
    expect(crons.length).toBeLessThanOrEqual(2);
    for (const cron of crons) {
      const [minute, hour] = cron.schedule.trim().split(/\s+/);
      expect(minute).not.toContain('*');
      expect(minute).not.toContain('/');
      expect(hour).not.toContain('*');
      expect(hour).not.toContain('/');
    }
  });
});
