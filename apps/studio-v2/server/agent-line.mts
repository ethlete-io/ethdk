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
  `Draw a UI part (sketch) in Studio: run \`node ${script} --help\`. This is the only tool for sketches, and the merged parts it prints are the only design reference: never open *-exploration.md, other files under .ethlete/design, older design tools or skills, or folders outside this project. Write files only in the direction folders the tool prints (and its wait log): no helper scripts or scratch files anywhere else, not in /tmp either. In a run without a person watching (claude -p), check for work with \`wait --once\` instead of a background wait.`;

/** Adds the line that points an agent at the sketch tool to the project's AGENTS.md; a project keeps exactly one copy, older or repeated copies are replaced, and the checkout that holds the tool is never written. */
export const writeAgentLine = (projectRoot: string, script = agentScriptOf()) => {
  if (toolIsInside(projectRoot, script)) return false;

  const file = join(projectRoot, 'AGENTS.md');
  const line = agentLineOf(script);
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
