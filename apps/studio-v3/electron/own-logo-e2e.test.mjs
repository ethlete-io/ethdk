import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { HOSTILE_SVG, pngOf } from './fixtures/own-logo.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { storedFilesIn } from './fixtures/stored-files.mjs';
import { adoptedLogoJsonOf } from './logo.mjs';

const HALF = 'elements/halbes/element.html';
const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];

const useAgent = async (t, dir, entries) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify(entries));
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: join(dir, 'project'),
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });
};

const LOGO_FILES = /^(?:assets\/logo|foundations\/logo\/)/u;
const logoFilesIn = (folder) => storedFilesIn(folder, { wanted: LOGO_FILES, encoding: 'latin1' });

const logoOnCanvasOf = async (page) => {
  const image = page.frameLocator('iframe').first().locator('et-logo-view img').first();
  await image.waitFor({ timeout: 30_000 });
  assert.ok(await image.evaluate((element) => element.decode().then(() => element.naturalWidth > 0)));

  return image.getAttribute('src');
};

/** What the logo file does when a page takes its markup in: the script marks and the requests to outside. */
const inlinedOf = async (page, svg) => {
  const requests = [];
  const note = (request) => request.url().includes('outside.invalid') && requests.push(request.url());
  page.on('request', note);
  const ran = await page.evaluate(async (markup) => {
    const host = document.createElement('div');
    document.body.append(host);
    host.append(document.createRange().createContextualFragment(markup));
    host.querySelectorAll('[class]').forEach((element) => element.dispatchEvent(new MouseEvent('click')));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const fill = getComputedStyle(host.querySelector('.a')).fill;
    host.remove();

    return { mark: window.ownLogoRan ?? null, fill };
  }, svg);
  page.off('request', note);

  return { ...ran, requests };
};

const dropOnChat = async (page, files) => {
  const cdp = await page.context().newCDPSession(page);
  const { x, y, width, height } = await page.locator('et-chat-panel').boundingBox();
  const at = { x: x + width / 2, y: y + height / 2, data: { items: [], files, dragOperationsMask: 1 } };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, ...at });
  await cdp.detach();
};

const sendFile = async (page, path, text, shot = async () => undefined) => {
  await dropOnChat(page, [path]);
  const field = page.locator('et-chat-panel textarea').last();
  await field.fill(text);
  await page.locator('et-chat-panel').getByText(basename(path)).last().waitFor();
  await shot();
  await field.press('Enter');
};

const questionsOf = (step, text, labels) =>
  JSON.stringify({
    step,
    questions: text
      ? [{ id: `${step}-frage`, text, choice: 'single', options: labels.map((label, at) => ({ id: `o${at}`, label })) }]
      : [],
  });

const exists = (path) =>
  readFile(path).then(
    () => true,
    () => false,
  );

for (const [id, type, buffer, given] of [
  ['tischlerei', 'png', pngOf({ width: 240, height: 60 }), 'assets/images/marke.png'],
  ['lagerleitstand', 'svg', Buffer.from(HOSTILE_SVG), 'start/files/marke.svg'],
])
  test(`${id}: after „Ein Logo“ a ${type} dropped in the chat is the logo, then the questions and the first page follow`, async (t) => {
    const dir = await studioDirOf(t, 'studio-own-logo-');
    const project = join(dir, 'project');
    const folder = join(project, '.ethlete/design', id);
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(project, '.ethlete/design/config.json'),
      JSON.stringify({ products: { [id]: id === 'lagerleitstand' ? { base: '@ethlete/components' } : {} } }),
    );
    await writeFiles(folder, {
      'product.json': JSON.stringify({ name: id }),
      'start/questions.json': questionsOf('start', 'Was hast du schon?', ['Noch nichts', 'Ein Logo']),
    });
    const broken = Buffer.from(pngOf({ width: 240, height: 60 }));
    broken.fill(0x55, 41, broken.length - 16);
    await writeFile(join(dir, 'kaputt.png'), broken);
    await writeFile(join(dir, `marke.${type}`), buffer);
    const taking = (file) => ({ 'start/own-logo.json': JSON.stringify({ file }) });
    await useAgent(t, dir, [
      {
        when: 'Eigenes Logo übernommen',
        steps: [{ starts: [HALF], files: { [HALF]: 'halb' } }, { gate: join(dir, 'gate') }],
        say: 'Ich plane die Startseite.',
      },
      { when: 'Kunden', say: 'Alles klar.', files: { 'start/questions.json': questionsOf('logo') } },
      { when: 'nicht als Logo nehmen', say: 'Die Datei ist kaputt. Hast du eine andere?', files: {} },
      { when: 'kaputt.png', say: 'Ich schaue sie mir an.', files: taking('assets/images/kaputt.png') },
      {
        when: `marke.${type}`,
        say: 'Danke, dein Logo ist da.',
        files: {
          ...taking(given),
          'start/questions.json': questionsOf('fragen', 'Für wen ist es?', ['Kunden', 'Team']),
        },
      },
      { when: 'Ein Logo', say: 'Zieh deine Logo-Datei als SVG oder PNG hier in den Chat.', files: {} },
    ]);
    const { page } = await launchCanvasApp(t, { dir, project });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page.locator('et-select-option').filter({ hasText: id }).click();
    const shot = async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${id}-${name}.png`) });
    };
    const chat = page.locator('et-chat-panel');
    const answer = async (label) => {
      await chat.getByText(label, { exact: true }).last().click();
      await chat.getByRole('button', { name: 'Antworten', exact: true }).last().click();
    };
    await answer('Ein Logo');
    await chat.getByText('Zieh deine Logo-Datei').waitFor();
    await shot('1-asked');
    assert.equal(await page.getByRole('button', { name: 'Eigenes Logo' }).count(), 0);

    await sendFile(page, join(dir, 'kaputt.png'), 'Hier ist es.');
    await chat.getByText('Die Datei ist kaputt.').waitFor();
    assert.deepEqual(await logoFilesIn(folder), {});

    await sendFile(page, join(dir, `marke.${type}`), 'Das ist mein Logo.', () => shot('2-file-in-the-field'));
    const src = await logoOnCanvasOf(page);
    await chat.getByText('Für wen ist es?').waitFor();
    await shot('3-logo');
    const logo = JSON.parse(await readFile(join(folder, 'foundations/logo/logo.json'), 'utf8'));
    assert.equal(logo.own, true);
    if (type === 'png') assert.equal(logo.colors.primary, '#8a5a2b');
    if (type === 'svg') {
      const kept = decodeURIComponent(src.slice(src.indexOf(',') + 1));
      for (const svg of [await readFile(join(folder, 'assets/logo.svg'), 'utf8'), kept]) {
        const inlined = await inlinedOf(page, svg);
        assert.deepEqual([inlined.mark, inlined.requests], [null, []]);
        assert.match(inlined.fill, /#g/u);
      }
    }

    await stepButtonsOf(page).undoOnce();
    assert.deepEqual(await logoFilesIn(folder), {});
    await waitFor(async () => (await page.frameLocator('iframe').first().locator('et-logo-view img').count()) === 0);
    await stepButtonsOf(page).redo.click();
    await waitFor(() => exists(join(folder, 'foundations/logo/logo.json')));
    await logoOnCanvasOf(page);

    await answer('Kunden');
    await chat.getByText('Eigenes Logo übernommen.').first().waitFor();
    await waitFor(async () => (await readFile(join(dir, 'turns.log'), 'utf8')).includes('Eigenes Logo übernommen.'));
    await waitFor(() => exists(join(folder, HALF)));
    const stop = chat.getByRole('button', { name: 'Stoppen', exact: true });
    await stop.waitFor({ timeout: 10_000 });
    assert.equal(await stop.isEnabled(), true);
    await shot('4-first-page-runs');
    await stop.click();
    await chat.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });
    assert.equal(await exists(join(folder, HALF)), false);
    assert.equal(await exists(join(folder, 'foundations/logo/logo.json')), true);
    assert.equal(await chat.getByText('Eigenes Logo übernommen.').count(), 1);
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
    await shot('5-first-page-stopped');
    assert.deepEqual(
      (await readdir(join(folder, 'start'))).filter((name) => name.startsWith('logo-round')),
      [],
    );
  });

for (const pick of PICKS)
  test(`${pick.name}: a logo sent after a picked page changes the logo only, and its undo brings the old one back`, async (t) => {
    const dir = await studioDirOf(t, 'studio-own-logo-');
    const project = join(dir, 'project');
    const folder = join(project, '.ethlete/design', pick.name);
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(project, '.ethlete/design/config.json'),
      JSON.stringify({
        products: { [pick.name]: pick.name === 'lagerleitstand' ? { base: '@ethlete/components' } : {} },
      }),
    );
    await writeSectionPick(folder, pick);
    // An open round would stand on the canvas in place of the picked page.
    for (const name of await readdir(join(folder, 'pages/start')))
      if (name.includes('-round-')) await rm(join(folder, 'pages/start', name), { recursive: true });
    const colors = { primary: '#0b5cad', background: '#ffffff', text: '#1a1a1a' };
    await writeFiles(folder, {
      'assets/logo.svg':
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="40" height="20" fill="#0b5cad"/></svg>\n',
      // Without a direction Studio shows no picked page.
      'start/direction.json': JSON.stringify({
        round: 1,
        id: 'a',
        name: 'Klar',
        why: 'Klar.',
        colors,
        fonts: { heading: 'DM Sans', body: 'DM Sans' },
        radius: 8,
        sample: { brand: pick.name, headline: 'Titel', subline: 'Satz.', button: 'Weiter', nav: ['Eins'], cards: [] },
      }),
      'foundations/logo/logo.json': JSON.stringify(
        adoptedLogoJsonOf({ number: 1 }, { id: 'a', name: pick.name, why: 'Klar.', colors }),
      ),
    });
    await writeFile(join(dir, 'marke.png'), pngOf({ width: 240, height: 60 }));
    await useAgent(t, dir, [
      {
        when: 'marke.png',
        say: 'Erledigt.',
        files: { 'start/own-logo.json': '{ "file": "assets/images/marke.png" }' },
      },
    ]);
    const { page } = await launchCanvasApp(t, { dir, project });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page.locator('et-select-option').first().click();
    const row = (name) => page.getByRole('treeitem').filter({ hasText: name }).first();
    const frame = page.frameLocator('iframe').first().locator('[data-frame-box="page:desktop"]').first();
    await row('Startseite').click();
    await frame.waitFor({ timeout: 60_000 });
    const pageText = await frame.innerText();
    await row('Logo').click();
    await logoOnCanvasOf(page);
    const before = await logoFilesIn(folder);
    const pagesBefore = await storedFilesIn(join(folder, 'pages'), { encoding: 'latin1' });

    await sendFile(page, join(dir, 'marke.png'), 'Nimm das als Logo.');
    await waitFor(async () => (await logoOnCanvasOf(page)).includes('image%2Fpng'), 'the own logo is shown', 30_000);
    assert.deepEqual(await storedFilesIn(join(folder, 'pages'), { encoding: 'latin1' }), pagesBefore);
    await row('Startseite').click();
    await frame.waitFor();
    assert.equal(await frame.innerText(), pageText);

    await stepButtonsOf(page).undoOnce();
    assert.deepEqual(await logoFilesIn(folder), before);
    assert.deepEqual(await storedFilesIn(join(folder, 'pages'), { encoding: 'latin1' }), pagesBefore);
  });

for (const way of ['pasted', 'dropped'])
  test(`a logo ${way} into the first message of a new product is its logo after that turn`, async (t) => {
    const dir = await studioDirOf(t, 'studio-own-logo-first-');
    const [log, gate, marke] = ['turns.log', 'gate', 'marke.png'].map((name) => join(dir, name));
    const png = pngOf({ width: 240, height: 60 });
    await writeFile(marke, png);
    Object.assign(process.env, {
      FAKE_AGENT_TURN_LOG: log,
      FAKE_AGENT_PRODUCT_GATE: gate,
      FAKE_AGENT_OWN_LOGO: '1',
    });
    t.after(() => {
      delete process.env.FAKE_AGENT_TURN_LOG;
      delete process.env.FAKE_AGENT_PRODUCT_GATE;
      delete process.env.FAKE_AGENT_OWN_LOGO;
    });
    const studio = await studioOf(t, CASES[0]);
    const { page, button, project } = studio;
    await studio.script([]);
    await button('Neues Produkt').click();
    await button('Anlegen').click();
    const chat = page.locator('et-chat-panel');
    await waitFor(async () => (await readFile(log, 'utf8').catch(() => '')).length > 0, 'the greeting', 30_000);
    if (way === 'dropped') await dropOnChat(page, [marke]);
    else
      await chat.evaluate((panel, data) => {
        const transfer = new DataTransfer();
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        transfer.items.add(new File([bytes], 'bild.png', { type: 'image/png' }));
        panel.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      }, png.toString('base64'));
    const field = chat.locator('textarea').last();
    await field.fill('Das ist mein Logo.');
    await chat.getByText('marke.png').or(chat.locator('img')).first().waitFor();
    await field.press('Enter');
    await writeFile(gate, '');

    const folder = join(project, '.ethlete/design/fake-produkt');
    await waitFor(() => exists(join(folder, 'foundations/logo/logo.json')), 'the logo of the new product', 60_000);
    assert.equal(JSON.parse(await readFile(join(folder, 'foundations/logo/logo.json'), 'utf8')).own, true);
    await waitFor(async () => !(await exists(join(folder, 'start/own-logo.json'))), 'the request is gone');
    assert.doesNotMatch(await readFile(log, 'utf8'), /nicht als Logo nehmen/u);
  });

test('the canvas is never white while it loads', async (t) => {
  const dir = await studioDirOf(t, 'studio-own-logo-');
  const project = join(dir, 'project');
  await mkdir(join(project, '.ethlete/design/tischlerei'), { recursive: true });
  await writeFile(join(project, '.ethlete/design/config.json'), JSON.stringify({ products: { tischlerei: {} } }));
  await writeFiles(join(project, '.ethlete/design/tischlerei'), {
    'product.json': JSON.stringify({ name: 'tischlerei' }),
  });
  await useAgent(t, dir, []);
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').first().click();
  await page.locator('iframe[title="Canvas"]').waitFor();
  await page.route('**/src/canvas/main.ts*', () => undefined);
  await page.locator('iframe[title="Canvas"]').evaluate((frame) => (frame.src = `${frame.src}`));
  await page.waitForTimeout(1500);
  const { data, width, height } = PNG.sync.read(await page.screenshot());
  const at = (Math.round(height / 2) * width + Math.round(width / 2)) * 4;
  assert.ok(data[at] < 80, `the middle of the canvas is rgb(${data.subarray(at, at + 3).join(' ')})`);
});
