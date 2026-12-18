import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

const CLIS = ['claude', 'codex'];
const KEYS = ['cli', 'model', 'codexModel', 'claudeConfigDir'];

export const DEFAULT_AGENT_SETTINGS = { cli: 'claude' };

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalText = (value, name) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`${name} muss ein Text sein`);
  const text = value.trim();

  return text || undefined;
};

const modelOf = (value, name) => {
  const model = optionalText(value, name);
  if (model?.startsWith('-')) throw new Error('Das Modell darf nicht mit - beginnen');

  return model;
};
const configDirOf = (value, home) => {
  let dir = optionalText(value, 'Konfigurationsordner');
  if (dir === '~') dir = home;
  else if (dir?.startsWith('~/')) dir = join(home, dir.slice(2));
  if (dir && !isAbsolute(dir)) throw new Error('Der Konfigurationsordner muss ein absoluter Pfad sein');

  return dir;
};

/** A field of the selected CLI throws when invalid; a field of the other CLI is kept when valid and dropped when not. */
const fieldOf = (selected, read) => {
  try {
    return read();
  } catch (error) {
    if (selected) throw error;

    return undefined;
  }
};

/** Validates a settings object from the renderer or disk; returns the normalized settings or throws. */
export function agentSettingsOf(input, { home = process.env.HOME ?? '' } = {}) {
  if (!isRecord(input)) throw new Error('Die Agent-Einstellungen müssen ein Objekt sein');
  const unknown = Object.keys(input).find((key) => !KEYS.includes(key));
  if (unknown) throw new Error(`Unbekannte Einstellung ${unknown}`);
  const cli = input.cli ?? 'claude';
  if (!CLIS.includes(cli)) throw new Error(`Unbekanntes CLI ${String(cli)}`);
  const claude = cli === 'claude';
  const model = fieldOf(claude, () => modelOf(input.model, 'Modell'));
  const codexModel = fieldOf(!claude, () => modelOf(input.codexModel, 'Codex-Modell'));
  const claudeConfigDir = fieldOf(claude, () => configDirOf(input.claudeConfigDir, home));

  return {
    cli,
    ...(model ? { model } : {}),
    ...(codexModel ? { codexModel } : {}),
    ...(claudeConfigDir ? { claudeConfigDir } : {}),
  };
}

/** Reads the settings file; a missing or invalid file gives the defaults. */
export function readAgentSettingsSync(path) {
  try {
    return agentSettingsOf(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return { ...DEFAULT_AGENT_SETTINGS };
  }
}

const saves = new Map();

const writeOnce = async (path, settings) => {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(settings, null, 2)}\n`);
  await rename(temp, path);
};

/** Saves the settings; concurrent saves to one file run in call order, so the last call wins. */
export async function writeAgentSettings(path, input) {
  const settings = agentSettingsOf(input);
  if (settings.cli === 'claude' && settings.claudeConfigDir) {
    const info = await stat(settings.claudeConfigDir).catch(() => null);
    if (info && !info.isDirectory()) throw new Error('Der Konfigurationsordner ist kein Ordner');
  }
  const run = (saves.get(path) ?? Promise.resolve()).catch(() => undefined).then(() => writeOnce(path, settings));
  saves.set(path, run);
  await run;

  return settings;
}

/** The extra CLI arguments and the environment one agent process starts with. */
export function agentLaunchOf(settings, env = process.env) {
  if (settings.cli === 'codex') return { args: settings.codexModel ? ['-m', settings.codexModel] : [], env };
  const args = settings.model ? ['--model', settings.model] : [];
  if (!settings.claudeConfigDir) return { args, env };
  const rest = { ...env };
  delete rest.CLAUDE_CONFIG_DIR;

  return { args, env: { ...rest, CLAUDE_CONFIG_DIR: settings.claudeConfigDir } };
}

const shellWordOf = (text) => (/^[\w@%+=:,./~-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

/** The chat error for a CLI that is not signed in, naming the command that signs in the profile Studio uses. */
export function notLoggedInOf(settings) {
  if (settings.cli === 'codex')
    return 'Codex ist nicht angemeldet. Starte im Terminal `codex login` und melde dich an.';
  const command = settings.claudeConfigDir
    ? `CLAUDE_CONFIG_DIR=${shellWordOf(settings.claudeConfigDir)} claude`
    : 'claude';

  return `Claude Code ist nicht angemeldet. Starte im Terminal \`${command}\` und melde dich mit /login an.`;
}

/** The chat error for a CLI whose executable is not on the PATH. */
export const cliMissingOf = (settings) =>
  settings.cli === 'codex'
    ? 'Der Befehl `codex` wurde nicht gefunden. Installiere Codex (`codex`) und starte Studio neu.'
    : 'Der Befehl `claude` wurde nicht gefunden. Installiere Claude Code (`claude`) und starte Studio neu.';
