import { createHash } from 'node:crypto';
import { copyFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { productWritesSettled } from '../queue.mjs';
import { shownProjectOf } from '../shown-copy.mjs';
import { historyOf, statesDirOf } from '../states.mjs';
import { studioWith, until } from './names-turn-studio.mjs';

export const fixture = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));
const BESIDE_THE_STATES =
  /^(?:comments|start\/(?:undo|chat\.json|agent-sessions\.json|questions\.|answers\.json|replacing)|.*\.tmp$)/u;

const bytesOf = async (folder) => {
  const paths = await fs.readdir(folder, { recursive: true, withFileTypes: true });
  const files = paths
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => !BESIDE_THE_STATES.test(path))
    .sort();

  return Object.fromEntries(
    await Promise.all(
      files.map(async (path) => [
        path,
        createHash('sha256')
          .update(await fs.readFile(join(folder, path)))
          .digest('hex'),
      ]),
    ),
  );
};

const bytesUnlessFileGone = async (folder) => {
  try {
    return await bytesOf(folder);
  } catch (error) {
    if (error.code !== 'ENOENT' || error.path === folder) throw error;

    return null;
  }
};

export const editOutside = async (folder, name = 'fremd') => {
  await fs.mkdir(join(folder, 'assets/images'), { recursive: true });
  await fs.writeFile(join(folder, `assets/images/${name}.svg`), '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
};

export const layoutRound = async (folder, pageId, number, html, page) => {
  const dir = join(folder, `pages/${pageId}/layouts-round-${number}`);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(join(dir, 'seite.html'), html);
  await fs.writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
  await fs.writeFile(
    join(dir, 'seite.json'),
    JSON.stringify({ name: 'Seite', why: 'Weil.', recommended: true, ...(page ? { page } : {}) }),
  );
};

export const pageFilesOf = (id, html) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, split: true, name: id }),
  [`pages/${id}/content.html`]: html,
  [`pages/${id}/content.css`]: '',
});

export const begun = async (t, one, { isOpen = true, add = () => undefined } = {}) => {
  const prepare = async (folder) => {
    copyFileSync(fixture('typography-round-1.json'), join(folder, 'start/typography-round-1.json'));
    await fs.rm(join(folder, 'start/logo-round-1.json'), { force: true });
    await add(folder);
  };
  const studio = await studioWith(t, { ...one, prepare });
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.untilShown('start', 1);
  if (isOpen) for (const gate of ['chat', 'names']) await studio.open(gate);
  const idle = async () => {
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };

  const settled = async () => {
    let last = null;
    await until(async () => {
      await productWritesSettled();
      const bytes = await bytesUnlessFileGone(studio.folder);
      const now = bytes && JSON.stringify(bytes);
      const isSame = now !== null && now === last;
      last = now;
      if (!isSame) await delay(300);

      return isSame;
    }, 'files that stay');

    return JSON.parse(last);
  };

  return {
    ...studio,
    dir,
    idle,
    history: () => historyOf(dir),
    shown: () => bytesOf(join(shownProjectOf(studio.userData, studio.project), '.ethlete/design/tomflix')),
    settled,
    turn: async (messageId, files) => {
      await studio.close('chat');
      const asked = (await studio.chats()).length;
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite', messageId });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      studio.events.length = 0;
      for (const [path, text] of Object.entries(files)) {
        await fs.mkdir(join(studio.folder, path, '..'), { recursive: true });
        await fs.writeFile(join(studio.folder, path), text);
      }
      await studio.open('chat');
      await idle();
      await settled();
    },
    pickType: async (id = 'a') => {
      studio.events.length = 0;
      await studio.call('option:adopt', { step: 'schrift', round: 1, id, text: 'Schrift gewählt.' });
      await idle();
    },
    pickPage: async (round = 1, more = {}) => {
      studio.events.length = 0;
      await studio.pick(round, more);
      await idle();
    },
  };
};

/** Holds the check until `release`, or until the `studio` closes: its end waits for the check. */
export const heldCheck = (t, studio) => {
  const [begun, released] = [Promise.withResolvers(), Promise.withResolvers()];
  const { readFile } = fs;
  fs.readFile = async (path, ...more) => {
    if (String(path).endsWith('start/questions.json') && /readText .*\n +at \S*afterTurn /u.test(new Error().stack)) {
      begun.resolve();
      await released.promise;
    }

    return readFile(path, ...more);
  };
  syncBuiltinESMExports();
  studio.beforeEnd(released.resolve);
  t.after(() => {
    fs.readFile = readFile;
    syncBuiltinESMExports();
  });

  return { begun: begun.promise, release: released.resolve };
};
