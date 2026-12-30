import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from './canvas-app.mjs';
import { CLUB, SHOP } from './split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));

export const shotDir = process.env['STUDIO_V3_PLACEHOLDER_SHOTS'];

export const shot = async (page, name) => {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, `${name}.png`) });
};

export const viewOf = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const frames = view.layout().frames.map(({ id, x, y, w, h, inWork }) => ({ id, x, y, w, h, inWork }));

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), frames };
  });

export const cameraOf = ({ scale, tx, ty }) => ({ scale, tx, ty });

export const settled = async (page) => {
  await page.waitForTimeout(1_500);

  return viewOf(page);
};

/** The start of the frame id of the opened component `id`: a component drawn as a table names the use after it. */
export const drawingOf = (id) => `drawing-${id}-${id}`;

/** The canvas draws the frame `id` before Studio's own view of it follows: only then are its place and zoom the ones that stay. */
export const taken = (page, id) =>
  waitFor(
    () =>
      page.evaluate((wanted) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return (
          view.fittedKey() === view.held.fitKey() && view.layout().frames.some((frame) => frame.id.startsWith(wanted))
        );
      }, id),
    `Studio shows ${id} at its own zoom`,
    30_000,
  );

export const written = (path) => waitFor(() => existsSync(path), `the agent wrote ${path}`, 60_000);

export const wholeInWidth = async (page, { scale, tx }, frames) => {
  const room = await page.locator('et-canvas').boundingBox();
  for (const { id, x, w } of frames) {
    const left = tx + x * scale;
    assert.ok(left >= 0 && left + w * scale <= room.width, `${id} stands whole in the width of the view`);
  }
};

/** Puts a `claude` first on the path that answers from the file `script`. */
export const fakeAgentOf = async (t, { dir, project, script }) => {
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
};

export const withText = (files, path, pairs) => ({
  ...files,
  [path]: pairs.reduce((text, [from, to]) => {
    assert.ok(text.includes(from), `${path} holds ${from}`);

    return text.replace(from, to);
  }, files[path]),
});

/** An input that is on or off makes the standing drawing a table, whatever the uses give it: here it is a text, the same in both uses. */
const CLUB_WITHOUT_TABLE = [
  [
    'pages/start/page.component.ts',
    [
      ['heim: true', "heim: 'ja'"],
      ['heim: false', "heim: 'ja'"],
    ],
  ],
  ['elements/spieltag/spieltag.component.ts', [['heim: boolean', 'heim: string']]],
  ['components/spiel/spiel.component.ts', [['heim = input.required<boolean>', 'heim = input.required<string>']]],
].reduce((files, [path, pairs]) => withText(files, path, pairs), CLUB);

export const SPLIT = [
  { id: 'kaffeeladen', files: SHOP, section: 'regal', component: 'sorte' },
  { id: 'sportverein', files: CLUB, section: 'spieltag', component: 'spiel' },
];

export const SPLIT_ONCE = SPLIT.map((one) => (one.files === CLUB ? { ...one, files: CLUB_WITHOUT_TABLE } : one));
