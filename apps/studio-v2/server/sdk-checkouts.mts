import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonText } from './http.mts';

export type SdkCheckouts = { checkouts: string[]; picks: Record<string, string> };

export type SdkCheckoutsView = { checkouts: string[]; current: string | null; project: string };

type Env = Record<string, string | undefined>;

const NONE: SdkCheckouts = { checkouts: [], picks: {} };

const STUDIO_WORKSPACE = fileURLToPath(new URL('../../..', import.meta.url));

export const configDirOf = (env: Env = process.env, platform: NodeJS.Platform = process.platform) => {
  if (env['STUDIO_V2_CONFIG_DIR']) return resolve(env['STUDIO_V2_CONFIG_DIR']);
  if (platform === 'win32' && env['APPDATA']) return join(env['APPDATA'], 'ethlete-studio-v2');
  if (platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'ethlete-studio-v2');

  return join(env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'ethlete-studio-v2');
};

/** The file that keeps the user's SDK checkouts, shared by every Studio v2 start of this user. */
export const sdkCheckoutsFileOf = (env: Env = process.env, platform = process.platform) =>
  join(configDirOf(env, platform), 'sdk-checkouts.json');

export const projectRootOf = (env: Env = process.env) => resolve(env['STUDIO_V2_PROJECT'] ?? STUDIO_WORKSPACE);

export const holdsSdkDesign = (checkout: string) => existsSync(join(checkout, '.ethlete', 'design', 'sdk'));

const isStringRecord = (value: unknown): value is Record<string, string> =>
  !!value && typeof value === 'object' && Object.values(value).every((entry) => typeof entry === 'string');

export const readSdkCheckouts = (file: string): SdkCheckouts => {
  if (!existsSync(file)) return NONE;

  try {
    const { checkouts, picks } = JSON.parse(readFileSync(file, 'utf8')) as Partial<SdkCheckouts>;

    return {
      checkouts: Array.isArray(checkouts) ? checkouts.filter((entry) => typeof entry === 'string') : [],
      picks: isStringRecord(picks) ? picks : {},
    };
  } catch {
    return NONE;
  }
};

const write = (file: string, held: SdkCheckouts) => {
  mkdirSync(dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, jsonText(held));
  renameSync(draft, file);

  return held;
};

/** Keeps `folder` and picks it for `project`; a folder without `.ethlete/design/sdk` throws. */
export const addSdkCheckout = (file: string, project: string, folder: string) => {
  const checkout = resolve(folder.trim());
  if (!folder.trim() || !holdsSdkDesign(checkout))
    throw new Error(`${checkout} ist kein SDK-Checkout: dort fehlt .ethlete/design/sdk.`);

  const held = readSdkCheckouts(file);

  return write(file, {
    checkouts: [...new Set([...held.checkouts, checkout])].sort(),
    picks: { ...held.picks, [project]: checkout },
  });
};

/** Picks a kept checkout for `project`, or none with `null`. */
export const pickSdkCheckout = (file: string, project: string, checkout: string | null) => {
  const held = readSdkCheckouts(file);
  if (checkout !== null && !held.checkouts.includes(checkout))
    throw new Error(`${checkout} steht nicht in der Liste der SDK-Checkouts.`);

  const picks = Object.fromEntries(Object.entries(held.picks).filter(([product]) => product !== project));

  return write(file, {
    checkouts: held.checkouts,
    picks: checkout === null ? picks : { ...picks, [project]: checkout },
  });
};

/** Drops a checkout from the list and from every product that picked it. */
export const forgetSdkCheckout = (file: string, checkout: string) => {
  const held = readSdkCheckouts(file);

  return write(file, {
    checkouts: held.checkouts.filter((kept) => kept !== checkout),
    picks: Object.fromEntries(Object.entries(held.picks).filter(([, picked]) => picked !== checkout)),
  });
};

export const sdkCheckoutsViewOf = (held: SdkCheckouts, project: string): SdkCheckoutsView => ({
  checkouts: held.checkouts,
  current: held.picks[project] ?? null,
  project,
});

/**
 * The SDK checkout whose `.ethlete/design/sdk/sketches` Studio shows as product `sdk`: `STUDIO_V2_SDK` when set (empty
 * means none), else the checkout the user picked for this product, when it still holds SDK design work.
 */
export const sdkRootOf = (env: Env = process.env) => {
  if ('STUDIO_V2_SDK' in env) return env['STUDIO_V2_SDK'] ? resolve(env['STUDIO_V2_SDK']) : null;

  const picked = readSdkCheckouts(sdkCheckoutsFileOf(env)).picks[projectRootOf(env)];

  return picked && holdsSdkDesign(picked) ? picked : null;
};
