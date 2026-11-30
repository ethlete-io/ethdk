import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LABELS_DIR = 'apps/ethlete-studio/src/app/i18n/';
const LABELS_PATH = `:(glob)${LABELS_DIR}*labels.ts`;
const SPEC_GLOB = 'apps/ethlete-studio/**/*.spec.ts';
const MIN_LENGTH = 6;
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\\n]|\\.)*)`/g;

const git = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const upstreamOrHead = () => {
  const upstream = git('rev-parse', '--verify', '--quiet', '@{upstream}').stdout.trim();
  return upstream ? git('merge-base', upstream, 'HEAD').stdout.trim() || 'HEAD' : 'HEAD';
};

const labelsTextOf = (paths, prefix) =>
  paths
    .split('\n')
    .filter((path) => /labels\.ts$/.test(path))
    .map((path) => git('show', `${prefix}${path}`).stdout ?? '')
    .join('\n');

export const literalsOf = (line) =>
  [...line.matchAll(LITERAL)]
    .filter((match) => !/^\s*\??:/.test(line.slice(match.index + match[0].length)))
    .flatMap((match) => (match[1] ?? match[2] ?? match[3]).split(/\$\{[^}]*\}/))
    .map((text) => text.trim())
    .filter((text) => text.length >= MIN_LENGTH);

export const removedLiterals = (diff, headText) =>
  [
    ...new Set(
      diff
        .split('\n')
        .filter((line) => line.startsWith('-') && !line.startsWith('---'))
        .flatMap((line) => literalsOf(line.slice(1))),
    ),
  ].filter((text) => !headText.includes(text));

const assertsAbsence = (hit) => /\.not\.to/.test(hit);
const quotes = (hit, literal) =>
  [...hit.matchAll(LITERAL)].some((match) => (match[1] ?? match[2] ?? match[3]).includes(literal));

export const staleSpecHits = (literals, grep) =>
  literals.flatMap((literal) =>
    grep(literal)
      .filter((hit) => quotes(hit, literal) && !assertsAbsence(hit))
      .map((hit) => ({ literal, hit })),
  );

const pushedRange = () => {
  const base = process.env.NX_BASE;
  const head = process.env.NX_HEAD ?? 'HEAD';
  if (!base) return null;
  return {
    diff: git('diff', '-U0', base, head, '--', LABELS_PATH).stdout ?? '',
    labelsText: () => labelsTextOf(git('ls-tree', '-r', '--name-only', head, '--', LABELS_DIR).stdout, `${head}:`),
    grep: (literal) =>
      git('grep', '-n', '-F', '-e', literal, head, '--', SPEC_GLOB)
        .stdout.split('\n')
        .filter(Boolean)
        .map((line) => line.slice(head.length + 1)),
  };
};

const stagedIndex = () => ({
  diff: git('diff', '--cached', '-U0', upstreamOrHead(), '--', LABELS_PATH).stdout ?? '',
  labelsText: () => labelsTextOf(git('ls-files', '--', LABELS_DIR).stdout, ':'),
  grep: (literal) =>
    git('grep', '--cached', '-n', '-F', '-e', literal, '--', SPEC_GLOB).stdout.split('\n').filter(Boolean),
});

const main = (args) => {
  const source = args.includes('--staged') ? stagedIndex() : pushedRange();
  if (!source?.diff) return 0;

  const hits = staleSpecHits(removedLiterals(source.diff, source.labelsText()), source.grep);

  for (const { literal, hit } of hits)
    console.error(`studio-label-specs: ${hit.slice(0, 160)}\n  asserts removed label text "${literal}"`);
  return hits.length ? 1 : 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
