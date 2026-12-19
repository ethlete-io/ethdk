import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coveredTextWaitsOf } from './covered-text-waits.mjs';

const sections = [{ id: 'ticker', html: '<p>Heute im Ticker</p>' }];
const WAIT_MS = 5000;

const setup = () => {
  const settled = [];
  const waits = coveredTextWaitsOf({ waitMs: WAIT_MS, onSettled: (revision) => settled.push(revision) });

  return { waits, settled };
};
const target = (productId) => ({ key: productId, productId, at: 0 });
const resolvedNow = async (promise) => {
  let done = false;
  void promise?.then(() => (done = true));
  await new Promise((resolve) => setImmediate(resolve));

  return promise === undefined || done;
};
const showPage = (waits, shownKey, revision) => {
  waits.started(shownKey, { revision, sections, target: target(shownKey) });
  waits.reported({ revision, sections });
};

test('a scan settles only the revision it measured, not a later start with the same sections', async () => {
  const { waits, settled } = setup();
  showPage(waits, 'a|a', 1);
  const wait = waits.started('a|a', { revision: 2, sections, target: target('a') });
  assert.equal(waits.reported({ revision: 1, sections }), null);
  assert.equal(await resolvedNow(wait), false);
  assert.deepEqual(settled, [1]);
  assert.deepEqual(waits.reported({ revision: 2, sections }), target('a'));
  assert.equal(await resolvedNow(wait), true);
  assert.deepEqual(settled, [1, 2]);
});

test('a data edit while a scan is in flight waits for the scan of the new revision', async () => {
  const { waits, settled } = setup();
  showPage(waits, 'a|a', 1);
  const inFlight = waits.started('a|a', { revision: 2, sections, target: target('a') });
  const edited = waits.started('a|a', { revision: 3, sections, target: target('a') });
  assert.equal(waits.reported({ revision: 2, sections }), null);
  assert.equal(await resolvedNow(inFlight), false);
  assert.equal(await resolvedNow(edited), false);
  waits.reported({ revision: 3, sections });
  assert.equal(await resolvedNow(edited), true);
  assert.deepEqual(settled, [1, 2, 3]);
});

test('an empty report of an older revision or another page does not release the wait', async () => {
  const { waits } = setup();
  showPage(waits, 'a|a', 1);
  const wait = waits.started('a|a', { revision: 2, sections, target: target('a') });
  assert.equal(waits.reported({ revision: 1, sections: null }), null);
  assert.equal(waits.reported({ revision: 9, sections: null }), null);
  assert.equal(await resolvedNow(wait), false);
  waits.clear();
});

test('a turn on a product without a visible page does not wait', async () => {
  const { waits, settled } = setup();
  showPage(waits, 'a|a', 1);
  assert.equal(await resolvedNow(waits.started('b|b', { revision: 2, sections, target: target('b') })), true);
  assert.deepEqual(settled, [1, 2]);
  waits.reported({ revision: 1, sections: null });
  assert.equal(await resolvedNow(waits.started('a|a', { revision: 3, sections, target: target('a') })), true);
});

test('a settled scan and a cleared project leave no wait and no page state behind', async () => {
  const { waits } = setup();
  showPage(waits, 'a|a', 1);
  const wait = waits.started('a|a', { revision: 2, sections, target: target('a') });
  waits.reported({ revision: 2, sections });
  await wait;
  assert.deepEqual(waits.retained(), { pages: 1, waits: 0 });
  assert.deepEqual(waits.reported({ revision: 2, sections }), { key: 'a', productId: 'a', at: 0 });
  waits.forget((shownKey) => shownKey.startsWith('a|'));
  assert.deepEqual(waits.retained(), { pages: 0, waits: 0 });
  showPage(waits, 'b|b', 3);
  waits.started('b|b', { revision: 4, sections, target: target('b') });
  waits.clear();
  assert.deepEqual(waits.retained(), { pages: 0, waits: 0 });
});

test('a new empty draft makes no product visible, so a turn on the previous product does not wait', async () => {
  const { waits, settled } = setup();
  showPage(waits, 'a|a', 1);
  assert.equal(waits.reported({ revision: null, sections: null }), null);
  assert.equal(await resolvedNow(waits.started('a|a', { revision: 2, sections, target: target('a') })), true);
  assert.deepEqual(settled, [1, 2]);
});
