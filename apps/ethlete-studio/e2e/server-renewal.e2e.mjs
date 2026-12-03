#!/usr/bin/env node
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const built = valueOf('--built') && resolve(valueOf('--built'));
const shot = valueOf('--shot') && resolve(valueOf('--shot'));

process.env['DE_PORT'] ??= '4479';

const NAME = 'a cli renewal while the listing loads shows a loading state until the tree, never a listing error';
const VIEW = { systemProduct: 'studio', systemEntry: 'components/zoom-chip' };
const DOWN_MS = 3000;
const SAMPLE_MS = 100;
// CI run 46391975751 listed the renewed repo cold in more than 30 s; the view must keep loading that long.
const COLD_LISTING_MS = 35000;
// Studio renews only an idle server; on CI the cold real repo kept it busy for 100 s before the restart.
const RENEWAL_TIMEOUT_MS = 240000;
const TREE_TIMEOUT_MS = 120000;
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

let renewed = false;
let renewedAt = 0;
let listingSeen = false;
let restart = () => Promise.resolve();

const host = async (command, _args, designPort) => {
  if (command === 'studio_code_state') {
    return {
      cli: { running: renewed || !listingSeen ? B : A, latest: B, dirty: true },
      frontend: { latest: null },
      host: { running: null, latest: null },
    };
  }

  const state = {
    port: designPort,
    listening: true,
    managed: true,
    foreign: false,
    stale: !renewed,
    staleReason: renewed ? null : 'cli-build-outdated',
    exited: false,
    log: [],
  };

  if (command === 'design_server_state') return state;
  if (command === 'design_server_restart') {
    await restart();
    renewed = true;
    renewedAt = Date.now();

    return { ...state, stale: false, staleReason: null };
  }

  return undefined;
};

const refuses = (port) =>
  new Promise((done) => {
    const socket = connect({ host: '::1', port });

    socket.once('connect', () => (socket.destroy(), done(false)));
    socket.once('error', () => done(true));
  });

const sample = (page) =>
  page.evaluate(() => ({
    error: document.querySelector('[data-listing-error]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    tree: document.querySelectorAll('ethlete-part-tree [role="treeitem"]').length,
  }));

const startedAt = Date.now();
const result = await withStudio(
  async ({ page, studioUrl, restartDesign }) => {
    let restarting = false;

    await page.goto(studioUrl);
    await page.evaluate(
      ({ view, checkout }) => {
        localStorage.clear();
        localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, ...view }));
      },
      { view: VIEW, checkout: root },
    );
    await page.route(/\/__design\/system(\?|$)/, async (route) => {
      const heldAt = Date.now();

      if (!listingSeen) {
        listingSeen = true;
        const port = Number(new URL(route.request().url()).port);

        while (!restarting || !(await refuses(port))) await new Promise((done) => setTimeout(done, SAMPLE_MS));
      }
      while (Date.now() - heldAt < COLD_LISTING_MS) await new Promise((done) => setTimeout(done, SAMPLE_MS));

      return route.continue();
    });
    restart = async () => {
      restarting = true;
      await restartDesign(DOWN_MS);
      restarting = false;
    };
    await page.goto(studioUrl);

    const errors = [];
    let shotTaken = false;
    let last = { error: null, tree: 0 };
    const loadedAt = Date.now();

    while (renewed ? Date.now() < renewedAt + TREE_TIMEOUT_MS : Date.now() < loadedAt + RENEWAL_TIMEOUT_MS) {
      last = await sample(page).catch(() => last);

      if (last.error !== null) errors.push(`${Date.now() - startedAt} ms: ${last.error}`);
      if (shot && restarting && !shotTaken) {
        await new Promise((done) => setTimeout(done, DOWN_MS / 2));
        await page.screenshot({ path: shot });
        shotTaken = true;
      }
      if (renewed && last.tree > 0 && last.error === null) break;
      await new Promise((done) => setTimeout(done, SAMPLE_MS));
    }

    return {
      ok: renewed && errors.length === 0 && last.tree > 0,
      detail:
        `restarted ${renewed}, tree items ${last.tree}, listing errors ${errors.length}` +
        (errors.length ? ` (first ${errors[0]}, last ${errors.at(-1)})` : ''),
    };
  },
  { built, host },
);

console.log(
  `${result.ok ? 'PASS' : 'FAIL'}  ${((Date.now() - startedAt) / 1000).toFixed(1)}s  ${NAME}: ${result.detail}`,
);
console.log(`\n${result.ok ? 1 : 0}/1 passed`);
process.exit(result.ok ? 0 : 1);
