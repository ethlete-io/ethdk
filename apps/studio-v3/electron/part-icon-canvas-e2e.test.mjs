import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, SHOP } from './fixtures/further-canvas.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';

const icon = (name) => `<studio-icon name="${name}"></studio-icon>`;
const part = (id, inner) => `<studio-part ref="${id}">${inner}</studio-part>`;
const REFERENCES = `<div>${['arrow-right', 'check'].map((name) => `<span class="ref-${name}">${icon(name)}</span>`).join('')}</div>`;

const CASES = [
  { name: 'shop', files: SHOP, element: 'regal', heading: 'Wir rösten', picked: 'a', shown: 'check' },
  { name: 'club', files: CLUB, element: 'spieltag', heading: 'Der Kader', picked: 'b', shown: 'none' },
];

for (const { name, files, element, heading, picked, shown } of CASES) {
  test(`a part round that changes the icon shows it (${name})`, { timeout: 280_000 }, async (t) => {
    const html = `elements/${element}/${element}.html`;
    const { page, product, canvas, pick, shot, errors } = await openProduct(t, {
      ...files,
      [html]: `${files[html]}${REFERENCES}${part('go', `Los ${icon('arrow-right')}`)}${part('nur', icon('arrow-right'))}`,
      'pages/team/content.html': files['pages/team/content.html'].replace(
        '</section>',
        `${REFERENCES}${part('go', `Weiter ${icon('arrow-right')}`)}</section>`,
      ),
      'parts.json': JSON.stringify({
        parts: {
          go: { name: 'Los', kind: 'button', appearance: { variant: 'filled' } },
          nur: { name: 'Pfeil', kind: 'button', appearance: { variant: 'outline', icon: 'none' } },
        },
        settledAt: {},
      }),
    });
    /** What the icon of the first `id` part under `frame` shows: a reference icon's name, or `none` when it is not drawn. */
    const drawn = (frame, id) =>
      canvas().evaluate(
        ({ frame, id }) => {
          const box = document.querySelector(`[data-frame-box^="${frame}"]`);
          const element = box?.querySelector(`[data-part-id="${id}"] studio-icon`);
          if (!element) return null;
          if (getComputedStyle(element).display === 'none') return 'none';
          const { maskImage } = getComputedStyle(element);

          return ['arrow-right', 'check'].find(
            (ref) => getComputedStyle(box.querySelector(`.ref-${ref} studio-icon`)).maskImage === maskImage,
          );
        },
        { frame, id },
      );
    const shows = (frame, id, wanted) =>
      waitFor(async () => (await drawn(frame, id)) === wanted, `${frame} shows ${wanted} on ${id}`, 20_000);

    await shows('page:desktop', 'go', 'arrow-right');
    await shows('page:desktop', 'nur', 'arrow-right');
    await shot(`icon-${name}-page-before`);
    await page.locator('[data-board-group="teile"]').click();
    await shows('board:go:current:default', 'go', 'arrow-right');
    await shot(`icon-${name}-board-before`);

    await mkdir(join(product, 'parts/go'), { recursive: true });
    await writeFile(
      join(product, 'parts/go/round-1.json'),
      JSON.stringify({
        note: 'Icon',
        replies: ['Ruhiger'],
        alternatives: [
          { id: 'a', name: 'Haken', why: 'Weil.', recommended: true, appearance: { variant: 'filled', icon: 'check' } },
          { id: 'b', name: 'Ohne Pfeil', why: 'Weil.', appearance: { variant: 'filled', icon: 'none' } },
        ],
      }),
    );
    await shows('board:go:a:default', 'go', 'check');
    await shows('board:go:b:default', 'go', 'none');
    await page.waitForTimeout(500);
    await shot(`icon-${name}-board-round`);

    const cell = await canvas().locator(`[data-frame-box^="board:go:${picked}:default:"]`).boundingBox();
    await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).click();
    await waitFor(
      async () => (await page.locator(`[data-live-cell^="go:${picked}:"]`).count()) === 0,
      'the board without proposals',
    );
    await shows('board:go:current:default', 'go', shown);
    await shot(`icon-${name}-board-after`);
    assert.equal(
      JSON.parse(await readFile(join(product, 'parts.json'), 'utf8')).parts.go.appearance.icon,
      picked === 'a' ? 'check' : 'none',
    );
    await pick('Startseite');
    await shows('page:desktop', 'go', shown);
    await shows('page:desktop', 'nur', 'arrow-right');
    await shot(`icon-${name}-page-after`);
    await page.locator('[data-board-group="teile"]').click();
    await page.locator('[data-board-part="go"] [data-usage]').last().click();
    await waitFor(
      () =>
        canvas().evaluate(
          (text) => document.querySelector('[data-frame-box="page:desktop"]')?.innerText.includes(text),
          heading,
        ),
      'the further page',
    );
    await shows('page:desktop', 'go', shown);
    assert.deepEqual(errors, []);
  });
}

test('the icon binding reaches a trigger label and keeps an icon that is all a button or link shows', () => {
  const markup = (inner) => expandStudioParts(part('p', inner), 'x.html', () => ({ kind: 'menu' })).html;
  const only = markup(`${icon('menu')}<a href="#">${icon('star')} Eins</a><a href="#">${icon('star')}</a>`);

  assert.match(only, /<button [^>]*><studio-icon \[partIcon\]="\('p' \| studioPart\)\.icon" iconOnly name="menu">/u);
  assert.equal(only.match(/iconOnly/gu).length, 2);
  assert.ok(!markup(`Mehr ${icon('menu')}<a href="#">Eins</a>`).includes('iconOnly'));
});
