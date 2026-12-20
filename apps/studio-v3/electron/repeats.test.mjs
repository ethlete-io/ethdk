import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { extractElements } from './extract.mjs';
import { repeatGroupsOf } from './repeats.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const scripted = fileURLToPath(new URL('./fixtures/b1979-components', import.meta.url));
const freeHtml = () => readFile(join(fixture, 'pages/start/layouts-round-2/stoebern.html'), 'utf8');

test('repeat detection on test-8 finds the nav tiles, the poster cards across shelves and no single button', async () => {
  const groups = repeatGroupsOf(await freeHtml());
  const of = (section, count) =>
    groups.find((group) => group.places.filter((place) => place.section === section).length === count);

  assert.ok(of('titelbild', 3).html.includes('cover-chihiros'));
  const posters = groups.find((group) => group.places.length === 15);
  assert.deepEqual(
    [...new Set(posters.places.map(({ section }) => section))],
    ['reihe-krimi', 'reihe-familie', 'merkliste'],
  );
  assert.equal(groups.length, 9);
  assert.ok(groups.every((group) => !group.html.startsWith('<a class="tf-btn')));
});

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-b1979-lift-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');

  return dir;
};

const liftOf =
  (dir, { drop = false } = {}) =>
  () => ({
    send: async (text) => {
      if (!text.startsWith('Studio zerlegt')) return;
      const staging = join(dir, 'pages/start/extract');
      await cp(scripted, staging, { recursive: true });
      if (!drop) return;
      const path = join(staging, 'elements/titelbild/titelbild.html');
      const html = await readFile(path, 'utf8');
      const last = html.lastIndexOf('<studio-use part="navi-kachel"');
      await writeFile(
        path,
        html.slice(0, last) + html.slice(html.indexOf('</studio-use>', last) + '</studio-use>'.length),
      );
    },
    stop: () => undefined,
  });

test('the scripted component turn composes back to the free page byte for byte in its html', async (t) => {
  const dir = await freeProductOf(t);
  let composed = null;
  const look = async (before, after) => {
    composed = after;
    const same =
      before.html.replace(/\s+/gu, ' ') === after.html.replace(/\s+/gu, ' ').replaceAll('<li class="">', '<li>');

    return ['desktop', 'phone'].map((device) => ({ device, same }));
  };

  const result = await extractElements(dir, { look, lift: liftOf(dir) });
  assert.equal(result.state, 'extracted', result.reason);
  assert.ok(composed.html.includes('poster-breaking-bad'));
  const json = JSON.parse(await readFile(join(dir, 'components/poster/poster.json'), 'utf8'));
  assert.equal(json.name, 'Poster');
});

test('a component turn that leaves one nav tile out is refused and the page stays free', async (t) => {
  const dir = await freeProductOf(t);
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));

  const result = await extractElements(dir, { look, lift: liftOf(dir, { drop: true }) });
  assert.equal(result.state, 'refused');
  assert.match(result.reason, /nicht jede Wiederholung ist ein Baustein: w1 fehlt in titelbild \(1 von 3\)/u);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'pages/start/page.json'), 'utf8')), { free: true });
});
