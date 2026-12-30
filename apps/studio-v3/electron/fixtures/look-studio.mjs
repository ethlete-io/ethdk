import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from '../adopt.mjs';
import { askAbout } from './ask.mjs';
import { alternativeOf, productOf } from './further-studio.mjs';
import { componentRoundsOf } from '../page.mjs';
import { startStateOf } from '../product-state.mjs';
import { writeFiles } from './section-pick.mjs';
import { completeJsonlLines } from '../jsonl-lines.mjs';
import { registerStudioIpc } from '../studio-ipc.mjs';

const fakeAgent = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));
export const LOOK = 'So sieht deine Variante gerendert aus';
export const WISH = 'Zeig mir die Seite ruhiger.';
export const MEANWHILE = 'Warte, die Überschrift soll kürzer sein.';
export const ROUND = 'pages/start/layouts-round-2';
export const FAULTY = 'h1 { width: 1100px; }';
export const htmlOf = (title) => `<section data-section="gruss" data-name="Gruß" data-shared><h1>${title}</h1></section>`;

export const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

export const undrawnOf = (element) => ({
  device: 'phone',
  kind: 'not-drawn',
  sectionId: 'gruss',
  element,
  text: `${element} fehlt`,
  numbers: {},
});

const FAKE_CODEX = `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const { FAKE_AGENT_PROJECT, FAKE_AGENT_SCRIPT, FAKE_AGENT_TURN_LOG } = process.env;
const text = readFileSync(0, 'utf8');
appendFileSync(FAKE_AGENT_TURN_LOG, JSON.stringify(text) + '\\n');
const step = JSON.parse(readFileSync(FAKE_AGENT_SCRIPT, 'utf8')).find(({ when }) => text.includes(when));
for (const [path, content] of Object.entries(step?.files ?? {})) {
  const file = join(FAKE_AGENT_PROJECT, '.ethlete/design/produkt-a', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
const line = (event) => console.log(JSON.stringify(event));
line({ type: 'thread.started', thread_id: 'thread-1' });
const changes = Object.keys(step?.files ?? {}).map((path) => ({ path, kind: 'update' }));
if (changes.length) line({ type: 'item.completed', item: { id: 'i0', type: 'file_change', status: 'completed', changes } });
line({ type: 'item.completed', item: { id: 'i1', type: 'agent_message', text: step?.say ?? 'ok' } });
line({ type: 'turn.completed', usage: {} });
`;

export const studioWith = async (
  t,
  one,
  { render, script = [], files = {}, number = 2, prepare = null, cli = 'claude', window = {}, env = {} },
) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-look-'));
  const { project, product } = await productOf(dir, one);
  await prepare?.(product);
  const shownRound = `pages/start/layouts-round-${number}`;
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  await writeFile(join(bin, 'codex'), `#!/bin/sh\nexec "${process.execPath}" "${join(dir, 'codex.mjs')}"\n`);
  await chmod(join(bin, 'codex'), 0o755);
  await writeFile(join(dir, 'codex.mjs'), FAKE_CODEX);
  const variant = (key, title) => alternativeOf(ROUND, key, { html: htmlOf(title), css: FAULTY });
  await writeFile(
    join(dir, 'script.json'),
    JSON.stringify([
      ...script,
      { when: MEANWHILE, say: 'Ich kürze sie.' },
      {
        when: WISH,
        say: 'Zwei Wege gezeichnet.',
        files: { ...variant('a', 'Guten Morgen'), ...variant('b', 'Guten Abend'), ...files },
      },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    ...env,
  });
  const rendered = [];
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    ...window,
    layoutFanOut: {
      renderCheck: async (_state, _number, id, { shotDir }) => {
        const css = await readFile(join(product, shownRound, `${id}.css`), 'utf8');
        rendered.push(id);
        const findings = await render(id, css);
        const path = join(shotDir, `${id}-phone.png`);
        await writeFile(path, 'PNG');

        return { findings, shots: [{ device: 'phone', width: 390, height: 844, path }] };
      },
    },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const call = (name, request) => handlers.get(name)({}, request);
  const request = { key: 'chat', productId: 'produkt-a' };
  const turns = async () => {
    const text = await readFile(join(dir, 'turns.log'), 'utf8').catch(() => '');

    return completeJsonlLines(text).map((content) => JSON.stringify(content));
  };
  const rounds = () => events.findLast(({ type }) => type === 'start')?.layoutRounds ?? [];
  const variants = () => rounds().find((round) => round.number === number)?.variants ?? [];
  await call('product:watch', request);

  return {
    dir,
    product,
    events,
    rendered,
    call,
    request,
    say: (text) => call('chat:send', { ...request, text }),
    looks: async () => (await turns()).filter((turn) => turn.includes(LOOK)),
    turns,
    css: (id) => readFile(join(product, shownRound, `${id}.css`), 'utf8'),
    rounds,
    variants,
    opened: () =>
      until(
        () =>
          variants().length >= 2 &&
          variants().every(({ inWork }) => !inWork) &&
          !events.findLast(({ type }) => type === 'busy').busy,
        'the round opens',
      ),
    inWork: () => variants().some(({ inWork }) => inWork),
    pick: (id) => call('option:adopt', { ...request, step: 'startseite', round: number, id, text: `Weg ${id}.` }),
    failures: () =>
      events
        .filter(({ type, text }) => type === 'error' && /fehlgeschlagen|render/u.test(text))
        .map(({ text }) => text),
    picked: () => events.some(({ type, text }) => type === 'noted' && /^Weg/u.test(text)),
  };
};

export const PAGE = { width: 8, height: 3000 };
export const SECTIONS = [0, 1000, 2000].map((y, at) => ({ id: `teil-${at}`, x: 0, y, width: 8, height: 1000 }));

/** A window whose page shows a box while its condition presses something. */
export const pressWindow = () => ({
  savePng: (path) => writeFile(path, 'PNG'),
  renderBitmaps: async ({ layoutRounds, page }, number, id, { device }) => {
    const shown = layoutRounds.find((round) => round.number === number).variants.find((variant) => variant.id === id);
    const isOpen = !!(shown?.page ?? page).component.condition?.press;
    const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, isOpen ? 200 : 10);

    return {
      shots: [
        {
          device,
          ...PAGE,
          bitmap,
          sections: SECTIONS,
          ...(isOpen && { opened: { top: 100, bottom: 300, screen: 844 } }),
        },
      ],
    };
  },
});

export const FAILS = { 'cannot be read': '', 'cannot be picked': '<et-buton>Los</et-buton>' };

const SECOND_PAGE = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};

const furtherHtmlOf = (title) => `<section data-section="ort" data-name="Ort"><h1>${title}</h1></section>`;

export const PLACES = {
  'start page': async () => ({ dir: ROUND, kind: 'page', htmlOf }),
  page: async (product) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });

    return {
      dir: 'pages/neue/layouts-round-1',
      kind: 'page',
      pageId: 'neue',
      htmlOf: furtherHtmlOf,
      page: { name: 'Neue' },
    };
  },
  section: async (product, { header }) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
    await writeFiles(product, SECOND_PAGE);
    askAbout(product, [header.id]);

    return { dir: `pages/start/${header.id}-round-1`, target: header.id };
  },
  'shared section': async (product, one) => ({
    ...(await PLACES.section(product, one)),
    kind: 'section',
    pageId: 'zweite',
  }),
  component: async (product) => {
    await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
    const [{ id }] = (await startStateOf(product)).page.components;
    askAbout(product, [id, `components/${id}`]);

    return { dir: `${componentRoundsOf(id).dir}/${id}-round-1`, target: id };
  },
};

export const failedRoundOf = async (t, one, kind, { fail, broken, recommended = 'a', more = {}, newer = [] }) => {
  let place;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
      for (const id of ['a', 'b', 'c']) {
        const html = broken.includes(id) ? FAILS[fail] : (place.htmlOf?.(id) ?? `<p>${id}</p>`);
        const own = { recommended: id === recommended, ...(place.page ? { page: place.page } : {}), ...more };
        await writeFiles(product, alternativeOf(place.dir, id, { html, css: 'p { margin: 0; }', more: own }));
        if (newer.includes(id))
          await writeFiles(
            product,
            alternativeOf(
              place.dir.replace(/\d+$/u, (number) => Number(number) + 1),
              id,
              {
                html: FAILS[fail],
                css: '',
                more: own,
              },
            ),
          );
      }
    },
  });
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  await until(start, 'the first state');
  if (place.pageId) {
    await studio.call('page:show', { ...studio.request, pageId: place.pageId });
    await until(() => start().pageId === place.pageId, 'the page of the round');
  }
  const { layoutRounds, sectionRounds, pages } = start();
  const options =
    place.kind === 'page'
      ? layoutRounds.at(-1).variants
      : sectionRounds.find(({ section }) => section === place.target).alternatives;

  const pick = async (id) => {
    const { target: section, pageId = 'start' } = place;
    const shown = options.find((option) => option.id === id);
    const isComponent = kind === 'component';
    await studio.call('option:adopt', {
      ...studio.request,
      ...{ step: 'startseite', round: 1, id, pageId, section, shown, text: `Weg ${id}.` },
      ...(isComponent ? { component: true } : {}),
    });

    return studio.picked();
  };

  return {
    pick,
    ids: options.map(({ id }) => id),
    recommended: options.filter((option) => option.recommended).map(({ id }) => id),
    counts: pages.flatMap(({ openRounds }) =>
      openRounds.filter((round) => round.kind === (place.kind ?? kind)).map(({ count }) => count),
    ),
  };
};

export const FAILED_B = '„Weg b“ ist nicht dabei, weil der Entwurf nicht gelungen ist.';
export const RUN_ERROR = 'h1 fehlt';
export const AGAIN = 'Versuch es noch einmal.';
export const BREAK = 'Mach den zweiten Weg anders.';
export const GOOD_CSS = 'p { margin: 1px; }';

export const runRoundOf = async (t, one, kind, { text, first = FAULTY }) => {
  const isPage = kind === 'start page';
  const isDrawn = (css) => css.includes('margin: 1px');
  const findingsOf = (id, css) => (/(?:^|-)b$/u.test(id) && !isDrawn(css) ? [{ ...undrawnOf('h1'), text }] : []);
  const window = pressWindow();
  let place;
  const cssOf = (id) => readFile(join(studio.product, `${place.dir}/${id}.css`), 'utf8').catch(() => '');
  const studio = await studioWith(t, one, {
    render: findingsOf,
    window: isPage
      ? {}
      : {
          ...window,
          renderBitmaps: async (state, number, id, options) => {
            const drawn = await window.renderBitmaps(state, number, id, options);

            const findings = findingsOf(id, await cssOf('b'));
            const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, 99);

            return findings.length ? { shots: drawn.shots.map((shot) => ({ ...shot, bitmap })), findings } : drawn;
          },
        },
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
    },
    script: [],
  });
  const html = (id) => (isPage ? htmlOf(id) : `<p>${id}</p>`);
  const drawing = (id, css) => alternativeOf(place.dir, id, { html: html(id), css });
  await writeFile(
    join(studio.dir, 'script.json'),
    JSON.stringify([
      { when: AGAIN, say: 'Neu.', files: drawing('b', GOOD_CSS) },
      { when: BREAK, say: 'Anders.', files: drawing('b', FAULTY) },
      { when: LOOK, say: 'Passt.' },
      { when: WISH, say: 'Gezeichnet.', files: { ...drawing('a', FAULTY), ...drawing('b', first) } },
    ]),
  );
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  const shown = () =>
    (isPage
      ? studio.variants()
      : start()?.sectionRounds.find(({ section }) => section === place.target)?.alternatives) ?? [];

  return {
    ...studio,
    shown: () => shown().map(({ id, recommended }) => [id, recommended]),
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    asks: async () => (await studio.turns()).filter((turn) => turn.includes('Die Seite wird nicht gezeichnet')).length,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map((event) => event.text),
  };
};
