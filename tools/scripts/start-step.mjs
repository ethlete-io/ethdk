#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const planPath = join(repoRoot, 'plans/studio-v2/plan.md');
const sessionsScript = join(repoRoot, '.agents/skills/ethlete-agent-sessions/agent-sessions.mjs');

const usage = 'usage: node tools/scripts/start-step.mjs <step id> [--dry-run]';

const parseArgs = (argv) => {
  const options = { id: undefined, dryRun: false };
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (!options.id && !arg.startsWith('-')) options.id = arg;
    else throw new Error(`unknown argument: ${arg}\n${usage}`);
  }
  if (!options.id) throw new Error(usage);
  return options;
};

const tmux = (...args) => spawnSync('tmux', args, { encoding: 'utf8' });

const ownSession = () =>
  process.env.TMUX_PANE ? tmux('display-message', '-p', '-t', process.env.TMUX_PANE, '#S').stdout.trim() : '';

const agentSessionsOfRepo = () => {
  const suffix = `@${basename(repoRoot)}`;
  return tmux('list-sessions', '-F', '#S')
    .stdout.split('\n')
    .filter((session) => session.endsWith(suffix) && !session.startsWith('mailbox-dispatch@'));
};

const findBuilder = () => {
  const builders = agentSessionsOfRepo().filter(
    (session) => tmux('show-options', '-v', '-t', `=${session}:`, '@ethlete_role').stdout.trim() === 'builder',
  );
  if (builders.length !== 1) {
    throw new Error(
      `need exactly one session with tmux option @ethlete_role builder; found: ${builders.join(', ') || 'none'}`,
    );
  }
  return builders[0];
};

const senderName = (session) => session.replace(/@[^@]*$/, '');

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

  const caller = ownSession();
  if (!caller) throw new Error('run start-step inside the tmux session of the doc agent');
  const builder = findBuilder();
  if (builder === caller) throw new Error('run start-step from the doc session, not from the builder');
  const result = spawnSync(
    process.execPath,
    [sessionsScript, 'send', senderName(caller), '--to', senderName(builder), prompt],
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
