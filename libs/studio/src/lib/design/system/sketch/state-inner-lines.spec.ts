import { cpSync, mkdirSync, mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { createSketch, Sketch } from './sketch';
import { readyFindingLinesOf } from './ready-findings';
import { stateInnerFindingsOf } from './state-inner-lines';
import { SketchPartLoader } from './unchanged-states';

const drawn = (state: string) =>
  readFileSync(resolve(__dirname, '../rules/__fixtures__/shell-inner-hover', `${state}.html`), 'utf8');

const shellSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-state-inner-'));

  const elements = join(target, '.ethlete/design/acme/elements');

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  mkdirSync(join(elements, 'shell'));
  cpSync(join(elements, 'hero/hero.ts'), join(elements, 'shell/shell.ts'));

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'shell' }, variants: ['a'] }) as Sketch;
  return { product, sketch };
};

const shellModule = (withSearchHover: boolean, switchAtRest = false) => ({
  default: {
    states: {
      startseite: switchAtRest ? { withdrawn: true } : {},
      ...(withSearchHover ? { 'search-hover': { hover: 'search' } } : {}),
      'nav-hover': { hover: 'nav' },
    },
    controls: {
      'shell-top-nav': { kind: 'row', input: ['pointer', 'keyboard'] },
      'shell-search': { kind: 'button', part: 'components/button' },
    },
    render: ({ hover, withdrawn }: { hover?: string; withdrawn?: boolean }) => ({
      body:
        drawn(hover === 'search' ? 'search-hover' : hover === 'nav' ? 'nav-hover' : 'startseite') +
        (withdrawn ? '<button data-et-part="components/switch">Withdrawn</button>' : ''),
      styles: '',
    }),
  },
});

const searchHover =
  'state "search-hover" differs from "startseite" only inside components/button: add the state in ' +
  'components/button and drop it from elements/shell, which draws components/button in its default';

const stateInnerLinesOf = async (options: Parameters<typeof stateInnerFindingsOf>[0]) =>
  readyFindingLinesOf({ ...options, findings: await stateInnerFindingsOf(options) });

describe('stateInnerFindingsOf', () => {
  it('warns on an inner-only state inherited from the merged target', async () => {
    const { product, sketch } = shellSketch();
    const load: SketchPartLoader = async () => shellModule(true);
    expect(await stateInnerLinesOf({ product, sketch, load })).toEqual({
      refusals: [],
      warnings: [
        `WARNING STATE-INNER elements/shell a elements/shell: ${searchHover} (merged, elements/shell leaves these states unchanged)`,
      ],
    });
  });

  it.each([
    ['newly added', shellModule(false)],
    ['newly made inner-only by removing a control from the rest state', shellModule(true, true)],
  ])('refuses a search button hover state that is %s', async (_title, merged) => {
    const { product, sketch } = shellSketch();
    const load: SketchPartLoader = async ({ sketch: variant }) => (variant ? shellModule(true) : merged);
    expect(await stateInnerLinesOf({ product, sketch, load })).toEqual({
      refusals: [`STATE-INNER elements/shell a elements/shell: ${searchHover}`],
      warnings: [],
    });
  });
});
