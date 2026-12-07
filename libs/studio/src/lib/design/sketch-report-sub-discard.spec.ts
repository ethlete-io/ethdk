import { cpSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { designSketch } from './sketch-command';
import {
  chooseDirection,
  findSketch,
  markSketchReady,
  parseTarget,
  Sketch,
  SketchTarget,
} from './system/sketch/sketch';
import { DESIGN_DIR } from './design-config';
import { originOf } from './system/write-origin';

describe('sketch report on a parent whose sub-sketch was discarded', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prints the reason and the next step once', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-report-sub-discard-'));

    cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
    writeFileSync(join(target, '.prettierignore'), '*\n');

    const productDir = join(target, DESIGN_DIR, 'acme');
    const open = (key: string) =>
      findSketch({ productDir, product: 'acme', sketch: parseTarget(key) as SketchTarget }) as Sketch;
    const cli = (...argv: string[]) =>
      designSketch({
        target,
        argv: [...argv, '--product', 'acme', '--by', 'claude-opus-5-5'],
        invocation: 'et design',
      });
    const lines: string[] = [];

    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));

    expect(await cli('new', 'pages/home', '--variants', 'a,b')).toBe(0);
    markSketchReady({ checkout: target, sketch: open('pages/home') });
    chooseDirection({ sketch: open('pages/home'), variant: 'a', origin: originOf('designer') });
    expect(await cli('new', 'elements/hero', '--variants', 'a', '--for', 'pages/home')).toBe(0);
    expect(await cli('discard', 'elements/hero', '--reason', 'Zu laut neben dem Hero')).toBe(0);

    lines.length = 0;
    expect(await cli('report', 'pages/home', '--variant', 'a', 'checked')).toBe(0);

    const discardLines = lines.filter((line) => line.startsWith('earlier discard of'));

    expect(discardLines).toEqual([
      expect.stringMatching(/^earlier discard of elements\/hero: Zu laut neben dem Hero\n/u),
    ]);
    expect(discardLines[0]).toContain('Redraw pages/home without it.');
  });
});
