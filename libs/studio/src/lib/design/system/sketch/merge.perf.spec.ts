import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { calibrationMs, recordPerf, watchLongestBlock } from '../../perf.fixtures';
import { sketchDecisionAnswer } from '../../studio-api';
import { resolveProduct } from '../resolve-product';
import { createSketch, markSketchReady } from './sketch';

const heroCss =
  '.acme-hero {\n  background: var(--acme-surface);\n  min-width: 0;\n  transition: opacity var(--acme-fade);\n}\n';

const readySketchForMerge = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-merge-perf-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierrc'), '{ "singleQuote": true }');

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const created = createSketch({
    product,
    sketch: { layer: 'elements', name: 'hero' },
    variants: ['b'],
  });

  if (typeof created === 'string') throw new Error(created);

  writeFileSync(join(created.dir, 'b/elements/hero/hero.css'), heroCss);

  const ready = markSketchReady({ checkout: target, sketch: created });

  if (typeof ready === 'string') throw new Error(ready);

  return target;
};

describe('mergeSketch perf', { timeout: 60_000 }, () => {
  it('keeps the server thread answering while a Studio merge runs: no stall over 3 calibration units', async () => {
    const target = readySketchForMerge();
    const unitBefore = calibrationMs();
    const stop = watchLongestBlock();

    const answer = await sketchDecisionAnswer({
      target,
      url: new URL('http://localhost/?product=acme&sketch=elements/hero'),
      request: Object.assign(Readable.from([JSON.stringify({ kind: 'merge', variant: 'b' })]), {
        method: 'POST',
      }) as unknown as IncomingMessage,
    });

    const { longestMs, gc } = stop();
    const unitMs = Math.max(unitBefore, calibrationMs());
    const boundMs = unitMs * 3;

    recordPerf('merge-stall', { longestMs, boundMs, unitMs, gc });

    expect(answer).toEqual({ status: 200, body: { merged: ['elements/hero'] } });
    expect(readFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), 'utf8')).toBe(heroCss);
    expect(longestMs).toBeLessThan(boundMs);
  });
});
