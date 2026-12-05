import { performance } from 'perf_hooks';
import { parentPort } from 'worker_threads';
import { threadCpuSinceStart, trace, tracedSync } from '../../trace-log';
import { cachedCheckOf } from './sketch-check-cache';
import { openSketchListingAt, ruleProblemsAt, SketchCheckRequest, SketchCheckResponse } from './sketch-checker';

const checkOf = cachedCheckOf(({ kind, ...request }: Omit<SketchCheckRequest, 'id'>) =>
  kind === 'rules' ? ruleProblemsAt(request) : openSketchListingAt(request),
);

trace(`sketch check worker loaded, ${threadCpuSinceStart()}`);

const answerOf = ({ id, ...request }: SketchCheckRequest): SketchCheckResponse => {
  const start = performance.now();

  trace(`sketch check worker job ${id} ${request.kind} ${request.product} runs`);

  try {
    const listing = tracedSync(`sketch check worker job ${id} ${request.kind} ${request.product} check`, () =>
      checkOf(request),
    );

    trace(
      `sketch check worker job ${id} ${request.kind} ${request.product} ran ${Math.round(performance.now() - start)} ms; thread ${threadCpuSinceStart()}`,
    );

    return typeof listing === 'string' ? { id, error: listing } : { id, result: listing };
  } catch (error) {
    return { id, error: error instanceof Error ? error.message : String(error) };
  }
};

parentPort?.on('message', (request: SketchCheckRequest) => parentPort?.postMessage(answerOf(request)));
