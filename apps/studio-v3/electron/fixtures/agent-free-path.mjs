import { accessSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';

const AGENT_BINARIES = ['claude', 'codex'];

const holdsAgent = (dir) =>
  AGENT_BINARIES.some((name) => {
    try {
      accessSync(join(dir, name), constants.X_OK);

      return true;
    } catch {
      return false;
    }
  });

// Import first in every test that registers Studio IPC: a turn spawned after a test restores PATH must still find no real agent.
process.env.PATH = (process.env.PATH ?? '')
  .split(delimiter)
  .filter((dir) => dir && !holdsAgent(dir))
  .join(delimiter);
