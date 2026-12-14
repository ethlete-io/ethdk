#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import {
  designerSettings as designerSettingsOf,
  nextRunOf,
  reportNameOf,
  reportOf,
  stallsOf,
  throughOf,
} from './rehearsal.mjs';

const USAGE =
  'usage: yarn test-run:rehearse <hoerbar|radwerk> [--prompt 1-3] [--budget <minutes>] [--model <designer model, default: the CLI default>] [--stand-in-model <model>=sonnet] [--runs <dir>] [--port <n>]';
const SDK = resolve(import.meta.dirname, '../../..');
const TEMPLATES = join(import.meta.dirname, 'templates');
const REPORTS = join(SDK, 'plans/rehearsals');
const RESERVED_PORTS = new Set([4221, 4402, 4492]);
const TURN_LIMIT_MS = 40 * 60 * 1000;
const AGENT = 'node node_modules/.ethlete-studio/sketch-agent.mjs';

const argsOf = (argv) => {
  const options = {
    budget: 120,
    model: undefined,
    'stand-in-model': 'sonnet',
    runs: join(homedir(), 'dev/rehearsals'),
  };
  const positional = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (['--prompt', '--budget', '--model', '--stand-in-model', '--runs', '--port'].includes(arg))
      options[arg.slice(2)] = argv[++index];
    else if (arg.startsWith('-')) return { error: USAGE };
    else positional.push(arg);
  }
  if (positional.length !== 1 || !existsSync(join(TEMPLATES, positional[0], 'rehearsal.json'))) return { error: USAGE };
  return {
    ...options,
    product: positional[0],
    budget: Number(options.budget),
    port: options.port && Number(options.port),
  };
};

const run = (command, args, cwd) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: '1' },
  });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} in ${cwd}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
};

const portTaken = (port) =>
  new Promise((done) => {
    const probe = createServer();
    probe.once('error', () => done(true));
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(false)));
  });

const freePort = async () => {
  for (let port = 4520; port < 4620; port++) if (!RESERVED_PORTS.has(port) && !(await portTaken(port))) return port;
  throw new Error('no free port from 4520');
};

const makeProject = (product, project, port) => {
  cpSync(join(TEMPLATES, product), project, { recursive: true });
  rmSync(join(project, 'rehearsal.json'));
  for (const name of ['package.json', 'yarn.lock', 'gitignore'])
    renameSync(join(project, `template.${name}`), join(project, name === 'gitignore' ? '.gitignore' : name));
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, `${JSON.stringify({ port, ...JSON.parse(readFileSync(configFile, 'utf8')) }, null, 2)}\n`);
  run('yarn', ['install', '--immutable'], project);
  run('git', ['init', '-q', '-b', 'main'], project);
  run('git', ['add', '-A'], project);
  run(
    'git',
    [
      '-c',
      'user.name=designer',
      '-c',
      'user.email=designer@example.invalid',
      'commit',
      '-q',
      '-m',
      'chore: initial import',
    ],
    project,
  );
};

const fingerprintOf = (productDir) => {
  const hash = createHash('sha256');
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (name === 'sample-data' || name === 'node_modules') continue;
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      else hash.update(`${relative(productDir, path)} ${stat.size} ${stat.mtimeMs}\n`);
    }
  };
  if (existsSync(productDir)) walk(productDir);
  return hash.digest('hex').slice(0, 16);
};

const childEnv = (extra) => {
  const env = { ...process.env, ...extra };
  for (const key of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'ET_AGENT_ID']) delete env[key];
  return env;
};

/** One `claude -p` turn; resolves with its parsed result once it exits or its time is up. */
const liveChildren = new Set();

const claudeTurn = ({ message, sessionId, cwd, settings, model, log, limitMs, env }) =>
  new Promise((done) => {
    const args = ['-p', message, ...(model ? ['--model', model] : []), '--output-format', 'stream-json', '--verbose'];
    args.push('--permission-mode', 'dontAsk', '--settings', settings, '--setting-sources', 'project,local');
    args.push('--strict-mcp-config');
    if (sessionId) args.push('--resume', sessionId);
    const child = spawn('claude', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    liveChildren.add(child);
    let buffer = '';
    let stderr = '';
    const turn = { sessionId, text: '', denials: [], usage: {}, costUsd: 0, isError: false };
    const timer = setTimeout(() => {
      turn.timedOut = true;
      child.kill('SIGTERM');
    }, limitMs);
    child.stdout.on('data', (chunk) => {
      writeFileSync(log, chunk, { flag: 'a' });
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const event = (() => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })();
        if (event?.session_id) turn.sessionId = event.session_id;
        if (event?.type === 'result') {
          turn.text = event.result ?? '';
          turn.isError = !!event.is_error;
          turn.usage = event.usage ?? {};
          turn.costUsd = event.total_cost_usd ?? 0;
          turn.denials = event.permission_denials ?? [];
        }
      }
    });
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => {
      liveChildren.delete(child);
      clearTimeout(timer);
      done({ ...turn, exitCode: turn.timedOut ? 0 : (code ?? 1), error: stderr.trim() || undefined });
    });
  });

const startStudio = async ({ sdk, project, port, runDir }) => {
  const out = join(runDir, 'studio.log');
  const studio = spawn('sh', ['-c', `exec node apps/studio-v2/electron/headless.mjs >> '${out}' 2>&1`], {
    cwd: sdk,
    env: childEnv({ STUDIO_V2_PROJECT: project, STUDIO_V2_SDK: sdk, STUDIO_V2_PORT: String(port) }),
    detached: true,
    stdio: 'ignore',
  });
  studio.unref();
  const launcher = join(project, 'node_modules/.ethlete-studio/sketch-agent.mjs');
  for (let waited = 0; waited < 300; waited += 2) {
    const up = await fetch(`http://127.0.0.1:${port}/api/design`).then(
      (res) => res.ok,
      () => false,
    );
    if (up && existsSync(launcher)) return studio;
    await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
  }
  throw new Error(`Studio did not come up on :${port} with ${launcher}; see ${out}`);
};

const readJsonl = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

const commentsOf = (productDir) => {
  const dir = join(productDir, 'comments');
  return (existsSync(dir) ? readdirSync(dir) : []).map((name) => ({
    id: name.replace(/\.json$/u, ''),
    ...JSON.parse(readFileSync(join(dir, name), 'utf8')),
  }));
};

const main = async () => {
  const options = argsOf(process.argv.slice(2));
  if (options.error) {
    console.error(options.error);
    process.exit(2);
  }
  const { product, model, budget } = options;
  const standInModel = options['stand-in-model'];
  const template = JSON.parse(readFileSync(join(TEMPLATES, product, 'rehearsal.json'), 'utf8'));
  const date = new Date().toLocaleDateString('sv-SE');
  const next = nextRunOf(existsSync(REPORTS) ? readdirSync(REPORTS) : [], product);
  const prompt = options.prompt ? Number(options.prompt) : next.prompt;
  const promptText = template.prompts[prompt - 1];
  const runDir = join(resolve(options.runs), `${date}-${product}-${next.n}`);
  if (existsSync(runDir)) throw new Error(`${runDir} exists`);
  const project = join(runDir, 'project');
  const sdk = join(runDir, 'sdk');
  const commit = run('git', ['rev-parse', 'HEAD'], SDK);
  const port = options.port ?? (await freePort());
  mkdirSync(join(runDir, 'transcripts'), { recursive: true });
  console.log(
    `rehearse: ${template.label} ${next.n}, prompt ${prompt}, ${runDir}, commit ${commit.slice(0, 10)}, port ${port}`,
  );

  makeProject(product, project, port);
  run('node', [join(SDK, 'tools/scripts/scratch-checkout.mjs'), '--commit', commit, sdk], SDK);
  const startedAt = new Date().toISOString();
  writeFileSync(
    join(runDir, 'run.json'),
    `${JSON.stringify({ port, product, project, sdk, commit, prompt, startedAt }, null, 2)}\n`,
  );
  copyFileSync(join(import.meta.dirname, 'stand-in.mjs'), join(runDir, 'stand-in.mjs'));
  copyFileSync(join(import.meta.dirname, 'sed-guard.mjs'), join(runDir, 'sed-guard.mjs'));
  const designerSettings = join(runDir, 'designer-settings.json');
  writeFileSync(
    designerSettings,
    `${JSON.stringify(designerSettingsOf(AGENT, join(runDir, 'sed-guard.mjs')), null, 2)}\n`,
  );
  const standInSettings = join(runDir, 'stand-in-settings.json');
  writeFileSync(
    standInSettings,
    `${JSON.stringify({ permissions: { allow: ['Read', `Bash(node ${join(runDir, 'stand-in.mjs')}:*)`, 'Bash(node stand-in.mjs:*)'], deny: ['Edit', 'Write', 'WebFetch', 'WebSearch'] } }, null, 2)}\n`,
  );
  const brief = readFileSync(join(TEMPLATES, 'stand-in-brief.md'), 'utf8')
    .replaceAll('{{label}}', template.label)
    .replaceAll('{{prompt}}', promptText)
    .replaceAll('{{standIn}}', join(runDir, 'stand-in.mjs'));

  const studio = await startStudio({ sdk, project, port, runDir });
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.once(signal, () => {
      console.error(`rehearse: ${signal}, stopping Studio and the running turn`);
      for (const child of liveChildren) child.kill('SIGTERM');
      try {
        process.kill(-studio.pid, 'SIGTERM');
      } catch (error) {
        console.error(`rehearse: Studio ${studio.pid} already gone: ${error.message}`);
      }
      process.exit(130);
    });
  }
  const productDir = join(project, '.ethlete/design', product);
  const deadline = Date.now() + budget * 60 * 1000;
  const turns = [];
  let designerSession;
  let standInSession;
  let message = promptText;
  let endedBy = 'budget';
  const merged = () =>
    JSON.parse(
      existsSync(join(productDir, 'merged.json')) ? readFileSync(join(productDir, 'merged.json'), 'utf8') : '{}',
    );

  try {
    for (let index = 1; Date.now() < deadline; index++) {
      const limitMs = Math.min(TURN_LIMIT_MS, deadline - Date.now());
      const designerStart = new Date().toISOString();
      const designer = await claudeTurn({
        message,
        sessionId: designerSession,
        cwd: project,
        settings: designerSettings,
        model,
        log: join(runDir, 'transcripts', `designer-${String(index).padStart(3, '0')}.jsonl`),
        limitMs,
        env: childEnv({ CLEAN_SLATE_SANDBOX: '1' }),
      });
      designerSession = designer.sessionId;
      turns.push({
        who: 'designer',
        index,
        startedAt: designerStart,
        endedAt: new Date().toISOString(),
        fingerprint: fingerprintOf(productDir),
        ...designer,
      });
      console.log(`rehearse: designer turn ${index} done (${designer.text.slice(0, 120).replace(/\n/gu, ' ')})`);
      if (throughOf(merged(), template.pages).through) {
        endedBy = 'through';
        break;
      }
      if (designer.timedOut && Date.now() >= deadline) break;
      const stalled = stallsOf({ turns, actions: readJsonl(join(runDir, 'actions.jsonl')) });
      if (stalled.filter(({ kind }) => kind === 'no-progress').length) {
        endedBy = 'no-progress';
        break;
      }
      const standInStart = new Date().toISOString();
      const standIn = await claudeTurn({
        message: `${standInSession ? '' : `${brief}\n\n`}Der Designer schreibt:\n\n${designer.text || '(keine Nachricht)'}`,
        sessionId: standInSession,
        cwd: runDir,
        settings: standInSettings,
        model: standInModel,
        log: join(runDir, 'transcripts', `stand-in-${String(index).padStart(3, '0')}.jsonl`),
        limitMs: Math.min(10 * 60 * 1000, Math.max(deadline - Date.now(), 60 * 1000)),
        env: childEnv({}),
      });
      standInSession = standIn.sessionId;
      turns.push({ who: 'stand-in', index, startedAt: standInStart, endedAt: new Date().toISOString(), ...standIn });
      console.log(`rehearse: stand-in ${index}: ${standIn.text.slice(0, 160).replace(/\n/gu, ' ')}`);
      if (throughOf(merged(), template.pages).through) {
        endedBy = 'through';
        break;
      }
      message = standIn.text.trim() || 'Mach weiter.';
    }
  } finally {
    try {
      process.kill(-studio.pid, 'SIGTERM');
    } catch (error) {
      console.error(`rehearse: Studio ${studio.pid} already gone: ${error.message}`);
    }
  }

  const report = reportOf({
    label: template.label,
    n: next.n,
    date,
    commit,
    product,
    prompt,
    promptText,
    runDir,
    model,
    standInModel,
    budgetMinutes: budget,
    minutes: Math.round((Date.now() - Date.parse(startedAt)) / 60000),
    endedBy,
    pagesNeeded: template.pages,
    merged: merged(),
    turns,
    actions: readJsonl(join(runDir, 'actions.jsonl')),
    comments: commentsOf(productDir),
  });
  mkdirSync(REPORTS, { recursive: true });
  const reportFile = join(REPORTS, reportNameOf(date, product, next.n));
  writeFileSync(reportFile, report);
  writeFileSync(join(runDir, 'report.md'), report);
  console.log(`rehearse: ${endedBy}; report ${reportFile}`);
};

main().catch((error) => {
  console.error(`rehearse: ${error.message}`);
  process.exit(1);
});
