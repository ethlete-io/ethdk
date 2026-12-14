import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PORT_LINE = /Studio v2 listening on port (\d+)/u;

export const portOfLog = (text) => {
  const port = PORT_LINE.exec(text)?.[1];
  return port ? Number(port) : undefined;
};

/** Starts a headless Studio on `port` (default: one the OS picks) and resolves once it answers, with the port it got. */
export const startStudio = async ({ sdk, project, port, runDir, env }) => {
  const out = join(runDir, 'studio.log');
  const studio = spawn('sh', ['-c', `exec node apps/studio-v2/electron/headless.mjs >> '${out}' 2>&1`], {
    cwd: sdk,
    env: { ...env, STUDIO_V2_PROJECT: project, STUDIO_V2_SDK: sdk, STUDIO_V2_PORT: String(port ?? 0) },
    detached: true,
    stdio: 'ignore',
  });
  studio.unref();
  const launcher = join(project, 'node_modules/.ethlete-studio/sketch-agent.mjs');
  for (let waited = 0; waited < 300; waited += 2) {
    const got = port ?? portOfLog(existsSync(out) ? readFileSync(out, 'utf8') : '');
    const up =
      got !== undefined &&
      (await fetch(`http://127.0.0.1:${got}/api/design`).then(
        (res) => res.ok,
        () => false,
      ));
    if (up && existsSync(launcher)) return { studio, port: got };
    await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
  }
  throw new Error(`Studio did not come up with ${launcher}; see ${out}`);
};
