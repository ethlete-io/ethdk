import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { directionRoundOf } from './directions.mjs';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { drawnPng, inMain } from './fixtures/in-main.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const shotDir = process.env['STUDIO_V3_PICTURE_SHOTS'];
const request = 'Entwirf den ersten Aufbau.';
const fixtures = ['tischlerei', 'lagerleitstand'].flatMap((from) =>
  ['ohne', 'mit'].map((way) => ({ from, way, id: `${from}-${way}`, name: `Produkt ${from} ${way}` })),
);
const question = 'Hast du passende Bilder?';
const skip = 'Ohne Bilder weiter';
const add = 'Mit Bildern weiter';

/** A draw time closer to a real agent's: the render window loads while the variants are drawn. */
const DRAW_MS = 60_000;

const variants = ['a', 'b'];
const brief = JSON.stringify({
  variants: variants.map((id, index) => ({
    id,
    name: `Entwurf ${id}`,
    recommended: index === 0,
    direction: `Aufbau ${id}`,
    why: 'Ein erster Aufbau.',
  })),
});
const pictureOf = {
  [skip]: '<studio-media kind="image" asset="bild" label="Bild fehlt" aspect="4:3"></studio-media>',
  [add]: `<img src="assets/images/auswahl.png" alt="Eigenes Bild">
    <studio-media kind="video" asset="clip" purpose="Ablauf" aspect="4:3" label="Ablauf"></studio-media>
    <studio-media kind="video" asset="offen" purpose="Noch offen" aspect="4:3" label="Noch offen"></studio-media>`,
};

/** One clip in two rows of a data set, and in a component that stands twice. */
const CLIP_SECTIONS = ['reihe', 'stuecke'];
const clipSections = `<section data-section="reihe" data-name="Reihe">@for (one of ablaeufe(); track one.titel) {<div class="zeile"><studio-media kind="video" [asset]="one.film" [label]="one.titel" aspect="4:3"></studio-media><p>{{ one.titel }}</p></div>}</section>
  <section data-section="stuecke" data-name="Stücke">${['Links', 'Rechts']
    .map(
      (text) =>
        `<article class="stueck" data-component="Stück"><studio-media kind="video" asset="clip" aspect="4:3" label="Ablauf"></studio-media><p>${text}</p></article>`,
    )
    .join('')}</section>`;
const clipRows = {
  sets: {
    ablaeufe: {
      name: 'Abläufe',
      fields: { titel: 'Titel', film: 'Film' },
      images: ['film'],
      rows: ['Vorher', 'Nachher'].map((titel) => ({ titel, film: 'clip' })),
    },
  },
};

const clipOf = { tischlerei: 'clip.mp4', lagerleitstand: 'clip.webm' };

/** Waits until the drawn pixels of `video` change, so a person sees it move. */
const seenMoving = async (video, what) => {
  await video.waitFor({ timeout: 60_000 });
  const drawn = () => video.screenshot({ timeout: 5_000 }).catch(() => null);
  let last = await drawn();
  const hasMoved = async () => {
    const before = last;
    last = await drawn();

    return before && last && !last.equals(before);
  };
  await waitFor(hasMoved, `${what} moves`, 20_000).catch(async (error) => {
    const state = await video.evaluate(({ paused, muted, readyState, currentSrc, error: fault }) =>
      JSON.stringify({ paused, muted, readyState, currentSrc, fault: fault?.message }),
    );
    throw new Error(`${error.message}: ${state}`);
  });
  assert.equal(await video.evaluate((element) => element.muted && element.loop), true, `${what} is silent and loops`);
};

/** Waits until the clip moves in every row of the data set and in every place of the component of `frame`. */
const allSeenMoving = async (frame, what) => {
  for (const section of CLIP_SECTIONS) {
    const videos = frame.locator(`[data-section="${section}"] video[data-image="clip"]`);
    await videos.nth(1).waitFor({ timeout: 60_000 });
    assert.equal(await videos.count(), 2, `${what}: both clips of ${section}`);
    for (const at of [0, 1]) await seenMoving(videos.nth(at), `clip ${at + 1} of ${section} ${what}`);
  }
};

/** The turns of the two variant workers after the answer `answer`; both wait for the file `gate`. */
const workersOf = (answer, gate) =>
  variants.map((id) => {
    const file = `pages/start/layouts-round-1/${id}`;

    return {
      when: [answer, `Your variant: id \`${id}\``],
      gate,
      files: {
        [`${file}.html`]: `<header data-section="kopf" data-name="Kopf" data-shared><p>Kopf ${id}</p></header><main><section data-section="inhalt" data-name="Inhalt"><h1>Entwurf ${id}</h1>${pictureOf[answer]}</section>${answer === add ? clipSections : ''}</main>`,
        [`${file}.css`]:
          'main { padding: 2rem; } studio-media { display: block; width: 320px; } [data-section="reihe"], [data-section="stuecke"] { display: flex; gap: 16px; } .zeile studio-media, .stueck studio-media { width: 140px; }',
        ...(answer === add ? { [`pages/start/layouts-round-1/data/${id}.json`]: JSON.stringify(clipRows) } : {}),
      },
      say: 'Der Aufbau ist da.',
    };
  });

for (const { id, from, way, name } of fixtures)
  test(
    `${id}: the first design waits for the picture answer, also after Studio was closed with the question open`,
    {
      timeout: 480_000,
    },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-picture-question-'));
      const root = join(dir, '.ethlete', 'design');
      const log = join(dir, 'turns.log');
      const script = join(dir, 'script.json');
      const file = join(dir, 'auswahl.png');
      const clip = join(here, 'fixtures', clipOf[from]);
      const bin = join(dir, 'bin');
      const keys = ['PATH', 'FAKE_AGENT_PROJECT', 'FAKE_AGENT_SCRIPT', 'FAKE_AGENT_TURN_LOG', 'STUDIO_V3_RECORD'];
      const previous = keys.map((key) => [key, process.env[key]]);
      let stop = async () => undefined;
      t.after(async () => {
        await stop();
        for (const [key, value] of previous) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
        await rm(dir, { recursive: true, force: true });
      });
      const roundText = await readFile(join(here, 'fixtures', 'round-1.json'), 'utf8');
      const direction = { ...directionRoundOf(roundText, 1).directions[0], foundations: undefined };
      const folder = join(root, id);
      await cp(join(here, 'fixtures', 'split-pages', from), folder, { recursive: true });
      await rm(join(folder, 'pages'), { recursive: true });
      await rm(join(folder, 'assets/images'), { recursive: true, force: true });
      await writeFile(join(folder, 'product.json'), JSON.stringify({ name }));
      await mkdir(join(folder, 'start'));
      await writeFile(join(folder, 'start/direction.json'), JSON.stringify({ round: 1, ...direction }));
      const logoRound = ['logo-round-1.json', 'logo-round-1-a.svg', 'logo-round-1-a-small.svg'];
      for (const file of logoRound) await cp(join(here, 'fixtures', file), join(folder, 'start', file));
      await adoptOption(folder, { step: 'logo', round: 1, id: 'a' });
      for (const file of logoRound) await rm(join(folder, 'start', file));
      await mkdir(bin);
      await writeFile(
        join(bin, 'claude'),
        `#!/bin/sh\nexec "${process.execPath}" "${join(here, '../e2e/fake-agent.mjs')}" "$@"\n`,
        { mode: 0o755 },
      );
      Object.assign(process.env, {
        PATH: [bin, process.env.PATH].join(delimiter),
        FAKE_AGENT_PROJECT: dir,
        FAKE_AGENT_SCRIPT: script,
        FAKE_AGENT_TURN_LOG: log,
        STUDIO_V3_RECORD: '',
      });
      const turnsOf = async () => (await readFile(log, 'utf8')).trim().split('\n');

      const open = async (name) => {
        const inspect = await freePort();
        const running = await launchCanvasApp(t, { dir, project: dir, args: [`--inspect=${inspect}`] });
        stop = running.stop;
        const { page } = running;
        await page.locator('et-select').first().click({ timeout: 90_000 });
        await page.locator('et-select-option').filter({ hasText: name }).click();
        const chat = page.locator('et-chat-panel');
        const card = chat.getByRole('group', { name: 'Bilder für den Entwurf' });
        const buttonOf = (label) => card.getByRole('button', { name: label, exact: true });
        const askedOnce = async () => {
          await waitFor(() => buttonOf(skip).isEnabled(), 'the picture question can be answered');
          assert.equal(await card.count(), 1);
          assert.equal(await chat.getByText(question, { exact: true }).count(), 1);
        };

        return { inspect, page, chat, card, buttonOf, askedOnce };
      };

      const gate = join(dir, `${id}.gate`);
      const answer = way === 'ohne' ? skip : add;
      const shot = async ({ page }, state) => {
        if (!shotDir) return;
        await mkdir(shotDir, { recursive: true });
        await page.screenshot({ path: join(shotDir, `${id}-${state}.png`) });
      };
      await writeFile(
        script,
        JSON.stringify([
          ...workersOf(answer, gate),
          { when: answer, say: brief },
          {
            when: request,
            say: 'Für den Entwurf fehlen noch Bilder.',
            files: {
              'start/questions.json': JSON.stringify({ step: 'startseite', picturesFor: 'start', text: question }),
            },
          },
        ]),
      );

      const first = await open(name);
      await first.chat.locator('textarea').last().fill(request);
      await first.chat.getByRole('button', { name: 'Senden', exact: true }).click();
      await first.askedOnce();
      await assert.rejects(readFile(join(folder, 'pages/start/layouts-round-1/a.html')), { code: 'ENOENT' });
      await shot(first, '1-frage');
      await stop();

      const studio = await open(name);
      const { inspect, page, chat, card, buttonOf } = studio;
      await studio.askedOnce();
      await shot(studio, '2-wieder-offen');
      const before = (await turnsOf()).length;

      if (way === 'mit') {
        await writeFile(file, await drawnPng(page, [240, 180, 90]));
        await inMain(
          inspect,
          `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: [file, clip] })})`,
        );
        await buttonOf('Dateien').click();
        await chat.getByRole('status').getByText(`1 Bild und 1 Video: auswahl.png, ${clipOf[from]}`).waitFor();
        await shot(studio, '3-bilder-gewaehlt');
      }
      await buttonOf(answer).click();
      const drawing = await waitFor(async () => {
        const turns = (await turnsOf()).slice(before);

        return turns.filter((turn) => turn.includes('Your variant: id')).length === variants.length && turns;
      }, 'both variants are being drawn');
      await card.waitFor({ state: 'hidden' });
      const expected = way === 'mit' ? 'assets/images/auswahl.png' : 'neutrale Platzhalter mit Beschriftung';
      assert.ok(drawing.every((turn) => turn.includes(expected)));
      if (way === 'mit') {
        assert.deepEqual(await readFile(join(folder, 'assets/images/auswahl.png')), await readFile(file));
        assert.ok(drawing.every((turn) => turn.includes('assets/stills/clip-4.jpg')));
        assert.deepEqual(await readFile(join(folder, 'assets/images', clipOf[from])), await readFile(clip));
        const thumbnail = chat.getByRole('img', { name: 'auswahl.png' });
        const widthOf = () => thumbnail.evaluate((image) => image.complete && image.naturalWidth);
        await waitFor(async () => (await widthOf()) > 0, 'the chosen picture is drawn in the history');
      }
      await page.waitForTimeout(1_000);
      await shot(studio, '4-beantwortet-runde-laeuft');

      await page.waitForTimeout(DRAW_MS);
      await writeFile(gate, '');
      await chat.getByText('Zwei Aufbauten für die Startseite', { exact: false }).waitFor({ timeout: 60_000 });
      assert.equal(await card.count(), 0);
      assert.equal(await chat.getByText(question).count(), 1);
      const canvas = page.frameLocator('iframe');
      for (const variant of variants) {
        await canvas
          .getByRole('heading', { name: `Entwurf ${variant}` })
          .first()
          .waitFor();
      }
      assert.equal(await chat.getByText('Du kannst sie trotzdem wählen').count(), 0);
      await shot(studio, '5-fertig');
      if (way === 'ohne') return;

      await seenMoving(canvas.locator('video[data-image="clip"]').first(), 'the video in the round');
      await shot(studio, '6-runde-spaeter');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);
      for (const device of ['desktop', 'phone']) {
        await allSeenMoving(canvas.locator(`[data-frame-box="r1:a:${device}"]`), `in the ${device} round`);
      }
      const box = await canvas.locator('[data-frame-box="r1:a:desktop"]').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + 20);
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        () => readFile(join(folder, 'components/stueck/stueck.html'), 'utf8'),
        'the pick makes one component of both places',
      );
      for (const device of ['desktop', 'phone']) {
        const video = canvas.locator(`[data-frame-id="page:${device}"] video[data-image="clip"]`).first();
        await seenMoving(video, `the video on the ${device} page`);
        await allSeenMoving(canvas.locator(`[data-frame-id="page:${device}"]`), `on the ${device} page`);
      }
      await shot(studio, '7-seite');
      await page.waitForTimeout(1_300);
      await shot(studio, '8-seite-spaeter');
    },
  );
