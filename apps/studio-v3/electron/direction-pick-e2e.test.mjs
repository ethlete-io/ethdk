import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { ICON_NAMES } from './icons.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const FOUNDATION_ROWS = ['Farben', 'Schrift', 'Abstände', 'Icons'];
const COLOR_KEYS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const GLYPHS = {
  kerbe: 'M4 12h16v3H4z',
  signal: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z',
  papier: 'M5 5h14v14H5z',
  tafel: 'M4 6h16v2H4zM4 16h16v2H4z',
};
const iconOf = (look) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${GLYPHS[look]}" fill="currentColor"/></svg>`;

const lookOf = ({ hexes, material, ...look }) => ({
  ...look,
  colors: {
    ...Object.fromEntries(COLOR_KEYS.map((key, at) => [key, `#${hexes.split(' ')[at]}`])),
    ...(material && { material }),
  },
});

const LOOKS = {
  kerbe: lookOf({
    name: 'Kerbe',
    hexes: '7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d',
    typography: { heading: { font: 'Fraunces', weight: 600 }, body: { font: 'Fraunces' } },
    spacing: { base: 5, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md: 2, lg: 4 } },
    icons: { set: 'drawn', name: 'Schnitzwerk', style: 'grob geschnitten' },
  }),
  signal: lookOf({
    name: 'Signal',
    hexes: '38d6c4 ffb020 0b0f14 1f2b38 3a4a5c eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c',
    material: { alpha: 0.6, blur: 12, edge: 0.2 },
    typography: { heading: { font: 'Jost', weight: 700 }, body: { font: 'Inter' } },
    spacing: { base: 4, steps: [1, 2, 3, 4, 6, 9, 12], radius: { sm: 6, md: 11, lg: 21 } },
    icons: { set: 'drawn', name: 'Leuchtpunkt', style: 'rund gefüllt' },
  }),
  papier: lookOf({
    name: 'Papier',
    hexes: '111111 5a5a5a ffffff ffffff 000000 000000 333333 166534 92400e b91c1c',
    typography: { heading: { font: 'Jost', weight: 800 }, body: { font: 'Inter' } },
    spacing: { base: 4, steps: [1, 2, 3, 4, 6, 10, 16], radius: { sm: 0, md: 0, lg: 0 } },
    icons: { set: 'drawn', name: 'Block', style: 'voll' },
  }),
  tafel: lookOf({
    name: 'Tafel',
    hexes: 'ffd400 ffffff 0a0a0a 0a0a0a f5f5f5 f5f5f5 bdbdbd 3ddc84 ffc53d ff7a7a',
    typography: { heading: { font: 'Fraunces', weight: 700 }, body: { font: 'Inter' } },
    spacing: { base: 4, steps: [1, 2, 3, 4, 6, 9, 12], radius: { sm: 0, md: 0, lg: 0 } },
    icons: { set: 'drawn', name: 'Strich', style: 'gerade' },
  }),
};

const PRODUCTS = [
  {
    id: 'tischlerei',
    looks: ['kerbe', 'signal'],
    question: 'Wer beauftragt dich?',
    options: ['Private Haushalte', 'Architekturbüros'],
  },
  {
    id: 'leitstand',
    base: '@ethlete/components',
    looks: ['signal', 'kerbe'],
    question: 'Wo wird das Werkzeug benutzt?',
    options: ['An der Wand', 'Am Schreibtisch'],
  },
];

const filesOf = ({ id, looks, question, options }) => ({
  'product.json': JSON.stringify({ name: id }),
  'start/questions.json': JSON.stringify({
    step: 'fragen',
    questions: [
      {
        id: 'frage',
        text: question,
        choice: 'single',
        options: options.map((label, at) => ({ id: `o${at}`, label })),
        recommended: ['o0'],
        why: 'Das bestimmt den Ton.',
      },
    ],
  }),
  ...Object.fromEntries(
    looks.flatMap((look) =>
      ICON_NAMES.map((icon) => [`start/icons-round-direction-1/${look}/${icon}.svg`, iconOf(look)]),
    ),
  ),
});

/** Three logos of the product, each drawn in the colours of another look. */
const logoFilesOf = ({ id, looks }) => {
  const logos = [...new Set([...looks, 'tafel'])].map((look, at) => ({
    id: 'abc'[at],
    name: `Zeichen ${LOOKS[look].name}`,
    why: 'Passt zur Aufgabe.',
    recommended: at === 0,
    colors: (({ primary, background, text }) => ({ primary, background, text }))(LOOKS[look].colors),
    look,
  }));
  const svgs = logos.flatMap(({ id: logo, look, colors }) => {
    const mark = `<path d="${GLYPHS[look]}" fill="${colors.primary}"/>`;
    const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0';
    const name = `<text x="30" y="19" font-family="Fraunces" font-size="18" fill="${colors.text}">${id}</text>`;

    return [
      [`start/logo-round-1-${logo}.svg`, `${open} 120 24">${mark}${name}</svg>`],
      [`start/logo-round-1-${logo}-small.svg`, `${open} 24 24">${mark}</svg>`],
    ];
  });

  return {
    ...Object.fromEntries(svgs),
    'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: logos,
    }),
  };
};

const roundOf = ({ id, looks }) => ({
  replies: ['Ruhiger'],
  directions: looks.map((look, at) => {
    const { name, ...foundations } = LOOKS[look];

    return {
      id: look,
      name,
      why: 'Passt zur Aufgabe.',
      recommended: at === 0,
      sample: { brand: id },
      foundations,
    };
  }),
});

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direction-pick-'));
  const design = join(dir, 'project/.ethlete/design');
  const product = join(design, one.id);
  const [bin, script, log] = ['bin', 'script.json', 'turns.log'].map((name) => join(dir, name));
  await writeFiles(product, filesOf(one));
  const entry = one.base ? { base: one.base } : {};
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [one.id]: entry } }));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(
    script,
    JSON.stringify([
      { when: one.options[0], say: 'Drei Logos gezeichnet.', files: logoFilesOf(one) },
      {
        when: ['Logo „', 'übernommen'],
        say: 'Zwei Richtungen gezeichnet.',
        files: {
          'start/round-1.json': JSON.stringify(roundOf(one)),
        },
      },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: join(dir, 'project'),
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: log,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
  const { page } = await launchCanvasApp(t, { dir, project: join(dir, 'project') });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: one.id }).click();

  const canvas = page.frameLocator('iframe').first();
  const row = (name) =>
    page
      .locator('nav[aria-label="Explorer"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${name}"]`) })
      .first();
  const chips = page.locator('[data-chip^="r"]');
  const shot = async (name) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page
      .getByRole('button', { name: 'Einpassen' })
      .click({ timeout: 3_000 })
      .catch(() => undefined);
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    await writeFile(join(shotDir, `${one.id}-turns.log`), await readFile(log, 'utf8').catch(() => ''));
  };
  const take = async (option) => {
    const chip = page.locator(`[data-chip*="r1:${option}"]`).first();
    await chip.waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    await chip.locator('[role="button"]').click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  return { page, canvas, product, row, chips, shot, take, turns: () => readFile(log, 'utf8') };
};

const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ');

/** What each foundation view must show of the look, in the words, colours and faces a person sees there. */
const marksOf = (look, base) => {
  const { colors, typography, spacing, icons } = LOOKS[look];

  return {
    Farben: base ? [rgbOf(colors.primary), rgbOf(colors.accent)] : [colors.primary, colors.accent, colors.background],
    Schrift: [`${typography.heading.font}`, `${typography.heading.weight}`],
    Abstände: [`${spacing.radius.md} px`, `${spacing.steps[5] * spacing.base} px`],
    Icons: [icons.name, icons.style, GLYPHS[look]],
  };
};

/** Whether `mark` stands in `seen` on its own: "2 px" is not in "12 px". */
const has = (seen, mark) => new RegExp(`(?<![\\w#.])${mark.replace(/[()]/gu, '\\$&')}(?!\\w)`, 'u').test(seen);

const FAR = { Farben: 'farben', Schrift: 'schrift', Abstände: 'abstaende', Icons: 'icons' };

/** The text of the views of `row` with the colours they paint and the icons they draw. */
const seenIn = async (canvas, row) =>
  (
    await canvas.locator(`et-${FAR[row]}-view`).evaluateAll((views) =>
      views.map((view) =>
        [
          view.innerText,
          ...[...view.querySelectorAll('[style*="mask"]')].map((icon) =>
            decodeURIComponent(icon.getAttribute('style')),
          ),
          ...[...view.querySelectorAll('*')].map((element) => {
            const color = getComputedStyle(element).backgroundColor;
            const parts = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/u.exec(color)?.slice(1);

            return parts ? `rgb(${parts.map((part) => Math.round(part * 255)).join(', ')})` : color;
          }),
        ].join('\n'),
      ),
    )
  ).join('\n');

const viewsShow = async ({ page, canvas, row, chips, shot }, { base }, look, state) => {
  const [wanted, other] = [look, look === 'kerbe' ? 'signal' : 'kerbe'].map((one) => marksOf(one, base));
  for (const name of FOUNDATION_ROWS) {
    await row(name).click();
    let seen = '';
    await waitFor(
      async () => {
        seen = await seenIn(canvas, name);

        return wanted[name].every((mark) => has(seen, mark));
      },
      `${state}: ${name} shows ${wanted[name].join(', ')}`,
      30_000,
    ).catch((error) => assert.fail(`${error.message}; seen: ${seen.slice(0, 600)}`));
    for (const mark of other[name].filter((value) => !wanted[name].includes(value)))
      assert.ok(!has(seen, mark), `${state}: ${name} shows ${mark} of the other direction`);
    assert.equal(await chips.count(), 0, `${state}: ${name} asks for no pick`);
    assert.equal(await page.getByText('Runde 0').count(), 0, `${state}: ${name} has no round 0`);
    await shot(`${state}-${FAR[name]}`);
  }
};

const openRound = async (t, one) => {
  const studio = await studioOf(t, one);
  const { page, shot, take } = studio;
  const chat = page.locator('et-chat-panel');
  await chat.getByRole('radio', { name: one.options[0] }).first().click({ timeout: 60_000 });
  await chat.getByRole('button', { name: 'Antworten', exact: true }).click();
  await chat.getByText('Drei Logos gezeichnet.').waitFor({ timeout: 60_000 });
  for (const id of 'abc') await page.locator(`[data-chip*="r1:${id}"]`).first().waitFor({ timeout: 60_000 });
  await shot('0-logo-runde');
  await take('a');
  for (const look of one.looks) await page.locator(`[data-chip*="r1:${look}"]`).first().waitFor({ timeout: 60_000 });
  await shot('1-runde');

  return { ...studio, chat };
};

const pickFirst = async (t, one) => {
  const studio = await openRound(t, one);
  const { canvas, chat, take } = studio;
  const [first] = one.looks;
  await take(first);
  await chat.getByText(`Richtung „${LOOKS[first].name}“ übernommen.`).waitFor();
  await canvas.getByRole('heading', { name: 'Ruhig' }).first().waitFor({ timeout: 90_000 });

  return { ...studio, first };
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: one picked direction sets all four foundations in the window, after the logo and before the start page`,
    { timeout: 480_000 },
    async (t) => {
      const studio = await pickFirst(t, one);
      const { product, chips, shot, first } = studio;
      await shot('2-startseite');
      await viewsShow(studio, one, first, '3');
      assert.equal(await chips.count(), 0);
      const drawn = await readdir(join(product, 'start'));
      assert.deepEqual(
        drawn.filter((name) => /^(?:colors|typography|spacing|icons)-round-\d/u.test(name)),
        [],
      );
    },
  );

  test(
    `${one.id}: an undo right after the pick clears the foundations and leads back to the directions`,
    { timeout: 480_000 },
    async (t) => {
      const { page, canvas, product, row, shot, chat, first } = await pickFirst(t, one);
      const undo = chat.getByRole('button', { name: 'Rückgängig', exact: true });
      await waitFor(() => undo.isEnabled(), 'the pick can be undone');
      await undo.click();
      await chat.getByText('Rückgängig gemacht:').first().waitFor();
      const left = await readdir(join(product, 'foundations'), { recursive: true, withFileTypes: true }).catch(
        () => [],
      );
      assert.deepEqual(
        left.filter((entry) => entry.isFile() && !entry.parentPath.endsWith('/logo')).map(({ name }) => name),
        [],
      );
      for (const name of FOUNDATION_ROWS) {
        await row(name)
          .click({ timeout: 2_000 })
          .catch(() => undefined);
        await page.waitForTimeout(500);
        const seen = await seenIn(canvas, name);
        for (const mark of marksOf(first, one.base)[name])
          assert.ok(!has(seen, mark), `after the undo ${name} still shows ${mark}`);
      }
      await row('Richtung').click();
      for (const look of one.looks) await page.locator(`[data-chip*="r1:${look}"]`).first().waitFor();
      await shot('7-undo-richtung');
    },
  );
}

test(
  'directions whose surface is the page background all show with the SDK base, and a picked one sends the agent no repair',
  { timeout: 480_000 },
  async (t) => {
    const { page, chat, row, shot, turns } = await pickFirst(t, {
      ...PRODUCTS[1],
      looks: ['papier', 'tafel', 'signal'],
    });
    const undo = chat.getByRole('button', { name: 'Rückgängig', exact: true });
    await waitFor(() => undo.isEnabled(), 'the pick can be undone');
    await page.waitForTimeout(8_000);
    await shot('8-flach-startseite');
    await row('Farben').click();
    await shot('9-flach-farben');
    assert.doesNotMatch(await turns(), /SDK-Regeln/u);
    assert.equal(await chat.getByText('nicht behoben').count(), 0);
  },
);
