import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Records in `<product folder>/pages/<pageId>/changes.json` that the person named the sections `ids`, as Studio does on a send. */
export const askAbout = (folder, ids, pageId = 'start') => {
  const dir = join(folder, 'pages', pageId);
  const path = join(dir, 'changes.json');
  let stored;
  try {
    stored = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    stored = {};
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, JSON.stringify({ ...stored, asked: [...new Set([...(stored.asked ?? []), ...ids])] }));
};

/** Makes every rename onto a path ending in `suffix` fail until the returned function is called. */
export const failRenameOnto = (suffix) => {
  const real = fsPromises.rename;
  fsPromises.rename = async (from, to) => {
    if (String(to).endsWith(suffix)) throw new Error('rename refused');

    return real(from, to);
  };
  syncBuiltinESMExports();

  return () => {
    fsPromises.rename = real;
    syncBuiltinESMExports();
  };
};
