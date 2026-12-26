import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goToState } from '../state-steps.mjs';
import { keepState } from '../states.mjs';

/** Keeps the product `folder` as it stands and resolves with a function that goes back to that state, the way the person's undo does. */
export const keptIn = async (t, folder) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-kept-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { id } = await keepState(dir, folder);

  return async () => {
    await keepState(dir, folder);
    await goToState(dir, folder, id);
  };
};
