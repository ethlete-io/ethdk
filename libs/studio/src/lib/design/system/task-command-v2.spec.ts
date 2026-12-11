import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { designTask } from './task-command';

const AGENT = resolve(__dirname, '../../../../../../apps/studio-v2/agent/sketch-agent.mjs');

const write = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const targets: string[] = [];

const v2Checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-task-v2-'));
  const design = join(target, '.ethlete', 'design');
  const product = join(design, 'tomflix');

  targets.push(target);
  write(join(design, 'config.json'), '{ "products": { "tomflix": {} } }\n');
  write(join(product, 'components', 'film-card', 'direction.component.ts'), 'export default class {}\n');
  write(join(product, 'sample-data', 'shapes.ts'), 'export type Film = { title: string; poster: string };\n');
  write(
    join(product, 'sample-data', 'films.ts'),
    "import poster from './media/alien-poster.webp';\nexport default { alien: { title: 'Alien Romulus', poster } };\n",
  );
  write(
    join(product, 'sample-data', 'parts.json'),
    JSON.stringify({ 'components/film-card': { film: { shape: 'Film', records: 'films' } } }),
  );

  const launcher = join(target, 'launcher.mjs');

  write(launcher, `process.env.STUDIO_V2_SDK ??= "";\nawait import(${JSON.stringify(`file://${AGENT}`)});\n`);

  return { target, launcher };
};

afterEach(() => {
  for (const target of targets.splice(0)) rmSync(target, { recursive: true, force: true });
});

describe('designTask on a Studio v2 product', () => {
  it('prints the data inputs by shape and no sample value', async () => {
    const { target, launcher } = v2Checkout();
    const logs: string[] = [];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => (logs.push(String(chunk)), true));

    const code = await designTask({
      target,
      argv: ['components/film-card', '--product', 'tomflix'],
      invocation: 'et design',
      v2Agent: launcher,
    });

    out.mockRestore();

    const text = logs.join('');

    expect(code).toBe(0);
    expect(text).toContain('film: Film');
    expect(text).toContain('Never copy sample values or sample media into app code');
    expect(text).not.toMatch(/Alien|Romulus|alien-poster|\.webp/u);
  }, 30_000);

  it('does not verify a v2 product', async () => {
    const { target, launcher } = v2Checkout();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const code = await designTask({
      target,
      argv: ['components/film-card', '--product', 'tomflix', '--verify'],
      invocation: 'et design',
      v2Agent: launcher,
    });

    errors.mockRestore();
    expect(code).toBe(2);
  });
});
