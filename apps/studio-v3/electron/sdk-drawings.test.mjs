import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isGeneratedDrawing } from './page-files.mjs';
import { drawSdkPartsIn, sdkDrawingsOf } from './sdk-drawings.mjs';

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

for (const [name, { heading, refused }] of Object.entries({
  tischlerei: { heading: 'Noch keine Anfrage', refused: '<et-empty-state [heading]="titel" />' },
  lagerleitstand: { heading: 'Tor 4 ist frei', refused: '<et-empty-state description="Kein Lkw wartet." />' },
}))
  test(`${name}: a use inside an SDK component without a known place is drawn from its tag, one that cannot stand alone says so`, () => {
    const drawn = (markup) => sdkDrawingsOf([{ kind: 'EmptyStateComponent', isInSdk: true, markup }], []);
    const [first] = drawn(`<et-empty-state heading="${heading}">Bitte warten</et-empty-state>`);
    assert.match(first.html, new RegExp(`<et-empty-state data-use heading="${heading}">Bitte warten<`, 'u'));
    assert.equal(first.inputs.heading.value, heading);
    const [sentence, ...others] = drawn(refused);
    assert.match(sentence.html, /lässt sich hier nicht allein zeigen/u);
    assert.deepEqual(others, []);
  });
