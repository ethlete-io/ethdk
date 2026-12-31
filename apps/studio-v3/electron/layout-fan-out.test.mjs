import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { START_PAGE_ID } from './page.mjs';
import { serialized } from './queue.mjs';
import { landsLater, shownProjectOf } from './shown-copy.mjs';
import {
  BRIEF,
  LOGO_PICK,
  TEST_LIMIT_MS,
  announcements,
  busyEnds,
  drawnOf,
  emptyVariantsOf,
  freeCssOf,
  freeHtmlOf,
  lastStart,
  logoPickOf,
  roundFilesOf,
  roundOneOf,
  roundRows,
  rowIs,
  shownOf,
  statuses,
  studioWith,
  until,
  workersOf,
} from './fixtures/fan-out-studio.mjs';

const hashesOf = async (folder) => {
  const hash = async (path) =>
    createHash('sha256')
      .update(await readFile(path))
      .digest('hex');
  const data = (await readdir(join(folder, 'data'))).sort();

  return Object.fromEntries(
    await Promise.all(data.map(async (name) => [name, await hash(join(folder, 'data', name))])),
  );
};

test(
  'the round shows at once with a placeholder per variant, each replaced alone once done',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({ steps: true });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      await until(
        () => roundOneOf(lastStart(studio.events))?.variants.every(({ drawing }) => /^Wird gezeichnet/u.test(drawing)),
        'the round with a placeholder per variant, before any variant is done',
      );
      assert.equal(studio.published('pille'), false);
      assert.deepEqual(shownOf(lastStart(studio.events)), [
        ['kopfleiste', 'Abendkino', 'placeholder'],
        ['pille', 'Familiensofa', 'placeholder'],
        ['seitenleiste', 'Sammlerregal', 'placeholder'],
      ]);
      for (const variant of roundOneOf(lastStart(studio.events)).variants) {
        assert.equal(variant.inWork, true);
        assert.equal(variant.recommended, false);
      }

      await studio.open('pille-1');
      await until(
        () => /\nÜberlegt$/u.test(roundOneOf(lastStart(studio.events)).variants[1].drawing),
        'the agent state inside the placeholder',
      );
      await studio.open('pille-thought');
      await until(() => drawnOf(lastStart(studio.events)).length === 1, 'pille replaces its placeholder');
      assert.deepEqual(shownOf(lastStart(studio.events)), [
        ['kopfleiste', 'Abendkino', 'placeholder'],
        ['pille', 'Familiensofa', true],
        ['seitenleiste', 'Sammlerregal', 'placeholder'],
      ]);

      for (const gate of ['kopfleiste-1', 'kopfleiste-thought', 'seitenleiste-1', 'seitenleiste-thought'])
        await studio.open(gate);
      await until(() => announcements(studio.events).length === 1, 'the announcement');
      await until(() => drawnOf(lastStart(studio.events)).length === 3, 'every variant drawn');
      assert.ok(roundOneOf(lastStart(studio.events)).variants.every(({ drawing }) => !drawing));
      assert.deepEqual(emptyVariantsOf(studio.events), [], 'no variant ever has neither text nor page');
    } finally {
      await studio.close();
    }
  },
);

test(
  'the first start page layout round runs one read-only session per variant and announces it once',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({ bad: { seitenleiste: 1 } });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      const [shared] = await studio.turns();
      assert.equal(shared.role, 'parent');
      assert.match(shared.text, /answer with only this JSON/u);
      await delay(300);
      assert.deepEqual(workersOf(await studio.launches()), [], 'no worker before the shared turn ends');
      const hashes = await hashesOf(studio.folder);
      const busyBefore = busyEnds(studio.events);

      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      assert.deepEqual(statuses(studio.events).slice(-2), ['Plant die Startseite', 'Zeichnet 3 Seiten']);
      const workers = workersOf(await studio.launches());
      const parent = (await studio.launches()).find(({ role }) => role === 'parent');
      assert.equal(new Set([parent.sessionId, ...workers.map(({ sessionId }) => sessionId)]).size, 4);
      for (const worker of workers) {
        assert.equal(worker.fresh, true);
        assert.equal(worker.tools, 'Read,Write,Edit,Glob,Grep');
        assert.equal(worker.cwd, studio.folder);
      }
      await until(async () => (await studio.turns()).length === 4, 'three worker prompts');
      const prompts = (await studio.turns()).filter(({ role }) => role === 'worker');
      assert.deepEqual(prompts.map(({ variant }) => variant).sort(), ['kopfleiste', 'pille', 'seitenleiste']);
      const productBrief = JSON.parse(await readFile(join(studio.folder, 'start', 'brief.json'), 'utf8'));
      delete productBrief.principles;
      const brief = JSON.stringify(productBrief);
      for (const prompt of prompts) {
        for (const ext of ['html', 'css'])
          assert.ok(
            prompt.text.includes(`\`pages/start/layouts-round-1/${prompt.variant}.${ext}\``),
            `${prompt.variant}: its ${ext}`,
          );
        assert.match(prompt.text, /Write no other file/u);
        assert.equal(
          prompt.text.includes('The wishes the person can meet on it: „Schnell etwas finden“'),
          prompt.variant === 'pille',
        );
        const own = BRIEF.variants.find(({ id }) => id === prompt.variant);
        assert.ok(prompt.text.includes(`Direction: ${own.direction}`), `${prompt.variant}: its own direction`);
        for (const sibling of BRIEF.variants.filter(({ id }) => id !== prompt.variant)) {
          assert.ok(
            prompt.text.includes(`„${sibling.name}“: ${sibling.direction}`),
            `${prompt.variant}: ${sibling.id}`,
          );
        }
        assert.ok(prompt.text.includes(`- start/brief.json: ${brief}`), `${prompt.variant}: the whole product brief`);
        assert.match(prompt.text, /The message that opened this round: Logo „a“ übernommen\./u);
        assert.match(prompt.text, /Design this page/u);
      }

      await studio.open('pille-1');
      await until(() => studio.published('pille'), 'pille published');
      assert.equal(studio.published('kopfleiste'), false, 'pille is published before kopfleiste');
      await studio.open('kopfleiste-1');
      await until(() => studio.published('kopfleiste'), 'kopfleiste published');
      await until(
        () => statuses(studio.events).includes('Zeichnet 3 Seiten · 2 von 3 fertig'),
        'two of three done in the status',
      );
      assert.ok(statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'));
      const rows = roundRows(studio.events);
      const [kopf, pille, seiten] = BRIEF.variants;
      assert.deepEqual(
        rows[0].map((row, index) => rowIs(row, BRIEF.variants[index], 'zeichnet')),
        [true, true, true],
        'every variant draws at first',
      );
      const last = rows.at(-1);
      assert.ok(rowIs(last[0], kopf, 'fertig'), 'kopfleiste is done');
      assert.ok(rowIs(last[1], pille, 'fertig'), 'pille is done');
      assert.ok(rowIs(last[2], seiten, 'zeichnet'), 'seitenleiste still draws');
      assert.equal(busyEnds(studio.events), busyBefore, 'the chat stays busy while the round runs');
      await assert.rejects(
        studio.call('option:adopt', { ...studio.request, step: 'startseite', round: 1, id: 'pille', text: 'Pille.' }),
        /Die Runde ist noch in Arbeit/u,
      );

      await studio.open('seitenleiste-1');
      await until(
        async () => (await studio.turns()).some(({ variant, n }) => variant === 'seitenleiste' && n === 2),
        'the seitenleiste repair',
      );
      const repair = (await studio.turns()).find(({ variant, n }) => variant === 'seitenleiste' && n === 2);
      const seitenleiste = prompts.find(({ variant }) => variant === 'seitenleiste');
      assert.equal(repair.sessionId, seitenleiste.sessionId, 'the repair goes to the same worker session');
      assert.match(repair.text, /seitenleiste\.html: Kein Teil der Seite trägt data-section/u);
      assert.match(repair.text, /Korrigiere `pages\/start\/layouts-round-1\/seitenleiste\.html`, /u);
      assert.doesNotMatch(repair.text, /kopfleiste|pille/u);
      assert.equal(studio.published('seitenleiste'), false, 'a page without data-section is not published');
      await until(() => drawnOf(lastStart(studio.events)).length === 2, 'the state of two variants');
      assert.deepEqual(
        drawnOf(lastStart(studio.events))
          .map(({ id, inWork: marked }) => [id, marked])
          .sort(),
        [
          ['kopfleiste', false],
          ['pille', false],
        ],
      );
      assert.equal(busyEnds(studio.events), busyBefore);

      await studio.open('seitenleiste-2');
      await until(() => announcements(studio.events).length === 1, 'the announcement');
      await delay(300);
      const ids = ['kopfleiste', 'pille', 'seitenleiste'];
      const files = Object.fromEntries(
        await Promise.all(
          ids.map(async (id) => [id, JSON.parse(await readFile(join(studio.roundDir, `${id}.json`), 'utf8'))]),
        ),
      );
      assert.deepEqual((await readdir(studio.roundDir)).sort(), roundFilesOf(ids));
      assert.deepEqual(files.pille, {
        name: 'Familiensofa',
        why: BRIEF.variants[1].why,
        meets: ['Schnell etwas finden'],
        recommended: true,
        place: 1,
        foundations: BRIEF.variants[1].foundations,
      });
      assert.deepEqual(
        Object.entries(files)
          .filter(([, file]) => file.recommended)
          .map(([id]) => id),
        ['pille'],
      );
      for (const id of ids) {
        assert.equal(await readFile(join(studio.roundDir, `${id}.html`), 'utf8'), freeHtmlOf(id, true), `${id}.html`);
        assert.equal(await readFile(join(studio.roundDir, `${id}.css`), 'utf8'), freeCssOf(id), `${id}.css`);
      }
      await until(
        () => lastStart(studio.events)?.layoutRounds?.[0]?.variants.length === 3,
        'the state of three variants',
      );
      const shown = lastStart(studio.events).layoutRounds[0].variants;
      assert.deepEqual(
        shown.find(({ id }) => id === 'seitenleiste').page.free,
        { html: freeHtmlOf('seitenleiste', true), css: freeCssOf('seitenleiste') },
        'the state carries the free page as written',
      );
      assert.deepEqual(shown.find(({ id }) => id === 'pille').page.sections, [
        { id: 'kopf', name: 'kopf' },
        { id: 'regal', name: 'regal' },
      ]);
      assert.deepEqual(await hashesOf(studio.folder), hashes, 'workers leave data/ alone');
      assert.equal(announcements(studio.events).length, 1);
      assert.match(announcements(studio.events)[0].text, /Empfohlen: „Familiensofa“/u);
      await until(() => busyEnds(studio.events) > busyBefore, 'the chat is free after the round');
      await delay(300);
      assert.equal(busyEnds(studio.events), busyBefore + 1, 'one busy:false when the round closes');
      assert.deepEqual(emptyVariantsOf(studio.events), [], 'no variant ever has neither text nor page');
      const texts = studio.events.filter((event) => event.type === 'text').map(({ text }) => text);
      assert.ok(
        texts.every((text) => !text.includes('"variants"') && !text.includes('"page"')),
        'no JSON in the chat',
      );
      const chat = await readFile(join(studio.folder, 'start', 'chat.json'), 'utf8');
      assert.doesNotMatch(chat, /layoutCss|"variants"/u);
      assert.ok(
        lastStart(studio.events).layoutRounds[0].variants.every(({ inWork: marked }) => !marked),
        'every variant is ready',
      );
    } finally {
      await studio.close();
    }
  },
);

test(
  'a variant whose render failed while another task keeps its writes for later still shows its page',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({
      renderCheck: async (_state, _round, variantId) => {
        if (variantId !== 'kopfleiste') return { frames: [], findings: [] };
        const entered = Promise.withResolvers();
        const held = Promise.withResolvers();
        void serialized(studio.folder, () =>
          landsLater(studio.folder, () => {
            entered.resolve();

            return held.promise;
          }),
        );
        await entered.promise;
        // The worker asks for its copy in the microtasks after the throw, so the other task still holds the product then.
        setImmediate(held.resolve);
        throw new Error('round render timed out after 30000 ms');
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      await until(() => statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'), 'kopfleiste done');
      await until(() => drawnOf(lastStart(studio.events)).some(({ inWork }) => !inWork), 'the state of kopfleiste');

      assert.deepEqual(
        drawnOf(lastStart(studio.events)).map(({ id, inWork: marked, page }) => [id, marked, !!page]),
        [['kopfleiste', false, true]],
      );
    } finally {
      await studio.close();
    }
  },
);

test(
  'a finished variant shows with every file it brought while its siblings are still drawn, and none of theirs',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 12h16"/></svg>';
    const round = 'pages/start/layouts-round-1';
    const shown = join(
      shownProjectOf(studio.dir, resolve(studio.folder, '../../..')),
      '.ethlete/design/tomflix',
      round,
    );
    const bring = async (path) => {
      await mkdir(dirname(join(studio.roundDir, path)), { recursive: true });
      await writeFile(join(studio.roundDir, path), svg);
    };
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      const own = ['icons/kopfleiste/welle.svg', 'icons/kopfleiste/pille.svg', 'later-kind/kopfleiste/welle.svg'];
      const drawn = ['icons/pille/welle.svg', 'icons/pille/kopfleiste.svg', 'pille.html'];
      for (const path of [...own, ...drawn]) await bring(path);
      await studio.open('kopfleiste-1');
      await until(() => drawnOf(lastStart(studio.events)).length === 1, 'kopfleiste drawn');

      const start = lastStart(studio.events);
      assert.deepEqual(
        drawnOf(start).map(({ id }) => id),
        ['kopfleiste'],
      );
      assert.equal(start.iconSvgs['look:1:kopfleiste']?.welle, svg);
      for (const path of own) assert.equal(await readFile(join(shown, path), 'utf8'), svg, path);
      for (const path of drawn) await assert.rejects(readFile(join(shown, path)), { code: 'ENOENT' }, path);
    } finally {
      await studio.close();
    }
  },
);

test(
  'each variant row carries its own usage and steps while the head carries the round time once',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({ steps: true });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      // The label runs 20 ms ahead of the clock: at "1 s" the thought can still end below one second, and its row is gone.
      await until(
        () =>
          /^Überlegt · ([2-9]|\d{2,}) s · ↓ 400 Tokens$/u.test(roundRows(studio.events).at(-1)?.[0].steps.at(-1) ?? ''),
        'kopfleiste thinks for more than a second',
      );
      await studio.open('kopfleiste-thought');
      await until(() => statuses(studio.events).includes('Zeichnet 3 Seiten · 1 von 3 fertig'), 'kopfleiste done');

      const head = studio.events.findLast((event) => event.type === 'status');
      assert.match(head.text, /^Zeichnet 3 Seiten · 1 von 3 fertig · \d+ s$/u);
      const [kopf, pille] = head.round.variants;
      assert.ok(rowIs(kopf, BRIEF.variants[0], 'fertig'));
      assert.match(kopf.usage, /^[1-9]\d* s · ↓ 400 Tokens$/u);
      assert.equal(kopf.steps.length, 3, kopf.steps.join(' | '));
      assert.match(kopf.steps[0], /^Überlegt · [1-9]\d* s · ↓ 400 Tokens$/u);
      assert.match(kopf.steps[1], /^Zeichnet eine Variante · \d+ s$/u);
      assert.match(kopf.steps[2], /^Schreibt die Antwort · \d+ s$/u);
      assert.ok(rowIs(pille, BRIEF.variants[1], 'zeichnet'));
      assert.deepEqual(pille.steps, []);
      assert.match(pille.usage, /^\d+ s$/u);
    } finally {
      await studio.close();
    }
  },
);

test(
  'a worker that fails twice is dropped and a project switch discards a late reply',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const elsewhere = copyOfCase('STUDIO_V3_FAN_OUT_OTHER', 'studio-v3-fan-out-other-');
    const studio = await studioWith({
      bad: { seitenleiste: 2 },
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [elsewhere] }) },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      await studio.open('kopfleiste-1');
      await studio.open('seitenleiste-1');
      await until(
        async () => (await studio.turns()).some(({ variant, n }) => variant === 'seitenleiste' && n === 2),
        'the seitenleiste repair',
      );
      await studio.open('seitenleiste-2');
      await until(() => studio.published('kopfleiste'), 'kopfleiste published');
      await until(
        () => statuses(studio.events).includes('Zeichnet 2 Seiten · 1 von 2 fertig'),
        'a dropped worker counts down',
      );
      const seiten = BRIEF.variants[2];
      const rounds = roundRows(studio.events);
      assert.ok(
        rounds.some((rows) => rowIs(rows[2], seiten, 'prüft')),
        'a variant in its repair turn is checked',
      );
      assert.ok(rowIs(rounds.at(-1)[2], seiten, 'abgebrochen'), 'the dropped variant says so');
      assert.equal(studio.published('seitenleiste'), false);
      await until(
        () =>
          drawnOf(lastStart(studio.events)).length === 1 &&
          shownOf(lastStart(studio.events)).every(([id]) => id !== 'seitenleiste'),
        'the state without the dropped worker',
      );
      assert.equal(
        (await studio.turns()).filter(({ variant }) => variant === 'seitenleiste').length,
        2,
        'one repair only',
      );

      await studio.call('project:open');
      await studio.open('pille-1');
      await delay(800);
      assert.equal(studio.published('pille'), false, 'a reply after the switch publishes nothing');
      assert.deepEqual((await readdir(studio.roundDir)).filter((name) => name.endsWith('.json')).sort(), [
        'kopfleiste.json',
        'seitenleiste.undrawn.json',
      ]);
      assert.equal(announcements(studio.events).length, 0);
      assert.equal(workersOf(await studio.launches()).length, 3, 'no worker is started again');
    } finally {
      await studio.close();
      await rm(elsewhere, { recursive: true, force: true });
    }
  },
);

const pickedBefore = async (folder, picks) => {
  for (const pick of picks)
    await adoptOption(folder, {
      ...pick,
      change: { id: `vorher-${pick.step}`, text: pick.text, pageId: START_PAGE_ID, pick: true, forAgent: {} },
    });
};

test(
  'another logo, once the logo before it was taken back, starts the first start page round',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith();
    try {
      await studio.call('product:watch', studio.request);
      await pickedBefore(join(studio.roundDir, '../../..'), [logoPickOf('b')]);
      assert.deepEqual(await studio.call('state:undo', studio.request), { undo: false, redo: true });
      await studio.call('option:adopt', { ...studio.request, ...logoPickOf('c') });
      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
    } finally {
      await studio.close();
    }
  },
);

test(
  'another logo picked while the first start page round is planned leaves that one round',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith();
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await until(async () => (await studio.turns()).length === 1, 'the shared turn');
      await studio.call('option:adopt', { ...studio.request, ...logoPickOf('c') });
      await studio.open('parent-1');
      await studio.open('parent-2');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      await delay(300);
      assert.equal(workersOf(await studio.launches()).length, 3);
      const briefs = (await studio.turns()).filter(({ text }) => /answer with only this JSON/u.test(text));
      assert.equal(briefs.length, 1);
    } finally {
      await studio.close();
    }
  },
);

test(
  'the render window opens when the round starts, before a variant is drawn',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const calls = [];
    const studio = await studioWith({
      openRender: () => calls.push('open'),
      renderCheck: async (_state, _round, variantId) => {
        calls.push(variantId);

        return { frames: [], findings: [] };
      },
    });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      assert.deepEqual(calls, [], 'no window before the round');
      await studio.open('parent-1');
      await until(async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === 3, 'workers');
      assert.deepEqual(calls, ['open']);
      await Promise.all(['kopfleiste-1', 'pille-1', 'seitenleiste-1'].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');
      assert.deepEqual(calls.filter((call) => call === 'open').length, 1);
    } finally {
      await studio.close();
    }
  },
);

test(
  'the data sets each variant session plans stay with the round, a refused one comes back to it, a dropped variant keeps its own, the product keeps its own',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({
      bad: { seitenleiste: 9 },
      fixture: fileURLToPath(new URL('./fixtures/b1958-test-5/', import.meta.url)),
    });
    const set = (name, rows = [{ titel: 'Nordlicht' }]) => ({ name, fields: { titel: 'Titel' }, rows });
    const dataOf = async () => {
      const names = (await readdir(join(studio.folder, 'data')).catch(() => [])).sort();

      return Object.fromEntries(
        await Promise.all(
          names.map(async (name) => [name, JSON.parse(await readFile(join(studio.folder, 'data', name), 'utf8'))]),
        ),
      );
    };
    try {
      await mkdir(join(studio.folder, 'data'), { recursive: true });
      await writeFile(join(studio.folder, 'data', 'bestand.json'), JSON.stringify(set('Bestand')));
      const before = await dataOf();
      await writeFile(
        join(studio.dir, 'data.json'),
        JSON.stringify({
          kopfleiste: [{ sets: { 'kopfleiste-filme': set('Filme'), bestand: set('Überschrieben') } }],
          pille: [{ sets: { 'pille-filme': set('Kaputt', 'keine') } }, { sets: { 'pille-filme': set('Serien') } }],
          seitenleiste: [{ sets: { 'seitenleiste-filme': set('Weg') } }],
        }),
      );
      await studio.call('product:watch', studio.request);
      await studio.call('chat:send', {
        ...studio.request,
        text: 'lass uns nun die startseite gestalten',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) => [`${id}-1`, `${id}-2`]);
      await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
      await until(() => announcements(studio.events).length === 1, 'the announcement');

      assert.deepEqual(await dataOf(), before);
      const roundData = join(studio.roundDir, 'data');
      assert.deepEqual((await readdir(roundData)).sort(), ['kopfleiste.json', 'pille.json', 'seitenleiste.json']);
      const setsOf = async (id) => JSON.parse(await readFile(join(roundData, `${id}.json`), 'utf8')).sets;
      assert.deepEqual(await setsOf('kopfleiste'), { 'kopfleiste-filme': set('Filme'), bestand: set('Überschrieben') });
      assert.deepEqual(await setsOf('pille'), { 'pille-filme': set('Serien') });
      const repair = (await studio.turns()).find(({ variant, n }) => variant === 'pille' && n === 2);
      assert.match(repair.text, /layouts-round-1\/data\/pille\.json: "pille-filme": rows: "rows" braucht eine Liste/u);
    } finally {
      await studio.close();
    }
  },
);
