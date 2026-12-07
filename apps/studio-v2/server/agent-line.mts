import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const agentScriptOf = () => resolve(dirname(fileURLToPath(import.meta.url)), '..', 'agent', 'sketch-agent.mjs');

export const toolIsInside = (projectRoot: string, script: string) => {
  const fromProject = relative(projectRoot, script);

  return !fromProject.startsWith('..') && !isAbsolute(fromProject);
};

const LINE_START = 'Draw a UI part (sketch) in Studio: run `node ';

export const agentLineOf = (script = agentScriptOf()) =>
  `Draw a UI part (sketch) in Studio: run \`node ${script} --help\`. This is the only tool for sketches; ignore older design tools, skills and files under .ethlete/design.`;

/** Adds the line that points an agent at the sketch tool to the project's AGENTS.md; a project that has it keeps one copy, and the checkout that holds the tool is never written. */
export const writeAgentLine = (projectRoot: string, script = agentScriptOf()) => {
  if (toolIsInside(projectRoot, script)) return false;

  const file = join(projectRoot, 'AGENTS.md');
  const line = agentLineOf(script);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';

  const lines = existing.split('\n');

  if (lines.includes(line)) return false;

  const outdated = lines.findIndex((entry) => entry.startsWith(LINE_START));

  if (outdated !== -1) {
    lines[outdated] = line;
    writeFileSync(file, lines.join('\n'));

    return true;
  }

  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n';
  writeFileSync(file, `${existing}${separator}${line}\n`);

  return true;
};
