import { parentPort } from 'worker_threads';
import { pixelPairOf } from './change-box';
import { PixelPairAnswer, PixelPairJob } from './pixel-pair';
import { trace, tracedSync } from '../../trace-log';

parentPort?.on('message', ({ id, a, b, tracing }: PixelPairJob) => {
  let answer: PixelPairAnswer;
  const name = tracing ? `${tracing.name} pixel pair ${id}` : undefined;

  if (name && tracing) trace(`${name} worker queue and delivery ${Math.round(performance.now() - tracing.posted)} ms`);

  try {
    const compare = () => pixelPairOf(Buffer.from(a), Buffer.from(b));

    answer = { id, pair: name ? tracedSync(name, compare) : compare() };
  } catch (error) {
    answer = { id, error: error instanceof Error ? error.message : String(error) };
  }

  parentPort?.postMessage(answer);
});
