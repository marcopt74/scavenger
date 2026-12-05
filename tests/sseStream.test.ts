import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { consumeSSEStream } from '../src/client/api/sse.js';
import { streamSerializedSSE } from '../src/server/routes/sse.js';

function streamFromChunks(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('shared SSE streaming helpers', () => {
  it('parses CRLF frames, chunk-split frames, and flushes trailing frame at EOF without blank line', async () => {
    const body = streamFromChunks([
      'event: text-delta\r\ndata: {"type":"text-delta","delta":"hel',
      'lo"}\r\n\r\n',
      'data: not-valid-json\n\n',
      'event: done\ndata: {"type":"done","ok":true}',
    ]);

    const events: Array<{ type: string; delta?: string; ok?: boolean }> = [];
    await consumeSSEStream(body, (ev: { type: string; delta?: string; ok?: boolean }) => {
      events.push(ev);
    });

    expect(events).toEqual([
      { type: 'text-delta', delta: 'hello' },
      { type: 'done', ok: true },
    ]);
  });

  it('flushes all queued server SSE frames before closing the HTTP stream', async () => {
    const app = new Hono();
    app.get('/events', (c) =>
      streamSerializedSSE<{ type: string; seq: number }>(c, async ({ emit }) => {
        emit({ type: 'step', seq: 1 });
        emit({ type: 'step', seq: 2 });
        emit({ type: 'done', seq: 3 });
      })
    );

    const res = await app.request('/events');
    expect(res.status).toBe(200);
    expect(res.body).not.toBeNull();

    const received: Array<{ type: string; seq: number }> = [];
    await consumeSSEStream(res.body!, (ev: { type: string; seq: number }) => {
      received.push(ev);
    });

    expect(received).toEqual([
      { type: 'step', seq: 1 },
      { type: 'step', seq: 2 },
      { type: 'done', seq: 3 },
    ]);
  });
});
