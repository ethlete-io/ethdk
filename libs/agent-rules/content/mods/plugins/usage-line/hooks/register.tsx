import { atom, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import { latestCodexSample, formatCodex } from './codex';
import type { CodexSample } from './codex';
import { formatContext, formatUsage, statusTextOf } from './format';
import { RATE_LIMITS_FILE, rateLimitsFileOf, rateLimitsKey } from './rate-limits';

const usage = atom({ plugin: 'usage-line', key: 'usage' } as const, null);

const CODEX_ROOT = '.codex/sessions';
const CODEX_REFRESH_MS = 30_000;
const CODEX_SCAN_FILES = 3;

let codexSample: CodexSample | undefined;
let codexCheckedAt = 0;
let writtenLimits = '';

async function newestDirectory($: EngineInterface, path: string) {
  const entries = await $.fs.list(path).catch(() => []);
  return entries.filter((entry) => entry.kind === 'dir').sort((a, b) => b.name.localeCompare(a.name));
}

async function newestRollouts($: EngineInterface, root: string) {
  for (const year of await newestDirectory($, root)) {
    for (const month of await newestDirectory($, `${root}/${year.name}`)) {
      for (const day of await newestDirectory($, `${root}/${year.name}/${month.name}`)) {
        const dir = `${root}/${year.name}/${month.name}/${day.name}`;
        const files = (await $.fs.list(dir).catch(() => [])).filter((entry) => entry.name.endsWith('.jsonl'));
        if (files.length > 0) {
          return files
            .sort((a, b) => b.mtimeMs - a.mtimeMs)
            .slice(0, CODEX_SCAN_FILES)
            .map((f) => `${dir}/${f.name}`);
        }
      }
    }
  }
  return [];
}

async function refreshCodex($: EngineInterface, now: number) {
  if (now - codexCheckedAt < CODEX_REFRESH_MS) return;
  codexCheckedAt = now;
  const home = await $.env.get('HOME');
  if (!home) return;
  let latest: CodexSample | undefined;
  for (const path of await newestRollouts($, `${home}/${CODEX_ROOT}`)) {
    const sample = latestCodexSample(await $.fs.read(path).catch(() => ''));
    if (sample && (!latest || sample.at >= latest.at)) latest = sample;
  }
  codexSample = latest ?? codexSample;
}

async function writeRateLimits($: EngineInterface, limits: Parameters<typeof rateLimitsFileOf>[0], now: number) {
  const key = rateLimitsKey(limits);
  if (limits.length === 0 || key === writtenLimits) return;
  const home = await $.env.get('HOME');
  const configDir = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home ? `${home}/.claude` : '');
  if (!configDir) return;
  const path = `${configDir.replace(/\/$/, '')}/${RATE_LIMITS_FILE}`;
  const temp = `${path}.${now}.tmp`;
  await $.fs.write(temp, `${JSON.stringify(rateLimitsFileOf(limits, now), null, 2)}\n`);
  const moved = await $.process.run(['mv', '-f', temp, path], { timeoutMs: 2000 });
  if (moved.exitCode === 0) writtenLimits = key;
}

export const register: Register = (on) => {
  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now();
    await writeRateLimits($, e.rateLimits, now).catch(() => undefined);
    await refreshCodex($, now).catch(() => undefined);
    const parts = [formatContext(e.context), formatUsage(e.rateLimits), formatCodex(codexSample, now)].filter(Boolean);
    const text = parts.length > 0 ? parts.join(' · ') : null;
    await update($, usage, () => text).catch(() => undefined);
    return next(e);
  });

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const text = (await $.state.get({ plugin: 'usage-line', key: 'usage' } as const)).value;
    return next({ ...e, props: { ...e.props, text: statusTextOf(e.props.text, text ?? null) } });
  });
};
