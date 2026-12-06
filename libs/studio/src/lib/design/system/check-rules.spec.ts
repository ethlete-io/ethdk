import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { CHECK_RULES } from './check-rules';
import { WARNING_RULES } from './render-check';

const RULE_ID = /(?:\b(?:rule|code): |\breport\(|\bRULE = |_RULE = )'([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)'/gu;
const UNREGISTERED = ['COMPOSITION'];
const DESIGN_DIR = join(__dirname, '..');

const sourcesOf = () =>
  readdirSync(DESIGN_DIR, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.endsWith('.d.ts'))
    .map((file) => join(DESIGN_DIR, file));

describe('CHECK_RULES', () => {
  it('lists every rule id the design sources emit', () => {
    const emitted = sourcesOf().flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(RULE_ID)].flatMap((match) => match[1] ?? []),
    );
    const unlisted = [...new Set(emitted)].filter(
      (id) => !(CHECK_RULES as readonly string[]).includes(id) && !UNREGISTERED.includes(id),
    );

    expect(emitted.length).toBeGreaterThan(20);
    expect(unlisted).toEqual([]);
  });

  it('fails a new render rule that warns instead of failing with a rule baseline', () => {
    const predating = ['EMBED-SCALE', 'UNDEFINED-CLASS'];

    expect([...WARNING_RULES].filter((rule) => !predating.includes(rule))).toEqual([]);
  });
});
