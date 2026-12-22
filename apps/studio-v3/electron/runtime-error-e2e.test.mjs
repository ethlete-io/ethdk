import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { startXvfb } from './xvfb-display.mjs';

const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const script = fileURLToPath(new URL('./fixtures/runtime-error-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const ROUND = 'pages/start/layouts-round-1';

/** What the page of each step says instead of being drawn: writes the files of a step, then renders its variant, all in one window. */
const runOf = async (t, steps) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-runtime-error-'));
  await cp(fixture, dir, { recursive: true });
  const specFile = join(dir, 'spec.json');
  await writeFile(specFile, JSON.stringify(steps));
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
    STUDIO_V3_PORT: String(await freePort()),
    XDG_CONFIG_HOME: join(dir, 'config'),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawn(
    electronBin,
    [script, '--ozone-platform=x11', join(dir, '.ethlete', 'design', 'tomflix'), specFile],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  t.after(async () => {
    child.kill('SIGKILL');
    server.kill('SIGTERM');
    await rm(dir, { recursive: true, force: true });
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  await new Promise((resolve) => child.once('exit', resolve));
  const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
  assert.ok(line, output);
  const result = JSON.parse(line.slice('RESULT '.length));
  assert.equal(result.error, undefined, result.error);

  return result;
};

const pageOf = (id, html, css = '') => ({
  [`${ROUND}/${id}.html`]: html,
  [`${ROUND}/${id}.css`]: css,
  [`${ROUND}/${id}.json`]: JSON.stringify({ name: id, why: id, recommended: true }),
});

const BOARD = `<main data-section="board">
@let order = ['open', 'planned'];
@let states = order.concat(['open', 'done'].filter((state, at, all) => !order.includes(state) && all.indexOf(state) === at));
@for (state of states; track state) {<h2>{{ state }}</h2>}
</main>`;

const clubOf = (read) => `<main data-section="team">
@let team = { captain: { name: 'Kim' } };
<h1>Team</h1>
<p>{{ ${read} }}</p>
</main>`;

const ORDERS = `<main data-section="orders">
@for (order of orders(); track $index) {<p>{{ order.price }}</p>}
<b>{{ orders()[1].price }}</b>
</main>`;

const ordersOf = (...prices) => ({
  'data/orders.json': JSON.stringify({
    name: 'Orders',
    source: 'Shop',
    fields: { price: 'Price' },
    rows: prices.map((price) => ({ price })),
  }),
});

test('a page with a runtime error is drawn once its data is repaired', { timeout: 240_000 }, async (t) => {
  const [broken, repaired] = await runOf(t, [
    { files: { ...ordersOf('12'), ...pageOf('orders', ORDERS) }, render: 'orders' },
    { files: ordersOf('12', '14'), render: 'orders' },
  ]);
  console.log(JSON.stringify({ broken, repaired }));
  assert.match(broken[0], /\(HTML-Zeile 3: `orders\(\)\[1\]\.price`, `orders\(\)\[1\]` ist undefined\)/u);
  assert.deepEqual(repaired, []);
});

test(
  'a page whose arrow function reads a @let is drawn, and a page with a runtime error is drawn once its html is repaired',
  { timeout: 240_000 },
  async (t) => {
    const [board, broken, repaired, brokenAgain, repairedAgain] = await runOf(t, [
      { files: pageOf('board', BOARD), render: 'board' },
      { files: pageOf('club', clubOf('$any(team).coach.name')), render: 'club' },
      { files: { [`${ROUND}/club.html`]: clubOf('team.captain.name') }, render: 'club' },
      { files: { [`${ROUND}/club.html`]: clubOf('$any(team).missing()') }, render: 'club' },
      { files: { [`${ROUND}/club.html`]: clubOf('team.captain.name') }, render: 'club' },
    ]);
    console.log(JSON.stringify({ board, broken, repaired, brokenAgain, repairedAgain }, null, 1));
    assert.deepEqual(board, []);
    assert.match(broken[0], /\(HTML-Zeile 4: `\$any\(team\)\.coach\.name`, `\$any\(team\)\.coach` ist undefined\)/u);
    assert.deepEqual(repaired, []);
    assert.match(brokenAgain[0], /not a function.*\(HTML-Zeile 4: `\$any\(team\)\.missing`\)/u);
    assert.deepEqual(repairedAgain, []);
  },
);
