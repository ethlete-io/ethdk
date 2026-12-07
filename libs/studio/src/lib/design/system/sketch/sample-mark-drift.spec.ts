import { cpSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { markNamed, markPart } from '../../../../../design/mark-part';
import { readConfig } from '../../design-config';
import { sampleMarkDriftLines } from '../../ready-shots';
import { DesignServer } from '../../warm-draw';
import { resolveProduct } from '../resolve-product';
import { sketchOfModuleId } from '../system-modules';
import { sampleMarkDriftLineOf, sampleMarkDriftsOf } from './sample-mark-drift';
import { createSketch, Sketch } from './sketch';

type CellProps = { sample?: string; state: string; same?: boolean; look?: string; place?: string };

const cellPart = {
  note: 'cell',
  states: {},
  sample: { id: 'sample', marks: ['same', 'look'] },
  render: () => ({ body: '<div></div>', styles: '' }),
};
const cell = markNamed(
  (props: CellProps) =>
    `<div class="${props.same ? 'dim' : ''} ${props.look ?? ''}" style="${props.place ?? ''}"></div>`,
  { key: 'elements/cell', part: cellPart },
);

type PageProps = { steady?: string[]; place?: string; other?: string[]; unnamed?: boolean };

const page = (states: Record<string, PageProps>) =>
  markPart(
    {
      note: 'page',
      states,
      describe: Object.fromEntries(Object.keys(states).map((state) => [state, `the page in ${state}`])),
      render: async ({ steady = [], place = '', other = [], unnamed = false }: PageProps) => ({
        body: ['rest', 'hover']
          .map((state) =>
            cell({
              sample: unnamed ? undefined : `a ${state}${other.includes(state) ? ' unchanged' : ''}`,
              state,
              same: steady.includes(state) || other.includes(state),
              look: steady.includes(state) || other.includes(state) ? '' : 'rounded',
              place,
            }),
          )
          .join(''),
        styles: '',
      }),
    },
    'pages/page',
  );

describe('sampleMarkDriftsOf', () => {
  it('finds a sample whose marks differ between two states of the host', async () => {
    const drifts = await sampleMarkDriftsOf(page({ narrow: {}, merged: { steady: ['hover'] } }));

    expect(drifts.map(sampleMarkDriftLineOf)).toEqual([
      'elements/cell "a hover" draws same=false look="rounded" in narrow but same=true look="" in merged - give it the same marks in every state, or another id where the state shows another sample',
    ]);
  });

  it('passes when every state draws each sample with the same marks, whatever else differs', async () => {
    expect(await sampleMarkDriftsOf(page({ narrow: {}, wide: { place: 'grid-column: 2' } }))).toEqual([]);
  });

  it('passes when a state names another sample with its own id', async () => {
    expect(await sampleMarkDriftsOf(page({ narrow: {}, unchanged: { other: ['hover'] } }))).toEqual([]);
  });

  it('ignores instances without an id', async () => {
    expect(
      await sampleMarkDriftsOf(page({ narrow: { unnamed: true }, merged: { unnamed: true, steady: ['hover'] } })),
    ).toEqual([]);
  });

  it('records nothing once the check is done', async () => {
    await sampleMarkDriftsOf(page({ narrow: {} }));

    expect(Object.getOwnPropertySymbols(globalThis).some((symbol) => symbol.description?.includes('samples'))).toBe(
      false,
    );
  });
});

describe('SAMPLE-MARK-DRIFT on a change sketch', () => {
  it.each([false, true])('classifies drift when one of the compared states changed: %s', async (changed) => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-sample-mark-drift-'));

    cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

    const config = readConfig(target)!;
    const product = resolveProduct({ target, name: 'acme', config: config.products?.['acme'] ?? {} });
    const sketch = createSketch({
      product,
      sketch: { layer: 'pages', name: 'home', sketch: 'layout' },
      variants: ['a'],
    }) as Sketch;
    const before = page({ narrow: {}, wide: { steady: ['hover'] }, other: { unnamed: true } });
    const after = page({
      narrow: {},
      wide: { steady: ['hover'], ...(changed ? { place: 'grid-column: 2' } : {}) },
      other: { unnamed: true, place: 'grid-column: 2' },
    });
    const server = {
      ssrLoadModule: async (id: string) => ({ default: sketchOfModuleId(id) ? after : before }),
    } as unknown as DesignServer;
    const line =
      'SAMPLE-MARK-DRIFT pages/home@layout a pages/home: elements/cell "a hover" draws same=false look="rounded" in ' +
      'narrow but same=true look="" in wide - give it the same marks in every state, or another id where the state shows another sample';

    const result = await sampleMarkDriftLines({
      target,
      config,
      product,
      sketch,
      warm: { server: async () => server, queue: vi.fn() },
    });

    expect(result).toEqual({
      refusals: changed ? [line] : [],
      warnings: changed ? [] : [`WARNING ${line} (merged, pages/home@layout leaves these states unchanged)`],
    });
  });
});
