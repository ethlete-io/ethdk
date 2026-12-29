import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isGeneratedDrawing } from './page-files.mjs';
import { drawSdkPartsIn } from './sdk-drawings.mjs';

const partOf = (markup) => ({ id: 'button', name: 'Button', places: [{ kind: 'ButtonComponent', markup }] });

for (const [name, markup] of Object.entries({
  tischlerei: '<button et-button type="button" size="lg">Anfragen</button>',
  lagerleitstand: '<button et-button type="button" variant="outline">Tor freigeben</button>',
}))
  test(`${name}: a used SDK part gets its drawings, and loses them with its last use`, (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'sdk-drawings-'));
    t.after(() => rmSync(folder, { recursive: true }));
    const part = partOf(markup);
    drawSdkPartsIn(folder, [part]);
    assert.ok(part.drawings.length > 4);
    assert.ok(part.drawings.every(({ error }) => !error));
    const values = part.drawings.map(({ inputs }) => inputs.variant.value);
    assert.ok(new Set(values).size > 2);
    assert.deepEqual(part.inputStarts.ButtonComponent.size, part.drawings[0].inputs.size);
    const all = join(folder, 'sdk-drawings');
    for (const { id } of part.drawings) assert.ok(isGeneratedDrawing(`sdk-drawings/button/${id}/${id}.html`));

    mkdirSync(join(all, 'button', 'alt'));
    drawSdkPartsIn(folder, [], { isPartial: true });
    assert.ok(existsSync(join(all, 'button', 'alt')));
    drawSdkPartsIn(folder, [part]);
    assert.ok(!existsSync(join(all, 'button', 'alt')));
    drawSdkPartsIn(folder, []);
    assert.deepEqual(readdirSync(all), []);
  });
