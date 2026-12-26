import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { freshStepTurnOf } from './agent-session.mjs';
import { dataSetIdsIn } from './data-loops.mjs';
import { splitOf } from './split-start-page.mjs';

const flat = (text) => text.replace(/\s+/gu, ' ');
const planOf = (prompt) =>
  prompt.slice(prompt.indexOf('Before you write markup'), prompt.indexOf('A page is these files'));

for (const id of ['tischlerei', 'lagerleitstand'])
  test(`${id}: the agent on the cut product plans its SDK parts and names against the names it is given`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-parts-plan-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await cp(join(import.meta.dirname, 'fixtures/split-pages', id), folder, { recursive: true });
    const read = (end) => readFile(join(folder, `pages/start/layouts-round-1/seite.${end}`), 'utf8');
    const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(read));
    const { files } = splitOf({ html, css, source }, { sets: dataSetIdsIn(folder) });
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }
    const names = [...freshStepTurnOf(folder, 'startseite', 'Los').matchAll(/^- Komponente „([^“]+)“/gmu)];
    const prompt = flat(instructionsOf(true, 'startseite'));
    const plan = planOf(prompt);

    assert.ok(names.length > 1);
    assert.match(plan, /also for a change/u);
    assert.match(plan, /names for every control and link the SDK part it uses, or why none fits/u);
    assert.match(plan, /never rebuild its behaviour by hand, not even to replace one that stands there/u);
    assert.match(prompt, /short noun for its role in the product, chosen against the names the product has/u);
    assert.match(prompt, /never on a part's tag or a `data-section`, nor on a wrapper of nothing but SDK parts\)/u);
    for (const [, name] of names) assert.ok(!plan.includes(name), name);
  });

test('a session that only draws a page plans its SDK parts too, a product without the SDK hears of none', () => {
  assert.match(planOf(flat(pageInstructionsOf(true))), /SDK part it uses, or why none fits/u);
  const without = flat(instructionsOf(false));
  assert.doesNotMatch(planOf(without), /SDK/u);
  assert.match(without, /never on a part's tag or a `data-section`\)/u);
});

test('using a part of the page leaves what stands below in place, unless the design wants it to move', () => {
  for (const sdkBase of [true, false])
    assert.match(
      flat(pageInstructionsOf(sdkBase)),
      /using a part moves nothing below it: .+?, and an entrance or shift the design wants on purpose stays free/u,
    );
});
