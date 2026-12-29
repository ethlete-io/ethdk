import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { designTask } from './task-command';

const write = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const targets: string[] = [];

const v2Checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-task-v2-'));
  const design = join(target, '.ethlete', 'design');

  targets.push(target);
  write(join(design, 'config.json'), '{ "products": { "tomflix": {} } }\n');
  write(join(design, 'tomflix', 'components', 'film-card', 'direction.component.ts'), 'export default class {}\n');

  return target;
};

afterEach(() => {
  for (const target of targets.splice(0)) rmSync(target, { recursive: true, force: true });
});

describe('designTask on a Studio v2 product', () => {
  it.each([[[]], [['--verify']]])('refuses with exit code 2 (flags: %j)', async (flags) => {
    const target = v2Checkout();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const code = await designTask({
      target,
      argv: ['components/film-card', '--product', 'tomflix', ...flags],
      invocation: 'et design',
    });
    const messages = errors.mock.calls.map(([message]) => message);

    errors.mockRestore();

    expect(code).toBe(2);
    expect(messages).toEqual(['tomflix is a Studio v2 product: et design task does not apply to it.']);
  });
});
