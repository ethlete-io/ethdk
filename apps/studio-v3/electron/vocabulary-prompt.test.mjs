import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { instructionsOf } from './agent-process.mjs';
import { MAX_ROWS } from './data-sets.mjs';
import { ICON_NAMES } from './icons.mjs';
import { PROMPT_BLOCKS } from './prompt-block-registry.mjs';
import { REPLY_MAX_LENGTH } from './replies.mjs';
import { statesPromptOf } from './states-prompt.mjs';
import { themeVarsOf } from './vocabulary-prompt.mjs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

const BLOCK_OF = {
  ALLOWED_ATTRIBUTES: 'studio-elements',
  ICON_NAMES: 'icon-names',
  REPLY_MAX_LENGTH: 'reply-max-length',
  MAX_ROWS: 'data-set-max-rows',
};

const NOT_A_PROMPT_LIST = new Set([
  'NOT_SPLIT_REFUSAL',
  'ICON_SETS',
  'ICONS_DIR',
  'DRAWN_SET',
  'ADOPTED_SVGS',
  'PAGE_FILE',
  'PAGE_DIR',
  'START_PAGE_ID',
  'REJECT_REPLY',
  'AGENT_REPLIES_MAX',
  'DATA_DIR',
  'ENTRIES_DIR',
  'NEW_SECTIONS',
  'TYPE_SCALE',
]);

const SOURCES = [
  '../src/app/free-section.ts',
  './icons.mjs',
  './page.mjs',
  './replies.mjs',
  './data-sets.mjs',
  '../src/app/direction-theme.ts',
];

test('every exported constant the checks read is a prompt block or listed as none', () => {
  const exported = SOURCES.flatMap((file) =>
    [...read(file).matchAll(/^export const ([A-Z][A-Z0-9_]+)\b/gmu)].map((match) => match[1]),
  );

  for (const name of exported) {
    assert.ok(name in BLOCK_OF || NOT_A_PROMPT_LIST.has(name), `${name} has no prompt block`);
  }
  for (const [name, block] of Object.entries(BLOCK_OF)) {
    assert.ok(exported.includes(name), `${name} is no longer exported`);
    assert.ok(block in PROMPT_BLOCKS, `${name}: block ${block} is not registered`);
  }
});

test('the filled prompt holds every value of the closed lists the checks read', () => {
  const prompt = instructionsOf(false);
  const values = [
    ...Object.entries(ALLOWED_ATTRIBUTES).flatMap(([tag, attributes]) => [`\`${tag}\` (`, ...attributes]),
    ...ICON_NAMES.map((name) => `\`${name}\``),
    ...themeVarsOf().map((name) => `\`${name.replace(/^(--et-tone-.+)-[a-z]+$/u, '$1-*')}\``),
    `over ${REPLY_MAX_LENGTH}`,
    `at most ${MAX_ROWS}`,
  ].filter((value) => !/^`--(?:space|font-size)-\w+`$/u.test(value) || /-(?:1|7|xs|4xl)`$/u.test(value));

  for (const value of values) assert.ok(prompt.includes(value), value);
});

test('the prompt gives the tint in a form that is right as written, and the class paints it weakly', async () => {
  const [, tint] = instructionsOf(false).match(/`--et-surface-tint` \([^)]*`(bg-\(--et-surface-tint\)[^`]*)`/u) ?? [];
  assert.equal(tint, 'bg-(--et-surface-tint)/10');
  const { compile } = await import('tailwindcss');
  const css = (await compile('@tailwind utilities;')).build([tint]);
  assert.match(css, /color-mix\(in oklab, var\(--et-surface-tint\) 10%, transparent\)/u);
});

test('a state of the browser is asked for under the name designers use', () => {
  assert.match(statesPromptOf([], []), /name designers use for it there \(in German "Hover", not "Überfahren"\)/u);
  assert.match(instructionsOf(false), /under the name designers use \("Hover"\)/u);
});

test('both prompts ask for a drawing where another width of a place changes the look of a component', () => {
  const asked = /another width of a place changes its look, not only its size, draw that too/u;
  assert.match(instructionsOf(false), asked);
  assert.match(statesPromptOf([], []), asked);
  assert.match(statesPromptOf([], []), /"content"[^\n]*the width of a place/u);
});
