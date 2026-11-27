import request from 'supertest';
import app from '../src/app.js';
import {
  normalizeOrigin,
  getAllowedOrigins,
  isOriginAllowed,
  corsOptions,
} from '../src/config/cors.js';

describe('CORS Configuration & Preflight Handling', () => {
  const GITHUB_PAGES_ORIGIN = 'https://anukritisrivastava810-source.github.io';
  const DISALLOWED_ORIGIN = 'https://unauthorized-domain.com';

  describe('Preflight OPTIONS Handling', () => {
    it('handles OPTIONS preflight for GitHub Pages with 204 and CORS headers', async () => {
      const res = await request(app)
        .options('/api/v1/company/onboarding')
        .set('Origin', GITHUB_PAGES_ORIGIN)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'Content-Type, Authorization');

      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(GITHUB_PAGES_ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-methods']).toMatch(/POST/);
      expect(res.headers['access-control-allow-methods']).toMatch(/OPTIONS/);
      expect(res.headers['access-control-allow-headers']).toMatch(/Authorization/i);
      expect(res.headers['access-control-allow-headers']).toMatch(/Content-Type/i);
    });

    it('handles OPTIONS preflight for localhost with dynamic port', async () => {
      const localOrigin = 'http://localhost:5173';
      const res = await request(app)
        .options('/api/v1/auth/login')
        .set('Origin', localOrigin)
        .set('Access-Control-Request-Method', 'POST');

      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(localOrigin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('rejects OPTIONS preflight for disallowed origin with 403', async () => {
      const res = await request(app)
        .options('/api/v1/company/onboarding')
        .set('Origin', DISALLOWED_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/CORS policy/i);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('Direct HTTP Requests with Origin Header', () => {
    it('sets CORS headers on GET from GitHub Pages', async () => {
      const res = await request(app)
        .get('/health')
        .set('Origin', GITHUB_PAGES_ORIGIN);

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe(GITHUB_PAGES_ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-expose-headers']).toBe('Authorization');
    });

    it('sets CORS headers on requests from 127.0.0.1 emulator port', async () => {
      const emulatorOrigin = 'http://127.0.0.1:8080';
      const res = await request(app)
        .get('/health')
        .set('Origin', emulatorOrigin);

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe(emulatorOrigin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('allows requests with no Origin header (curl, mobile native, health checks)', async () => {
      const res = await request(app).get('/health');

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('OK');
    });

    it('rejects GET requests from disallowed origin with 403 and ApiError JSON', async () => {
      const res = await request(app)
        .get('/health')
        .set('Origin', DISALLOWED_ORIGIN);

      expect(res.statusCode).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('CORS policy: No access granted for this origin');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('normalizeOrigin Helper', () => {
    it('extracts origin and strips paths and trailing slashes', () => {
      expect(normalizeOrigin('https://anukritisrivastava810-source.github.io/RunwayIQ/'))
        .toBe('https://anukritisrivastava810-source.github.io');

      expect(normalizeOrigin('https://anukritisrivastava810-source.github.io/'))
        .toBe('https://anukritisrivastava810-source.github.io');

      expect(normalizeOrigin('http://localhost:3000/some/deep/path?query=1'))
        .toBe('http://localhost:3000');
    });

    it('preserves wildcard * without modification', () => {
      expect(normalizeOrigin('*')).toBe('*');
      expect(normalizeOrigin('  *  ')).toBe('*');
    });

    it('handles empty or malformed inputs cleanly', () => {
      expect(normalizeOrigin('')).toBe('');
      expect(normalizeOrigin(null)).toBe('');
      expect(normalizeOrigin('not-a-valid-url///')).toBe('not-a-valid-url');
    });
  });

  describe('isOriginAllowed Helper', () => {
    it('allows requests with undefined/null origin', () => {
      expect(isOriginAllowed(undefined)).toBe(true);
      expect(isOriginAllowed(null)).toBe(true);
      expect(isOriginAllowed('')).toBe(true);
    });

    it('allows GitHub Pages production origin', () => {
      expect(isOriginAllowed('https://anukritisrivastava810-source.github.io')).toBe(true);
    });

    it('allows localhost and 127.0.0.1 on various ports', () => {
      expect(isOriginAllowed('http://localhost')).toBe(true);
      expect(isOriginAllowed('http://localhost:3000')).toBe(true);
      expect(isOriginAllowed('http://localhost:5173')).toBe(true);
      expect(isOriginAllowed('http://127.0.0.1:8000')).toBe(true);
      expect(isOriginAllowed('https://localhost:8443')).toBe(true);
    });

    it('rejects suspicious lookalike domains', () => {
      expect(isOriginAllowed('http://localhost.attacker.com')).toBe(false);
      expect(isOriginAllowed('http://127.0.0.1.attacker.com')).toBe(false);
      expect(isOriginAllowed('https://attacker-github.io')).toBe(false);
    });

    it('allows any origin when wildcard * is present in allowed origins', () => {
      expect(isOriginAllowed('https://arbitrary-site.com', ['*'])).toBe(true);
    });
  });
});
