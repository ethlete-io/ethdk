import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { layoutFanOutOf } from './layout-fan-out.mjs';
import { lookOf } from './page-look.mjs';
import { startStateOf } from './product-state.mjs';

const COLORS = [
  'primary',
  'accent',
  'background',
  'surface',
  'border',
  'text',
  'textMuted',
  'success',
  'warning',
  'danger',
];
const lookFrom = (hexes, heading, set) => ({
  colors: {
    ...Object.fromEntries(hexes.split(' ').map((hex, at) => [COLORS[at], `#${hex}`])),
    material: { alpha: 1, blur: 0, edge: 0 },
  },
  typography: { heading: { font: heading, weight: 600 }, body: { font: 'Inter' } },
  spacing: { base: 4, steps: [1, 2, 3, 4, 6, 8, 12], radius: { sm: 2, md: 6, lg: 12 } },
  icons: { set },
});
const PAPER = lookFrom(
  '7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d',
  'Fraunces',
  'material-sharp',
);
const NIGHT = lookFrom(
  '38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c',
  'Jost',
  'material-rounded-fill',
);
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/></svg>';
const PRODUCTS = { tischlerei: undefined, lagerleitstand: '@ethlete/components' };
const ROUND = 'pages/start/layouts-round-1';
const HEAD = { why: 'Passt.', name: 'Eigen' };

const briefOf = (looks) =>
  JSON.stringify({
    variants: Object.entries(looks).map(([id, foundations], at) => ({
      id,
      name: `Entwurf ${id}`,
      direction: `Idee ${id}`,
      why: 'Passt.',
      recommended: at === 0,
      foundations,
    })),
  });

const roundOf = async (t, name, { own = false } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-first-looks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const design = join(dir, '.ethlete/design');
  const folder = join(design, name);
  await mkdir(design, { recursive: true });
  const base = PRODUCTS[name];
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [name]: base ? { base } : {} } }));
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name }),
    'start/logo-round-1.json': JSON.stringify({
      replies: ['Ruhiger'],
      logos: ['a', 'b', 'c'].map((id) => ({
        ...HEAD,
        id,
        colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
        recommended: id === 'a',
      })),
    }),
    ...Object.fromEntries(
      ['a', 'b', 'c'].flatMap((id) => ['', '-small'].map((size) => [`start/logo-round-1-${id}${size}.svg`, LOGO])),
    ),
    ...(own && {
      'start/round-1.json': JSON.stringify({
        replies: ['Ruhiger'],
        directions: ['a', 'b'].map((id) => ({
          ...HEAD,
          id,
          name: id,
          recommended: id === 'a',
          sample: { brand: name },
          foundations: id === 'a' ? PAPER : NIGHT,
        })),
      }),
    }),
  });
  for (const step of own ? ['logo', 'richtung'] : ['logo'])
    assert.equal((await adoptOption(folder, { step, round: 1, id: 'a' })).refusal, undefined);
  const sent = [];
  const released = [];
  const workers = [];
  const session = { root: design, productId: name, step: 'richtung', generation: 1 };
  const fanOut = layoutFanOutOf({
    emit: () => undefined,
    isCurrent: () => true,
    agentSettingsPath: join(dir, 'agent.json'),
    watch: { refresh: async () => undefined, tracked: (read) => read(), releaseRoundFindings: () => undefined },
    chat: {
      setStatus: () => undefined,
      record: () => undefined,
      releaseBusy: () => released.push(true),
      send: async (...args) => void sent.push(args),
    },
    spawnAgent: ({ onEvent }) => {
      const worker = { onEvent, messages: [], send: (message) => worker.messages.push(message), stop: () => undefined };
      workers.push(worker);

      return worker;
    },
  });
  t.after(() => fanOut.stop());
  const first = await fanOut.firstRoundOf(folder, 'startseite');

  return {
    folder,
    first,
    sent,
    released,
    workers,
    answer: (result, more) => fanOut.start('chat', session, { ...first.fanOut, ...more, result }),
  };
};

const until = async (check, what) => {
  for (let tries = 0; tries < 400; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`timed out: ${what}`);
};

const FILLED = { '<font>': 'Inter', '<icon set>': 'material-sharp', '<#rrggbb>': '#336699' };

for (const name of Object.keys(PRODUCTS)) {
  test(`${name}: without foundations the brief asks for a look per page, in a format the parsers read`, async (t) => {
    const { first } = await roundOf(t, name);
    const format = /"foundations": (\{[\s\S]*?"icons": \{[^}]*\}\})/u.exec(first.instruction)[1];
    const text = format
      .replace(/<(?:font|icon set|#rrggbb)>/gu, (hole) => FILLED[hole])
      .replace('<7 rising whole numbers>', '1, 2, 3, 4, 6, 8, 12')
      .replace(/"alpha": <number>/u, '"alpha": 1')
      .replace(/"edge": <number>/u, '"edge": 0')
      .replace(/<number>/gu, '600')
      .replace(/<px>/gu, '4');
    assert.equal(lookOf(JSON.parse(text), { id: 'a', ...HEAD }).foundations.schrift.heading.font, 'Inter');
  });

  test(`${name}: each worker gets its own values and its file carries them`, async (t) => {
    const round = await roundOf(t, name);
    await round.answer(briefOf({ a: PAPER, b: NIGHT }));
    assert.equal(round.workers.length, 2);
    const [paper, night] = round.workers.map(({ messages }) => messages[0]);
    assert.ok(paper.includes(JSON.stringify(PAPER)) && !paper.includes(JSON.stringify(NIGHT)));
    assert.match(paper, /- „Entwurf b“: Idee b Look: #38d6c4 .*Jost with Inter, radius 6\./u);
    assert.ok(night.includes(`${ROUND}/icons/b/<name>.svg`));
    assert.doesNotMatch(night, /foundations\/(?!logo)/u);
    assert.equal(/`light-elevated`/u.test(paper), !!PRODUCTS[name]);
    assert.equal(/`dark-elevated`/u.test(night), !!PRODUCTS[name]);
    assert.doesNotMatch(night, /`light/u);
    assert.doesNotMatch(paper, /`dark/u);

    const file = (ext) => join(round.folder, `${ROUND}/b.${ext}`);
    const html = '<main data-section="inhalt"><h1>Titel</h1><studio-icon name="kran"></studio-icon></main>';
    await writeFiles(round.folder, {
      [`${ROUND}/b.html`]: html,
      [`${ROUND}/b.css`]: 'main { display: grid; }',
      [`${ROUND}/b.json`]: JSON.stringify({ foundations: { ...NIGHT, icons: { set: 'gibtsnicht' } } }),
      [`${ROUND}/icons/b/kran.svg`]: LOGO.replaceAll('#8a5a2b', 'currentColor'),
    });
    round.workers[1].onEvent({ type: 'turn-end' });
    await until(() => round.workers[1].messages.length === 2, 'the message about the look');
    assert.match(round.workers[1].messages[1], /layouts-round-1\/b\.json: .*icons.*set/u);
    assert.match(round.workers[1].messages[1], /"foundations" in `pages\/start\/layouts-round-1\/b\.json`/u);
    assert.equal(existsSync(join(round.folder, 'assets/icons')), false);

    const changed = { ...NIGHT, colors: { ...NIGHT.colors, accent: '#ffcc00' } };
    await writeFile(file('json'), JSON.stringify({ name: 'Entwurf b', why: 'Passt.', foundations: changed }));
    round.workers[1].onEvent({ type: 'turn-end' });
    await until(async () => (await readFile(file('json'), 'utf8')).includes('"place"'), 'the file of Studio');
    assert.equal(JSON.parse(await readFile(file('json'), 'utf8')).foundations.colors.accent, '#ffcc00');
    assert.deepEqual((await startStateOf(round.folder)).errors, []);
  });

  test(`${name}: a wrong brief goes back once with all its errors`, async (t) => {
    const round = await roundOf(t, name);
    const wrong = briefOf({
      a: { ...PAPER, colors: { ...PAPER.colors, accent: 'rot' }, icons: { set: 'gibtsnicht' } },
      b: { ...NIGHT, typography: { ...NIGHT.typography, body: { font: 'Gibtsnicht' } } },
    });
    await round.answer(wrong);
    assert.equal(round.sent.length, 1);
    const [, , message, options] = round.sent[0];
    assert.match(message, /Entwurf a.*accent[\s\S]*Entwurf a.*icons[\s\S]*Entwurf b.*typography/u);
    assert.equal(round.workers.length + round.released.length, 0);
    await round.answer(wrong, options.fanOut);
    assert.equal(round.sent.length, 1);
    assert.equal(round.released.length, 1);
    assert.equal(round.workers.length, 0);
  });

  test(`${name}: with foundations of its own the brief and the worker know no look`, async (t) => {
    const round = await roundOf(t, name, { own: true });
    assert.doesNotMatch(round.first.instruction, /foundations/u);
    await round.answer(briefOf({ a: PAPER, b: NIGHT }));
    const [message] = round.workers[0].messages;
    assert.doesNotMatch(message, /Your look|Look:/u);
    assert.match(message, /any further file of `foundations\/`/u);
    assert.match(message, /an icon the adopted set lacks as a new `assets\/icons\/<name>\.svg`/u);
  });
}
