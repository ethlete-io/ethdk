import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { PlainResult, spawnPlain } from '@ethlete/cli-core/plain-output';

export const APPROVED_WRITES_FILE = 'et-design-approved.log';

const MAX_BYTES = 1_000_000;
const KEEP_LINES = 4000;

const GUARDED =
  /^\.ethlete\/design\/[^/]+\/(?:(?:foundations|components|elements|pages)\/[^/]+\/.+|fixtures\.ts|capabilities\.json)$/u;

/** Whether a repo-relative path lies in a part folder of a product, or is a product's `fixtures.ts` or `capabilities.json`. */
export const isGuardedDesignPath = (path: string) => GUARDED.test(path);

type GitCall = { args: string[]; input?: string };

export type ApproveFlow = Generator<GitCall, void, PlainResult>;

const listOf = (output: string) => output.split('\0').filter(Boolean);

const appendLines = (file: string, lines: string[]) => {
  if (lines.length === 0) return;

  if (existsSync(file) && statSync(file).size > MAX_BYTES) {
    const kept = readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-KEEP_LINES);

    writeFileSync(file, kept.length > 0 ? `${kept.join('\n')}\n` : '');
  }

  appendFileSync(file, `${lines.join('\n')}\n`);
};

/**
 * Records the working-tree content of the guarded files below `paths` (absolute), and the HEAD content of those
 * gone, in the checkout's approved-writes log, so the pre-commit design-part guard lets exactly that content pass.
 * Call it after a design command wrote or removed the files and before anyone commits them.
 */
export function* approveWritesFlow(paths: string[]): ApproveFlow {
  if (paths.length === 0) return;

  const top = yield { args: ['rev-parse', '--show-toplevel'] };
  const log = yield { args: ['rev-parse', '--path-format=absolute', '--git-path', APPROVED_WRITES_FILE] };

  if (top.status !== 0 || log.status !== 0) return;

  const root = top.stdout.trim();
  const head = yield { args: ['ls-tree', '-r', '-z', '--full-name', 'HEAD', '--', ...paths] };
  const listed = yield {
    args: ['ls-files', '-z', '--full-name', '--cached', '--others', '--exclude-standard', '--', ...paths],
  };
  const present = [...new Set(listOf(listed.status === 0 ? listed.stdout : ''))].filter(
    (path) => isGuardedDesignPath(path) && !path.includes('\n') && existsSync(resolve(root, path)),
  );
  const hashed =
    present.length > 0
      ? yield { args: ['-C', root, 'hash-object', '--stdin-paths'], input: `${present.join('\n')}\n` }
      : null;
  const blobs = hashed?.status === 0 ? hashed.stdout.trim().split('\n') : [];
  const written = blobs.length === present.length ? present.map((path, index) => `M ${blobs[index]} ${path}`) : [];
  const gone = listOf(head.status === 0 ? head.stdout : '').flatMap((entry) => {
    const [meta = '', path = ''] = entry.split('\t');
    const blob = meta.split(' ')[2];

    return blob && isGuardedDesignPath(path) && !existsSync(resolve(root, path)) ? [`D ${blob} ${path}`] : [];
  });

  appendLines(log.stdout.trim(), [...written, ...gone]);
}

/** {@link approveWritesFlow} run synchronously in `target`. */
export const approveWritesSync = (target: string, paths: string[]) => {
  const flow = approveWritesFlow(paths);
  let step = flow.next();

  while (!step.done)
    step = flow.next(spawnPlain(['git', ...step.value.args], { cwd: target, input: step.value.input }));
};
