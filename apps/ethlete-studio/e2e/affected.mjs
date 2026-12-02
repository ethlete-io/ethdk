import { execFileSync } from 'node:child_process';
import { STANDALONE_FILES } from './standalone-jobs.mjs';

const MAX_SHARDS = 13;
const E2E = 'apps/ethlete-studio/e2e';
const APP = 'apps/ethlete-studio/src/app';
const INBOX_EDIT = 'sketch-inbox-edit-heads.e2e.mjs';

const CASES_BY_FILE = new Map([
  ...STANDALONE_FILES.map(({ file }) => [`${E2E}/${file}`, [file]]),
  [`${E2E}/inbox-edit-checkout.mjs`, [INBOX_EDIT]],
  [
    `${E2E}/sketch-comment-draft.mjs`,
    ['the sketch comment button in a wide sketch: crosshair, a click on a frame places the draft pin'],
  ],
  [
    `${APP}/design-parts/agent-connect-dialog/agent-connect-dialog.component.ts`,
    ['the Agent verbinden command shows the plugin install and MCP setup lines for the open checkout'],
  ],
  [
    `${APP}/design-parts/system-page/open-points-popover.component.ts`,
    [
      'open points chip pressed matches its popup',
      'open points popover sits centred above its chip with the arrow from its centre',
      'an open points row that names a part opens that part',
    ],
  ],
]);

const IGNORED = [
  /^(plans|\.changeset|\.claude\/handoffs)\//,
  /^apps\/ethlete-studio\/(src|e2e)\/.*\.spec\.[cm]?[jt]s$/,
];

const plan = (cases) => {
  const count = cases === null ? MAX_SHARDS : Math.min(MAX_SHARDS, cases.length);
  return { cases, count, shards: Array.from({ length: count }, (_, index) => index + 1) };
};

export const planStudioE2e = (changedFiles) => {
  if (changedFiles === undefined) return plan(null);

  const selected = new Set();
  for (const file of changedFiles) {
    if (IGNORED.some((pattern) => pattern.test(file))) continue;
    const cases = CASES_BY_FILE.get(file);
    if (!cases) return plan(null);
    cases.forEach((name) => selected.add(name));
  }

  return plan([...selected].sort());
};

export const readStudioChanges = (base, head) => {
  if (!base) return undefined;

  try {
    return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, head, '--'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\0')
      .filter(Boolean);
  } catch {
    return undefined;
  }
};
