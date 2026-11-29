import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { THEMES } from '../../../themes';
import { SketchesComponent } from './sketches.component';
import { MATRIX_COLUMN_GAP } from './matrix-blocks';
import { SketchRow } from './sketches-sample';

const WIDEST = 2871;

const ROWS: SketchRow[] = ['current', 'a', 'b', 'c'].map((key) => ({
  key,
  note: '',
  width: WIDEST,
  shots: [
    { state: 'surface-dark', changed: key !== 'current', height: 702, width: 638 },
    { state: 'accent-dark', changed: key !== 'current', height: 914, width: 638 },
    { state: 'contrast-dark', changed: key === 'c', height: 630 },
    ...(key === 'current' ? [] : [{ state: 'scene-dark', changed: true, height: 670, width: 754 }]),
  ],
}));

const render = async (inputs: Record<string, unknown>) => {
  const fixture = TestBed.createComponent(SketchesComponent);

  Object.entries({ rows: ROWS, pins: [], ...inputs }).forEach(([name, value]) =>
    fixture.componentRef.setInput(name, value),
  );
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
};

const shiftOf = (root: HTMLElement, frame: string) => {
  const cell = root.querySelector(`[data-sk-frame="${frame}"]`)?.closest<HTMLElement>('ethlete-variant-cell');

  return -parseFloat(cell?.style.translate || '0');
};

describe('SketchesComponent matrix zoom', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-sk-rows') ? 1440 : 0;
    });
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), ...provideColorThemesWithTailwind4(THEMES)],
    });
  });

  it.each([0.39, 1])(
    'keeps one column gap between the narrow frames of a line at %s (tomflix colors, client run 1248, B1005)',
    async (zoom) => {
      const root = await render({ camera: { x: 0, y: 0, zoom } });
      const track = WIDEST * zoom;
      const pitchOf = (frame: string, column: number) => track + MATRIX_COLUMN_GAP - shiftOf(root, frame) / column;

      expect(root.querySelector('[data-sk-matrix]')).not.toBeNull();
      expect(pitchOf('b surface-dark', 2)).toBeCloseTo(638 + MATRIX_COLUMN_GAP);
      expect(pitchOf('c accent-dark', 3)).toBeCloseTo(638 + MATRIX_COLUMN_GAP);
      expect(pitchOf('c scene-dark', 3)).toBeCloseTo(754 + MATRIX_COLUMN_GAP);
      expect(shiftOf(root, 'c contrast-dark')).toBeCloseTo(0);
    },
  );

  it('moves no frame at fit, where every line fills its column', async () => {
    const root = await render({ camera: 'fit' });

    expect(root.querySelectorAll('ethlete-variant-cell').length).toBeGreaterThan(0);
    expect(
      [...root.querySelectorAll<HTMLElement>('ethlete-variant-cell')].filter((cell) => cell.style.translate),
    ).toHaveLength(0);
  });
});
