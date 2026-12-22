import { spawn as nodeSpawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';

const started = (spawn, command, args, { awaitExit = false } = {}) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.once('error', () => resolve(false));
    if (awaitExit) child.once('exit', (code) => resolve(code === 0));
    else child.once('spawn', () => resolve(true));
    child.unref();
  });

// Windows: `code` is a .cmd that only runs through cmd.exe, which would expand metacharacters of the folder path,
// so the Code.exe next to it is started instead.
const windowsEditorOf = ({ env, exists }) => {
  const onPath = (env.PATH ?? env.Path ?? '')
    .split(';')
    .map((entry) => entry.replaceAll('"', ''))
    .filter((entry) => entry && exists(win32.join(entry, 'code.cmd')))
    .map((entry) => win32.join(entry, '..', 'Code.exe'));
  const installed = [env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles]
    .filter(Boolean)
    .map((root) => win32.join(root, 'Microsoft VS Code', 'Code.exe'));

  return [...onPath, ...installed].find((file) => exists(file));
};

/** Opens `folder` in VS Code; rejects with a message for the user when VS Code is not found. */
export async function openInEditor(
  folder,
  { spawn = nodeSpawn, platform = process.platform, env = process.env, exists = existsSync } = {},
) {
  const command = platform === 'win32' ? windowsEditorOf({ env, exists }) : 'code';
  if (command && (await started(spawn, command, [folder]))) return;
  if (
    platform === 'darwin' &&
    (await started(spawn, 'open', ['-a', 'Visual Studio Code', folder], { awaitExit: true }))
  )
    return;

  throw new Error(
    `VS Code wurde nicht gefunden. Installiere den Befehl „code“ oder öffne den Ordner selbst: ${folder}`,
  );
}
