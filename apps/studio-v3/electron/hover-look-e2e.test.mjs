import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';

const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
const LOOK = 'So sieht deine Variante gerendert aus';
const WISH = 'Zeig mir die Seite ruhiger.';
const ROUND = 'pages/start/layouts-round-2';
const ROW = 'flex items-center gap-(--space-3) p-(--space-2) text-inherit no-underline';
const ENTRIES = {
  lagerleitstand: ['Tor 4', 'frei ab 9 Uhr', 'Tor 7', 'belegt'],
  tischlerei: ['Esstisch Eiche', 'acht Wochen', 'Regal Esche', 'vier Wochen'],
};

const htmlOf = ([first, note, second, more], hover) => `<section data-section="gruss" data-name="Gruß" data-shared>
<h1>Heute</h1>
<a href="#" class="${ROW} ${hover}"><b>${first}</b><span class="text-(--et-surface-text-muted)">${note}</span></a>
<div class="h-[600px]"></div>
<a href="#" class="${ROW} ${hover}"><b>${second}</b><span class="text-(--et-surface-text-muted)">${more}</span></a>
</section>`;

for (const one of CASES) {
  test(
    `${one.id}: the look shows what the pointer changes, each place, and nothing where it changes nothing`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-hover-look-'));
      const log = join(dir, 'turns.log');
      process.env.FAKE_AGENT_TURN_LOG = log;
      const studio = await studioOf(t, one).finally(() =>
        t.after(async () => {
          delete process.env.FAKE_AGENT_TURN_LOG;
          await rm(dir, { recursive: true, force: true });
        }),
      );
      const entries = ENTRIES[one.id] ?? Object.values(ENTRIES)[0];
      const css = 'h1 { margin: 24px; font-size: 32px; }';
      await studio.script([
        { when: LOOK, say: 'Passt.' },
        {
          said: WISH,
          say: 'Zwei Wege gezeichnet.',
          files: {
            ...alternativeOf(ROUND, 'a', { html: htmlOf(entries, 'hover:bg-(--et-surface-tint)'), css, more: {} }),
            ...alternativeOf(ROUND, 'b', { html: htmlOf(entries, ''), css, more: {} }),
          },
        },
      ]);
      await studio.shows('r1:seite:phone', '');
      await studio.say(WISH);
      const looks = async () =>
        (await readFile(log, 'utf8'))
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
          .filter((text) => text.includes(LOOK));
      await waitFor(async () => (await looks()).length, 'the shots reach the chat session', 90_000);
      const [text] = await looks();
      const [first, second] = text.split('Variante „Weg b“');
      const paths = [...first.matchAll(/Desktop, „Hover“ \(\d+×\d+ px\): (.+\.png)$/gmu)].map(([, path]) => path);
      if (shotDir && paths.length) {
        await mkdir(shotDir, { recursive: true });
        for (const [at, path] of paths.entries()) await copyFile(path, join(shotDir, `${one.id}-hover-${at + 1}.png`));
      }
      assert.equal(paths.length, 2, 'the two rows stand far apart');
      assert.match(first, /so gut zu lesen wie in Ruhe/u);
      assert.ok(second);
      assert.doesNotMatch(second, /„Hover“/u);
    },
  );
}
