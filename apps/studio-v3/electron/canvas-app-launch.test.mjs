import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from '../../../tools/scripts/temp-dir.mjs';
import { launchCanvasApp } from './fixtures/canvas-app.mjs';

test(
  'an app that ends before CDP answers fails the launch with its last error lines',
  { timeout: 30_000 },
  async (t) => {
    const dir = tempDir('studio-v3-launch-');
    const launcher = join(dir, 'dies.mjs');
    await writeFile(launcher, "console.error('sandbox helper is not configured');\nprocess.exit(133);\n");

    await assert.rejects(
      launchCanvasApp(t, { dir, project: dir, launcher }),
      /ended with 133 before it answered:\nsandbox helper is not configured/u,
    );
  },
);
