import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const LOOK = 'So sieht deine Variante gerendert aus';
const ANSWER = 'Zwei Wege stehen bereit.';
const LOOK_HOLD = 5000;
const shotDir = process.env['STUDIO_SHOT_DIR'];
const PRODUCTS = [
  { id: 'kaffeeladen', files: SHOP, section: 'regal', title: 'Regal' },
  { id: 'sportverein', files: CLUB, section: 'spieltag', title: 'Spieltag' },
];
const CASES = PRODUCTS.flatMap(({ files, section, ...product }) => [
  {
    ...product,
    files,
    kind: 'section',
    dir: `pages/start/${section}-round-1`,
    chip: `section:${section}:r1:`,
    drawn: {
      html: files[`elements/${section}/${section}.html`],
      css: files[`elements/${section}/${section}.css`],
      source: files[`elements/${section}/${section}.component.ts`],
    },
  },
  {
    ...product,
    files,
    kind: 'page',
    dir: 'pages/start/layouts-round-2',
    chip: 'r2:',
    drawn: {
      html: files['pages/start/page.html'],
      css: files['pages/start/page.css'],
      source: files['pages/start/page.component.ts'],
    },
  },
]);

const agentOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-mark-answer-'));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  const previous = { ...process.env };
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const turns = join(dir, 'turns.jsonl');
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: turns,
    STUDIO_V3_RECORD: '',
  });

  return {
    script: (entries) => writeFile(join(dir, 'script.json'), JSON.stringify(entries)),
    gate: (name) => join(dir, name),
    open: (name) => writeFile(join(dir, name), ''),
    wasAsked: async (text) => (await readFile(turns, 'utf8').catch(() => '')).includes(text),
  };
};

const record = (page, prefix, answer) =>
  page.evaluate(
    ([start, text]) => {
      const rows = (window.markAnswer = []);
      const look = () => {
        const chips = [...document.querySelectorAll('[data-chip]')].filter((one) => one.dataset.chip.startsWith(start));
        const row = {
          marked: chips.filter((one) => one.querySelector('[data-in-work]')).map((one) => one.dataset.chip),
          bare: chips.filter((one) => !one.querySelector('[data-in-work]')).map((one) => one.dataset.chip),
          isAnswered: !!document.querySelector('et-chat-panel')?.innerText.includes(text),
        };
        const last = rows.at(-1);
        if (!last || JSON.stringify({ ...last, at: 0 }) !== JSON.stringify({ ...row, at: 0 }))
          rows.push({ ...row, at: Date.now() });
        requestAnimationFrame(look);
      };
      look();
    },
    [prefix, answer],
  );

for (const { id, files, title, kind, dir, chip, drawn } of CASES)
  test(
    `${id}: both variants of a ${kind} round stay marked as in work until the answer stands`,
    { timeout: 200_000 },
    async (t) => {
      const agent = await agentOf(t);
      const [first, second] = ['a', 'b'].map((key, at) =>
        alternativeOf(dir, key, {
          ...drawn,
          css: `${drawn.css} ${kind === 'page' ? 'body' : ':host'} { letter-spacing: ${at + 1}px; }`,
        }),
      );
      const style = `${dir}/a.css`;
      const fixed = { [style]: `${first[style]} h2 { letter-spacing: 3px; }` };
      await agent.script([
        {
          when: LOOK,
          steps: [{ files: fixed, starts: Object.keys(fixed) }],
          gate: agent.gate('look'),
          files: {},
          say: 'Passt so.',
        },
        {
          when: 'Zeig mir zwei Wege',
          steps: [
            { files: first, starts: Object.keys(first) },
            { gate: agent.gate('drawn'), files: second, starts: Object.keys(second) },
          ],
          say: ANSWER,
        },
        { files: {}, say: 'Gut.' },
      ]);
      const { page, canvas } = await openProduct(t, files);
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      if (kind === 'section') await markSectionIn(page, title);
      await record(page, chip, ANSWER);
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill('Zeig mir zwei Wege');
      await input.press('Enter');
      await page.waitForTimeout(3000);
      await agent.open('drawn');
      await waitFor(() => agent.wasAsked(LOOK), 'the agent looks at its variants', 45_000);
      await page.waitForTimeout(LOOK_HOLD);
      const isAnswered = await page.evaluate(() => window.markAnswer.some((row) => row.isAnswered));
      assert.ok(!isAnswered, 'the answer does not come ahead of its variants');
      if (shotDir) {
        await mkdir(shotDir, { recursive: true });
        await page.screenshot({ path: join(shotDir, `mark-answer-${id}-${kind}.png`) });
      }
      await agent.open('look');
      await waitFor(
        () => page.evaluate((text) => document.querySelector('et-chat-panel').innerText.includes(text), ANSWER),
        'the answer',
        60_000,
      );
      await page.waitForTimeout(3000);
      const rows = await page.evaluate(() => window.markAnswer);
      const early = rows.filter((row) => !row.isAnswered && row.bare.length);
      assert.deepEqual(early, [], 'no variant stands without its mark before the answer');
      assert.equal(
        rows.findLast((row) => !row.isAnswered).marked.length,
        4,
        'both variants are marked on both devices up to the answer',
      );
      assert.deepEqual(rows.at(-1).marked, [], 'the mark is gone after the answer');
    },
  );
