import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const toldAgent = async (script) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-told-agent-'));
  const agent = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));
  await writeFile(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: [dir, before.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });

  return {
    turns: () => readFile(join(dir, 'turns.log'), 'utf8').catch(() => ''),
    clear: async () => {
      process.env = before;
      await rm(dir, { recursive: true, force: true });
    },
  };
};
