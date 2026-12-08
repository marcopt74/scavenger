import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchHealth,
  fetchJsonSafe,
  renderD2Diagram,
  streamChatTurn,
  streamSessionInit,
} from '../src/client/api/client.js';
import { consumeSSEStream } from '../src/client/api/sse.js';
import { createApp } from '../src/server/index.js';
import type { SSEEvent, ScanSSEEvent } from '../src/shared/types.js';

function streamFromChunks(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('Client API contracts & HTTP route edge validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('handles non-JSON proxy error pages (e.g. 502 HTML) without throwing SyntaxError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html><body>502 Bad Gateway</body></html>', { status: 502 }))
    );

    const parsed = await fetchJsonSafe('/api/health');
    expect(parsed.res.status).toBe(502);
    expect(parsed.data).toBeNull();

    await expect(fetchHealth()).rejects.toThrow('Health check failed (502)');

    const d2 = await renderD2Diagram('a -> b');
    expect(d2.ok).toBe(false);
    expect(d2.error).toContain('502');
  });

  it('parses SSE frames split arbitrarily across network chunks and ignores malformed frames', async () => {
    const received: Array<{ type: string; value?: number }> = [];
    const body = streamFromChunks([
      'event: tick\ndata: {"type":"tick",',
      '"value":1}\r\n\r\ndata: {not-json}\n\n',
      'data: {"type":"done","value":2}',
    ]);

    await consumeSSEStream<{ type: string; value?: number }>(body, (ev) => received.push(ev));
    expect(received).toEqual([
      { type: 'tick', value: 1 },
      { type: 'done', value: 2 },
    ]);
  });

  it('forwards AbortSignal in streamChatTurn and streams real server SSE end-to-end', async () => {
    const app = createApp();
    const receivedSignals: Array<AbortSignal | undefined> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        receivedSignals.push(init?.signal ?? undefined);
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        return app.request(url, init);
      })
    );

    const scanEvents: ScanSSEEvent[] = [];
    const session = await streamSessionInit(
      process.cwd(),
      (ev) => scanEvents.push(ev),
      { provider: 'demo', model: 'local-grounded-demo' }
    );

    expect(session.id).toBeTruthy();
    expect(scanEvents.some((e) => e.type === 'scan-complete')).toBe(true);

    const controller = new AbortController();
    const chatEvents: SSEEvent[] = [];
    await streamChatTurn(
      session.id,
      'Give me a quick overview',
      (ev) => chatEvents.push(ev),
      { provider: 'demo', model: 'local-grounded-demo' },
      controller.signal
    );

    expect(receivedSignals[receivedSignals.length - 1]).toBe(controller.signal);
    expect(chatEvents.some((e) => e.type === 'done')).toBe(true);
  });

  it('rejects invalid baseUrl on POST /api/settings/test and invalid format on GET /api/sessions/:id/export', async () => {
    const app = createApp();

    const badCompat = await app.request('/api/settings/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai-compatible',
        baseUrl: 'javascript:alert(1)',
      }),
    });
    expect(badCompat.status).toBe(400);

    const badCopilot = await app.request('/api/settings/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'copilot',
        baseUrl: 'not a valid domain!!!',
      }),
    });
    expect(badCopilot.status).toBe(400);

    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        repoPath: process.cwd(),
        provider: { provider: 'demo', model: 'local-grounded-demo' },
      }),
    });
    expect(createRes.status).toBe(201);
    const { session } = (await createRes.json()) as { session: { id: string } };

    const badExport = await app.request(`/api/sessions/${session.id}/export?format=pdf`);
    expect(badExport.status).toBe(400);
  });
});
