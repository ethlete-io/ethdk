import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { repairPromptOf } from './round-look.mjs';
import {
  LOGO_PICK,
  TEST_LIMIT_MS,
  announcements,
  roundFilesOf,
  roundRows,
  studioWith,
  until,
  workersOf,
} from './fixtures/fan-out-studio.mjs';
import { draftOf, lookedRoundOf } from './fixtures/looked-round.mjs';

test(
  'the measured phone defects of a rendered variant go to its worker in the one repair turn and settle after it',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const renders = [];
    const cut = {
      device: 'phone',
      kind: 'cut',
      sectionId: 'kopf',
      element: 'nav.links',
      selector: '[data-section-id="kopf"] > nav:nth-child(1)',
      text: 'StartFilmeSerien',
      numbers: { boxWidth: 201, boxHeight: 24, textWidth: 229 },
    };
    const studio = await studioWith({
      renderCheck: async (state, round, variantId) => {
        renders.push({ round, variantId, variants: state.layoutRounds[0].variants.map(({ id }) => id) });

        return { frames: [], findings: variantId === 'pille' ? [cut] : [] };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1', 'pille-2'].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const turnsOf = async (id) => (await studio.turns()).filter(({ variant }) => variant === id);
      const [, repair] = await turnsOf('pille');
      assert.match(
        repair.text,
        /Mobil, Abschnitt „kopf“, nav\.links: Text abgeschnitten \(Box 201×24 px, Text 229 px breit\) – „StartFilmeSerien“/u,
      );
      assert.equal((await turnsOf('pille')).length, 2, 'one repair; the leftover finding settles');
      assert.equal((await turnsOf('kopfleiste')).length, 1, 'a clean render sends no repair');
      assert.equal((await turnsOf('seitenleiste')).length, 1);
      assert.deepEqual(
        renders.map(({ variantId }) => variantId).sort(),
        ['kopfleiste', 'pille', 'seitenleiste'],
        'each variant is rendered once, before its repair',
      );
      assert.ok(renders.every(({ round, variantId, variants }) => round === 1 && variants.includes(variantId)));
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
    } finally {
      await studio.close();
    }
  },
);

test(
  'a failed round render shows in the status line of its variant, which settles without a repair',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId) => {
        if (variantId === 'pille') throw new Error('round render timed out after 30000 ms');

        return { frames: [], findings: [] };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1'].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      const failed = roundRows(studio.events)
        .flat()
        .filter(({ error }) => error);
      assert.ok(failed.length > 0, 'the failure is in the row of its variant');
      assert.ok(failed.every(({ error }) => error === 'Bildprüfung ging nicht'));
      assert.ok(failed.every(({ id }) => id === 'pille'));
      assert.equal((await studio.turns()).filter(({ variant }) => variant === 'pille').length, 1);
    } finally {
      await studio.close();
    }
  },
);

test(
  'each worker gets the desktop and the phone shot of its rendered variant in its one review turn and may keep it',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const shotDirs = new Set();
    const studio = await studioWith({
      renderCheck: async (state, round, variantId, { shotDir }) => {
        shotDirs.add(shotDir);
        const shots = [
          { device: 'desktop', width: 1280, height: 2400 },
          { device: 'phone', width: 390, height: 3100 },
          { device: 'phone', screen: true, width: 390, height: 844 },
        ].map((shot) => ({
          ...shot,
          path: join(shotDir, `${variantId}-${shot.device}${shot.screen ? '-screen' : ''}.png`),
        }));
        await Promise.all(shots.map(({ path, device }) => writeFile(path, `png ${variantId} ${device}`)));

        return { frames: [], findings: [], shots };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.equal(shotDirs.size, 1, 'one shot folder per round');
      const [shotDir] = shotDirs;
      assert.ok(!shotDir.startsWith(studio.folder), 'no shot goes into the product folder');
      for (const worker of workersOf(await studio.launches())) assert.equal(worker.addDir, shotDir);
      for (const id of ids) {
        const turns = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.equal(turns.length, 2, `${id}: exactly one review turn`);
        const review = turns[1].text;
        assert.match(review, /je als ganze Seite/u);
        assert.match(review, /Lies alle Bilder/u);
        assert.match(review, /mit Edit, oder lass sie unverändert/u);
        assert.doesNotMatch(review, /nicht übernommen/u, 'a clean variant is reviewed, not rejected');
        for (const [device, size] of [
          ['Desktop', '1280×2400'],
          ['Mobil', '390×3100'],
          ['Mobil, erster Bildschirm', '390×844'],
        ]) {
          assert.ok(review.includes(`- ${device} (${size} px): ${join(shotDir, id)}`), `${id}: ${device} shot`);
        }
      }
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
      await until(() => !existsSync(shotDir), 'the temporary shot folder is removed with the round');
    } finally {
      await studio.close();
    }
  },
);

test(
  'the review turn names the data-only nodes the render found, also ones the template only creates at runtime',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId, { shotDir }) => {
        const path = join(shotDir, `${variantId}-desktop.png`);
        await writeFile(path, `png ${variantId}`);

        return {
          frames: [],
          findings: [],
          shots: [{ device: 'desktop', width: 1280, height: 2400, path }],
          only: { phone: ['Laufzeit-Leiste'], desktop: ['nav.oben'] },
        };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      for (const id of ids) {
        const [, review] = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.match(review.text, /Nur Mobil: Laufzeit-Leiste\. Nur Desktop: nav\.oben\./u, id);
      }
    } finally {
      await studio.close();
    }
  },
);

test(
  "Tom's chat request for the start page on a project already at Startseite runs the fan-out, render check and shot review (test-5)",
  { timeout: TEST_LIMIT_MS },
  async () => {
    const renders = [];
    const studio = await studioWith({
      fixture: fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url)),
      renderCheck: async (_state, round, variantId, { shotDir }) => {
        renders.push(variantId);
        const shots = [
          { device: 'desktop', width: 1280, height: 2400 },
          { device: 'phone', width: 390, height: 3100 },
        ].map((shot) => ({ ...shot, path: join(shotDir, `${variantId}-${shot.device}.png`) }));
        await Promise.all(shots.map(({ path, device }) => writeFile(path, `png ${variantId} ${device}`)));

        return { frames: [], findings: [], shots };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', {
        ...studio.request,
        text: 'lass uns nun die startseite gestalten',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      const [sharedTurn] = await studio.turns();
      assert.equal(sharedTurn.role, 'parent');
      assert.match(sharedTurn.text, /lass uns nun die startseite gestalten/u);
      assert.match(sharedTurn.text, /answer with only this JSON/u, 'the shared turn writes no variant file');
      const parent = (await studio.launches()).find(({ role }) => role === 'parent');
      assert.notEqual(parent.tools, 'Read,Write,Edit,Glob,Grep');

      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'one worker per variant');
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      await Promise.all(ids.flatMap((id) => [`${id}-1`, `${id}-2`]).map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.deepEqual(renders.sort(), ids, 'each variant is rendered once');
      for (const id of ids) {
        const turns = (await studio.turns()).filter(({ variant }) => variant === id);
        assert.equal(turns.length, 2, `${id}: drawn, then judged on its desktop and phone shot`);
        assert.match(turns[1].text, /je als ganze Seite/u);
      }
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(['kopfleiste', 'pille', 'seitenleiste']));
    } finally {
      await studio.close();
    }
  },
);

test('the review turn names the phone first screen as its own shot', () => {
  const shots = [
    { device: 'desktop', width: 1280, height: 2400, path: '/s/a-desktop.png' },
    { device: 'phone', width: 390, height: 3100, path: '/s/a-phone.png' },
    { device: 'phone', screen: true, width: 390, height: 844, path: '/s/a-phone-screen.png' },
  ];
  const review = repairPromptOf([], { shots, files: 'a.html und a.css' });

  assert.ok(review.includes('- Mobil, erster Bildschirm (390×844 px): /s/a-phone-screen.png'), review);
});

test(
  'a page Studio cannot draw goes back as text without a picture, and the drawn page still gets its look',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const refused = draftOf('@for (one of fehlt(); track $index) {<p>Film</p>}');
    const drawn = draftOf('<p>Film</p>');
    const { turns, rendered, final } = await lookedRoundOf([refused, drawn]);

    assert.equal(turns.length, 3);
    assert.match(turns[1], /fehlt der Datensatz "fehlt" \(pages\/start\/layouts-round-1\/data\/pille\.json\)/u);
    assert.doesNotMatch(turns[1], /\.png/u, 'the error line is no picture');
    assert.match(turns[2], /je als ganze Seite/u);
    assert.match(turns[2], /pille-desktop\.png/u);
    assert.deepEqual(rendered, [drawn], 'the kept page is not rendered again');
    assert.equal(final, drawn);
  },
);

test(
  'a page Studio cannot split goes back to its worker with the reason, before the person can pick it',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const stuck = '<form #f="ngForm" data-section="regal"><h1>Pille</h1></form>\n';
    const drawn = draftOf('<p>Film</p>');
    const { turns, final } = await lookedRoundOf([stuck, drawn]);

    assert.match(turns[1], /pille\.html: Diese Bereiche lassen sich nicht herauslösen: regal: its tag has to stay/u);
    assert.equal(final, drawn);
  },
);

test(
  'a marked component that would stay markup goes to its worker with the look, and the chat stays silent',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const markedOf = (inner) => draftOf(`<div data-component="Pillenzeile">${inner}<b>Eins</b><i>Zwei</i></div>`);
    const fixed = markedOf('<p>Drei</p>');
    const { turns, final, errors } = await lookedRoundOf([markedOf('@let drei = 3; <p>{{ drei }}</p>'), fixed, fixed]);

    assert.equal(turns.length, 3, 'no turn of its own');
    assert.match(turns[1], /„Pillenzeile“ \(data-component\) bleibt einfaches Markup/u);
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.doesNotMatch(turns[2], /bleibt einfaches Markup/u);
    assert.equal(final, fixed);
    assert.deepEqual(errors, []);
  },
);

const LACKING = '<studio-icon name="gibtsnicht"></studio-icon>';

test(
  'a missing icon or field goes to the worker in the one repair with its pictures, and the chat stays silent once it is fixed',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const drawn = draftOf('<p>Film</p>');
    const { turns, final, errors } = await lookedRoundOf([draftOf(LACKING), drawn, drawn]);

    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
    assert.match(turns[1], /pille-desktop\.png/u);
    assert.doesNotMatch(turns[1], /data-shared/u, 'what nobody sees is no repair');
    assert.doesNotMatch(turns[2], /gibt es im Iconset nicht/u);
    assert.equal(final, drawn);
    assert.deepEqual(errors, []);
  },
);

test(
  'a missing icon that no picture shows gets one repair, and what stays after it is named in the chat',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const { turns, errors, kept } = await lookedRoundOf([draftOf(LACKING), draftOf(`<p>Film</p>${LACKING}`)], {
      shots: false,
    });

    assert.equal(turns.length, 2, 'drawn and repaired once');
    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
    assert.deepEqual(errors, ['In „Familiensofa“ fehlt ein Icon.']);
    assert.deepEqual(kept, errors, 'a restart reads the line back');
  },
);

test(
  'a page Studio cannot draw goes back with its missing icons in the same message',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const { turns } = await lookedRoundOf([
      draftOf(`@for (one of fehlt(); track $index) {<p>Film</p>}${LACKING}`),
      draftOf('<p>Film</p>'),
    ]);

    assert.match(turns[1], /fehlt der Datensatz "fehlt"/u);
    assert.match(turns[1], /"gibtsnicht"> gibt es im Iconset nicht/u);
  },
);
