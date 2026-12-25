import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const KEY = 'a';

for (const pick of PICKS) {
  test(`${pick.name}: nothing is written into the copy once Studio has stopped`, async (t) => {
    const project = await fs.mkdtemp(join(tmpdir(), 'studio-v3-shown-stop-'));
    const userData = await fs.mkdtemp(join(tmpdir(), 'studio-v3-shown-stop-data-'));
    await writeSectionPick(join(project, '.ethlete', 'design', KEY), pick, { replaces: true });
    const previous = { ...process.env };
    Object.assign(process.env, { STUDIO_V3_PROJECT: project, STUDIO_V3_RECORD: '', STUDIO_V3_AGENT_LOG: '' });
    const { writeFile } = fs;
    let writes = 0;
    let stopping = false;
    let startedAfterStop = 0;
    fs.writeFile = async (path, ...rest) => {
      if (!String(path).startsWith(join(userData, 'shown'))) return writeFile(path, ...rest);
      writes += 1;
      // The list of what was copied is written last, so it never lags behind the files.
      if (stopping && !String(path).includes('.copied.json')) startedAfterStop += 1;
      await delay(150);

      return writeFile(path, ...rest);
    };
    syncBuiltinESMExports();
    t.after(async () => {
      fs.writeFile = writeFile;
      syncBuiltinESMExports();
      process.env = previous;
      for (const folder of [project, userData]) await fs.rm(folder, { recursive: true, force: true });
    });
    const handlers = new Map();
    const stop = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: {},
      app: { getPath: () => userData },
      window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
    });
    const watched = handlers
      .get('product:watch')({}, { key: KEY, productId: KEY })
      .catch(() => undefined);
    while (!writes) await delay(5);
    stopping = true;
    await stop();
    assert.equal(startedAfterStop, 0, 'no file is copied after the stop');
    const left = await fs.readdir(userData, { recursive: true });
    await delay(500);
    assert.deepEqual(await fs.readdir(userData, { recursive: true }), left, 'the running write ended before the stop');
    await watched;
  });
}
