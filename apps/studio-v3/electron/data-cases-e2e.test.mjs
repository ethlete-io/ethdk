import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf, BOTH, CASES, studioOf } from './fixtures/further-studio.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const [lager, tischlerei] = CASES;
const shotDir = process.env['STUDIO_SHOT_DIR'];
const PICKED = 'Startseite „';
const UNREADABLE = '<p>{{ offen( }}</p>';

/** `caseInput` holds the loaded case unless a drawing says otherwise. */
const PRODUCTS = [
  {
    one: lager,
    part: 'elements/auftraege',
    round: 'pages/start/auftraege-round-1',
    names: {},
    row: 'Aufträge',
    caseInput: "lage = input('da');",
    html: (loaded) =>
      `@switch (lage()) { @case ('kommt') {<p>Aufträge kommen</p>} @case ('fehlt') {<p>Keine Verbindung zum Lager</p>} @default {${loaded}} }`,
    drawings: ['Kommt', 'Fehlt']
      .map(
        (name) =>
          `<div data-drawing="${name}" style="width: 480px"><section studio-element-auftraege lage="${name.toLowerCase()}" filter="" [sichtbar]="[]" [auswahl]="null" [statusTextIn]="$any(null)"></section></div>`,
      )
      .join('\n'),
    drawn: { Kommt: 'Aufträge kommen', Fehlt: 'Keine Verbindung zum Lager' },
  },
  {
    one: tischlerei,
    part: 'components/angebot',
    round: 'components/angebot/angebot-round-1',
    names: { 'components/angebot': 'Bauweise' },
    row: 'Bauweise',
    caseInput: 'offen = input(false); alt = input(false);',
    html: (loaded) => `@if (offen()) {<p>Wird geholt</p>} @else {${loaded}@if (alt()) {<p>Stand von gestern</p>}}`,
    drawings: `<ul data-drawing="Geladen" style="width: 300px"><li studio-component-angebot bezeichnung="Tische" text="Aus Eiche" ab="750 Euro" dauer="5 Wochen"></li></ul>
<ul data-drawing="Unterwegs" style="width: 300px"><li studio-component-angebot [offen]="true"></li></ul>
<ul data-drawing="Veraltet" style="width: 300px"><li studio-component-angebot [alt]="true" bezeichnung="Treppen" text="Aus einem Stamm" ab="4.000 Euro" dauer="6 Wochen"></li></ul>`,
    drawn: {
      Unterwegs: 'Wird geholt',
      Veraltet: 'TreppenAus einem Stammab 4.000 Euro · 6 WochenDafür anfragenStand von gestern',
    },
    table: {
      'Default · Geladen': 'TischeAus Eicheab 750 Euro · 5 WochenDafür anfragen',
      'Offen: An': 'Wird geholt',
      'Alt: An': 'TischeAus Eicheab 750 Euro · 5 WochenDafür anfragenStand von gestern',
    },
  },
];

const lookOf = (box) =>
  box.evaluate((frame) =>
    [...frame.querySelectorAll('[data-ready] *')].map((one) => {
      const { color, backgroundColor } = getComputedStyle(one);
      const words = one.childElementCount ? '' : one.textContent.trim();

      return `${one.tagName} ${one.offsetWidth}x${one.offsetHeight} ${color} ${backgroundColor} ${words}`;
    }),
  );

for (const { one, part, round, names, row, caseInput, html, drawings, drawn, table = null } of PRODUCTS)
  for (const end of ['lands', 'stop', 'refused', 'offered'])
    test(
      `${one.id}: ${{ lands: 'after the pick the cases of the data stand side by side in the opened part, the page stays', stop: 'a stop between the drawings and the change leaves the page and the part as after the pick', refused: 'a change Studio refuses leaves no drawings in the part, one a repair turn heals keeps them', offered: 'a change that stands to pick from shows its cases in the part only after the pick' }[end]}`,
      { timeout: 420_000 },
      async (t) => {
        const isStopped = end === 'stop';
        const isRefused = end === 'refused';
        const isOffered = end === 'offered';
        process.env.FAKE_AGENT_NAMES = JSON.stringify({ names, same: [] });
        t.after(() => delete process.env.FAKE_AGENT_NAMES);
        const dir = await mkdtemp(join(tmpdir(), 'studio-v3-data-cases-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const id = part.split('/')[1];
        const split = {};
        const prepare = async (product) => {
          const copy = join(dir, 'produkt-a');
          await cp(product, copy, { recursive: true });
          await adoptOption(copy, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });
          for (const ending of ['html', 'css', 'component.ts'])
            split[ending] = await readFile(join(copy, part, `${id}.${ending}`), 'utf8').catch(() => '');
        };
        const studio = await studioOf(t, one, { prepare });
        const { page, product, box, button } = studio;
        const shot = async (name) => {
          if (!shotDir) return;
          await mkdir(shotDir, { recursive: true });
          await page.screenshot({ path: join(shotDir, `${one.id}${end === 'lands' ? '' : `-${end}`}-${name}.png`) });
        };
        const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
        const casesNow = () =>
          canvas()
            .locator('et-design-component-site[data-frame-id^="drawing-"]')
            .evaluateAll((all) =>
              all
                .filter((site) => !site.querySelector('[data-use-table]'))
                .map((site) => {
                  const text = (selector) => site.querySelector(selector)?.textContent.replace(/\s+/gu, ' ').trim();

                  return text('[data-design-error]') ?? text('[data-studio-alone]') ?? '';
                }),
            );
        const tableNow = () =>
          canvas()
            .locator('[data-frame-id^="drawing-"] [data-use-line]')
            .evaluateAll((lines) =>
              lines
                .filter((line) => line.checkVisibility())
                .map((line) => [line.querySelector('th'), line.querySelector('[data-use-cell]')])
                .map((parts) => parts.map((one) => one?.textContent.replace(/\s+/gu, ' ').trim())),
            );
        const shows = async (texts, what) => {
          let last = null;
          await waitFor(
            async () => {
              last = await casesNow().catch(() => null);

              return JSON.stringify(last) === JSON.stringify(texts);
            },
            what,
            60_000,
          ).catch(async () => {
            await shot('error');
            assert.deepEqual(last, texts, what);
          });
        };
        const showsCases = async (what) => {
          await shows(Object.values(drawn), what);
          if (!table) return;
          let last = null;
          await waitFor(
            async () => {
              last = Object.fromEntries(await tableNow().catch(() => []));

              return Object.entries(table).every(([title, text]) => last[title] === text);
            },
            `${what}, in the table too`,
            60_000,
          ).catch(async () => {
            await shot('error');
            assert.deepEqual(last, table, `${what}, in the table too`);
          });
        };
        const pageLook = async () => {
          const looks = [];
          for (const device of BOTH) looks.push(await lookOf(box(`page:${device}`)));

          return looks;
        };
        const fileOf = (path) => readFile(join(product, path), 'utf8').catch(() => '');
        const kept = async () =>
          (await fileOf(`${part}/${id}.component.ts`)) + (await fileOf(`${part}/${id}.drawings.html`));

        /** The part may have its better name by now, so its folder is not known. */
        const leftOfTurn = async () => {
          const paths = await readdir(product, { recursive: true });

          return paths.filter((path) => path.endsWith('.drawings.html') || path.includes(round.split('/').at(-1)));
        };
        const change = alternativeOf(round, 'a', {
          html: html(split.html),
          css: split.css,
          source: split['component.ts'].replace(/export class \w+ \{/u, `$& ${caseInput}`),
          more: { recommended: undefined, meets: [], direct: true },
        });
        const caseFile = { [`${part}/${id}.drawings.html`]: drawings };
        const second = Object.fromEntries(
          Object.entries(change).map(([path, text]) => [path.replace(/\/a\.(?=[^/]+$)/u, '/b.'), text]),
        );
        const offered = { ...change, ...second, ...caseFile };
        const gate = join(dir, 'draw');
        // As the real agent, it names each file it writes: a stop keeps what nobody named as an edit from outside.
        const drawnFirst = {
          ...caseFile,
          ...Object.fromEntries(Object.entries(change).filter(([path]) => !path.endsWith('.json'))),
        };
        const LATER = 'Noch ein Fall.';
        const later = { [`${part}/${id}.drawings.html`]: drawings.replaceAll('data-drawing="', '$&Neu ') };
        const refusedTurn = { ...drawnFirst, ...change, [`${round}/a.html`]: UNREADABLE };
        const givesUp = { when: 'Antworte nicht darauf.', say: 'Das bleibt so.' };
        const refusals = [
          givesUp,
          { when: PICKED, say: 'Übernommen.', steps: [{ gate, starts: Object.keys(refusedTurn), files: refusedTurn }] },
        ];
        await studio.script([
          ...(isRefused ? refusals : []),
          {
            when: PICKED,
            say: 'Übernommen.',
            steps: isStopped
              ? [{ gate, starts: Object.keys(drawnFirst), files: drawnFirst }]
              : [
                  {
                    gate,
                    ...(isOffered && { starts: Object.keys(offered) }),
                    files: isOffered ? offered : { ...change, ...caseFile },
                  },
                ],
            files: {},
            ...(isStopped && { gate: join(dir, 'never') }),
          },
          { when: LATER, steps: [{ starts: Object.keys(later), files: later }], gate: join(dir, 'never') },
        ]);
        await studio.take('r1:seite');
        await studio.shows('page:phone', '');
        await studio.shows('page:desktop', '');
        await button('Stoppen').waitFor();
        await page.waitForTimeout(1_500);
        const look = await pageLook();
        assert.ok(look[0].length > 20, 'the page is drawn');
        await shot('1-picked');
        await writeFile(gate, '');
        const open = async () => {
          const isSection = part.startsWith('elements/');
          const of = () => (isSection ? sectionRowsIn(page, row) : componentRowsIn(page, row)).first();
          await of().click({ timeout: 60_000 });
          if (!isSection) return;
          await page.waitForTimeout(500);
          await of().click();
        };
        if (isStopped) {
          await waitFor(async () => (await kept()).includes('data-drawing'), 'the drawings are written');
          await page.waitForTimeout(500);
          await button('Stoppen').click();
          await waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn is stopped');
          await page.waitForTimeout(4_000);
          assert.deepEqual(await leftOfTurn(), [], 'the drawings and the change begun are gone');
          assert.deepEqual(await pageLook(), look, 'the page looks as after the pick');
          await open();
          await page.waitForTimeout(4_000);
          for (const name of Object.keys(drawn))
            assert.equal(await page.getByText(name, { exact: true }).count(), 0, `no case ${name}`);
          assert.equal(await canvas().locator('[data-design-error]').count(), 0, 'no frame shows an error');
          await shot('2-opened');

          return;
        }
        if (isOffered) {
          const chip = page.locator(`[data-chip$=":r1:a:desktop"] [role="button"]:not([aria-disabled])`);
          await waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn is over', 90_000);
          await page.waitForTimeout(4_000);
          if (part.startsWith('elements/')) await sectionRowsIn(page, row).first().click({ timeout: 60_000 });
          else await open();
          await waitFor(async () => (await chip.count()) === 1, 'the change is offered', 60_000).catch(
            async (error) => {
              await shot('error');
              throw error;
            },
          );
          await page.waitForTimeout(4_000);
          await shot('2-opened');
          const cases = (await leftOfTurn()).filter((path) => path.endsWith('.drawings.html'));
          assert.deepEqual(
            cases.map((path) => dirname(path).endsWith('-round-1')),
            [true],
            'the drawings stand beside the change, none in the part',
          );
          await button('Einpassen').click();
          await page.waitForTimeout(1_000);
          await chip.click();
          await button('Übernehmen').click();
          await showsCases('the pick brings the cases');
          await shot('3-picked');
          const { undoOnce } = stepButtonsOf(page);
          await undoOnce();
          await waitFor(async () => (await chip.count()) === 1, 'the undo offers the change again', 60_000);
          for (const text of Object.values(drawn))
            assert.equal((await casesNow()).includes(text), false, `no case ${text}`);

          return;
        }
        const refusedLines = () => page.getByText('hat nicht geklappt').count();
        const isRefusedOnce = (times) =>
          waitFor(
            async () => (await refusedLines()) === times && !(await button('Stoppen').isVisible()),
            `refusal ${times} is told`,
            90_000,
          ).catch(async (error) => {
            await shot('error');
            throw error;
          });
        if (isRefused) {
          await isRefusedOnce(1);
          await page.waitForTimeout(4_000);
          await open();
          await page.waitForTimeout(4_000);
          await shot('2-opened');
          const left = await leftOfTurn();
          const isBeside = (path) => dirname(path).endsWith('-round-1');
          assert.ok(
            left.some((path) => isBeside(path) && path.endsWith('/a.html')),
            'the refused change stays on disk',
          );
          const cases = left.filter((path) => path.endsWith('.drawings.html'));
          assert.deepEqual(cases.map(isBeside), [true], 'its drawings stand beside it, none in the part');
          assert.match(await fileOf(cases[0]), /data-drawing/u);
          for (const name of Object.keys(drawn))
            assert.equal(await page.getByText(name, { exact: true }).count(), 0, `no case ${name}`);
          assert.equal(await canvas().locator('[data-design-error]').count(), 0, 'no frame shows an error');

          // The names after the pick have given the part and what stands in it their folders by now.
          const partNow = async () => {
            if (part.startsWith('elements/')) return part;
            for (const name of await readdir(join(product, 'components')))
              if (JSON.parse((await fileOf(`components/${name}/${name}.json`)) || '{}').name === row)
                return `components/${name}`;

            return part;
          };
          const now = await partNow();
          const idNow = now.split('/')[1];
          const today = (ending) => fileOf(`${now}/${idNow}.${ending}`);
          const source = async () => (await today('component.ts')) + (await today('drawings.html'));
          const drawingsNow = drawings.replaceAll(`studio-component-${id}`, `studio-component-${idNow}`);
          const roundNow = (number) => round.replace(part, now).replace(/[^/]+$/u, `${idNow}-round-${number}`);
          const changeNow = alternativeOf(roundNow(2), 'a', {
            html: html(await today('html')),
            css: await today('css'),
            source: (await today('component.ts')).replace(/export class \w+ \{/u, `$& ${caseInput}`),
            more: { recommended: undefined, meets: [], direct: true },
          });
          const brokenTurn = (number, cases) => {
            const files = {
              [`${now}/${idNow}.drawings.html`]: cases,
              ...Object.fromEntries(
                Object.entries(changeNow).map(([path, text]) => [path.replace(roundNow(2), roundNow(number)), text]),
              ),
              [`${roundNow(number)}/a.html`]: UNREADABLE,
            };

            return { starts: Object.keys(files), files };
          };
          const HEALED = 'Zeig die Fälle.';
          const REFUSED = 'Zeig sie anders.';
          await studio.script([
            {
              when: ['Antworte nicht darauf.', roundNow(2)],
              say: 'Korrigiert.',
              steps: [{ starts: Object.keys(changeNow), files: changeNow }],
            },
            givesUp,
            { when: HEALED, say: 'Fertig.', steps: [brokenTurn(2, drawingsNow)] },
            {
              when: REFUSED,
              say: 'Fertig.',
              steps: [brokenTurn(3, drawingsNow.replaceAll('data-drawing="', '$&Neu '))],
            },
          ]);
          await waitFor(
            async () => (await canvas().locator('[data-frame-id^="drawing-"][data-ready]').count()) > 0,
            'the opened part is drawn',
            60_000,
          );
          const withoutCases = await casesNow();
          const shownNames = new Set();
          let early = [];
          await studio.say(HEALED);
          await waitFor(
            async () => {
              for (const name of Object.keys(drawn))
                if (await page.getByText(name, { exact: true }).count()) shownNames.add(name);
              const isHealed = (await source()).includes(`${caseInput.split(' ')[0]} = input(`);
              if (!isHealed) early = [...shownNames];

              return isHealed;
            },
            'the change is healed',
            60_000,
          );
          assert.deepEqual(early, [], 'no case is shown before the change it belongs to');
          await waitFor(async () => !(await button('Stoppen').isVisible()), 'the healed turn is over', 60_000);
          await showsCases('the cases of the healed change stand');
          await shot('3-healed');
          const landed = await source();

          await studio.say(REFUSED);
          await isRefusedOnce(2);
          await page.waitForTimeout(4_000);
          assert.equal(await source(), landed, 'the drawings from before the refused change stay');
          await showsCases('the cases from before still stand');
          await shot('4-refused-again');
          const { redo, undoOnce } = stepButtonsOf(page);
          await undoOnce();
          assert.equal((await source()).includes('data-drawing'), false, 'one undo takes the healed change');
          // The canvas follows the files later: until then it still shows the cases that redo has to bring back.
          await shows(withoutCases, 'the undo takes the cases from the canvas');
          await redo.click();
          await showsCases('redo brings the cases back');
          assert.equal(await source(), landed, 'redo brings the healed change back');

          return;
        }
        await waitFor(
          async () => (await kept()).includes(caseInput.split(' ')[0]),
          'the change stands in the part',
          60_000,
        );
        await waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn is over', 60_000);
        await page.waitForTimeout(2_000);
        assert.deepEqual(await pageLook(), look, 'the page looks as before');
        await shot('2-page');
        await open();
        await showsCases('the cases stand side by side');
        for (const name of Object.keys(drawn))
          await waitFor(async () => (await page.getByText(name, { exact: true }).count()) > 0, `the name ${name}`);
        await page.waitForTimeout(1_000);
        await shot('3-cases');
        const { redo, undoOnce } = stepButtonsOf(page);
        await undoOnce();
        assert.equal((await kept()).includes('data-drawing'), false, 'undo takes the drawings');
        await waitFor(
          async () => (await casesNow()).every((text) => !Object.values(drawn).includes(text)),
          'undo takes the cases from the opened part',
          60_000,
        ).catch(async (error) => {
          await shot('error');
          throw error;
        });
        await shot('4-undone');
        await redo.click();
        await showsCases('redo brings the cases back');
        const landed = await kept();
        await studio.say(LATER);
        await waitFor(async () => (await kept()).includes('data-drawing="Neu '), 'the drawings are written again');
        await page.waitForTimeout(500);
        await button('Stoppen').click();
        await waitFor(async () => !(await button('Stoppen').isVisible()), 'the later turn is stopped');
        await page.waitForTimeout(4_000);
        assert.equal(await kept(), landed, 'the drawings and the change from before the stop stay');
        await showsCases('the cases still stand');
        await shot('5-later-stop');
      },
    );
