import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

const CLIS = ['claude'];
const KEYS = ['cli', 'model', 'claudeConfigDir'];

export const DEFAULT_AGENT_SETTINGS = { cli: 'claude' };

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalText = (value, name) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`${name} muss ein Text sein`);
  const text = value.trim();

  return text || undefined;
};

/** Validates a settings object from the renderer or disk; returns the normalized settings or throws. */
export function agentSettingsOf(input, { home = process.env.HOME ?? '' } = {}) {
  if (!isRecord(input)) throw new Error('Die Agent-Einstellungen müssen ein Objekt sein');
  const unknown = Object.keys(input).find((key) => !KEYS.includes(key));
  if (unknown) throw new Error(`Unbekannte Einstellung ${unknown}`);
  const cli = input.cli ?? 'claude';
  if (!CLIS.includes(cli)) throw new Error(`Unbekanntes CLI ${String(cli)}`);
  const model = optionalText(input.model, 'Modell');
  if (model?.startsWith('-')) throw new Error('Das Modell darf nicht mit - beginnen');
  let claudeConfigDir = optionalText(input.claudeConfigDir, 'Konfigurationsordner');
  if (claudeConfigDir === '~') claudeConfigDir = home;
  else if (claudeConfigDir?.startsWith('~/')) claudeConfigDir = join(home, claudeConfigDir.slice(2));
  if (claudeConfigDir && !isAbsolute(claudeConfigDir))
    throw new Error('Der Konfigurationsordner muss ein absoluter Pfad sein');

  return { cli, ...(model ? { model } : {}), ...(claudeConfigDir ? { claudeConfigDir } : {}) };
}

/** Reads the settings file; a missing or invalid file gives the defaults. */
export function readAgentSettingsSync(path) {
  try {
    return agentSettingsOf(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return { ...DEFAULT_AGENT_SETTINGS };
  }
}

export async function writeAgentSettings(path, input) {
  const settings = agentSettingsOf(input);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, `${JSON.stringify(settings, null, 2)}\n`);
  await rename(`${path}.tmp`, path);

  return settings;
}

const modelArgs = (settings) => (settings.model ? ['--model', settings.model] : []);

/** The extra CLI arguments and the environment one agent process starts with. */
export function agentLaunchOf(settings, env = process.env) {
  if (!settings.claudeConfigDir) return { args: modelArgs(settings), env };
  const rest = { ...env };
  delete rest.CLAUDE_CONFIG_DIR;

  return { args: modelArgs(settings), env: { ...rest, CLAUDE_CONFIG_DIR: settings.claudeConfigDir } };
}
