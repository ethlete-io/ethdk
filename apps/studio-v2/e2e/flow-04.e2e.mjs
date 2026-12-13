import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { mergedPartsOf } from '../server/merged-parts.mts';
import { designRootOf, partHashOf, readJson, sketchDirOf } from '../server/sketch-actions.mts';

const usersFirstCase = 'merged rating-badge opens in its users before the note';
const sharedChangeCase = 'a shared base-case change offers three directions with one or two users';
const userGridCase = "a shared part's round shows each direction inside every user";
const pickCase = 'picking one direction of a shared part works out only that direction';
const workOutCase = 'the worked-out direction shows each user then the part alone with its switches';
const readyPairsCase = 'the ready view shows every user before and after the change';
const alonePieceCase = 'allein renders the imported piece with the switches';
const invisibleSwitchCase =
  'a size input() switch without a visible effect is named by its real reason in the ready view';
const mergeCase = 'one merge refreshes every open user view';
const reloadCase = 'a design reload keeps every cell of an open part view';
const foundationUserCase = "a foundation change draws a component user with the part's own case values";
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (
  values.case &&
  ![
    usersFirstCase,
    sharedChangeCase,
    userGridCase,
    pickCase,
    workOutCase,
    alonePieceCase,
    readyPairsCase,
    invisibleSwitchCase,
    mergeCase,
    reloadCase,
    foundationUserCase,
  ].includes(values.case)
)
  throw new Error(`Unknown Flow 04 case: ${values.case}`);

let project = '';
let designRoot = '';
const product = 'tomflix';
const part = 'components/rating-badge';
const users = ['components/film-card', 'components/hero-banner'];
const note = 'Die Wertung soll neben dem Filmtitel stehen. SDK-Kandidat: et-button.';
const sketch = 'components-rating-badge';
const source = process.env['STUDIO_V2_FLOW04_SOURCE'];

const userColumn = (user) => new RegExp(`^${user} (unbekannt|\\d+ px)$`, 'u');

const runNode = (script, args, cwd = project) =>
  execFileSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], { cwd, encoding: 'utf8' });
const agent = (...args) => runNode('../agent/sketch-agent.mjs', args);
// Studio runs in this process: a synchronous ready blocks it, and ready refuses a sketch Studio cannot picture.
const agentWithStudio = async (...args) => {
  const script = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

  return (await promisify(execFile)(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8' })).stdout;
};

const seed = () => {
  if (source) cpSync(source, project, { recursive: true });
  else {
    const badge = join(designRoot, product, part);
    mkdirSync(badge, { recursive: true });
    writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
    );
    writeFileSync(
      join(badge, 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({ selector: 'et-test-rating', template: '<span>8,5</span>' })
export class RatingBadge {}

@Component({ selector: 'et-test-rating-board', imports: [RatingBadge], template: '<et-test-rating />' })
export default class RatingBoard {}
`,
    );
    const sdk = join(project, 'node_modules', '@ethlete', 'components');
    const entry = './fesm2022/ethlete-components.mjs';
    writeFileSync(join(project, 'package.json'), '{}');
    mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
    writeFileSync(
      join(sdk, 'package.json'),
      JSON.stringify({ exports: { '.': entry, './package.json': './package.json' } }),
    );
    writeFileSync(join(sdk, entry), 'export const button = { selector: "et-button, button[et-button]" };\n');
  }
  runNode('./flow-04-seed.mjs', [project]);
};

const badgeSelectorOf = () => {
  const badge = mergedPartsOf(designRoot, product)
    .find((entry) => entry.part === part)
    ?.exports.find((entry) => !entry.isDefault)?.selector;
  assert.ok(badge);
  return badge;
};

const sketchesNow = () => {
  const sketches = join(designRoot, product, 'sketches');
  return existsSync(sketches) ? readdirSync(sketches) : [];
};

const openPart = async (page, base) => {
  await page.goto(base);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  await page.locator('[data-merged]').waitFor();
};

const saveNote = async (page) => {
  const box = page.locator('[data-part-note]');
  await box.getByRole('button', { name: 'Notiz zum Part' }).click();
  await box.locator('[data-note-field]').fill(note);
  await box.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(box.locator('[data-note]')).toHaveText(note);
  const comments = join(designRoot, product, 'comments');
  const noteFile = readdirSync(comments).find((file) => readJson(join(comments, file)).text === note);
  assert.ok(noteFile);
  return noteFile.replace(/\.json$/u, '');
};

const playUsersFirst = async (page, base) => {
  const badge = badgeSelectorOf();
  const sketches = join(designRoot, product, 'sketches');
  const existing = sketchesNow();
  await openPart(page, base);
  const userList = page.locator('[data-part-users]');
  const preview = userList.locator('[data-part-user]');
  const box = page.locator('[data-part-note]');
  await expect(userList).toBeVisible();
  await expect(preview).toHaveCount(0);
  for (const [index, host] of ['article', 'section'].entries()) {
    await userList.getByRole('button', { name: users[index], exact: true }).click();
    await expect(preview).toHaveCount(1);
    await expect(preview.locator(`[data-direction-root] ${host} ${badge}`)).toBeVisible();
  }
  if (process.env['STUDIO_V2_FLOW04_SHOT']) await userList.screenshot({ path: process.env['STUDIO_V2_FLOW04_SHOT'] });
  await expect(box.locator('[data-open-change]')).toHaveCount(0);
  assert.deepEqual(sketchesNow(), existing);

  const noteId = await saveNote(page);
  const work = agent('wait', '--once', '--product', product);
  assert.ok(work.includes(`Note on the merged part ${product}/${part} ${noteId} ${JSON.stringify(note)}`), work);
  const lookup = `lookup --product ${product} ${part} et-button`;
  const edit = `edit --product ${product} --part ${part}`;
  assert.ok(work.includes(lookup) && work.indexOf(lookup) < work.indexOf(edit), work);
  const looked = agent('lookup', '--product', product, part, 'et-button');
  assert.ok(looked.includes(`Used by: ${users.join(', ')}`), looked);
  assert.match(looked, /^et-button: sdk, in @ethlete\/components:/mu);

  const edited = agent('edit', '--product', product, '--part', part);
  assert.ok(edited.includes(JSON.stringify(note)), edited);
  assert.deepEqual(
    readdirSync(sketches).filter((entry) => !existing.includes(entry)),
    [sketch],
  );
  assert.deepEqual(readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')).change.notes, [noteId]);
  await expect(box.locator('[data-note]')).toHaveCount(0);
  await page.locator('[data-open-change]').click();
  await expect(page.locator('[data-change-note]')).toHaveText(note);
};

const keepOnlyUser = (user) => {
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = readJson(mergedFile);
  for (const other of users.filter((entry) => entry !== user)) {
    delete merged[other];
    rmSync(join(designRoot, product, other), { recursive: true, force: true });
  }
  writeFileSync(mergedFile, JSON.stringify(merged, null, 2));
};

const addSidecar = () => {
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = readJson(mergedFile);
  const partDir = join(designRoot, product, part);
  writeFileSync(join(partDir, 'rating-badge.notes.json'), '{"kept":true}\n');
  merged[part] = { ...merged[part], hash: partHashOf(partDir) };
  writeFileSync(mergedFile, JSON.stringify(merged, null, 2));
};

const startServer = async () => {
  const started = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
  });
  await started.listen();
  return { started, base: `http://127.0.0.1:${started.httpServer.address().port}/` };
};

const playSharedChange = (kept) => async (page, base, restart) => {
  const badge = badgeSelectorOf();
  const dir = sketchDirOf(designRoot, product, sketch);
  const sketchFile = join(dir, 'sketch.json');
  const existing = sketchesNow();
  const choice = () => page.locator('[data-change]').getByRole('button', { name: 'Erst 3 Richtungen' });
  const label = `${kept.length} user(s)`;

  await openPart(page, base);
  await expect(page.locator('[data-part-user-open]')).toHaveText(kept);
  await saveNote(page);
  const edited = agent('edit', '--product', product, '--part', part);
  assert.ok(edited.includes(`apply the user's notes ${JSON.stringify(note)} to direction a`), `${label}: ${edited}`);
  await page.locator('[data-open-change]').click();
  await expect(page.locator('[data-change-note]')).toHaveText(note);
  await page.waitForTimeout(2000);
  await expect(choice(), `${label}: no choice while the agent draws a`).toHaveCount(0);
  assert.equal(readJson(sketchFile).mode, 'work-out', `${label}: edit chose the fix`);

  writeFileSync(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }, null, 2));
  const restarted = await restart();
  await page.goto(restarted);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  await expect(choice(), `${label}: the choice shows once a is drawn`).toBeVisible();
  await expect(
    page.locator('[data-change-way]').getByRole('button', { name: 'So ausarbeiten' }),
    `${label}: a worked-out change offers no second work-out`,
  ).toHaveCount(0);

  await choice().click();
  await expect
    .poll(() => readJson(sketchFile).mode, { message: `${label}: the mode is recorded` })
    .toBe('three-directions');
  const json = readJson(sketchFile);
  assert.deepEqual(
    Object.entries(json.variantInfo).map(([key, info]) => [key, info.round]),
    [
      ['a', 'r1'],
      ['b', 'r1'],
      ['c', 'r1'],
    ],
  );
  const filesOf = (key) => readdirSync(join(dir, key)).sort();
  for (const key of ['b', 'c']) {
    assert.deepEqual(filesOf(key), filesOf('a'), `${label}: ${key} holds the files of a`);
    const entry = readFileSync(join(dir, key, 'direction.component.ts'), 'utf8');
    assert.match(entry, new RegExp(`selector:\\s*['"\`]${badge}['"\`]`, 'u'), `${label}: ${key} keeps ${badge}`);
    assert.equal(
      readFileSync(join(dir, key, 'rating-badge.notes.json'), 'utf8'),
      readFileSync(join(dir, 'a', 'rating-badge.notes.json'), 'utf8'),
    );
  }
  assert.deepEqual(
    sketchesNow().filter((entry) => !existing.includes(entry)),
    [sketch],
    `${label}: no user part gets a sketch`,
  );
  const work = agent('wait', '--once', '--product', product);
  assert.ok(work.includes(`Change ${product}/${sketch} mode three-directions: draw a, b, c`), `${label}: ${work}`);
};

const playUserGrid = (kept) => async (page, base) => {
  const badge = badgeSelectorOf();
  const dir = sketchDirOf(designRoot, product, sketch);
  const label = `${kept.length} user(s)`;
  const error = 'Richtung c bricht';

  await openPart(page, base);
  await saveNote(page);
  agent('edit', '--product', product, '--part', part, '--way', 'directions');
  await expect.poll(() => readJson(join(dir, 'sketch.json')).mode).toBe('three-directions');
  const broken = join(dir, 'c', 'direction.component.ts');
  const source = readFileSync(broken, 'utf8');
  const thrown = source.replace(
    /export class (\w+) \{/u,
    `export class $1 { constructor() { throw new Error('${error}'); }`,
  );
  assert.notEqual(thrown, source, `${label}: c gets a throwing badge`);
  writeFileSync(broken, thrown);
  await page.locator('[data-open-change]').click();

  const grid = page.locator('[data-round-grid]');
  const rows = grid.locator('[data-grid-row]');
  await expect(rows, `${label}: one row per direction`).toHaveCount(3);
  for (const [index, key] of ['a', 'b', 'c'].entries()) {
    const row = rows.nth(index);
    await expect(row).toHaveAttribute('data-grid-row', key);
    await expect(row.getByRole('button', { name: 'Auswählen' }), `${label}: ${key} has one pick`).toHaveCount(1);
    const cells = row.locator('et-direction-cell');
    await expect(grid.locator('[data-grid-col]'), `${label}: one column per user`).toHaveText(kept.map(userColumn));
    for (const cell of await cells.all()) {
      if (key === 'c') {
        await expect(cell.locator('[data-direction-failed]'), `${label}: c shows that it fails`).toHaveCount(1);
        await expect(cell, `${label}: c keeps its error for the agent`).not.toContainText(error);
      } else await expect(cell.getByRole('alert'), `${label}: ${key} renders`).toHaveCount(0);
    }
  }
  for (const [index, host] of kept.map((user) => (user.endsWith('film-card') ? 'article' : 'section')).entries()) {
    for (const key of ['a', 'b']) {
      const cell = rows.nth(['a', 'b'].indexOf(key)).locator('et-direction-cell').nth(index);
      await expect(
        cell.locator(`[data-direction-root] ${host} ${badge}`),
        `${label}: ${key} inside ${host}`,
      ).toBeVisible();
    }
  }
};

const playPick = (kept) => async (page, base) => {
  const dir = sketchDirOf(designRoot, product, sketch);
  const sketchFile = join(dir, 'sketch.json');
  const label = `${kept.length} user(s)`;
  const keysNow = () => Object.keys(readJson(sketchFile).variantInfo).sort();

  await openPart(page, base);
  await saveNote(page);
  agent('edit', '--product', product, '--part', part, '--way', 'directions');
  await page.locator('[data-open-change]').click();
  await expect.poll(() => readJson(sketchFile).mode).toBe('three-directions');
  agent('wait', '--once', '--product', product);

  const grid = page.locator('[data-round-grid]');
  const rows = grid.locator('[data-grid-row]');
  await expect(rows).toHaveCount(3);
  await rows.nth(1).getByRole('button', { name: 'Auswählen' }).click();
  await expect.poll(() => readJson(sketchFile).direction?.variant, { message: `${label}: b is picked` }).toBe('b');
  const picked = readJson(sketchFile);
  assert.equal(picked.mode, 'work-out', `${label}: the pick starts the work-out`);
  assert.equal(picked.status, 'in progress', `${label}: the pick waits for the worked-out direction`);
  assert.deepEqual(keysNow(), ['a', 'b', 'c'], `${label}: the pick draws no new directions`);

  await expect(rows, `${label}: only the picked direction stays in the grid`).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-grid-row', 'b');
  await expect(rows.first().locator('[data-picked]').first()).toHaveText('gewählt');
  await expect(grid.getByRole('button', { name: 'Auswählen' })).toHaveCount(0);
  await expect(
    grid.locator('[data-grid-col]'),
    `${label}: b keeps one column per user, then the part alone`,
  ).toHaveText([...kept.map(userColumn), 'allein']);
  await expect(page.locator('[data-unchosen] summary')).toHaveText('a, c nicht gewählt');

  const work = agent('wait', '--once', '--product', product);
  const line = work.split('\n').find((entry) => entry.includes(`Change ${product}/${sketch} mode work-out`));
  assert.ok(line, `${label}: wait hands out the work-out ${work}`);
  assert.ok(line.includes(`work out only direction b in ${join(dir, 'b')}`), `${label}: ${line}`);
  assert.ok(!line.includes(join(dir, 'a')) && !line.includes(join(dir, 'c')), `${label}: ${line}`);

  const noted = await page.evaluate(
    (body) => fetch('/api/note', { method: 'POST', body: JSON.stringify(body) }).then((response) => response.ok),
    { product, sketch, direction: 'b', text: 'Etwas kleiner.' },
  );
  assert.ok(noted, `${label}: a note on b`);
  agent('round', '--product', product, '--sketch', sketch);
  const next = readJson(sketchFile);
  assert.deepEqual(keysNow(), ['a', 'b', 'c', 'd'], `${label}: the next round draws only one direction`);
  assert.deepEqual([next.variantInfo.d.round, next.variantInfo.d.from], ['r2', 'b']);
  const nextRows = page.locator('[data-round="r2"] [data-grid-row]');
  await expect(nextRows, `${label}: the next round shows d only`).toHaveCount(1);
  await expect(page.locator('[data-round="r2"] [data-grid-col]')).toHaveText([...kept.map(userColumn), 'allein']);
  assert.equal(next.direction?.variant, 'd', `${label}: the work-out round keeps the pick on its copy`);
  await expect(page.locator('[data-round="r1"] [data-grid-row]'), `${label}: round 1 stays folded`).toHaveCount(1);
  await expect(page.locator('[data-round="r1"] [data-unchosen] summary')).toHaveText('a, c nicht gewählt');
  await expect(
    page.locator('[data-round="r1"] [data-grid-row="b"] > div [data-picked]'),
    `${label}: round 1 keeps b picked`,
  ).toHaveText('gewählt');
  await expect(
    page.locator('[data-round="r2"] [data-grid-row="d"] > div [data-picked]'),
    `${label}: round 2 marks d picked`,
  ).toHaveText('gewählt');
  const again = agent('wait', '--once', '--product', product);
  const againLine = again.split('\n').find((entry) => entry.includes(`Change ${product}/${sketch} mode work-out`));
  assert.ok(againLine?.includes(`work out only direction d in ${join(dir, 'd')}`), `${label}: ${again}`);
};

const sizeSwitchOf = (source, { visible = false } = {}) =>
  `import { ElementRef as ɵElementRef, effect as ɵeffect, inject as ɵinject, input as ɵinput } from '@angular/core';\n${source.replace(
    /export class (\w+) \{/u,
    "export class $1 {\n  public size = ɵinput('md');\n  private ɵhost = ɵinject(ɵElementRef);\n" +
      "  private ɵsized = ɵeffect(() => this.ɵhost.nativeElement.setAttribute('data-size', this.size()));" +
      (visible ? "\n  private ɵlook = ɵeffect(() => (this.ɵhost.nativeElement.style.color = 'crimson'));" : ''),
  )}\nexport const switches = { size: ['md', 'sm'] } as const;\n`;

const workOutSizedB = async (page, base, kept) => {
  const badge = badgeSelectorOf();
  const dir = sketchDirOf(designRoot, product, sketch);
  const sketchFile = join(dir, 'sketch.json');
  const label = `${kept.length} user(s)`;

  await openPart(page, base);
  await saveNote(page);
  agent('edit', '--product', product, '--part', part, '--way', 'directions');
  await page.locator('[data-open-change]').click();
  await expect.poll(() => readJson(sketchFile).mode).toBe('three-directions');
  agent('wait', '--once', '--product', product);
  const rows = page.locator('[data-round-grid] [data-grid-row]');
  await expect(rows).toHaveCount(3);
  await rows.nth(1).getByRole('button', { name: 'Auswählen' }).click();
  await expect.poll(() => readJson(sketchFile).mode).toBe('work-out');
  agent('wait', '--once', '--product', product);

  const entry = join(dir, 'b', 'direction.component.ts');
  const workedOut = sizeSwitchOf(readFileSync(entry, 'utf8'));
  assert.match(workedOut, /public size = /u, `${label}: b's part gets a size input`);
  writeFileSync(entry, workedOut);

  const cells = rows.first().locator('et-direction-cell');
  await expect(
    page.locator('[data-round-grid] [data-grid-col]'),
    `${label}: each user, then the part alone`,
  ).toHaveText([...kept.map(userColumn), 'allein']);
  const sizesIn = (index) =>
    cells
      .nth(index)
      .locator(`[data-direction-root] ${badge}`)
      .evaluateAll((badges) => badges.map((element) => element.getAttribute('data-size')));

  return { badge, cells, label, sizesIn };
};

const playWorkOut = (kept) => async (page, base) => {
  const { badge, cells, label, sizesIn } = await workOutSizedB(page, base, kept);

  for (const [index, name] of [...kept, 'allein'].entries()) {
    const cell = cells.nth(index);
    await expect(cell.getByRole('alert'), `${label}: ${name} renders`).toHaveCount(0);
    await expect(cell.locator('[data-switch="size"] button'), `${label}: ${name} has the size switch`).toHaveText([
      'md',
      'sm',
    ]);
    await expect(cell.locator('[data-switch-failures]'), `${label}: ${name} has no switch failure`).toHaveCount(0);
    if (name !== 'allein')
      await expect.poll(() => sizesIn(index), { message: `${label}: ${name} starts at md` }).toContain('md');
  }
  await expect(
    cells.first().locator(`[data-direction-root] ${kept[0].endsWith('film-card') ? 'article' : 'section'} ${badge}`),
  ).toBeVisible();

  await cells.first().locator('[data-switch="size"]').getByRole('button', { name: 'sm' }).click();
  await expect
    .poll(() => sizesIn(0), { message: `${label}: the switch changes every badge in ${kept[0]}` })
    .toEqual(expect.arrayContaining(['sm']));
  assert.ok(
    (await sizesIn(0)).every((size) => size === 'sm'),
    `${label}: every badge in ${kept[0]} is sm`,
  );
  for (const index of [...kept.keys()].slice(1).concat(kept.length))
    assert.ok(
      (await sizesIn(index)).every((size) => size === 'md'),
      `${label}: cell ${index} keeps md`,
    );
};

const playAlonePiece = (kept) => async (page, base) => {
  const { cells, label, sizesIn } = await workOutSizedB(page, base, kept);
  const alone = kept.length;

  await expect(cells.nth(alone).getByRole('alert'), `${label}: allein renders`).toHaveCount(0);
  await expect
    .poll(() => sizesIn(alone), { message: `${label}: allein renders the imported piece at md` })
    .toEqual(['md']);
  await cells.nth(alone).locator('[data-switch="size"]').getByRole('button', { name: 'sm' }).click();
  await expect.poll(() => sizesIn(alone), { message: `${label}: the switch changes the piece alone` }).toEqual(['sm']);
  for (const index of kept.keys())
    assert.ok(
      (await sizesIn(index)).every((size) => size === 'md'),
      `${label}: ${kept[index]} keeps md`,
    );
};

const readySizedB = async (page, base, { visible = true } = {}) => {
  const dir = sketchDirOf(designRoot, product, sketch);
  const sketchFile = join(dir, 'sketch.json');

  await openPart(page, base);
  await saveNote(page);
  agent('edit', '--product', product, '--part', part, '--way', 'directions');
  await page.locator('[data-open-change]').click();
  await expect.poll(() => readJson(sketchFile).mode).toBe('three-directions');
  agent('wait', '--once', '--product', product);
  const rows = page.locator('[data-round-grid] [data-grid-row]');
  await expect(rows).toHaveCount(3);
  await rows.nth(1).getByRole('button', { name: 'Auswählen' }).click();
  await expect.poll(() => readJson(sketchFile).mode).toBe('work-out');
  agent('wait', '--once', '--product', product);
  const entry = join(dir, 'b', 'direction.component.ts');
  // A change that looks the same in a user folds it into the "unverändert" line once ready has pictured it.
  writeFileSync(entry, sizeSwitchOf(readFileSync(entry, 'utf8'), { visible }));
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'b',
    '--description',
    'Größe',
    '--cost',
    'klein',
  );
  await agentWithStudio('ready', '--product', product, '--sketch', sketch);
  await expect.poll(() => readJson(sketchFile).status).toBe('ready');
};

const playInvisibleSwitch = async (page, base) => {
  await readySizedB(page, base, { visible: false });
  const ready = page.locator('[data-change-ready]');

  await expect(ready.locator('[data-change-unchanged]'), 'the unchanged part is drawn').toBeVisible();
  await expect(ready.locator('[data-switch="size"] button'), 'the size switch is offered').toHaveText(['md', 'sm']);
  const failures = ready.locator('[data-switch-failures]');

  await expect(failures, 'the switch no drawn component takes is reported').toHaveCount(1);
  await expect(failures, 'it names the input() of RatingBadge, not a missing input()').toContainText(
    'size ist ein input() von RatingBadge, aber die Zelle zeichnet RatingBoard: der Schalter ändert nichts',
  );
  await expect(ready).not.toContainText('kein input()');
  const hint = await failures.locator('li').evaluate((li) => {
    const box = li.getBoundingClientRect();
    const cell = li.closest('[data-direction]').getBoundingClientRect();
    const lineHeight = parseFloat(getComputedStyle(li).lineHeight);

    return {
      right: box.right,
      cellRight: cell.right,
      scroll: li.scrollWidth,
      width: li.clientWidth,
      lines: box.height / lineHeight,
    };
  });

  expect(hint.right, 'the hint stays inside its cell column').toBeLessThanOrEqual(hint.cellRight + 1);
  expect(hint.scroll, 'the hint text is not cut at the right edge').toBeLessThanOrEqual(hint.width + 1);
  expect(hint.lines, 'the long hint wraps onto several lines').toBeGreaterThan(1.5);
  if (process.env['STUDIO_V2_FLOW04_SHOT']) await ready.screenshot({ path: process.env['STUDIO_V2_FLOW04_SHOT'] });
};

const playReadyPairs = (kept) => async (page, base) => {
  const badge = badgeSelectorOf();
  const label = `${kept.length} user(s)`;

  await readySizedB(page, base);
  const pairs = page.locator('[data-change-ready] [data-user-pair]');
  await expect(pairs, `${label}: one pair per user, without a click`).toHaveCount(kept.length);
  // Tom 10.12. (B1461): the part's own before/after leads, its users follow only as crops around the part.
  assert.ok(
    await page
      .locator('[data-change-ready]')
      .evaluate(
        (ready) =>
          !!ready.querySelector('et-change-cases') &&
          !!(
            ready.querySelector('et-change-cases').compareDocumentPosition(ready.querySelector('[data-user-pair]')) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
      ),
    `${label}: the part's own cases stand before its users`,
  );
  await expect(pairs.locator('[data-part-crop]'), `${label}: every user cell is a crop`).toHaveCount(kept.length * 2);
  await expect
    .poll(
      async () => {
        const crops = await pairs.locator('et-direction-cell').evaluateAll((cells) =>
          cells.map((cell) => ({
            crop: cell.querySelector('[data-part-crop]')?.getBoundingClientRect().height ?? 0,
            page: cell.querySelector('[data-sk-frame]')?.getBoundingClientRect().height ?? 0,
          })),
        );
        return crops.every(({ crop, page }) => crop > 0 && crop < page);
      },
      { message: `${label}: a user cell shows the part, not the whole user` },
    )
    .toBe(true);
  const sizesIn = (cell) =>
    cell
      .locator(`[data-direction-root] ${badge}`)
      .evaluateAll((badges) => badges.map((element) => element.getAttribute('data-size')));
  for (const [index, user] of kept.entries()) {
    const pair = pairs.nth(index);
    await expect(pair, `${label}: pair ${index} is ${user}`).toHaveAttribute('data-user-pair', user);
    const before = pair.locator('[data-pair-before] et-direction-cell');
    const after = pair.locator('[data-pair-after] et-direction-cell');
    for (const cell of [before, after]) {
      await expect(cell.getByRole('alert'), `${label}: ${user} renders`).toHaveCount(0);
      await expect(
        cell.locator(`[data-direction-root] ${user.endsWith('film-card') ? 'article' : 'section'} ${badge}`).first(),
        `${label}: ${user} holds the badge`,
      ).toBeVisible();
    }
    await expect
      .poll(() => sizesIn(before), { message: `${label}: ${user} before is the merged badge` })
      .toEqual(expect.arrayContaining([null]));
    assert.ok(
      (await sizesIn(before)).every((size) => size === null),
      `${label}: ${user} before has no worked-out badge`,
    );
    await expect
      .poll(() => sizesIn(after), { message: `${label}: ${user} after is the worked-out badge` })
      .toEqual(expect.arrayContaining(['md']));
  }

  const header = page.locator('header:has([data-sketch-title])');
  await expect(header.getByRole('button', { name: 'Mergen' })).toBeEnabled();
  const entry = join(sketchDirOf(designRoot, product, sketch), 'b', 'direction.component.ts');
  appendFileSync(entry, '\n');
  await expect(header.locator('#merge-reason')).toHaveText('zeichnet b');
  await expect(header.getByRole('button', { name: 'Mergen' })).toBeDisabled();
  await expect(header.getByText('zeichnet b', { exact: true })).toHaveCount(1);
};

const playMergeRefresh = (kept) => async (page, base) => {
  const badge = badgeSelectorOf();
  const label = `${kept.length} user(s)`;
  const sizesOf = (view, user) =>
    view
      .locator(`et-direction-cell [data-direction-root] ${user.endsWith('film-card') ? 'article' : 'section'} ${badge}`)
      .evaluateAll((badges) => badges.map((element) => element.getAttribute('data-size')));
  const views = [];
  for (const opened of [...kept, part]) {
    const view = await page
      .context()
      .browser()
      .newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
    await view.goto(base);
    await view.locator(`nav button[aria-label^="${opened} · "]`).click();
    for (const user of opened === part ? kept : [opened]) {
      if (opened === part)
        await view.locator('[data-part-users]').getByRole('button', { name: user, exact: true }).click();
      await expect
        .poll(() => sizesOf(view, user), { message: `${label}: ${user} in ${opened} opens with the merged badge` })
        .toEqual([null]);
      if (opened !== part || user === kept.at(-1)) views.push({ opened, user, view });
    }
    await view.evaluate(() => Object.assign(window, { ɵnotReloaded: true }));
  }

  await readySizedB(page, base);
  const merge = page.getByRole('button', { name: 'Mergen' });
  await expect(merge, `${label}: Mergen opens once the users are compared`).toBeEnabled({ timeout: 30000 });
  await page.evaluate(() => Object.assign(window, { ɵnotReloaded: true }));
  await merge.click();
  await expect
    .poll(() => existsSync(sketchDirOf(designRoot, product, sketch)), `${label}: no sketch stays open`)
    .toBe(false);

  for (const { opened, user, view } of [...views, ...kept.map((user) => ({ opened: part, user, view: page }))]) {
    if (view === page) await page.locator('[data-part-users]').getByRole('button', { name: user, exact: true }).click();
    await expect
      .poll(() => sizesOf(view, user), { message: `${label}: ${user} in the open ${opened} view shows the merge` })
      .toEqual(['md']);
    assert.equal(await view.evaluate(() => window.ɵnotReloaded), true, `${label}: ${opened} kept its page`);
    await expect(view.locator('et-direction-cell').getByRole('alert'), `${label}: ${opened} renders`).toHaveCount(0);
  }
  if (process.env['STUDIO_V2_FLOW04_SHOT'])
    await views[0].view.screenshot({ path: process.env['STUDIO_V2_FLOW04_SHOT'] });
  for (const view of new Set(views.map((entry) => entry.view))) await view.close();
};

const playReloadKeepsCells = (kept) => async (page, base) => {
  const mergedFile = join(designRoot, product, 'merged.json');
  const cells = 'et-direction-cell, et-part-matrix';
  for (const opened of [kept[0], part]) {
    const label = `${kept.length} user(s), ${opened}`;
    await page.goto(base);
    await page.locator(`nav button[aria-label^="${opened} · "]`).click();
    await expect(page.locator(`${cells} >> nth=0`), `${label}: opens with its cells`).toBeVisible();
    await page.waitForTimeout(500);
    const shown = await page.locator(cells).count();
    await page.evaluate((selector) => {
      const counts = [];
      const log = () => counts.push(document.querySelectorAll(selector).length);
      new MutationObserver(log).observe(document.body, { childList: true, subtree: true });
      const frame = () => {
        log();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      Object.assign(window, { ɵcellCounts: counts });
    }, cells);
    const reloaded = page.waitForResponse((response) => response.url().includes('/api/part-cases'));
    writeFileSync(mergedFile, readFileSync(mergedFile, 'utf8'));
    await reloaded;
    await page.waitForTimeout(1000);
    const counts = await page.evaluate(() => window.ɵcellCounts);
    console.log(`${label}: ${shown} cells, during the reload ${[...new Set(counts)].join(' -> ')}`);
    assert.equal(Math.min(...counts), shown, `${label}: the reload keeps all ${shown} cells`);
    if (process.env['STUDIO_V2_FLOW04_SHOT'] && opened === kept[0])
      await page.screenshot({ path: process.env['STUDIO_V2_FLOW04_SHOT'] });
  }
};

const spacingSource = (value) => `import { Component } from '@angular/core';

@Component({ selector: 'et-test-spacing', template: '<p>Abstand</p>', styles: \`:host { --et-spacing: ${value}; }\` })
export default class SpacingBoard {}
`;

const seedFoundationUser = () => {
  const merged = join(designRoot, product, 'merged.json');
  const tile = join(designRoot, product, 'components/poster-tile');
  const spacing = join(designRoot, product, 'foundations/spacing');
  const change = sketchDirOf(designRoot, product, 'foundations-spacing');

  mkdirSync(tile, { recursive: true });
  mkdirSync(spacing, { recursive: true });
  mkdirSync(join(change, 'a'), { recursive: true });
  writeFileSync(
    merged,
    JSON.stringify({
      ...readJson(merged),
      'foundations/spacing': { variant: 'a' },
      'components/poster-tile': { variant: 'a' },
    }),
  );
  writeFileSync(join(spacing, 'direction.component.ts'), spacingSource('0.4rem'));
  writeFileSync(
    join(tile, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';

@Component({
  selector: 'et-test-poster-tile',
  template: '<p class="tile" data-tile>{{ title().name }}</p>',
  styles: \`.tile { margin: 0; padding: calc(var(--et-spacing) * 10); }\`,
})
export default class PosterTile {
  title = input.required<{ name: string }>();
}

export const switches = { title: [{ name: 'Die Nacht der Sterne' }, { name: 'Zweiter Titel' }] };
`,
  );
  writeFileSync(join(change, 'a', 'direction.component.ts'), spacingSource('0.5rem'));
  writeFileSync(
    join(change, 'sketch.json'),
    JSON.stringify({
      target: 'foundations/spacing',
      status: 'ready',
      createdAt: '2026-12-12T10:00:00.000Z',
      change: { part: 'foundations/spacing', notes: [] },
      variantInfo: { a: { round: 'r1' } },
      rounds: [{ key: 'r1' }],
      direction: { variant: 'a', decidedAt: '2026-12-12T10:00:00.000Z' },
    }),
  );
};

const playFoundationUser = async (page, base) => {
  await page.goto(base);
  await page.locator(`nav button[data-product="${product}"][aria-label^="foundations/spacing"]`).first().click();
  const pair = page.locator('[data-user-pair="components/poster-tile"]');
  await expect(pair, 'the spacing change lists the component that reads --et-spacing').toHaveCount(1);
  const tiles = pair.locator('et-direction-cell [data-direction-root] [data-tile]');
  await expect(tiles, 'before and after draw the user').toHaveCount(2);
  await expect(pair.locator('[data-direction-failed]'), 'no user cell shows an error').toHaveCount(0);
  await expect(tiles.first()).toHaveText('Die Nacht der Sterne');
  const paddings = await tiles.evaluateAll((elements) =>
    elements.map((element) => getComputedStyle(element).paddingTop),
  );
  assert.notEqual(paddings[0], paddings[1], `before and after differ by the changed spacing: ${paddings}`);
  await expect(pair.locator('[data-own-part]'), 'the foundation change marks no own part in its users').toHaveCount(0);
  if (process.env['STUDIO_V2_FLOW04_SHOT']) await pair.screenshot({ path: process.env['STUDIO_V2_FLOW04_SHOT'] });
};

const runs = [
  ...(!values.case || values.case === foundationUserCase
    ? [{ name: foundationUserCase, play: playFoundationUser, prepare: seedFoundationUser }]
    : []),
  ...(!values.case || values.case === usersFirstCase ? [{ name: usersFirstCase, play: playUsersFirst }] : []),
  ...(!values.case || values.case === sharedChangeCase
    ? [
        { name: `${sharedChangeCase} (two)`, play: playSharedChange(users), prepare: addSidecar },
        {
          name: `${sharedChangeCase} (one)`,
          play: playSharedChange([users[0]]),
          prepare: () => {
            keepOnlyUser(users[0]);
            addSidecar();
          },
        },
      ]
    : []),
  ...(!values.case || values.case === userGridCase
    ? [
        { name: `${userGridCase} (two)`, play: playUserGrid(users) },
        { name: `${userGridCase} (one)`, play: playUserGrid([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === pickCase
    ? [
        { name: `${pickCase} (two)`, play: playPick(users) },
        { name: `${pickCase} (one)`, play: playPick([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === workOutCase
    ? [
        { name: `${workOutCase} (two)`, play: playWorkOut(users) },
        { name: `${workOutCase} (one)`, play: playWorkOut([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === alonePieceCase
    ? [
        { name: `${alonePieceCase} (two)`, play: playAlonePiece(users) },
        { name: `${alonePieceCase} (one)`, play: playAlonePiece([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === readyPairsCase
    ? [
        { name: `${readyPairsCase} (two)`, play: playReadyPairs(users) },
        { name: `${readyPairsCase} (one)`, play: playReadyPairs([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === invisibleSwitchCase
    ? [{ name: invisibleSwitchCase, play: playInvisibleSwitch }]
    : []),
  ...(!values.case || values.case === mergeCase
    ? [
        { name: `${mergeCase} (two)`, play: playMergeRefresh(users) },
        { name: `${mergeCase} (one)`, play: playMergeRefresh([users[0]]), prepare: () => keepOnlyUser(users[0]) },
      ]
    : []),
  ...(!values.case || values.case === reloadCase ? [{ name: reloadCase, play: playReloadKeepsCells(users) }] : []),
];

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const browser = await chromium.launch();
try {
  for (const run of runs) {
    project = mkdtempSync(join(tmpdir(), 'studio-v2-flow04-'));
    designRoot = designRootOf(project);
    let server;
    try {
      seed();
      run.prepare?.();
      process.env['STUDIO_V2_PROJECT'] = project;
      const first = await startServer();
      server = first.started;
      const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await run.play(page, first.base, async () => {
        await server.close();
        const next = await startServer();
        server = next.started;
        return next.base;
      });
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS ${run.name}`);
    } finally {
      await server?.close();
      rmSync(project, { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
}
