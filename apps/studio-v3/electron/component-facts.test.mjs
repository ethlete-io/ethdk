import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stepFactsOf } from './agent-session.mjs';

test('the start page step names each component of the product with its inputs, a foundation step none', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-component-facts-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const write = async (id, files) => {
    await mkdir(join(folder, 'components', id), { recursive: true });
    for (const [end, text] of Object.entries(files))
      await writeFile(join(folder, 'components', id, `${id}.${end}`), text);
  };
  await write('zeile', {
    json: '{ "name": "Zeile" }',
    'component.ts': `export class Zeile {
  public readonly titel = input<string>('');
  public readonly stand = input<'offen' | 'fertig'>();
  public readonly rest = input<unknown>();
  public readonly gewaehlt = output<void>();
}`,
  });
  await write('leer', { json: '{ "name": "Leer" }' });
  await write('kaputt', { json: '{' });

  assert.deepEqual(stepFactsOf(folder, 'startseite'), [
    '- Komponente „Leer“ (components/leer/)',
    "- Komponente „Zeile“ (components/zeile/), Eingaben titel: string, stand: 'offen' | 'fertig', rest",
  ]);
  assert.deepEqual(stepFactsOf(folder, 'farben'), []);
});
