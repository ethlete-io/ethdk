import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const WISH = 'Bitte zwei Wege.';
const HERE = 'Das hier ruhiger.';
const PAGE = 'pages/start/page';

const PRODUCTS = {
  tischlerei: {
    section: 'Arbeiten',
    component: { id: 'stueck', name: 'Stück' },
    inSection: ['h2', 'Aus der Werkstatt'],
    inside: [
      ['p', 'Aus Eiche gebaut'],
      ['b', 'Geölte Arbeitsplattenverlängerung'],
    ],
    files: {
      [`${PAGE}.html`]: `<section studio-element-arbeiten data-section="arbeiten" data-name="Arbeiten"></section>
<footer data-section="fuss" data-name="Fuss">Kontakt</footer>`,
      [`${PAGE}.css`]: '',
      ...element('arbeiten', {
        name: 'Arbeiten',
        tag: 'section',
        html: '<h2>Aus der Werkstatt</h2><article studio-component-stueck></article>',
        css: ':host { display: block; padding: 32px; }',
      }),
      'components/stueck/stueck.json': JSON.stringify({ name: 'Stück', tag: 'article' }),
      'components/stueck/stueck.html': '<p>Aus Eiche gebaut</p><b>Geölte Arbeitsplattenverlängerung</b>',
      'components/stueck/stueck.css': ':host { display: block; padding: 24px; font-size: 24px; }',
    },
  },
  lagerleitstand: {
    section: 'Tore',
    component: { id: 'tor', name: 'Tor' },
    inSection: ['h3', 'Halle Nord'],
    inside: [
      ['button', 'Freigeben'],
      ['em', 'Klemmt seit 6 Uhr'],
    ],
    files: {
      [`${PAGE}.html`]: `<div style="display: grid; grid-template-columns: 1fr 1fr"><div studio-element-tore data-section="tore" data-name="Tore"></div><aside data-section="lkw" data-name="Lkw">Drei warten</aside></div>`,
      [`${PAGE}.css`]: '',
      ...element('tore', {
        name: 'Tore',
        tag: 'div',
        html: '<h3>Halle Nord</h3><div studio-component-tor></div>',
        css: ':host { display: block; padding: 16px; }',
      }),
      'components/tor/tor.json': JSON.stringify({ name: 'Tor', tag: 'div' }),
      'components/tor/tor.html': '<em>Klemmt seit 6 Uhr</em> <button et-button type="button">Freigeben</button>',
      'components/tor/tor.css': ':host { display: block; padding: 12px; font-size: 20px; }',
    },
  },
};

const agentOf = async (t, { component: { id }, files }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-opened-context-'));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  const at = `components/${id}/${id}-round-1`;
  const round = Object.fromEntries(
    ['a', 'b'].flatMap((variant) => [
      [`${at}/${variant}.html`, `${files[`components/${id}/${id}.html`]}<p>Weg ${variant}</p>`],
      [`${at}/${variant}.css`, ':host { display: block; padding: 40px; }'],
      [`${at}/${variant}.json`, JSON.stringify({ name: `Weg ${variant}`, why: 'Weil.', recommended: variant === 'a' })],
    ]),
  );
  await writeFile(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'claude'), 0o755);
  await writeFile(
    join(dir, 'script.json'),
    JSON.stringify([
      { when: HERE, say: 'Gut.', files: {} },
      { when: WISH, say: 'Zwei Wege.', files: round },
    ]),
  );
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: [dir, before.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });

  return {
    turns: () => readFile(join(dir, 'turns.log'), 'utf8').catch(() => ''),
    clear: async () => {
      process.env = before;
      await rm(dir, { recursive: true, force: true });
    },
  };
};

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the chat names what is marked inside an open component`, { timeout: 300_000 }, async (t) => {
    const { section, component, inSection, inside, files } = product;
    const agent = await agentOf(t, product);
    const { page, canvas, pick, shot } = await openProduct(t, files).finally(() => t.after(agent.clear));
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
    const contextIs = async (wanted, what) => {
      let last;
      await waitFor(async () => (last = await context()) === `Im Kontext: ${wanted}`, what, 20_000).catch(async () => {
        await shot(`${name}-error`);
        assert.equal(last, `Im Kontext: ${wanted}`, what);
      });
    };
    const nameIsShown = async (name, what) => {
      const cut = await page.getByText(/^Im Kontext:/u).evaluate((line, name) => {
        const text = [...line.childNodes].find((node) => node.data?.includes(name));
        const from = text.data.lastIndexOf(name);
        const range = document.createRange();
        range.setStart(text, from);
        range.setEnd(text, from + name.length);
        const { left, right, top, bottom } = line.getBoundingClientRect();

        return [...range.getClientRects()].filter(
          (part) => part.left < left - 1 || part.right > right + 1 || part.top < top - 1 || part.bottom > bottom + 1,
        ).length;
      }, name);
      assert.equal(cut, 0, `${what}: "${name}" is fully visible`);
    };
    const fieldTop = async () => (await page.getByLabel('Nachricht an den Agent').boundingBox()).y;
    const alone = canvas().locator('[data-frame-box] [data-studio-alone]');
    const clickOn = async (tag) => {
      let box = null;
      await waitFor(async () => {
        const last = JSON.stringify(box);
        box = await alone.locator(tag).first().boundingBox();
        await page.waitForTimeout(500);

        return box && JSON.stringify(box) === last;
      }, `${tag} stands still`);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const say = async (text) => {
      const field = page.getByLabel('Nachricht an den Agent');
      await field.fill(text);
      await field.press('Enter');
      await waitFor(async () => (await agent.turns()).includes(text), `the agent is told ${text}`);
      await page.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });
    };
    const escape = async () => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Escape');
    };
    const [[tag, label], [, other]] = inside;

    await pick(section);
    await page.waitForTimeout(500);
    await pick(section);
    await alone.locator(inSection[0]).first().waitFor({ timeout: 30_000 });
    await clickOn(inSection[0]);
    await contextIs(`Startseite › ${section} › ${inSection[1]}`, 'a click inside the open section');
    await shot(`${name}-section`);
    await escape();
    await contextIs(`Startseite › ${section}`, 'Escape takes only the mark');

    await pick(component.name);
    // The section shows the component too, so only the missing heading tells that the component stands alone.
    await waitFor(
      async () => !(await alone.locator(inSection[0]).count()) && (await alone.locator(tag).count()),
      'the canvas shows the component alone',
    );
    await contextIs(`Komponente „${component.name}“`, 'the component alone');
    await clickOn(tag);
    await contextIs(`Komponente „${component.name}“ › ${label}`, 'a click inside the open component');
    await shot(`${name}-component`);
    await pick(other);
    await contextIs(`Komponente „${component.name}“ › ${other}`, 'a row of "Aufbau"');
    await say(HERE);
    assert.ok(
      (await agent.turns()).includes(`Komponente „${component.name}“ › ${other} (Komponente ${component.id})`),
      await agent.turns(),
    );
    const selector = /Markiertes Element: (.+?)\\n/u.exec(await agent.turns())?.[1];
    assert.ok(selector, await agent.turns());
    assert.deepEqual(
      (await alone.locator(`xpath=..`).locator(selector).allInnerTexts()).map((text) => text.trim()),
      [other],
    );

    await say(WISH);
    const chip = page.locator('[data-chip*=":r1:b"] [role="button"]').first();
    await chip.waitFor({ timeout: 60_000 }).catch(async (error) => {
      await shot(`${name}-error`);
      throw error;
    });
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await page.waitForTimeout(1_000);
    await chip.click();
    await contextIs(`Komponente „${component.name}“ „Weg b“ aus Runde 1 › ${other}`, 'a variant beside the mark');
    await shot(`${name}-variant`);
    await nameIsShown(other, 'a variant beside the mark');
    const marked = await fieldTop();
    await escape();
    await contextIs(`Komponente „${component.name}“ „Weg b“ aus Runde 1`, 'Escape takes the mark first');
    assert.equal(await fieldTop(), marked, 'the field stays where it is when the mark goes');
  });
