import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productWatchOf } from './product-watch.mjs';

const stateOfPage = (pageId) => ({ pageId, page: { name: pageId, sections: [] }, pages: [{ id: pageId }] });

test('a page the person shows stays shown when an update read before the switch lands after it', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-product-watch-'));
  const pending = [];
  let held = false;
  const stateOf = (_folder, { pageId }) => {
    const state = stateOfPage(pageId ?? 'sammlung');
    if (!held) return Promise.resolve(state);

    return new Promise((resolve) => pending.push({ pageId, release: () => resolve(state) }));
  };
  const emitted = [];
  const watch = productWatchOf({
    run: { project: root, generation: 0 },
    emit: (event) => emitted.push(event),
    productFolderOf: (productId) => join(root, productId),
    stateOf,
  });
  t.after(async () => {
    watch.clear();
    await rm(root, { recursive: true, force: true });
  });
  await watch.watchProduct('chat', 'tomflix');
  assert.equal(watch.shownPageIdFor('chat', 'tomflix'), 'sammlung');

  held = true;
  const update = watch.emitStart('chat', 'tomflix');
  watch.showPage('chat', 'tomflix', 'start');
  const shown = watch.emitStart('chat', 'tomflix');
  assert.deepEqual(
    pending.map((call) => call.pageId),
    ['sammlung', 'start'],
  );
  pending[1].release();
  await shown;
  pending[0].release();
  await update;

  assert.equal(watch.shownPageIdFor('chat', 'tomflix'), 'start');
  assert.equal(emitted.filter((event) => event.type === 'start').at(-1).pageId, 'start');
});
