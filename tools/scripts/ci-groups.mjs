import { execFileSync } from 'node:child_process';
import { appendFileSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planStudioE2e, readStudioChanges } from '../../apps/ethlete-studio/e2e/affected.mjs';

export const GROUPS = ['sdk', 'studio', 'timetrack'];

const APP_GROUP_PROJECTS = {
  studio: ['ethlete-studio'],
  timetrack: ['timetrack-app', 'timetrack', 'timetrack-e2e', 'timetrack-vscode'],
};

const DESIGN_TOOL_PROJECTS = ['studio', 'cli'];

const FORCE = true;

const ROOT_SCRIPT_GROUPS = [
  { prefix: 'studio:', group: 'studio', projects: ['ethlete-studio'] },
  { prefix: 'timetrack:', group: 'timetrack', projects: ['timetrack-app'] },
];

const appsJobGroups = (job) => (job.startsWith('timetrack') ? ['timetrack'] : ['studio']);
const WORKFLOW_GROUPS = {
  'ci.yml': () => ['sdk'],
  'publish.yml': () => ['sdk'],
  'ci-apps.yml': appsJobGroups,
  'release-apps.yml': () => ['studio', 'timetrack'],
  'ci-groups.yml': () => GROUPS,
  'ci-repo.yml': () => GROUPS,
  'ci-pr.yml': () => GROUPS,
  'ci-next.yml': () => GROUPS,
  'ci-main.yml': () => GROUPS,
};
const HELPER = /tools\/scripts\/[\w.-]+/g;
const SIBLING_HELPER = /\$(?:script_dir|\{script_dir\})\/([\w.-]+)/g;
const LOCAL_ACTION = /^\s*(?:-\s+)?uses:\s+['"]?\.\/(\.github\/actions\/[\w.-]+)\/?(?=['"\s]|$)/gm;

// First match wins: the broad .github/actions rule must stay below the cef one.
const UNOWNED_RULES = [
  { pattern: /^(plans|\.changeset|\.claude\/handoffs)\//, groups: [] },
  { pattern: /^tools\/scripts\/ci-groups(\.spec)?\.mjs$/, groups: GROUPS, force: FORCE },
  { pattern: /^\.github\/workflows\/ci-(groups|repo|next|main|pr)\.yml$/, groups: GROUPS, force: FORCE },
  { pattern: /^\.github\/workflows\/(ci-apps|release-apps)\.yml$/, groups: ['studio', 'timetrack'], force: FORCE },
  { pattern: /^\.github\/workflows\/(ci|publish)\.yml$/, groups: ['sdk'], force: FORCE },
  { pattern: /^\.github\/actions\/cef\//, groups: ['studio', 'timetrack'], force: FORCE },
  { pattern: /^\.github\/actions\//, groups: GROUPS, force: FORCE },
  { pattern: /^(\.ethlete|tools\/studio-release-smoke)\//, groups: ['studio'], projects: ['ethlete-studio'] },
];

export const groupOf = (project) =>
  Object.entries(APP_GROUP_PROJECTS).find(([, projects]) => projects.includes(project))?.[0] ?? 'sdk';

const ownerOf = (file, roots) => {
  let owner;
  for (const [project, root] of Object.entries(roots)) {
    if (file.startsWith(`${root}/`) && (!owner || root.length > roots[owner].length)) owner = project;
  }
  return owner;
};

const dependencyClosure = (project, dependencies) => {
  const seen = new Set();
  const visit = (name) => {
    for (const dep of dependencies[name] ?? []) {
      if (!seen.has(dep)) {
        seen.add(dep);
        visit(dep);
      }
    }
  };
  visit(project);
  return seen;
};

/** Maps local actions and scripts to the CI groups that use them directly or transitively. */
export const workflowHelperGroups = (workflows, { actions = {}, scripts = {} } = {}) => {
  const helpers = {};
  const visit = (file, group) => {
    const groups = (helpers[file] ??= []);
    if (groups.includes(group)) return;
    groups.push(group);

    const text = actions[file] ?? scripts[file] ?? '';
    for (const [helper] of text.matchAll(HELPER)) visit(helper, group);
    if (file in actions) {
      for (const [, action] of text.matchAll(LOCAL_ACTION)) visit(`${action}/action.yml`, group);
    }
    if (file in scripts) {
      for (const [, helper] of text.matchAll(SIBLING_HELPER)) visit(`tools/scripts/${helper}`, group);
    }
  };

  for (const [name, text] of Object.entries(workflows)) {
    const groupsOf = WORKFLOW_GROUPS[name];
    if (!groupsOf) continue;
    let job = '';
    let inJobs = false;
    for (const line of text.split('\n')) {
      if (/^jobs:\s*$/.test(line)) inJobs = true;
      else if (/^\S/.test(line)) inJobs = false;
      const jobKey = inJobs && /^ {2}([\w-]+):\s*$/.exec(line);
      if (jobKey) job = jobKey[1];
      for (const group of groupsOf(job)) {
        for (const [helper] of line.matchAll(HELPER)) visit(helper, group);
        if (inJobs && job) {
          for (const [, action] of line.matchAll(LOCAL_ACTION)) visit(`${action}/action.yml`, group);
        }
      }
    }
  }
  return helpers;
};

const changedKeys = (before = {}, after = {}) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );

/** The groups a root package.json change runs: script changes by name prefix, anything else the SDK group. */
export const rootManifestRule = (base, head) => {
  const otherFields = changedKeys({ ...base, scripts: null }, { ...head, scripts: null });
  if (!base || !head || otherFields.length) return { groups: ['sdk'] };
  const groups = new Set();
  const projects = new Set();
  for (const script of changedKeys(base.scripts, head.scripts)) {
    const match = ROOT_SCRIPT_GROUPS.find(({ prefix }) => script.startsWith(prefix));
    if (!match) groups.add('sdk');
    else {
      groups.add(match.group);
      for (const project of match.projects) projects.add(project);
    }
  }
  return { groups: groups.size ? [...groups] : ['sdk'], projects: [...projects] };
};

export const forcedGroups = ({ noBase, force }) => (noBase ? GROUPS : force);

export const selectGroups = ({
  changedFiles,
  affected,
  roots,
  dependencies,
  force = [],
  helperGroups = {},
  rootManifests,
}) => {
  const projects = Object.fromEntries(GROUPS.map((group) => [group, new Set()]));
  const run = Object.fromEntries(GROUPS.map((group) => [group, false]));
  const forced = new Set(force);
  const affectedSet = new Set(affected);

  for (const file of changedFiles) {
    if (ownerOf(file, roots)) continue;
    const rule = helperGroups[file]
      ? { groups: helperGroups[file], force: FORCE }
      : file === 'package.json' && rootManifests
        ? rootManifestRule(rootManifests.base, rootManifests.head)
        : UNOWNED_RULES.find(({ pattern }) => pattern.test(file));
    const groups = rule ? rule.groups : ['sdk'];
    for (const group of groups) {
      run[group] = true;
      if (rule?.force) forced.add(group);
    }
    for (const project of rule?.projects ?? []) projects[groupOf(project)].add(project);
  }

  const [designTool, designToolHost] = DESIGN_TOOL_PROJECTS;
  const owners = changedFiles.map((file) => ownerOf(file, roots));
  const designToolOnly =
    affectedSet.has(designTool) &&
    owners.includes(designTool) &&
    !owners.includes(designToolHost) &&
    !DESIGN_TOOL_PROJECTS.flatMap((project) => [...dependencyClosure(project, dependencies)]).some(
      (dep) => !DESIGN_TOOL_PROJECTS.includes(dep) && affectedSet.has(dep),
    );

  for (const project of affectedSet) {
    const group = designToolOnly && DESIGN_TOOL_PROJECTS.includes(project) ? 'studio' : groupOf(project);
    projects[group].add(project);
  }

  for (const group of forced) {
    run[group] = true;
    for (const project of Object.keys(roots)) {
      if (groupOf(project) === group) projects[group].add(project);
    }
  }

  return Object.fromEntries(
    GROUPS.map((group) => [
      group,
      { run: run[group] || projects[group].size > 0, projects: [...projects[group]].sort() },
    ]),
  );
};

export const githubOutput = (selection, base = '') =>
  [
    ...GROUPS.flatMap((group) => [
      `${group}=${selection[group].run}`,
      `${group}_projects=${selection[group].projects.join(',')}`,
    ]),
    `base=${base}`,
  ].join('\n') + '\n';

const NO_BASE = /^0*$/;

const gitSucceeds = (args, cwd) => {
  try {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

/** False when `base` is empty, missing from the clone, or not an ancestor of `head`. */
export const usableBase = (base, head, cwd = process.cwd()) =>
  !!base &&
  !NO_BASE.test(base) &&
  gitSucceeds(['cat-file', '-e', `${base}^{commit}`], cwd) &&
  gitSucceeds(['merge-base', '--is-ancestor', base, head], cwd);

const GREEN_JOBS = {
  sdk: ['ci / Verified'],
  studio: ['ci-apps / Studio checks', 'ci-apps / Studio verified'],
  timetrack: ['ci-apps / Timetrack checks', 'ci-apps / Timetrack verified'],
};

export const lastGreenBases = async ({ runs, jobsFor, canDiff, floor }) => {
  const bases = {};
  const remaining = new Set(GROUPS);
  for await (const run of runs) {
    if (!remaining.size || run.head_sha === floor) break;
    if (!canDiff(run.head_sha)) continue;
    const jobs = await jobsFor(run);
    const passed = new Set(jobs.filter(({ conclusion }) => conclusion === 'success').map(({ name }) => name));
    for (const group of remaining) {
      if (GREEN_JOBS[group].every((name) => passed.has(name))) {
        bases[group] = run.head_sha;
        remaining.delete(group);
      }
    }
  }
  return bases;
};

export const planGroups = ({ workspace, changesFor, bases, fallback, force }) => {
  const selections = new Map();
  const selectionFor = (group) => {
    const base = bases[group] || fallback;
    if (!selections.has(base)) {
      const changes = base ? changesFor(base) : { changedFiles: [], affected: [] };
      selections.set(base, selectGroups({ ...workspace, ...changes, force: forcedGroups({ noBase: !base, force }) }));
    }
    return selections.get(base);
  };
  const plan = Object.fromEntries(GROUPS.map((group) => [group, selectionFor(group)[group]]));

  // A design tool project moves between the sdk and studio groups with the diff, so each group's base can place it in the other one.
  const planned = new Set(GROUPS.flatMap((group) => plan[group].projects));
  const dropped = ['sdk', 'studio']
    .flatMap((group) => Object.values(selectionFor(group)).flatMap(({ projects }) => projects))
    .filter((project) => DESIGN_TOOL_PROJECTS.includes(project) && !planned.has(project));
  if (!dropped.length) return plan;
  return {
    ...plan,
    studio: { run: true, projects: [...new Set([...plan.studio.projects, ...dropped])].sort() },
  };
};

export const retryingTransient = async (request, { delays = [2_000, 5_000], wait = setTimeout } = {}) => {
  for (const delay of [...delays, null]) {
    const response = await request().catch((error) => (delay === null ? Promise.reject(error) : null));
    if (response && (response.status < 500 || delay === null)) return response;
    await response?.body?.cancel();
    await new Promise((resolve) => wait(resolve, delay));
  }
};

class HistoryReadError extends Error {}

const githubPages = async function* (path, key) {
  const { GITHUB_API_URL, GITHUB_TOKEN } = process.env;
  const headers = { Accept: 'application/vnd.github+json' };
  let url = new URL(`${GITHUB_API_URL}${path}`).href;
  while (url) {
    const request = (headers) =>
      retryingTransient(() =>
        fetch(url, { headers, signal: AbortSignal.timeout(15_000) }).catch((error) => {
          if (
            (error instanceof TypeError && error.message === 'fetch failed') ||
            (error instanceof DOMException && error.name === 'TimeoutError')
          ) {
            throw new HistoryReadError(`network error ${url}`, { cause: error });
          }
          throw error;
        }),
      );
    let response = await request(GITHUB_TOKEN ? { ...headers, Authorization: `Bearer ${GITHUB_TOKEN}` } : headers);
    if (GITHUB_TOKEN && [403, 404].includes(response.status)) {
      await response.body?.cancel();
      response = await request(headers);
    }
    if (response.status >= 500 && response.status < 600) throw new HistoryReadError(`${response.status} ${url}`);
    if (!response.ok) throw new Error(`GitHub API returned HTTP ${response.status} for ${new URL(url).pathname}`);
    const next = response.headers.get('link')?.match(/<([^>]+)>; rel="next"/)?.[1];
    if (next && new URL(next).origin !== new URL(GITHUB_API_URL).origin) {
      throw new Error('Unexpected GitHub API pagination URL');
    }
    yield* (await response.json())[key];
    url = next;
  }
};

const githubHistory = () => {
  const { GITHUB_EVENT_NAME, GITHUB_REF_NAME, GITHUB_REPOSITORY, GITHUB_RUN_NUMBER } = process.env;
  if (!['push', 'workflow_dispatch'].includes(GITHUB_EVENT_NAME) || !['main', 'next'].includes(GITHUB_REF_NAME)) return;
  const actions = `/repos/${GITHUB_REPOSITORY}/actions`;
  const runs = async function* () {
    const query = `branch=${GITHUB_REF_NAME}&status=completed&per_page=100`;
    for await (const run of githubPages(
      `${actions}/workflows/ci-${GITHUB_REF_NAME}.yml/runs?${query}`,
      'workflow_runs',
    )) {
      if (run.run_number < Number(GITHUB_RUN_NUMBER)) yield run;
    }
  };
  return {
    runs: runs(),
    jobsFor: ({ id }) => Array.fromAsync(githubPages(`${actions}/runs/${id}/jobs?per_page=100`, 'jobs')),
  };
};

const readManifest = (rev) => {
  try {
    return JSON.parse(execFileSync('git', ['show', `${rev}:package.json`], { encoding: 'utf8' }));
  } catch {
    return undefined;
  }
};

const readWorkflows = () => {
  const dir = '.github/workflows';
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name in WORKFLOW_GROUPS)
      .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
  );
};

export const readWorkflowDependencies = (cwd = '.') => ({
  actions: Object.fromEntries(
    globSync('.github/actions/*/action.yml', { cwd }).map((file) => [file, readFileSync(join(cwd, file), 'utf8')]),
  ),
  scripts: Object.fromEntries(
    readdirSync(join(cwd, 'tools/scripts'), { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const file = `tools/scripts/${name}`;
        return [file, readFileSync(join(cwd, file), 'utf8')];
      }),
  ),
});

const readWorkspace = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-groups-'));
  try {
    const graphFile = join(dir, 'graph.json');
    execFileSync('yarn', ['nx', 'graph', `--file=${graphFile}`], { stdio: ['ignore', 'ignore', 'inherit'] });
    const { graph } = JSON.parse(readFileSync(graphFile, 'utf8'));
    const roots = Object.fromEntries(Object.entries(graph.nodes).map(([name, node]) => [name, node.data.root]));
    const dependencies = Object.fromEntries(
      Object.entries(graph.dependencies).map(([name, deps]) => [
        name,
        deps.map((dep) => dep.target).filter((target) => target in roots),
      ]),
    );
    return { roots, dependencies, helperGroups: workflowHelperGroups(readWorkflows(), readWorkflowDependencies()) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const readChanges = (base, head) => {
  const changedFiles = execFileSync('git', ['diff', '--name-only', '--no-renames', base, head], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  const affected = JSON.parse(
    execFileSync('yarn', ['nx', 'show', 'projects', '--affected', `--base=${base}`, `--head=${head}`, '--json'], {
      encoding: 'utf8',
    }),
  );
  return { changedFiles, affected, rootManifests: { base: readManifest(base), head: readManifest(head) } };
};

const parseArgs = (argv) => {
  const args = { base: '', pushBase: '', head: 'HEAD', force: [], githubOutput: '', noPreviousBuild: false };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1] ?? '';
    if (argv[i] === '--base') args.base = value;
    else if (argv[i] === '--push-base') args.pushBase = value;
    else if (argv[i] === '--head') args.head = value;
    else if (argv[i] === '--force') args.force = value.split(',').filter(Boolean);
    else if (argv[i] === '--github-output') args.githubOutput = value;
    else if (argv[i] === '--no-previous-build') args.noPreviousBuild = value === 'true';
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const unknown = args.force.filter((group) => group !== 'all' && !GROUPS.includes(group));
  if (unknown.length) throw new Error(`unknown group ${unknown.join(', ')}`);
  if (args.force.includes('all')) args.force = GROUPS;
  return args;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const canDiff = (base) => usableBase(base, args.head);
  const floor = !args.noPreviousBuild && canDiff(args.base) ? args.base : '';
  const fallback = floor || [args.pushBase, args.base].find(canDiff) || '';
  const history = githubHistory();
  let bases = {};
  try {
    if (history) bases = await lastGreenBases({ ...history, canDiff, floor });
  } catch (error) {
    if (!(error instanceof HistoryReadError)) throw error;
    console.warn(`ci-groups: history read failed (${error.message}), using default groups`);
  }
  const selection = planGroups({
    workspace: readWorkspace(),
    changesFor: (base) => readChanges(base, args.head),
    bases,
    fallback,
    force: args.force,
  });
  for (const group of GROUPS) {
    const { run, projects } = selection[group];
    console.log(
      `${group} (base ${bases[group] || fallback || 'unavailable'}): ${run ? `runs (${projects.join(', ') || 'repo checks only'})` : 'skipped'}`,
    );
  }
  if (args.githubOutput) {
    const studioBase = bases.studio || floor;
    let studioChanges;
    if (!selection.studio.projects.length) studioChanges = [];
    else if (process.env.GITHUB_EVENT_NAME === 'push') studioChanges = readStudioChanges(studioBase, args.head);
    const studioE2e = planStudioE2e(studioChanges);
    console.log(`Studio e2e (green base ${studioBase || 'unavailable'}): ${JSON.stringify(studioE2e)}`);
    appendFileSync(
      args.githubOutput,
      `${githubOutput(selection, bases.studio || fallback)}studio_e2e=${JSON.stringify(studioE2e)}\n`,
    );
  }
}
