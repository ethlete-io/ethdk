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
