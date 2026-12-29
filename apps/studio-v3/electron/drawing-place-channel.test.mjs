import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { shownProjectOf } from './shown-copy.mjs';

const COMPONENT = 'neuer-name';

/** The path from the start page to the first element that places the component, through the elements in between. */
const pathIn = (folder, file = 'pages/start/page.html') => {
  const html = readFileSync(join(folder, file), 'utf8');
  for (const [, kind, id] of html.matchAll(/\sstudio-(component|element)-([a-z0-9-]+)/gu)) {
    const offset = html.lastIndexOf('<', html.indexOf(` studio-${kind}-${id}`));
    if (kind === 'component' && id === COMPONENT) return [{ file, offset }];
    const inside = pathIn(folder, `${kind}s/${id}/${id}.html`);
    if (inside) return [{ file, offset }, ...inside];
  }

  return null;
};

const isOfInputs = (path) => path.includes(`${COMPONENT}-use-inputs-`);

for (const one of CASES) {
  test(`${one.id}: the window gets the drawing of the place it names, and a refusal for one that is gone`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const before = await studio.settled();
    const states = (await studio.history()).states.length;
    const shownComponent = () =>
      studio.events.findLast(({ type }) => type === 'start')?.page?.components?.find(({ id }) => id === COMPONENT);
    const drawingsNow = () => shownComponent().drawings;
    await until(shownComponent, 'the state with the new name');
    assert.ok(drawingsNow().every(({ id }) => id.startsWith(`${COMPONENT}-use-`)));
    const path = pathIn(join(shownProjectOf(studio.userData, studio.project), '.ethlete/design/tomflix'));
    const place = { component: COMPONENT, page: 'start', device: 'phone', width: 311, path };

    assert.deepEqual(await studio.call('component:place', place), { isDrawn: true });
    const drawn = drawingsNow();
    const [own] = drawn;
    assert.ok([COMPONENT, `${COMPONENT}-use-inputs-1`].includes(own.id), own.id);
    assert.ok(
      drawn.every(({ id, device, error }) => (id === own.id || isOfInputs(id)) && device === 'phone' && !error),
    );
    assert.ok(own.file.includes(`components/${COMPONENT}/drawings/`));
    await studio.settled();
    assert.ok(existsSync(join(studio.folder, `components/${COMPONENT}/drawings/${own.id}/${own.id}.html`)));
    assert.equal((await studio.history()).states.length, states, 'a drawing is no step of the person');

    const gone = path.map((level) => ({ ...level, offset: level.offset + 1 }));
    assert.deepEqual(await studio.call('component:place', { ...place, path: gone }), { isDrawn: false });
    assert.deepEqual(drawingsNow(), drawn);
    const after = await studio.settled();
    const drawings = `components/${COMPONENT}/drawings/${COMPONENT}`;
    const isOfUse = (file) => file.startsWith(`${drawings}-use-`);
    const isOfPlace = (file) =>
      file.startsWith(`${drawings}/`) || file.startsWith(`${drawings}-level-`) || isOfInputs(file);
    const without = (files, isLeftOut) =>
      Object.fromEntries(Object.entries(files).filter(([file]) => !isLeftOut(file)));
    assert.ok(Object.keys(before).some(isOfUse));
    assert.deepEqual(
      without(after, isOfPlace),
      without(before, isOfUse),
      'only the drawing of the place stands for those of the uses',
    );
  });
}
