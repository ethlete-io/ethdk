import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { partStyleOf } from '../src/app/free-section.ts';

const FRAMED = {
  variant: 'outline',
  size: 'md',
  '--et-button-border-radius': '0',
  '--et-button-border-width': '2px',
  icon: 'none',
};
test('the agent prompt names the classes for the corners and the border of an SDK part', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  for (const name of ['--et-button-border-radius', '--et-button-border-width', '--et-card-border-radius']) {
    assert.ok(prompt.includes(`[${name}:`), name);
  }
  assert.ok(!prompt.includes('no other key or value is allowed'));
});

test('the SDK variables of an appearance become the host style', () => {
  assert.deepEqual(partStyleOf(FRAMED), { '--et-button-border-radius': '0', '--et-button-border-width': '2px' });
  assert.deepEqual(partStyleOf({ variant: 'filled', size: 'md' }), {});
});
