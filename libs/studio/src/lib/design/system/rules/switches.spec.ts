import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { switchProblemsOf } from './switches';

const problemsOf = (fields: string) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-switches-'));
  const file = join(target, DESIGN_DIR, 'acme/components/chip/chip.ts');

  cpSync(join(__dirname, '../__fixtures__'), target, { recursive: true });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `import { definePart } from '@design-system';\nexport default definePart({ note: '', states: { rest: {} }, ${fields}, render: () => ({ body: '', styles: '' }) });\n`,
  );

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

  return switchProblemsOf(product).map(({ rule, message }) => `${rule} ${message}`);
};

describe('switchProblemsOf', () => {
  it('passes literal switches, a theme-type colour switch and a valid impossible entry', () => {
    expect(
      problemsOf(
        "switches: { size: ['sm', 'md'], loading: [false, true], color: ['default', 'error'] }, " +
          "impossible: [{ when: { loading: true, size: 'sm' }, reason: 'a small chip never loads' }]",
      ),
    ).toEqual([]);
  });

  it('flags a colour switch that lists a theme name', () => {
    expect(problemsOf("switches: { color: ['default', 'danger'] }")).toEqual([
      'SWITCH-COLOR-NAME switch "color" lists "danger" - colour comes from the theme, so a switch lists only the ' +
        'theme types default, error, success, warning, surface; theme names belong to the app',
    ]);
  });

  it('flags an impossible entry with an unknown switch, an unknown value or no reason', () => {
    expect(
      problemsOf(
        "switches: { size: ['sm', 'md'] }, impossible: [{ when: { tone: 'x' }, reason: 'r' }, " +
          "{ when: { size: 'xl' }, reason: 'r' }, { when: { size: 'sm' }, reason: '' }]",
      ),
    ).toEqual([
      'SWITCH-IMPOSSIBLE impossible[0] names "tone", which is no switch of the part',
      'SWITCH-IMPOSSIBLE impossible[1] sets "size" to "xl", which is no value of that switch',
      'SWITCH-IMPOSSIBLE impossible[2] gives no reason',
    ]);
  });

  it('flags switches or impossible entries that are not literals', () => {
    expect(problemsOf('switches: { size: SIZES }')).toEqual([
      'SWITCH-LITERAL switches must map each input to an array of literals',
    ]);
    expect(problemsOf("switches: { size: ['sm'] }, impossible: [{ when: WHEN, reason: 'r' }]")).toEqual([
      "SWITCH-LITERAL impossible must be an array of { when: { … }, reason: '…' } literals",
    ]);
  });
});
