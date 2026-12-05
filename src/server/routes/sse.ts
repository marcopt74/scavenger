import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';

export interface SerializedSSEContext<TEvent extends { type: string }> {
  emit: (event: TEvent) => void;
  abortSignal: AbortSignal;
}

export function streamSerializedSSE<TEvent extends { type: string }>(
  c: Context,
  run: (ctx: SerializedSSEContext<TEvent>) => Promise<void>
): Response {
  return streamSSE(c, async (stream) => {
    const abortController = new AbortController();
    stream.onAbort(() => {
      abortController.abort();
    });

    let writeQueue: Promise<void> = Promise.resolve();

    const emit = (event: TEvent) => {
      writeQueue = writeQueue
        .then(() =>
          stream.writeSSE({
            event: event.type,
            data: JSON.stringify(event),
          })
        )
        .catch(() => {
          // Client disconnected
        });
    };

    try {
      await run({ emit, abortSignal: abortController.signal });
    } finally {
      await writeQueue;
    }
  });
}
