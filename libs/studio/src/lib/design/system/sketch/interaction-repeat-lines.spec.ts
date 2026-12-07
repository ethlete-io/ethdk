import { cpSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { interactionRepeatFindingsOf } from './interaction-repeat-lines';
import { readyFindingLinesOf } from './ready-findings';
import { createSketch, Sketch, SketchTarget } from './sketch';
import { forgetUnchangedStates, SketchPartLoader } from './unchanged-states';

const INTERACTIONS = ['hover', 'active', 'focus-visible'] as const;
const ROWS = { filled: 'filled', 'size md': 'size-md' } as const;

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-interaction-repeat-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

  return resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
};

const button = (options: { ring?: boolean; switches?: boolean } = {}) => ({
  ...(options.switches ? { switches: { size: ['sm', 'md'] }, impossible: [{ size: 'md', icon: 'only' }] } : {}),
  states: Object.fromEntries(
    Object.values(ROWS).flatMap((row) => [
      [row, { row, interaction: null }],
      ...INTERACTIONS.map((interaction) => [`${row}-${interaction}`, { row, interaction }]),
    ]),
  ),
  grid: {
    columns: ['rest', ...INTERACTIONS],
    rows: Object.fromEntries(
      Object.entries(ROWS).map(([name, row]) => [
        name,
        { rest: row, ...Object.fromEntries(INTERACTIONS.map((each) => [each, `${row}-${each}`])) },
      ]),
    ),
  },
  render: ({ row, interaction }: { row: string; interaction: string | null }) => ({
    body: `<button class="et-button${interaction && options.ring ? ' ring' : ''}"${interaction ? ` data-et-force="${interaction}"` : ''}>${row === 'size-md' ? 'Save changes' : 'Save'}</button>`,
    styles: '',
  }),
});

const loading =
  (merged: unknown, drawn: unknown): SketchPartLoader =>
  async ({ sketch }) => ({ default: sketch ? drawn : merged });

const sketchOf = (product: ReturnType<typeof acme>, target: SketchTarget, variants = ['a']) =>
  createSketch({ product, sketch: target, variants }) as Sketch;

const REPEAT =
  'row "size md" draws hover, active, focus-visible as the base row "filled" does and only changes content: draw ' +
  '"size md" only at rest - drop size-md-hover, size-md-active, size-md-focus-visible (with interactionRows, add ' +
  '"size md" to restOnly); its interactions are drawn once, on "filled"';

const interactionRepeatLinesOf = async (options: Parameters<typeof interactionRepeatFindingsOf>[0]) =>
  readyFindingLinesOf({ ...options, findings: await interactionRepeatFindingsOf(options) });

describe('interactionRepeatLinesOf', () => {
  beforeEach(() => forgetUnchangedStates());

  it('warns, not refuses, on the merged size md row a switches-only change sketch leaves unchanged (B1259)', async () => {
    const product = acme();
    const sketch = sketchOf(product, { layer: 'elements', name: 'hero', sketch: 'switches' });
    const load = loading(button(), button({ switches: true }));

    expect(await interactionRepeatLinesOf({ product, sketch, load })).toEqual({
      refusals: [],
      warnings: [
        `WARNING INTERACTION-REPEAT elements/hero@switches a elements/hero: ${REPEAT} ` +
          '(merged, elements/hero@switches leaves these states unchanged)',
      ],
    });
  });

  it('refuses the repeat when the change sketch redraws the compared states', async () => {
    const product = acme();
    const sketch = sketchOf(product, { layer: 'elements', name: 'hero', sketch: 'switches' });
    const load = loading(button(), button({ ring: true }));

    expect(await interactionRepeatLinesOf({ product, sketch, load })).toEqual({
      refusals: [`INTERACTION-REPEAT elements/hero@switches a elements/hero: ${REPEAT}`],
      warnings: [],
    });
  });

  it('refuses the repeat on a new part, which has nothing merged', async () => {
    const product = acme();
    const sketch = sketchOf(product, { layer: 'components', name: 'chip' }, ['a', 'b']);
    const load = loading(null, button());

    expect(await interactionRepeatLinesOf({ product, sketch, load })).toEqual({
      refusals: ['a', 'b'].map((variant) => `INTERACTION-REPEAT components/chip ${variant} components/chip: ${REPEAT}`),
      warnings: [],
    });
  });
});
