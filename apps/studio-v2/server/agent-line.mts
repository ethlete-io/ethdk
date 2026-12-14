import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const agentScriptOf = () => resolve(dirname(fileURLToPath(import.meta.url)), '..', 'agent', 'sketch-agent.mjs');

export const AGENT_LAUNCHER = 'node_modules/.ethlete-studio/sketch-agent.mjs';

const projectAgentCommand = `node ${AGENT_LAUNCHER}`;

export const agentCommandOf = () => {
  const launcher = process.env['STUDIO_V2_AGENT'];
  if (!launcher) return projectAgentCommand;

  const fromCwd = relative(process.cwd(), launcher).split(sep).join('/');

  return fromCwd.replace(/^(?:\.\.\/)+/u, '') === AGENT_LAUNCHER ? `node ${fromCwd}` : projectAgentCommand;
};

export const toolIsInside = (projectRoot: string, script: string) => {
  const fromProject = relative(projectRoot, script);

  return !fromProject.startsWith('..') && !isAbsolute(fromProject);
};

const LINE_START = 'Draw a UI part (sketch) in Studio: run `node ';

export const agentLineOf = () =>
  `Draw a UI part (sketch) in Studio: run \`${projectAgentCommand} --help\` from the project root. This is the only tool for sketches, and the merged parts it prints are the only design reference: never open *-exploration.md, other files under .ethlete/design (except a product's sample-data folder: the tool's Sample data lines name its records, draw with them and never invent records of your own), older design tools or skills, or folders outside this project. Write files only in the direction folders the tool prints, the product's assets folder (logo and photos of a website the user names) and its wait log: no helper scripts or scratch files anywhere else, not in /tmp either. Write and change those files with the Write and Edit tools, never with shell redirects, heredocs or sed, and run each tool command as its own Bash call, without &&, ;, pipes or shell variables, so the user's allow list can approve it. Search files with the Grep and Glob tools, never grep or git grep in Bash, and remove an asset file only with the tool's asset-remove command, never rm. Read a file, also a task's output file, with the Read tool, never cat, head, tail or sed in Bash. Token and theme names come from the tool's Theme tokens lines: never search node_modules or the SDK for them. In a run without a person watching (claude -p), check for work with \`wait --once\` instead of a background wait.`;

export const launcherSourceOf = (script: string, sdkRoot: string | undefined) =>
  [
    "import { fileURLToPath } from 'node:url';",
    '',
    'process.env.STUDIO_V2_AGENT ??= fileURLToPath(import.meta.url);',
    `process.env.STUDIO_V2_SDK ??= ${JSON.stringify(sdkRoot ?? '')};`,
    `await import(${JSON.stringify(pathToFileURL(script).href)});`,
    '',
  ].join('\n');

const SCRATCH_MARKER = '.scratch-checkout';

const isScratchTool = (script: string) => existsSync(join(dirname(script), '..', '..', '..', SCRATCH_MARKER));

export const launchedToolOf = (source: string) => {
  const target = /^await import\((".*")\);$/mu.exec(source)?.[1];
  if (!target) return null;

  try {
    return fileURLToPath(JSON.parse(target) as string);
  } catch {
    return null;
  }
};

const keepsWorkingTool = (source: string, script: string) => {
  const tool = launchedToolOf(source);

  return !!tool && tool !== script && existsSync(tool);
};

/**
 * Writes the machine-local launcher the AGENTS.md line runs; it points at this Studio's tool, so the line itself holds no
 * path of this machine. A Studio started from a scratch copy never rewrites a launcher whose tool still exists.
 */
export const writeAgentLauncher = (projectRoot: string, script = agentScriptOf(), sdkRoot?: string) => {
  if (toolIsInside(projectRoot, script)) return false;

  const file = join(projectRoot, AGENT_LAUNCHER);
  const source = launcherSourceOf(script, sdkRoot);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : null;

  if (existing === source) return false;
  if (existing !== null && isScratchTool(script) && keepsWorkingTool(existing, script)) return false;

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);

  return true;
};

/** Adds the line that points an agent at the sketch tool to the project's AGENTS.md; a project keeps exactly one copy, older or repeated copies are replaced, and the checkout that holds the tool is never written. */
export const writeAgentLine = (projectRoot: string, script = agentScriptOf()) => {
  if (toolIsInside(projectRoot, script)) return false;

  const file = join(projectRoot, 'AGENTS.md');
  const line = agentLineOf();
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';

  const lines = existing.split('\n');

  const isToolLine = (entry: string) => entry.startsWith(LINE_START);
  const toolLines = lines.filter(isToolLine);

  if (toolLines.length === 1 && toolLines[0] === line) return false;

  const first = lines.findIndex(isToolLine);

  if (first !== -1) {
    const kept = lines.flatMap((entry, index) => (index === first ? [line] : isToolLine(entry) ? [] : [entry]));
    writeFileSync(file, kept.join('\n'));

    return true;
  }

  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n';
  writeFileSync(file, `${existing}${separator}${line}\n`);

  return true;
};

const OLD_DESIGN_SKILLS = ['.agents/skills/ethlete-design-exploration', '.claude/skills/ethlete-design-exploration'];

/** Removes the old design skill and `.mcp.json` entry that a sync before Studio's first start installed; returns whether anything changed. */
export const removeOldDesignTools = (projectRoot: string) => {
  let changed = false;

  for (const skill of OLD_DESIGN_SKILLS) {
    const path = join(projectRoot, skill);

    try {
      lstatSync(path);
    } catch {
      continue;
    }

    rmSync(path, { recursive: true, force: true });
    changed = true;
  }

  const file = join(projectRoot, '.mcp.json');

  if (!existsSync(file)) return changed;

  let settings: { mcpServers?: Record<string, unknown> };

  try {
    settings = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return changed;
  }

  const { 'ethlete-design': own, ...others } = settings.mcpServers ?? {};

  if (own === undefined) return changed;

  const rest = Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'mcpServers'));

  if (Object.keys(others).length === 0 && Object.keys(rest).length === 0) {
    rmSync(file);
  } else {
    writeFileSync(
      file,
      `${JSON.stringify(Object.keys(others).length > 0 ? { ...rest, mcpServers: others } : rest, null, 2)}\n`,
    );
  }

  return true;
};
