import { afterEach, describe, expect, it } from 'vitest';
import { createApp, resolveBindHost, resolveCorsOrigin } from '../src/server/index.js';

describe('infra gateway integration helpers', () => {
  const originalHost = process.env.HOST;
  const originalPublicOrigin = process.env.INFRA_PUBLIC_ORIGIN;

  afterEach(() => {
    if (originalHost === undefined) {
      delete process.env.HOST;
    } else {
      process.env.HOST = originalHost;
    }
    if (originalPublicOrigin === undefined) {
      delete process.env.INFRA_PUBLIC_ORIGIN;
    } else {
      process.env.INFRA_PUBLIC_ORIGIN = originalPublicOrigin;
    }
  });

  describe('resolveBindHost', () => {
    it('defaults to 127.0.0.1 when HOST is unset or blank', () => {
      delete process.env.HOST;
      expect(resolveBindHost()).toBe('127.0.0.1');

      process.env.HOST = '   ';
      expect(resolveBindHost()).toBe('127.0.0.1');
    });

    it('respects the HOST environment variable', () => {
      process.env.HOST = '0.0.0.0';
      expect(resolveBindHost()).toBe('0.0.0.0');

      process.env.HOST = ' 127.0.0.1 ';
      expect(resolveBindHost()).toBe('127.0.0.1');
    });
  });

  describe('resolveCorsOrigin', () => {
    it('allows local and *.localhost origins', () => {
      delete process.env.INFRA_PUBLIC_ORIGIN;
      expect(resolveCorsOrigin('http://scavenger.localhost:8080')).toBe(
        'http://scavenger.localhost:8080'
      );
      expect(resolveCorsOrigin('http://localhost:5173')).toBe('http://localhost:5173');
      expect(resolveCorsOrigin('http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001');
    });

    it('rejects external origins', () => {
      delete process.env.INFRA_PUBLIC_ORIGIN;
      expect(resolveCorsOrigin('https://evil.example')).toBeNull();
      expect(resolveCorsOrigin('http://scavenger.evil.example')).toBeNull();
      expect(resolveCorsOrigin('http://localhost.evil.example')).toBeNull();
    });

    it('allows an explicit INFRA_PUBLIC_ORIGIN value', () => {
      process.env.INFRA_PUBLIC_ORIGIN = 'https://scavenger.internal.test/';
      expect(resolveCorsOrigin('https://scavenger.internal.test')).toBe(
        'https://scavenger.internal.test'
      );
    });
  });

  describe('/api/health endpoint', () => {
    it('returns HTTP 200 with ok: true and enforces local CORS', async () => {
      const app = createApp();

      const res = await app.request('/api/health', {
        headers: { Origin: 'http://scavenger.localhost:8080' },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('access-control-allow-origin')).toBe(
        'http://scavenger.localhost:8080'
      );
      const body = (await res.json()) as { ok: boolean; defaultProvider: string };
      expect(body.ok).toBe(true);
      expect(typeof body.defaultProvider).toBe('string');

      const rejectedRes = await app.request('/api/health', {
        headers: { Origin: 'https://evil.example' },
      });
      expect(rejectedRes.status).toBe(200);
      expect(rejectedRes.headers.get('access-control-allow-origin')).toBeNull();
    });
  });
});
