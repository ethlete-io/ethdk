import { EventEmitter } from 'events';
import { IncomingMessage, ServerResponse } from 'http';
import { describe, expect, it } from 'vitest';
import { loopBlockLineOf, threadTimesOf, watchLoopBlocks } from './loop-block-watch';
import { timedPhase } from './phase-timing';

const busyFor = (ms: number) => {
  const end = performance.now() + ms;

  while (performance.now() < end);
};

describe('watchLoopBlocks', () => {
  it('logs one line for a block past the bound with its cpu time, open request and phase, and none without one', async () => {
    const lines: string[] = [];
    const server = new EventEmitter();
    const response = new EventEmitter();
    const stop = watchLoopBlocks({
      log: (line) => lines.push(line),
      server: server as unknown as Parameters<typeof watchLoopBlocks>[0]['server'],
      blockMs: 200,
      tickMs: 20,
    });

    server.emit(
      'request',
      { method: 'GET', url: '/__design/sketches?product=a' } as IncomingMessage,
      response as unknown as ServerResponse,
    );
    await new Promise((settle) => setTimeout(settle, 100));
    expect(lines).toEqual([]);

    timedPhase('busy-listing', () => busyFor(400));
    await new Promise((settle) => setTimeout(settle, 100));
    stop();

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^event loop blocked \d+ ms, main thread cpu \d+ ms, waiting for a cpu \d+ ms, major page faults \d+, gc \d+ x \d+ ms \(max \d+ ms\), requests GET \/__design\/sketches, phases busy-listing$/,
    );
    const blockedMs = Number(/blocked (\d+)/.exec(lines[0] ?? '')?.[1]);
    const cpuMs = Number(/cpu (\d+)/.exec(lines[0] ?? '')?.[1]);

    expect(blockedMs).toBeGreaterThanOrEqual(300);
    expect(cpuMs).toBeGreaterThan(0);
    expect(cpuMs).toBeLessThanOrEqual(blockedMs + 50);
  });

  it('reads the cpu time, run-queue wait and major faults of a captured /proc/thread-self', () => {
    expect(
      threadTimesOf(
        '13053210 8720 7\n',
        '219934 (MainThread) R 219933 219933 219933 0 -1 4194304 3477 0 5 0 1 0 0 0 20 0 7 0 5969912 1439703040 12487\n',
      ),
    ).toEqual({ cpuMs: 13.05321, runQueueMs: 0.00872, majorFaults: 5 });
    expect(threadTimesOf('', '')).toBeNull();
  });

  it('leaves out the run-queue wait and page faults where they are unknown', () => {
    expect(
      loopBlockLineOf({
        ms: 6301.4,
        cpuMs: 900,
        runQueueMs: null,
        majorFaults: null,
        gc: { count: 2, ms: 1200, maxMs: 1100 },
        requests: ['GET /__design/queue x2'],
        phases: [],
      }),
    ).toBe(
      'event loop blocked 6301 ms, main thread cpu 900 ms, gc 2 x 1200 ms (max 1100 ms), requests GET /__design/queue x2, phases none',
    );
  });
});
