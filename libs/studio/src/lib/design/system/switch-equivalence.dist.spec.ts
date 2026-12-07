import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../design-config';
import { resolveProduct } from './resolve-product';
import { listSketches, Sketch } from './sketch/sketch';
import { switchEquivalenceLinesOf, switchEquivalenceRun } from './switch-equivalence';

const REPO = resolve(__dirname, '../../../../../..');

/**
 * Draws the switch conversion of an open sketch pixel for pixel against the old part, for `SWITCH_EQUIVALENCE` as
 * `<product>:<sketch target>`, and writes one line per state to `SWITCH_EQUIVALENCE_LOG` when set.
 */
describe('the switch conversion of an open sketch', () => {
  it('draws every old state as equal, different or unmatched', async () => {
    const [name = 'sdk', target = 'components/button@switches'] = (
      process.env['SWITCH_EQUIVALENCE'] ?? 'sdk:components/button@switches'
    ).split(':');
    const config = readConfig(REPO);
    const entry = config?.products?.[name];

    if (!config || !entry) throw new Error(`${REPO} has no design product ${name}`);

    const product = resolveProduct({ target: REPO, name, config: entry });
    const sketch = listSketches({ productDir: product.dir, product: name }).find(
      (found): found is Sketch => typeof found !== 'string' && found.target === target,
    );

    if (!sketch) throw new Error(`product ${name} has no open sketch ${target}`);

    const part = target.split('@')[0] as string;
    const runs = await switchEquivalenceRun({ target: REPO, config, product, sketch, part });

    if (typeof runs === 'string') throw new Error(runs);

    const lines = runs.flatMap(({ variant, results }) => [`variant ${variant}`, ...switchEquivalenceLinesOf(results)]);

    if (process.env['SWITCH_EQUIVALENCE_LOG']) {
      mkdirSync(dirname(process.env['SWITCH_EQUIVALENCE_LOG']), { recursive: true });
      writeFileSync(process.env['SWITCH_EQUIVALENCE_LOG'], `${lines.join('\n')}\n`);
    }

    console.log(lines.join('\n'));
    expect(runs.length).toBeGreaterThan(0);
  }, 900_000);
});
