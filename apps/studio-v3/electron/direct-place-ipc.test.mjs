import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const PRODUCTS = [
  { frame: 'kopf', ids: ['bank', 'holz', 'masse', 'termin'], tag: 'section' },
  { frame: 'leiste', ids: ['tore', 'stoerung', 'schicht', 'lager'], tag: 'div' },
];

const tagOf = (id, tag, more = '') =>
  `<${tag} studio-element-${id} data-section="${id}" data-name="${id}"${more}></${tag}>`;

const filesOf = ({ frame, ids, tag }, pageId) => {
  const own = ids.map((id) => tagOf(id, tag)).join('\n');
  const head = tagOf(frame, 'header', ' data-shared');
  const isStart = pageId === 'start';

  return {
    'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
    'pages/start/page.html': `${head}\n${isStart ? own : '<section data-section="mitte" data-name="Mitte"><p>Mitte</p></section>'}`,
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    ...(isStart
      ? {}
      : {
          [`pages/${pageId}/page.json`]: JSON.stringify({ free: true, split: true, name: 'Weitere' }),
          [`pages/${pageId}/content.html`]: own,
          [`pages/${pageId}/content.css`]: '',
          [`pages/${pageId}/content.component.ts`]: 'export class Inhalt {}',
        }),
    ...Object.fromEntries(
      [frame, ...ids].flatMap((id) => [
        [`elements/${id}/${id}.json`, JSON.stringify({ name: id, page: 'start', tag: id === frame ? 'header' : tag })],
        [`elements/${id}/${id}.html`, `<h2>${id}</h2>`],
        [`elements/${id}/${id}.css`, ':host { display: block; }'],
      ]),
    ),
  };
};

const fakeClaude = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { files, repair } = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, 'answers.json'))}, 'utf8'));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    fs.appendFileSync(${JSON.stringify(join(dir, 'told.txt'))}, line + '\\n');
    const isRepair = line.includes('nicht lesen');
    for (const [file, text] of Object.entries(isRepair ? repair : files)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    const say = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
    say({ type: 'assistant', message: { id: 'msg-' + Date.now(), content: [{ type: 'text', text: 'Fertig.' }] } });
    say({ type: 'result', is_error: false, duration_ms: 1, result: 'Fertig.' });
  }
});
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 1200; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const wishIn = async (t, product, { pageId = 'start', places, inside = null, repair = {} }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-direct-place-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-direct-place-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  for (const part of ['pages', 'elements', 'components', 'start/adopted.json', 'start/agent-sessions.json'])
    await rm(join(folder, part), { recursive: true, force: true });
  await writeFiles(folder, filesOf(product, pageId));
  const jsonOf = (more) => JSON.stringify({ name: 'Wie gewünscht', why: 'Weil.', direct: true, ...more });
  const roundsOf = (all) =>
    Object.fromEntries(
      Object.entries(all).map(([id, more]) => [join(folder, `pages/${pageId}/${id}-round-2/a.json`), jsonOf(more)]),
    );
  const insideRound = join(folder, `pages/${pageId}/${inside}-round-1/a`);
  await writeFile(
    join(dir, 'answers.json'),
    JSON.stringify({
      files: {
        ...roundsOf(places),
        ...(inside ? { [`${insideRound}.html`]: '<h2>Neu</h2>', [`${insideRound}.json`]: jsonOf({}) } : {}),
      },
      repair: roundsOf(repair),
    }),
  );
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), fakeClaude(dir), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
  });
  for (const level of ['error', 'info']) t.mock.method(console, level, () => undefined);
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
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  const call = (name) => handlers.get(name)({}, { key: 'tomflix', productId: 'tomflix', text: 'Mein Wunsch' });
  await call('product:watch');
  await call('chat:send');
  const file = join(folder, `pages/${pageId}/${pageId === 'start' ? 'page' : 'content'}.html`);
  const isDone = () => events.findLast(({ type }) => type === 'busy')?.busy === false;
  await until(isDone, 'the chat is free');

  return {
    call,
    folder,
    told: () => readFile(join(dir, 'told.txt'), 'utf8'),
    failed: () => events.filter(({ text }) => text?.includes('hat nicht geklappt')).length,
    noted: () => events.filter(({ type }) => type === 'noted').length,
    order: async () =>
      [...(await readFile(file, 'utf8')).matchAll(/data-section="([^"]+)"/gu)]
        .map(([, id]) => id)
        .filter((id) => id !== product.frame),
    insideText: () => readFile(join(folder, `elements/${inside}/${inside}.html`), 'utf8'),
  };
};

for (const product of PRODUCTS) {
  const [a, b, c, d] = product.ids;
  const before = [a, b, c, d];
  const { frame } = product;
  const WISHES = [
    { what: 'one place up', places: { [c]: { after: a } }, after: [a, c, b, d] },
    { what: 'to the end', places: { [a]: { after: d } }, after: [b, c, d, a] },
    { what: 'first', places: { [d]: { after: frame === 'kopf' ? frame : null } }, after: [d, a, b, c] },
    { what: 'left out', places: { [b]: { drop: true } }, after: [a, c, d] },
    {
      what: 'two moved, one left out, one changed',
      places: { [b]: { after: d }, [c]: { after: b }, [a]: { drop: true } },
      inside: d,
      after: [d, b, c],
    },
    {
      what: 'two moved on a further page',
      pageId: 'weitere',
      places: { [a]: { after: d }, [d]: { after: null } },
      after: [d, a, b, c],
    },
    { what: 'left out on a further page', pageId: 'weitere', places: { [c]: { drop: true } }, after: [a, b, d] },
  ];
  for (const { what, after, inside, ...wish } of WISHES)
    test(`${frame}: a wish in words, ${what}, is one step to undo and redo`, async (t) => {
      const studio = await wishIn(t, product, { ...wish, inside });
      assert.deepEqual(await studio.order(), after, await studio.told());
      assert.equal(studio.failed(), 0);
      assert.equal(studio.noted(), Object.keys(wish.places).length + (inside ? 1 : 0));
      if (inside) assert.equal(await studio.insideText(), '<h2>Neu</h2>');
      const state = await startStateOf(studio.folder, { pageId: wish.pageId ?? 'start' });
      assert.deepEqual([state.errors, state.directPages], [[], []]);

      await studio.call('state:undo');
      assert.deepEqual(await studio.order(), before);
      if (inside) assert.equal(await studio.insideText(), `<h2>${inside}</h2>`);
      await studio.call('state:redo');
      assert.deepEqual(await studio.order(), after);
      if (inside) assert.equal(await studio.insideText(), '<h2>Neu</h2>');
    });

  const REFUSED = [
    {
      what: 'an id the page does not have',
      places: { [a]: { after: 'nirgends' } },
      reason: /nirgends.{1,40}gibt es unter/u,
    },
    { what: 'a circle', places: { [a]: { after: b }, [b]: { after: a } }, reason: /gegenseitig/u },
    {
      what: 'every section left out',
      pageId: 'weitere',
      places: Object.fromEntries(before.map((id) => [id, { drop: true }])),
      reason: /Der letzte Abschnitt bleibt/u,
    },
    {
      what: 'a part of the frame',
      pageId: 'weitere',
      places: { [frame]: { drop: true } },
      reason: /gehört zum Rahmen/u,
    },
  ];
  for (const { what, reason, ...wish } of REFUSED)
    test(`${frame}: ${what} is refused with its reason to the agent, the page stays`, async (t) => {
      const studio = await wishIn(t, product, { ...wish, repair: wish.places });
      assert.match(await studio.told(), reason);
      assert.deepEqual(await studio.order(), before);
      assert.ok(existsSync(join(studio.folder, `elements/${frame}/${frame}.html`)));
    });

  test(`${frame}: a wrong id the agent corrects in the same turn is taken over`, async (t) => {
    const studio = await wishIn(t, product, { places: { [a]: { after: 'nirgends' } }, repair: { [a]: { after: b } } });
    assert.deepEqual(await studio.order(), [b, a, c, d]);
    assert.equal(studio.failed(), 0);
  });
}
