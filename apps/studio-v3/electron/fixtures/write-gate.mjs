import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';

const realWriteFile = fsPromises.writeFile;
const realReadFile = fsPromises.readFile;
let gate = null;
let readGate = null;

fsPromises.writeFile = async (path, data, ...rest) => {
  if (gate?.matches(String(path), String(data))) {
    gate.arrive();
    await gate.released;
  }

  return realWriteFile(path, data, ...rest);
};
fsPromises.readFile = async (path, ...rest) => {
  if (readGate?.path === String(path)) {
    readGate.arrive();
    await readGate.released;
  }

  return realReadFile(path, ...rest);
};
syncBuiltinESMExports();

// Import before the modules under test: they must see the patched writeFile and readFile.
/** Holds the next write whose path and text `matches`; `arrived` settles when one is held, `release` lets it through and ends the hold. */
export const holdWrites = (matches) => {
  let arrive;
  let release;
  const arrived = new Promise((resolve) => (arrive = resolve));
  const released = new Promise((resolve) => (release = resolve));
  gate = { matches, arrive, released };

  return {
    arrived,
    release: () => {
      gate = null;
      release();
    },
  };
};

/** Holds every read of `path` until `release`; `isHeld` tells whether one waits. A new hold leaves the reads of an earlier one to that one. */
export const holdReads = (path) => {
  let held = false;
  let release;
  const released = new Promise((resolve) => (release = resolve));
  const own = { path, arrive: () => (held = true), released };
  readGate = own;

  return {
    isHeld: () => held,
    release: () => {
      if (readGate === own) readGate = null;
      release();
    },
  };
};
