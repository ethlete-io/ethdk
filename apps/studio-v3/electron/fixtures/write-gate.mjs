import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';

const realWriteFile = fsPromises.writeFile;
let gate = null;

fsPromises.writeFile = async (path, data, ...rest) => {
  if (gate?.matches(String(path), String(data))) {
    gate.arrive();
    await gate.released;
  }

  return realWriteFile(path, data, ...rest);
};
syncBuiltinESMExports();

// Import before the modules under test: they must see the patched writeFile.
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
