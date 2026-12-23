import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';

const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
const LOOK = 'So sieht deine Variante gerendert aus';
const FAULTY = 'h1 { margin: 24px; width: 1100px; font-size: 40px; }';
const REPAIRED = 'h1 { margin: 24px; font-size: 32px; }';

const [lager, tischlerei] = CASES;
const ROUNDS = [
  { one: tischlerei, what: 'start page round 2', page: 'start', number: 2, wish: 'Zeig mir die Seite ruhiger.' },
  { one: lager, what: 'the first round of a further page', page: 'schichten', number: 1, name: 'Schichten' },
];

for (const { one, what, page: pageId, number, wish, name } of ROUNDS) {
  test(`${one.id}: ${what} opens only after its agent saw and repaired it`, { timeout: 600_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-look-'));
    const log = join(dir, 'turns.log');
    const gate = join(dir, 'repair');
    process.env.FAKE_AGENT_TURN_LOG = log;
    t.after(async () => {
      delete process.env.FAKE_AGENT_TURN_LOG;
      await rm(dir, { recursive: true, force: true });
    });
    const studio = await studioOf(t, one);
    const { page, shows } = studio;
    const round = `pages/${pageId}/layouts-round-${number}`;
    const shared = pageId === 'start' ? ' data-shared' : '';
    const html = `<section data-section="gruss" data-name="Gruß"${shared}><h1>Werktags sind wir ab sieben Uhr in der Halle</h1></section>`;
    const more = name ? { page: { name } } : {};
    await studio.script([
      { when: LOOK, say: 'Repariert.', gate, files: { [`${round}/a.css`]: REPAIRED } },
      {
        when: wish ?? `Bau die Seite ${name}.`,
        say: 'Zwei Wege gezeichnet.',
        files: {
          ...alternativeOf(round, 'a', { html, css: FAULTY, more }),
          ...alternativeOf(round, 'b', { html: html.replace('sieben', 'acht'), css: REPAIRED, more }),
        },
      },
    ]);
    if (wish) await studio.say(wish);
    else {
      await studio.take('r1:seite');
      await studio.build(name);
    }

    const looks = async () =>
      (await readFile(log, 'utf8'))
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((text) => text.includes(LOOK));
    await waitFor(async () => (await looks()).length, 'the shots reach the chat session', 90_000);
    const [text] = await looks();
    assert.match(
      text,
      /Variante „Weg a“:\nStudio hat deine Variante nicht übernommen:\n- Mobil, .*ragt über den Rand/u,
    );
    assert.match(text, /Variante „Weg b“:\nSo sieht deine Variante gerendert aus/u);
    const shots = [...text.matchAll(/px\): (.+\.png)$/gmu)].map(([, path]) => path);
    assert.equal(shots.length, 6, 'desktop, phone and the first phone screen of both variants');
    for (const path of shots) assert.equal((await readFile(path)).subarray(1, 4).toString('latin1'), 'PNG');
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await copyFile(
        shots.find((path) => path.endsWith('a-phone.png')),
        join(shotDir, `${one.id}-agent-sees.png`),
      );
    }

    const chip = page.locator(`[data-chip="r${number}:a:desktop"] [role="button"]`);
    await shows(`r${number}:a:phone`, 'Werktags');
    await studio.shot('1-faulty-in-work');
    assert.equal(await chip.and(page.locator(':not([aria-disabled])')).count(), 0, 'no pick while the look runs');

    await writeFile(gate, '');
    await studio.take(`r${number}:a`);
    await studio.shot('2-repaired-picked');
    await shows('page:phone', 'Werktags');
    await studio.phoneShot('3-repaired-390');
    assert.match(await studio.read(`${round}/a.css`).catch(() => REPAIRED), /font-size: 32px/u);
    const { width, scroll } = await studio
      .box('page:phone')
      .locator('[data-section="gruss"] h1')
      .evaluate((title) => ({ width: title.offsetWidth, scroll: title.scrollWidth }));
    assert.ok(width <= 390 && scroll <= 390, `the picked title is ${width} px wide`);
    const [, second, ...others] = await looks();
    assert.match(second, /Variante „Weg a“:[^]*Das ist die Seite nach deiner Änderung/u);
    assert.doesNotMatch(second, /Weg b/u, 'the unchanged variant is not sent again');
    assert.equal(others.length, 0, 'the limit of the first round holds');
  });
}
