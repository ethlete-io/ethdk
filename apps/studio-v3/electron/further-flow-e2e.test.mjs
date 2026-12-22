import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alternativeOf, BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';

for (const one of CASES) {
  test(
    `${one.id}: two further pages by real buttons, a section round on one, and the header of all three pages`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, button, shows, read, shot } = studio;
      const [first, second] = one.pages;
      const assertPage = async ({ name, section }, step) => {
        await page.waitForTimeout(1_000);
        const titles = await studio.titles();
        const chosen = await studio.chosen();
        t.diagnostic(`${step}: ${chosen.join()} of ${titles.join(' | ')}`);
        assert.ok(titles.includes(name) && titles.includes(section.name), `${step}: ${titles.join(' | ')}`);
        assert.ok(chosen.length === 1 && [name, section.name].includes(chosen[0]), `${step}: chosen ${chosen.join()}`);
      };
      const build = async (further, step) => {
        await button(`${further.name} bauen`).click({ timeout: 60_000 });
        for (const id of ['a', 'b']) for (const device of BOTH) await shows(`r1:${id}:${device}`, further.text);
        await shot(`${step}-round`);
        await studio.take('r1:b');
        for (const device of BOTH) await shows(`page:${device}`, 'Nur im zweiten Weg');
        await assertPage(further, `${step}: picked`);
        await shot(`${step}-picked`);
        await studio.phoneShot(`${step}-picked-390`);
      };

      await studio.script([pageTurnOf(first), pageTurnOf(second)]);
      await shows('r1:seite:desktop', '');
      await shot('1-start-round');
      await studio.take('r1:seite');
      await row(one.startRow).first().waitFor({ timeout: 60_000 });
      await shows('page:desktop', '');
      await shot('2-start-picked');

      await build(first, '3-first');

      const { id, name } = first.section;
      const wish = 'Etwas Ruhigeres, bitte.';
      const dir = `pages/${first.id}/${id}-round-1`;
      const round = { css: 'h2 { margin: 0; padding: 32px 24px; font-size: 32px; }' };
      await studio.script([
        {
          when: wish,
          say: 'Drei Alternativen gezeichnet.',
          files: {
            ...alternativeOf(dir, 'a', { ...round, html: '<h2>Ruhig und kurz</h2>', more: { replace: true } }),
            ...alternativeOf(dir, 'b', { ...round, html: '<h2>Ruhig und klar</h2>', more: { replace: true } }),
            ...alternativeOf(dir, 'c', { ...round, html: '<h2>Ruhig und still</h2>', more: { replace: true } }),
          },
        },
        pageTurnOf(second),
      ]);
      await row(name).last().click();
      await button('Durch etwas anderes ersetzen').click();
      await studio.say(wish);
      for (const device of BOTH) await shows(`section:${id}:r1:b:${device}`, 'Ruhig und klar');
      await assertPage(first, 'section round');
      await shot('4-section-round');
      await studio.take(`section:${id}:r1:b`);
      for (const device of BOTH) await shows(`page:${device}`, 'Ruhig und klar');
      await assertPage(first, 'section picked');
      await shot('5-section-picked');
      await studio.phoneShot('5-section-picked-390');

      await row(first.name).first().click();
      await build(second, '6-second');

      await row('Startseite').first().click();
      const start = await read('pages/start/page.html');
      const tag = start.split('<').find((part) => part.includes(`data-section="${one.header.id}"`));
      const element = /studio-element-([\w-]+)/u.exec(tag)?.[1];
      assert.ok(element, 'the header is a component of the start page');
      const file = `elements/${element}/${element}.html`;
      const change = 'Schreib „Neu im Kopf“ dazu.';
      await studio.script([
        { when: change, say: 'Der Kopf ist geändert.', files: { [file]: `${await read(file)}<b>Neu im Kopf</b>` } },
      ]);
      await row(one.header.name).first().click();
      await studio.say(change);
      for (const device of BOTH) await shows(`page:${device}`, 'Neu im Kopf');
      await shot('7-start-new-header');
      for (const [index, further] of [first, second].entries()) {
        await row(further.name).first().click();
        for (const device of BOTH) await shows(`page:${device}`, 'Neu im Kopf');
        await shows('page:desktop', index ? 'Nur im zweiten Weg' : 'Ruhig und klar');
        await assertPage(further, `${further.name} with the new header`);
        await shot(`${8 + index}-${further.id}-new-header`);
        await studio.phoneShot(`${8 + index}-${further.id}-new-header-390`);
      }
      const titles = await studio.titles();
      for (const title of ['Startseite', first.name, second.name]) assert.ok(titles.includes(title), title);
    },
  );
}
