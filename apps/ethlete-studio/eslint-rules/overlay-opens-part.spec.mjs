import { RuleTester } from 'eslint';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import { overlayOpensPart as rule } from './overlay-opens-part.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const filename = fileURLToPath(new URL('../src/app/agent-mcp/agent-mcp-dialog.ts', import.meta.url));
const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
const injector = "import { injectOverlayManager } from '@ethlete/components';";
const oldComponent = "import { AgentMcpDialogComponent } from './agent-mcp-dialog.component';";

tester.run('overlay-opens-part', rule, {
  valid: [
    {
      name: 'current agent connect opener',
      filename,
      code: readFileSync(filename, 'utf8').replace(/^.*eslint-disable-next-line.*$/mu, ''),
    },
    {
      name: 'an object implements link and an aliased import',
      filename,
      code: `${injector}
import { SketchesComponent as Sketches } from '../design-parts/sketches/sketches.component';
injectOverlayManager().open(Sketches, {});`,
    },
    { name: 'unrelated open method', filename, code: 'notifications.open({ title: "Finished" });' },
  ],
  invalid: [
    {
      name: 'old agent MCP opener',
      filename,
      code: `${injector}
${oldComponent}
export const injectAgentMcpDialog = () => {
  const overlay = injectOverlayManager();

  return () => overlay.open(AgentMcpDialogComponent, {});
};`,
      errors: [{ messageId: 'missingPart', data: { component: 'AgentMcpDialogComponent' }, line: 6 }],
    },
    {
      name: 'an overlay stored on a class',
      filename,
      code: `${injector}
${oldComponent}
class Opener {
  private manager = injectOverlayManager();
  show() { this.manager.open(AgentMcpDialogComponent, {}); }
}`,
      errors: [{ messageId: 'missingPart', data: { component: 'AgentMcpDialogComponent' } }],
    },
    {
      name: 'a direct overlay manager call with a type assertion',
      filename,
      code: `${injector}\n${oldComponent}\ninjectOverlayManager().open(AgentMcpDialogComponent as Type<object>, {});`,
      errors: [{ messageId: 'missingPart', data: { component: 'AgentMcpDialogComponent' } }],
    },
    {
      name: 'an uncovered component passed through a local opener',
      filename,
      code: `${injector}
${oldComponent}
const overlay = injectOverlayManager();
const show = (component: Type<object>) => overlay.open(component, {});
show(AgentMcpDialogComponent);`,
      errors: [{ messageId: 'missingPart', data: { component: 'AgentMcpDialogComponent' }, line: 5 }],
    },
  ],
});
