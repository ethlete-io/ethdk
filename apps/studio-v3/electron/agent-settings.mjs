import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { parse as parseToml } from 'smol-toml';

const CLIS = ['claude', 'codex'];
const KEYS = ['cli', 'model', 'codexModel', 'claudeConfigDir', 'claudeEffort', 'codexEffort'];
const CLAUDE_MODELS = ['sonnet', 'opus', 'haiku'];
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CODEX_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'];

const DEFAULT_AGENT_SETTINGS = { cli: 'claude' };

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
const effortOf = (value, levels) => {
  const effort = optionalText(value, 'Aufwand');
  if (effort && !levels.includes(effort)) throw new Error(`Unbekannter Aufwand ${effort}`);

  return effort;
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
  const claudeEffort = fieldOf(claude, () => effortOf(input.claudeEffort, CLAUDE_EFFORTS));
  const codexEffort = fieldOf(!claude, () => effortOf(input.codexEffort, CODEX_EFFORTS));

  return {
    cli,
    ...(model ? { model } : {}),
    ...(codexModel ? { codexModel } : {}),
    ...(claudeConfigDir ? { claudeConfigDir } : {}),
    ...(claudeEffort ? { claudeEffort } : {}),
    ...(codexEffort ? { codexEffort } : {}),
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

const readConfig = (path, parse) => {
  try {
    return parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const configModelOf = (value) => fieldOf(false, () => modelOf(value, 'Modell'));
const modelNamesOf = (...values) => [...new Set(values.map(configModelOf).filter(Boolean))];

export function agentSettingsViewOf(settings, { env = process.env, claudeConfigDir = settings.claudeConfigDir } = {}) {
  const home = env.HOME ?? homedir();
  const configDir = configDirOf(claudeConfigDir, home) ?? (env.CLAUDE_CONFIG_DIR || join(home, '.claude'));
  const claude = readConfig(join(configDir, 'settings.json'), JSON.parse);
  const claudeModelSettings = isRecord(claude?.modelSettings) ? claude.modelSettings : {};
  const codexDir = env.CODEX_HOME || join(home, '.codex');
  const codex = readConfig(join(codexDir, 'config.toml'), parseToml);
  const cache = readConfig(join(codexDir, 'models_cache.json'), JSON.parse);
  const cachedModels = Array.isArray(cache?.models) ? cache.models : [];

  return {
    settings,
    claude: {
      configDir,
      model: configModelOf(claude?.model),
      models: modelNamesOf(...CLAUDE_MODELS, settings.model, claude?.model, ...Object.keys(claudeModelSettings)).map(
        (name) => ({
          name,
          effort: fieldOf(false, () => effortOf(claudeModelSettings[name]?.effortLevel, CLAUDE_EFFORTS)),
        }),
      ),
      efforts: CLAUDE_EFFORTS,
    },
    codex: {
      model: configModelOf(codex?.model),
      effort: fieldOf(false, () => effortOf(codex?.model_reasoning_effort, CODEX_EFFORTS)),
      models: modelNamesOf(
        ...cachedModels
          .filter((model) => !model?.visibility || model.visibility === 'list')
          .map((model) => model?.slug),
        codex?.model,
        settings.codexModel,
      ).map((name) => ({ name })),
      efforts: CODEX_EFFORTS,
    },
  };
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
  if (settings.cli === 'codex') {
    const args = settings.codexModel ? ['-m', settings.codexModel] : [];
    if (settings.codexEffort) args.push('-c', `model_reasoning_effort=${JSON.stringify(settings.codexEffort)}`);

    return { args, env };
  }
  const args = settings.model ? ['--model', settings.model] : [];
  if (settings.claudeEffort) args.push('--effort', settings.claudeEffort);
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

const LOGIN_CHECK_LIMIT_MS = 15_000;

const isLoggedOutOf = (settings, { code, stdout, stderr }) =>
  settings.cli === 'codex'
    ? code === 1 && /not logged in/i.test(`${stdout}${stderr}`)
    : /"loggedIn"\s*:\s*false/.test(stdout);

/** Asks the CLI itself, without a model call, whether the profile of `settings` is signed in: null, or the chat error. A CLI that gives no clear answer counts as signed in. */
export const loginErrorOf = (settings) =>
  new Promise((resolve) => {
    const args = settings.cli === 'codex' ? ['login', 'status'] : ['auth', 'status'];
    const options = { env: agentLaunchOf(settings).env, timeout: LOGIN_CHECK_LIMIT_MS };
    execFile(settings.cli, args, options, (error, stdout, stderr) => {
      const code = error?.code ?? 0;
      if (code === 'ENOENT') resolve(cliMissingOf(settings));
      else resolve(isLoggedOutOf(settings, { code, stdout, stderr }) ? notLoggedInOf(settings) : null);
    });
  });

/** The chat error for a CLI whose executable is not on the PATH. */
export const cliMissingOf = (settings) =>
  settings.cli === 'codex'
    ? 'Der Befehl `codex` wurde nicht gefunden. Installiere Codex (`codex`) und starte Studio neu.'
    : 'Der Befehl `claude` wurde nicht gefunden. Installiere Claude Code (`claude`) und starte Studio neu.';
