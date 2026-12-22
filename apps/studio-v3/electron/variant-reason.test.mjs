import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { productWatchOf } from './product-watch.mjs';
import { startStateOf } from './product-state.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const REASON = 'Studio zeigt die Variante „stoebern-offen“ (Runde 2 der Startseite) nicht: Die CSS-Datei fehlt.';

const projectWithoutVariantCss = async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-variant-reason-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  await cp(fixture, project, { recursive: true });
  const round = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start', 'layouts-round-2');
  await copyFile(join(round, 'stoebern.json'), join(round, 'stoebern-offen.json'));
  await copyFile(join(round, 'stoebern.html'), join(round, 'stoebern-offen.html'));

  return { project, round, folder: join(project, '.ethlete', 'design', 'tomflix') };
};

const watchOf = (t, project, options = {}) => {
  const emitted = [];
  const watch = productWatchOf({
    ...options,
    run: { project, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(project, '.ethlete', 'design', productId),
  });
  t.after(() => watch.clear());

  return { watch, emitted };
};

const errorsOf = (emitted) => emitted.filter((event) => event.type === 'error').map((event) => event.text);

test('showing a product names the free-page variant Studio cannot load, and why, in the chat once', async (t) => {
  const { project } = await projectWithoutVariantCss(t);
  const { watch, emitted } = watchOf(t, project);

  await watch.watchProduct('chat', 'tomflix');
  assert.deepEqual(errorsOf(emitted), [REASON]);

  await watch.watchProduct('chat', 'tomflix');
  await watch.emitStart('chat', 'tomflix');
  assert.deepEqual(errorsOf(emitted), [REASON]);
});

test('a file change read that overtakes showing the product still names the reason in the chat', async (t) => {
  const { project } = await projectWithoutVariantCss(t);
  let reads = 0;
  const { watch, emitted } = watchOf(t, project, {
    stateOf: async (...args) => {
      const state = await startStateOf(...args);
      if (++reads === 1) void watch.refresh('chat', 'tomflix');

      return state;
    },
  });

  await watch.watchProduct('chat', 'tomflix');

  assert.deepEqual(errorsOf(emitted), [REASON]);
});

test('a file change does not announce a variant the agent is still writing', async (t) => {
  const { project, round } = await projectWithoutVariantCss(t);
  await rm(join(round, 'stoebern-offen.json'));
  const { watch, emitted } = watchOf(t, project);
  await watch.watchProduct('chat', 'tomflix');
  await copyFile(join(round, 'stoebern.json'), join(round, 'stoebern-offen.json'));

  await watch.emitStart('chat', 'tomflix');

  assert.deepEqual(errorsOf(emitted), []);
});

test('the reason reaches the chat when the agent gives up repairing the variant', async (t) => {
  const { folder, round } = await projectWithoutVariantCss(t);
  await writeFile(join(round, 'stoebern-offen.html'), '<main></main>');
  const state = await startStateOf(folder);
  const tracker = checkTrackerOf();
  const turns = Array.from({ length: 4 }, () =>
    turnCheckOf({
      tracker,
      userTurn: 1,
      questionErrors: [],
      refusals: state.errors,
      quietRefusals: state.quietErrors,
      findings: [],
    }),
  );

  assert.match(turns[0].message, /stoebern-offen\.css ist ungültig: Die CSS-Datei fehlt/u);
  assert.deepEqual(
    turns.flatMap((turn) => turn.giveUp),
    [REASON],
  );
});
