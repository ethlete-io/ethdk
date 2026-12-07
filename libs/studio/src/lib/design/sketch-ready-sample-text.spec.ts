import { acme, output, resetSketchMocks, write } from './sketch-command.fixtures';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';

const productArgs = ['--product', 'acme'];
const newButtonSketch = (target: string) =>
  write(
    target,
    'new',
    'components/button',
    '--override',
    '--reason',
    'own look',
    '--variants',
    'a,b',
    '--round',
    'Pill',
    '--note',
    'pill',
    ...productArgs,
  );

describe('sketch ready and SAMPLE-TEXT', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);
  afterEach(() => vi.unstubAllEnvs());

  it('readies a sketch although a merged part of the product carries sample text outside the sample data', async () => {
    const target = acme();
    const lines = output();
    const hero = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    writeFileSync(hero, readFileSync(hero, 'utf8').replace("films[0] ?? { title: '' }", "{ title: 'Made up film' }"));
    await newButtonSketch(target);

    expect(await write(target, 'ready', 'components/button', ...productArgs), lines.join('\n')).toBe(0);
    expect(lines.join('\n')).not.toContain('SAMPLE-TEXT');
  });

  it('refuses ready while a file of the sketch carries sample text outside the sample data', async () => {
    const target = acme();
    const lines = output();

    await newButtonSketch(target);

    const button = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');

    writeFileSync(button, readFileSync(button, 'utf8').replace("label: 'Play' }", "label: 'Made up label' }"));
    lines.length = 0;

    expect(await write(target, 'ready', 'components/button', ...productArgs)).toBe(1);
    expect(lines.join('\n')).toMatch(/components\/button a: SAMPLE-TEXT .*button\.ts: "Made up label"/u);
  });
});
