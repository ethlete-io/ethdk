import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentScriptOf = () => resolve(dirname(fileURLToPath(import.meta.url)), '..', 'agent', 'sketch-agent.mjs');

export const agentLineOf = (script = agentScriptOf()) =>
  `Draw a UI part (sketch) in Studio: run \`node ${script} --help\`.`;

/** Adds the line that points an agent at the sketch tool to the project's AGENTS.md; a project that has it keeps one copy. */
export const writeAgentLine = (projectRoot: string, script = agentScriptOf()) => {
  const file = join(projectRoot, 'AGENTS.md');
  const line = agentLineOf(script);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';

  if (existing.split('\n').includes(line)) return false;

  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n';
  writeFileSync(file, `${existing}${separator}${line}\n`);

  return true;
};
