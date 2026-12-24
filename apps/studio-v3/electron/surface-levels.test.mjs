import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { freshStepTurnOf } from './agent-session.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { storeBase } from './sdk-base.mjs';

const VARIANT = { id: 'a', name: 'A', direction: 'ruhig' };

const productOf = async (t, id, base) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-surface-levels-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, id);
  await cp(fileURLToPath(new URL(`./fixtures/split-pages/${id}`, import.meta.url)), folder, { recursive: true });
  await storeBase(root, id, base);

  return folder;
};

const levelsLineOf = (message) => message.split('\n').find((line) => line.includes('etProvideSurface')) ?? '';

for (const id of ['tischlerei', 'lagerleitstand'])
  test(`${id}: the agent and a variant worker know the levels of the themes file, also a renamed and a new one`, async (t) => {
    const folder = await productOf(t, id, 'sdk');
    const file = join(folder, 'foundations/colors/themes.ts');
    const themes = await readFile(file, 'utf8');
    const own = themes
      .replace("name: 'raised'", "name: 'oben'")
      .replace(
        /\];\s*$/u,
        "  { name: 'ganz-oben', type: 'light', elevation: 3, isDefault: false, background: '1 2 3', color: '250 250 250' },\n];\n",
      );
    await writeFile(file, own);

    for (const message of [freshStepTurnOf(folder, 'startseite', 'Los'), workerPromptOf(VARIANT, [VARIANT], folder)]) {
      const line = levelsLineOf(message);
      assert.match(line, /`page` \(elevation 0, #[\da-f]{6}, the page itself\), `card` \(elevation 1, #[\da-f]{6}\)/u);
      assert.match(line, /`oben` \(elevation 2, #[\da-f]{6}\), `ganz-oben` \(elevation 3, #010203\)$/u);
      assert.doesNotMatch(line, /`raised`/u);
    }
  });

test('both prompts of a product with the SDK base say how an area gets a level, and no other level names', () => {
  for (const prompt of [instructionsOf(true), pageInstructionsOf(true)]) {
    assert.match(prompt, /etProvideSurface="<level>"/u);
    assert.doesNotMatch(prompt, /<type>-elevated/u);
  }
});

test('a product without the SDK base hears nothing of levels', async (t) => {
  const folder = await productOf(t, 'tischlerei', null);
  const { colors, ...rest } = JSON.parse(await readFile(join(folder, 'foundations/colors/colors.json'), 'utf8'));
  const message = freshStepTurnOf(folder, 'startseite', 'Los');

  assert.ok(message.includes(`- foundations/colors/colors.json: ${JSON.stringify({ ...rest, colors })}\n`));
  assert.equal(levelsLineOf(message), '');
  for (const prompt of [instructionsOf(false), pageInstructionsOf(false)]) {
    assert.doesNotMatch(prompt, /etProvideSurface|surface level/u);
    assert.match(prompt, /takes `color="accent"` instead\.\n\nStudio's elements/u);
  }
});
