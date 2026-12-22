import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsStartPage, sizeFindingsOf } from './size-check.mjs';

const FOLDER = '/projekt/produkt';
const WIDTH = 4;

/** A renderer whose pages are `looks[file][device]`: one grey value per line. */
const rendererOf = (looks) => {
  const calls = [];

  return {
    calls,
    renderBitmaps: async ({ layoutRounds }, number, id, { device }) => {
      const [{ page }] = layoutRounds.find((round) => round.number === number).variants.filter((one) => one.id === id);
      const lines = looks[page.component.file][device];
      calls.push([page.component.file, device, id]);

      return {
        shots: [
          {
            device,
            width: WIDTH,
            height: lines.length,
            bitmap: Buffer.from(lines.flatMap((line) => Array(WIDTH * 4).fill(line))),
            sections: [
              { id: 'oben', x: 0, y: 0, width: WIDTH, height: 1 },
              { id: 'unten', x: 0, y: 1, width: WIDTH, height: lines.length - 1 },
            ],
          },
        ],
      };
    },
  };
};

const PAGE = `${FOLDER}/pages/start/page.component.ts`;
const fileOf = (id) => `${FOLDER}/pages/start/oben-round-1/${id}.page.component.ts`;
const stateOf = (alternatives, round = {}) => ({
  pageId: 'start',
  page: { component: { file: PAGE } },
  sectionRounds: [
    {
      section: 'oben',
      number: 1,
      ...round,
      alternatives: alternatives.map((one) => ({ name: one.id, component: { file: fileOf(one.id) }, ...one })),
    },
  ],
});
const now = { phone: [9, 9], desktop: [50, 60] };

test('an alternative that names one size is refused when the page differs on the other, with size and place', async () => {
  const { renderBitmaps, calls } = rendererOf({
    [PAGE]: now,
    [fileOf('gut')]: { ...now, phone: [1, 2, 3] },
    [fileOf('leck')]: { ...now, desktop: [50, 90] },
    [fileOf('hoch')]: { ...now, desktop: [50, 60, 60] },
  });
  const state = stateOf(['gut', 'leck', 'hoch'].map((id) => ({ id, only: 'phone' })));
  const found = await sizeFindingsOf({ folder: FOLDER, state, renderBitmaps });

  assert.deepEqual(found.get(fileOf('gut')), []);
  const [leak] = found.get(fileOf('leck'));
  assert.equal(leak.round, 'section:oben:1');
  assert.ok(!leak.blocksPick, 'the person can still take it');
  assert.match(leak.text, /pages\/start\/oben-round-1\/leck\..*auch Desktop: Abschnitt „unten“ .*4×1 px ab x 0, y 1/u);
  assert.match(found.get(fileOf('hoch'))[0].text, /Abschnitt „unten“ ist 2 statt 1 px hoch/u);
  assert.equal(new Set(calls.map(([, , id]) => id)).size, 4, 'every component is drawn in a frame of its own');
  assert.ok(calls.every(([, device]) => device === 'desktop'));
  assert.equal(calls.filter(([file]) => file === PAGE).length, 1, 'the page now is drawn once');
});

test('a desktop wish is compared on the phone, and a direct one says so', async () => {
  const { renderBitmaps } = rendererOf({ [PAGE]: now, [fileOf('a')]: { desktop: [1, 1], phone: [9, 12] } });
  const state = stateOf([{ id: 'a', only: 'desktop' }], { direct: true });
  const [finding] = (await sizeFindingsOf({ folder: FOLDER, state, renderBitmaps })).get(fileOf('a'));
  assert.equal(finding.direct, true);
  assert.match(finding.text, /auch Mobil/u);
});

test('without "only", or with another refusal, nothing is rendered', async () => {
  const { renderBitmaps, calls } = rendererOf({});
  const refused = { id: 'b', only: 'phone', component: { file: fileOf('b'), error: 'kaputt' } };
  const found = await sizeFindingsOf({ folder: FOLDER, state: stateOf([{ id: 'a' }, refused]), renderBitmaps });
  assert.deepEqual([...found.values()], [[], []]);
  assert.deepEqual(calls, []);
});

test('an alternative of the start page shown in the frame of another page waits for the start page', async () => {
  const { renderBitmaps, calls } = rendererOf({});
  const state = { ...stateOf([{ id: 'a', only: 'phone' }]), pageId: 'kontakt' };
  assert.equal(needsStartPage({ folder: FOLDER, state }), true);
  assert.equal((await sizeFindingsOf({ folder: FOLDER, state, renderBitmaps })).size, 0);
  assert.deepEqual(calls, []);
});

test('a render that fails gets one more try, then the change passes and the log names the reason', async (t) => {
  const { renderBitmaps } = rendererOf({ [PAGE]: now, [fileOf('leck')]: { ...now, desktop: [50, 90] } });
  const log = t.mock.method(console, 'error', () => undefined);
  const failing = (times) => {
    let left = times;

    return (...args) => (left-- > 0 ? Promise.reject(new Error('kein Bild')) : renderBitmaps(...args));
  };
  const foundWith = async (render) =>
    (
      await sizeFindingsOf({
        folder: FOLDER,
        state: stateOf([{ id: 'leck', only: 'phone' }]),
        renderBitmaps: render,
      })
    ).get(fileOf('leck'));

  assert.equal((await foundWith(failing(1))).length, 1);
  assert.equal(log.mock.callCount(), 0);
  assert.deepEqual(await foundWith(failing(2)), []);
  assert.match(log.mock.calls[0].arguments[0], /leck: the other size is not checked: kein Bild/u);
});
