import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, chipSettled, CLUB, copyOf, openProduct, roundIds, roundShown, SHOP } from './fixtures/split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const agentOf = async (script) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direct-agent-'));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const turnLog = join(dir, 'turns.jsonl');
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: turnLog,
    STUDIO_V3_RECORD: '',
  });
  const clear = async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  };

  return {
    clear,
    turns: async () =>
      (await readFile(turnLog, 'utf8'))
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const content = JSON.parse(line);

          return typeof content === 'string' ? content : content.map(({ text = '' }) => text).join('\n');
        }),
  };
};

/** The page as it is drawn, without `changes.json`: that one also keeps the wishes the person sent. */
const pageFilesIn = async (product) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(product, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(product.length + 1))
        .filter(
          (path) => /^(?:elements|components|pages)\//u.test(path) && !/-round-|\.page\.|\/changes\.json$/u.test(path),
        )
        .sort()
        .map(async (path) => [path, await readFile(join(product, path), 'utf8')]),
    ),
  );

const PRODUCTS = [
  { name: 'shop', files: SHOP, id: 'fuss', label: 'Fuss', place: /Abschnitt „fuss“ .*\(\d+×\d+ px ab x \d+, y \d+/u },
  { name: 'club', files: CLUB, id: 'verein', label: 'Verein', place: /Abschnitt „verein“ ist \d+ statt \d+ px hoch/u },
];

const phoneRule = (padding) => `\n@media (max-width: 600px) { :host { padding-bottom: ${padding}px; } }`;
const LEAK = '\n:host { padding-bottom: 90px; }';

const openWithAgent = async (t, { files, id, label }, script) => {
  const { html, css = '', ...rest } = copyOf(files, id).files;
  const drawn = (number, alternatives) =>
    Object.fromEntries(
      Object.entries(alternatives).flatMap(([alternative, { rule, ...json }]) =>
        Object.entries({
          ...rest,
          html,
          css: css + rule,
          json: JSON.stringify({ why: 'Weil.', only: 'phone', ...json }),
        }).map(([ending, text]) => [`pages/start/${id}-round-${number}/${alternative}.${ending}`, text]),
      ),
    );
  const { turns, clear } = await agentOf(script(drawn));
  const app = await openProduct(t, files).finally(() => t.after(clear));
  const { page, pick, framesOf } = app;
  const input = page.getByLabel('Nachricht an den Agent');
  const wish = async (text) => {
    await waitFor(() => input.isEnabled(), 'the agent is done');
    await pick(label);
    await input.evaluate((field, value) => {
      field.focus();
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    }, text);
    await page.getByText(text, { exact: true }).first().waitFor();
  };
  await pick(label);
  await waitFor(async () => (await framesOf()).some((frame) => frame.ready), 'the page paints');

  return { ...app, wish, repairs: async () => (await turns()).filter((text) => text.includes('ändert aber auch')) };
};

for (const one of PRODUCTS) {
  const { name, id, label, place } = one;
  test(
    `${name}: a wish for the phone changes the phone alone, one that touches the desktop is refused`,
    { timeout: 240_000 },
    async (t) => {
      const direct = (rule) => ({ a: { name: 'Mehr Abstand', direct: true, rule } });
      const { page, product, shot, wish, repairs } = await openWithAgent(t, one, (drawn) => [
        { when: 'Mehr Platz am Handy', files: drawn(1, direct(phoneRule(90))), say: 'Fertig.' },
        { when: 'Nochmal am Handy', files: drawn(2, direct(LEAK)), say: 'Fertig.' },
      ]);
      await shot(`size-${name}-1-before`);

      const started = Date.now();
      await wish('Mehr Platz am Handy');
      await page.getByText(`${label}: Mehr Abstand.`).waitFor({ timeout: 60_000 });
      t.diagnostic(`${name}: ${Date.now() - started} ms from the wish to the line`);
      const taken = await pageFilesIn(product);
      assert.match(taken[`elements/${id}/${id}.css`], /max-width: 600px\)[^}]*90px/u);
      assert.deepEqual(await repairs(), []);
      await shot(`size-${name}-2-phone-only`);

      await wish('Nochmal am Handy');
      await page
        .getByText('Die Änderung „Mehr Abstand“ hat nicht geklappt. Die Seite bleibt, wie sie war.')
        .waitFor({ timeout: 60_000 });
      assert.deepEqual(await pageFilesIn(product), taken);
      const [repair] = await repairs();
      assert.match(repair, /soll nur Mobil ändern .*, ändert aber auch Desktop: /u);
      assert.match(repair, place);
      await shot(`size-${name}-3-refused`);
    },
  );
}

const twoWays = (drawn) => ({
  when: 'Zeig zwei Wege',
  files: drawn(1, { a: { name: 'Luftig', recommended: true, rule: phoneRule(90) }, b: { name: 'Weit', rule: LEAK } }),
  say: 'Fertig.',
});

test(
  'club: a round shows once the agent took the desktop change out of its alternative',
  { timeout: 240_000 },
  async (t) => {
    const [, club] = PRODUCTS;
    const app = await openWithAgent(t, club, (drawn) => [
      twoWays(drawn),
      {
        when: 'Variante „Weit“ soll nur Mobil',
        files: drawn(1, { b: { name: 'Weit', rule: phoneRule(130) } }),
        say: 'Fertig.',
      },
    ]);
    await app.wish('Zeig zwei Wege');
    await waitFor(async () => (await app.repairs()).length === 1, 'the refusal reaches the agent', 60_000);
    assert.doesNotMatch((await app.repairs())[0], /„Luftig“/u);
    await waitFor(() => app.page.getByLabel('Nachricht an den Agent').isEnabled(), 'the agent is done');
    await roundShown(app, { id: club.id, alternatives: ['a', 'b'], devices: BOTH });
    // The height in the layout: the scaled box differs in its last digits from one place on the canvas to the next.
    const heightOf = (frameId) =>
      app
        .canvas()
        .locator(`[data-frame-box="${frameId}"]`)
        .evaluate((frame) => frame.offsetHeight);
    await waitFor(async () => {
      const [page, ...alternatives] = await Promise.all(
        ['page:desktop', ...roundIds(club.id, ['a', 'b'], ['desktop'])].map(heightOf),
      );

      return alternatives.every((height) => height === page);
    }, 'both stand on the desktop as the page does');
    await app.page.waitForTimeout(1000);
    assert.equal((await app.repairs()).length, 1);
    assert.equal(await app.page.getByText('Du kannst sie trotzdem wählen').count(), 0);
    await app.shot('size-club-4-round');
  },
);

test('shop: an alternative that keeps changing the desktop is named in the chat', { timeout: 240_000 }, async (t) => {
  const [shop] = PRODUCTS;
  const app = await openWithAgent(t, shop, (drawn) => [
    twoWays(drawn),
    { when: 'Variante „Weit“ soll nur Mobil', files: {}, say: 'Fertig.' },
  ]);
  await app.wish('Zeig zwei Wege');
  await app.page
    .getByText('In der Variante „Weit“ ändert sich auch die Desktop-Ansicht. Du kannst sie trotzdem wählen.')
    .waitFor({ timeout: 60_000 });
  await roundShown(app, { id: shop.id, alternatives: ['a', 'b'], devices: BOTH });
  await app.shot('size-shop-4-round-open');
  await app.page.getByRole('button', { name: 'Einpassen' }).click();
  const chip = `section:${shop.id}:r1:b:desktop`;
  await chipSettled(app, chip);
  await app.page.locator(`[data-chip="${chip}"] [role="button"]`).click();
  await app.page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await waitFor(
    async () => (await pageFilesIn(app.product))[`elements/${shop.id}/${shop.id}.css`].includes('90px'),
    'the person can still take it',
  );
  await app.shot('size-shop-5-round-taken');
});
