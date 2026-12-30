import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from './canvas-app.mjs';
import { markSectionIn } from './explorer-rows.mjs';
import { alternativeOf } from './further-studio.mjs';
import { CLUB, openProduct, SHOP } from './split-canvas.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
export const GAP = 2300;
export const ROWS = 6;
export const BROKEN = '<p>{{ 1 + }}</p>';
export const DONE = 'Ganz gezeichnet';
export const AGAIN = 'Noch einmal';
export const LATE = 'Zu spät';
export const CALMER = 'Bitte ruhiger.';
export const LOUDER = 'Und jetzt lauter.';
export const FURTHER = 'Zweite Seite';
export const EARLIER = 'Früherer Weg';
export const THIRD = 'Dritter Weg';
export const NEXT = { id: 'naechste', name: 'Nächste Seite' };
export const PRODUCTS = [
  {
    id: 'kaffeeladen',
    files: SHOP,
    section: 'regal',
    component: 'sorte',
    use: `<li studio-component-sorte [name]="'Huila'" [preis]="14"></li>`,
    page: {
      html: `<header data-section="gruss" data-name="Gruß"><h1>Aus dem Hafen</h1></header>
<main data-section="auswahl" data-name="Auswahl"><ul>@for (sorte of sorten; track sorte) {<li>{{ sorte }}</li>}</ul></main>`,
      css: 'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); } header { padding: 48px; background: rgb(226, 206, 170); } main, p { padding: 16px 48px; margin: 0; font-size: 22px; }',
      source: "export class Seite { protected readonly sorten = ['Huila', 'Nyeri']; }",
    },
  },
  {
    id: 'sportverein',
    files: CLUB,
    section: 'spieltag',
    component: 'spiel',
    use: `<article studio-component-spiel [gast]="'Nord'" [heim]="true"></article>`,
    page: {
      html: '<section data-section="tafel" data-name="Tafel"><h1>Sonntag, 15 Uhr</h1><table><tr><th>Heim</th><td>3</td></tr><tr><th>Gast</th><td>1</td></tr></table></section>',
      css: 'body { font-family: Arial, sans-serif; background: rgb(20, 40, 90); color: white; } section { padding: 32px; } h1 { font-size: 56px; } th, td { padding: 12px 32px 12px 0; font-size: 32px; } p { margin: 0; padding: 12px 32px; border-top: 1px solid white; font-size: 24px; }',
    },
  },
];
export const CASES = PRODUCTS.flatMap((one) => [
  { ...one, kind: 'section', name: one.section },
  { ...one, kind: 'component', name: one.component },
]);

export const PAGE_CASES = PRODUCTS.flatMap((one) => [
  { ...one, kind: 'page', label: 'the start page' },
  { ...one, kind: 'next-page', label: 'a further page' },
]);

const fakeAgentOf = async (t, dir) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });

  return script;
};

export const studioOf = async (t, { id, files, kind, name = '' }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-grows-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = await fakeAgentOf(t, dir);
  const studio = await openProduct(t, files);
  const { page, canvas, pick } = studio;
  await waitFor(
    async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
    'the page paints',
  );
  const home = `${kind === 'component' ? 'components' : 'elements'}/${name}/${name}`;
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const frameOf = (number, key) => `${name ? `${kind}:${name}:` : ''}r${number}:${key}:desktop`;
  const host = (number, key) => canvas().locator(`[data-design-host="${frameOf(number, key)}"]`);

  return {
    ...studio,
    home,
    drawn: { html: files[`${home}.html`], css: files[`${home}.css`], source: files[`${home}.component.ts`] },
    script: (turns) => writeFile(script, JSON.stringify(turns.map((turn) => ({ say: 'Gezeichnet.', ...turn })))),
    gate: (one) => join(dir, one),
    open: (one) => writeFile(join(dir, one), ''),
    roundDir: (number) => `${kind === 'component' ? `components/${name}` : 'pages/start'}/${name}-round-${number}`,
    mark: () => (kind === 'section' ? markSectionIn(page, title) : pick(title)),
    say: async (text) => {
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(text);
      await input.press('Enter');
    },
    shown: async (number, key) => ((await host(number, key).count()) ? host(number, key).innerText() : ''),
    inWork: (number) => page.locator(`[data-chip="${frameOf(number, 'a')}"] [data-in-work]`).count(),
    free: () =>
      waitFor(
        async () => !(await page.locator('et-chat-panel span.whitespace-pre-line').count()),
        'the agent is free',
        60_000,
      ),
    shot: async (label) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `round-grows-${id}-${kind}-${label}.png`) });
    },
  };
};

export const placeOf = (page, id) =>
  page.evaluate((wanted) => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const { x, y } = view.layout().frames.find((frame) => frame.id === wanted);

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), x, y };
  }, id);

export const frameIn = (page, id) =>
  page.evaluate((wanted) => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));

    return view.layout().frames.find((frame) => frame.id === wanted)?.inWork ?? null;
  }, id);

export const record = (canvas, frame) =>
  canvas.evaluate((id) => {
    const seen = (window.grown = { blank: 0, errors: 0, counts: [] });
    const look = () => {
      const count = document.querySelectorAll(`[data-design-host="${id}"] *`).length;
      if (!count && seen.counts.length) seen.blank += 1;
      if (document.querySelector(`[data-design-error="${id}"]`)?.previousElementSibling.checkVisibility())
        seen.errors += 1;
      if (count && seen.counts.at(-1) !== count) seen.counts.push(count);
      requestAnimationFrame(look);
    };
    look();
  }, frame);

/** The step that writes all files of the variant `key` in `dir` but its template. */
export const beforeTemplate = (dir, drawn, key = 'a') => {
  const files = alternativeOf(dir, key, drawn);
  delete files[`${dir}/${key}.html`];

  return { starts: Object.keys(files), files };
};

export const streamedOf = (dir, texts, gateOf, key = 'a') =>
  texts.map((text, at) => ({
    gate: gateOf(at),
    stream: { file: `${dir}/${key}.html`, text, isFirst: !at, isLast: at === texts.length - 1 },
  }));

export const furtherRowOf = (page, name = NEXT.name) =>
  page.locator('nav[aria-label="Explorer"]').locator(`[title="${name}"]`);

export const pageDirOf = (kind, number) => `pages/${kind === 'page' ? 'start' : NEXT.id}/layouts-round-${number}`;
export const pageStudioOf = async (t, one) => {
  const earlier = { ...one.page, html: `${one.page.html}<p>${EARLIER}</p>` };
  const more = one.kind === 'page' ? {} : { page: { name: NEXT.name } };
  const dir = pageDirOf(one.kind, 1);
  const files = {
    ...one.files,
    ...(one.kind === 'next-page' && {
      [`pages/${NEXT.id}/page.json`]: JSON.stringify({ free: true, name: NEXT.name, split: true }),
      [`pages/${NEXT.id}/content.html`]: one.page.html,
      [`pages/${NEXT.id}/content.css`]: one.page.css,
      ...(one.page.source && { [`pages/${NEXT.id}/content.component.ts`]: one.page.source }),
    }),
    ...(one.kind !== 'first-page' && {
      ...alternativeOf(dir, 'a', { ...one.page, more }),
      ...alternativeOf(dir, 'b', { ...earlier, more }),
    }),
  };
  const studio = await studioOf(t, { ...one, files });

  return { ...studio, drawn: { ...one.page, more } };
};
