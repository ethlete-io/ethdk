import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { checkDesign } from './check';

const checkout = () => mkdtempSync(join(tmpdir(), 'cli-design-check-v2-'));

describe('checkDesign on a Studio v2 product', () => {
  it('refuses with one line instead of reporting the v2 parts as broken v1 parts', async () => {
    const target = checkout();
    const product = join(target, '.ethlete', 'design', 'tomflix');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logs = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    mkdirSync(join(product, 'components', 'film-card'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), '{ "components/film-card": { "variant": "a" } }\n');
    writeFileSync(join(product, 'components', 'film-card', 'direction.component.ts'), 'export default class {}\n');
    writeFileSync(join(target, '.ethlete', 'design', 'config.json'), '{ "products": { "tomflix": {} } }\n');

    await expect(checkDesign({ target, argv: ['--product', 'tomflix'], invocation: 'et design' })).resolves.toBe(2);
    expect(errors.mock.calls.map((call) => call.join(' '))).toEqual([
      'tomflix is a Studio v2 product: checks run in Studio.',
    ]);
    expect(logs).not.toHaveBeenCalled();
    errors.mockRestore();
    logs.mockRestore();
  });
});
