import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { HealthInfo } from '../shared/types.js';
import { warmAgyStatusCheck } from './agyAuth.js';
import { DEFAULT_MODELS, getConfiguredProviders, getDefaultProviderSelection } from './config.js';
import { stopAllGitWatchers } from './knowledge/gitWatcher.js';
import { chatRouter } from './routes/chat.js';
import { fsRouter } from './routes/fs.js';
import { sessionsRouter } from './routes/sessions.js';
import { settingsRouter } from './routes/settings.js';
import { visualsRouter } from './routes/visuals.js';
import { checkD2Available, isImageGenConfigured } from './tools/visualTools.js';

const LOCAL_ORIGIN_RE = /^http:\/\/(?:(?:[a-z0-9-]+\.)?localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;

export function resolveCorsOrigin(origin: string): string | null {
  const explicit = process.env.INFRA_PUBLIC_ORIGIN?.trim().replace(/\/+$/, '');
  if (explicit && origin === explicit) return origin;
  if (LOCAL_ORIGIN_RE.test(origin)) return origin;
  return null;
}

export function resolveBindHost(): string {
  return process.env.HOST?.trim() || '127.0.0.1';
}

function resolveClientDist(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist/client'),
    path.resolve(import.meta.dirname, '../../client'),
    path.resolve(import.meta.dirname, '../../dist/client'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ?? null;
}

export function createApp(): Hono {
  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => (origin ? resolveCorsOrigin(origin) : null),
    })
  );

  app.get('/api/health', async (c) => {
    const selection = getDefaultProviderSelection();
    const health: HealthInfo = {
      ok: true,
      defaultProvider: selection.provider,
      defaultModel: selection.model || DEFAULT_MODELS[selection.provider],
      defaultBaseUrl: selection.baseUrl,
      configuredProviders: getConfiguredProviders(),
      d2Available: await checkD2Available(),
      imageGenAvailable: isImageGenConfigured(),
      suggestedRepoPath: process.cwd(),
    };
    return c.json(health);
  });

  app.route('/api/sessions', sessionsRouter);
  app.route('/api/sessions', chatRouter);
  app.route('/api/render', visualsRouter);
  app.route('/api/fs', fsRouter);
  app.route('/api/settings', settingsRouter);

  // Serve built client assets in production if dist/client exists
  const clientDist = resolveClientDist();
  if (clientDist) {
    const staticRoot = path.relative(process.cwd(), clientDist) || '.';
    app.use('/*', serveStatic({ root: staticRoot }));
    app.get('*', serveStatic({ root: staticRoot, path: 'index.html' }));
  }

  return app;
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isDirectExecution) {
  const hostname = resolveBindHost();
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  warmAgyStatusCheck();
  const selection = getDefaultProviderSelection();
  const server = serve({ fetch: app.fetch, hostname, port }, () => {
    console.log(
      `[scavenger] Server listening on http://${hostname}:${port} (provider: ${selection.provider}, model: ${selection.model})`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[scavenger] Received ${signal}, shutting down gracefully...`);
    try {
      stopAllGitWatchers();
    } catch {
      // Ignore watcher cleanup errors during shutdown
    }
    server.close(() => {
      process.exit(0);
    });
    // Force exit if keep-alive sockets linger past 5s
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}
