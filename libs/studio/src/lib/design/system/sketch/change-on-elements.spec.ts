import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ChangedBox } from '../../changed-areas';
import { changeBoxOf } from './change-box';
import { changeOnElementsOf, elementBoxesOf } from './change-on-elements';

const fixture = (file: string) => readFileSync(join(__dirname, '__fixtures__/logo-snow-busy', file));

const offBy = (a: ChangedBox, b: ChangedBox) =>
  Math.max(
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    Math.abs(a.x + a.width - (b.x + b.width)),
    Math.abs(a.y + a.height - (b.y + b.height)),
  );

describe('changeOnElementsOf', () => {
  it('puts every change area of the real winter state of foundations/logo@snow-busy on its element', () => {
    const markup = fixture('winter.after.html').toString();
    const change = changeBoxOf(fixture('winter.before.png'), fixture('winter.after.png'));

    expect(change).not.toBeNull();

    const { areas } = changeOnElementsOf(change as NonNullable<typeof change>, markup);
    const elements = elementBoxesOf(markup);

    expect(areas.length).toBeGreaterThan(0);

    for (const area of areas)
      expect(Math.min(...elements.map((element) => offBy(area, element)))).toBeLessThanOrEqual(1);
  });

  it('skips the drawing inside an svg and grows the box over the areas it holds', () => {
    const markup =
      '<div data-box="x:0 y:0 w:100 h:100"><svg data-box="x:10 y:10 w:40 h:40"><path data-box="x:20 y:20 w:5 h:5"></path></svg></div>';
    const area = { x: 20, y: 20, width: 5, height: 5 };

    expect(elementBoxesOf(markup)).toEqual([
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 10, y: 10, width: 40, height: 40 },
    ]);
    expect(
      changeOnElementsOf(
        { width: 200, height: 200, box: area, pixels: 25, regions: 1, areas: [area], drawn: area },
        markup,
      ),
    ).toMatchObject({ areas: [{ x: 10, y: 10, width: 40, height: 40 }], box: { x: 10, y: 10, width: 40, height: 40 } });
  });
});
