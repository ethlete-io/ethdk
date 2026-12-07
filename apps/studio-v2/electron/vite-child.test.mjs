import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const viteStub = `
  import { setTimeout as delay } from 'node:timers/promises';

  export function createServer({ configFile }) {
    if (configFile !== 'apps/studio-v2/vite.config.mts') throw new Error(configFile);
    let timer;
    return {
      async listen() {
        await delay(25);
        timer = setInterval(() => {}, 1000);
      },
      printUrls() { console.log(process.pid); },
      async close() {
        clearInterval(timer);
        await new Promise((resolve) => process.stdout.write('closed\\n', resolve));
      },
    };
  }
`;

const stubUrl = `data:text/javascript,${encodeURIComponent(viteStub)}`;
const loader = `
  import { registerHooks } from 'node:module';
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'vite') return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
      return next(specifier, context);
    },
  });
`;

const parentScript = `
  const { spawn } = require('node:child_process');
  spawn(process.execPath, process.argv.slice(1), {
    stdio: ['pipe', 'inherit', 'inherit'],
  });
`;

test('the Vite wrapper closes its server and exits after its parent is killed', async (t) => {
  const childPath = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));
  const parent = spawn(
    process.execPath,
    ['-e', parentScript, '--', '--import', `data:text/javascript,${encodeURIComponent(loader)}`, childPath],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const output = createInterface({ input: parent.stdout });
  t.after(() => {
    parent.kill('SIGKILL');
    output.close();
    parent.stdout.destroy();
  });

  const [pid] = await once(output, 'line', { signal: AbortSignal.timeout(3000) });
  assert.match(pid, /^\d+$/u);
  const childPid = Number(pid);
  let childExited = false;
  t.after(() => {
    if (childExited) return;
    try {
      process.kill(childPid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  });

  const lines = [];
  output.on('line', (line) => lines.push(line));
  const deadline = AbortSignal.timeout(3000);
  const parentExit = once(parent, 'exit', { signal: deadline });
  const childOutputClosed = once(output, 'close', { signal: deadline });

  assert.equal(parent.kill('SIGKILL'), true);
  const [[code, signal]] = await Promise.all([parentExit, childOutputClosed]);
  childExited = true;
  assert.equal(code, null);
  assert.equal(signal, 'SIGKILL');
  assert.deepEqual(lines, ['closed']);
});
