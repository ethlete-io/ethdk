import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeAtomic } from './atomic-write.mjs';
import { queueOf } from './queue.mjs';

const PICTURE_LIMIT_MS = 1500;
const CACHES = new Set(['node_modules', '.cache', '.vite', '.angular']);

// One file at a time: Node does file work on four threads, and the rest of Studio reads and writes meanwhile.
const copyFolder = async (from, to, failed) => {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (CACHES.has(entry.name)) continue;
    const [source, target] = [join(from, entry.name), join(to, entry.name)];
    await (
      entry.isDirectory() ? copyFolder(source, target, failed) : copyFile(source, target, constants.COPYFILE_FICLONE)
    ).catch((error) => failed.push(error.message));
  }
};

/** Keeps faults below `root`, one folder each: `press` writes it, `keep` adds the sentence, `drop` deletes it. */
export const faultBagOf = ({ root }) => {
  const open = new Map();
  const working = new Set();
  const dirOf = (id) => join(root, id);
  const idOf = (at) => at.replaceAll(/[:.]/gu, '-');
  const saverOf = (dir, fault) => {
    const writes = queueOf();

    return () => writes.run(() => writeAtomic(join(dir, 'fault.json'), `${JSON.stringify(fault, null, 2)}\n`));
  };

  return {
    dirOf,
    /** Writes a folder that holds `facts` already, for a later `press` with its id. */
    begin: async (facts) => {
      const at = new Date().toISOString();
      const id = idOf(at);
      const fault = { ...facts, at, missing: {} };
      const save = saverOf(dirOf(id), fault);
      open.set(id, { dir: dirOf(id), fault, save, whole: Promise.resolve() });
      await mkdir(dirOf(id), { recursive: true });
      await save();

      return id;
    },
    lose: async (id, name, why) => {
      const { fault, save } = open.get(id);
      fault.missing[name] = why;
      await save();
    },
    /** Resolves with the id once the folder is there and the `pictures` are taken; `product` is copied after that. */
    press: async ({ facts, pictures = {}, product }, { id: begun } = {}) => {
      const at = new Date().toISOString();
      const id = begun ?? idOf(at);
      const dir = dirOf(id);
      const held = open.get(begun)?.fault;
      const missing = { ...held?.missing, ...(product && { product: 'not copied yet' }) };
      const fault = { ...held, text: held?.text ?? '', at, missing };
      const save = saverOf(dir, fault);
      const part = (name, work) => work().catch((error) => (fault.missing[name] = error.message));

      const read = Object.entries(facts).map(([name, fact]) => part(name, async () => (fault[name] = await fact())));
      const ready = mkdir(dir, { recursive: true }).then(save);
      const taken = Object.entries(pictures).map(([name, take]) =>
        part(name, async () => {
          const late = sleep(PICTURE_LIMIT_MS, null, { ref: false });
          const png = await Promise.race([take(), late]);
          if (!png?.length) throw new Error('no picture');
          await ready;
          await writeFile(join(dir, `${name}.png`), png);
        }),
      );
      await Promise.all([ready, ...taken]);

      const copied =
        product &&
        part('product', async () => {
          const failed = [];
          await copyFolder(product, join(dir, basename(product)), failed);
          if (failed.length) throw new Error(failed.join('\n'));
          delete fault.missing.product;
        });
      const whole = Promise.all([...read, copied])
        .then(save)
        .catch((error) => console.error(`Studio v3: a fault is not whole: ${error.message}`))
        .finally(() => working.delete(whole));
      working.add(whole);
      open.set(id, { dir, fault, save, whole });

      return id;
    },
    keep: async (id, text) => {
      const { fault, save } = open.get(id);
      fault.text = text;
      await save();
      open.delete(id);
    },
    drop: async (id) => {
      const { dir, whole } = open.get(id);
      open.delete(id);
      await whole;
      await rm(dir, { recursive: true });
    },
    settled: () => Promise.all(working),
  };
};
