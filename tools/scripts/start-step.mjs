#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const planPath = join(repoRoot, 'plans/studio-v2/plan.md');
const sessionsScript = join(repoRoot, '.agents/skills/ethlete-agent-sessions/agent-sessions.mjs');

const usage = 'usage: node tools/scripts/start-step.mjs <step id> (--session <builder session> | --dry-run)';

const parseArgs = (argv) => {
  const options = { id: undefined, session: undefined, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--session') options.session = argv[++i];
    else if (!options.id) options.id = arg;
    else throw new Error(`unknown argument: ${arg}\n${usage}`);
  }
  if (!options.id || (!options.session && !options.dryRun)) throw new Error(usage);
  return options;
};

const sectionLines = (lines, start) => {
  const level = lines[start].match(/^#+/)[0].length;
  let end = start + 1;
  while (end < lines.length) {
    const heading = lines[end].match(/^(#+) /);
    if (heading && heading[1].length <= level) break;
    end++;
  }
  return lines.slice(start, end).join('\n').trimEnd();
};

const extract = (plan, id) => {
  const lines = plan.split('\n');
  const gateStart = lines.findIndex((line) => line.startsWith('## Scope gate'));
  if (gateStart < 0) throw new Error(`no "## Scope gate" in ${planPath}`);

  const stepStarts = lines.flatMap((line, index) => (/^### S\d+ /.test(line) ? [index] : []));
  const stepStart = stepStarts.find((index) => lines[index].split(' ')[1] === id);
  if (stepStart === undefined) {
    const ids = stepStarts.map((index) => lines[index].split(' ')[1]).join(', ');
    throw new Error(`no step "${id}" in ${planPath}; steps: ${ids || 'none'}`);
  }

  return `${sectionLines(lines, gateStart)}\n\n${sectionLines(lines, stepStart)}\n`;
};

const main = () => {
  const options = parseArgs(process.argv.slice(2));
  const prompt = extract(readFileSync(planPath, 'utf8'), options.id);

  if (options.dryRun) {
    process.stdout.write(prompt);
    return;
  }

  const result = spawnSync(
    process.execPath,
    [sessionsScript, 'restart', options.session, '--role', 'builder', prompt],
    { cwd: repoRoot, stdio: 'inherit' },
  );
  process.exitCode = result.status ?? 1;
};

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
