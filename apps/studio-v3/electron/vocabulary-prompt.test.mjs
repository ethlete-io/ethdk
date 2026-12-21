import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ALLOWED_ATTRIBUTES, ALLOWED_AT_RULES, FREE_TAGS, PLAIN_ATTRIBUTES } from '../src/app/free-section.ts';
import { instructionsOf } from './agent-process.mjs';
import { MAX_ROWS } from './data-sets.mjs';
import { ICON_NAMES } from './icons.mjs';
import { PAGE_AREAS } from './page.mjs';
import { PROMPT_BLOCKS } from './prompt-block-registry.mjs';
import { REPLY_MAX_LENGTH } from './replies.mjs';
import { themeVarsOf } from './vocabulary-prompt.mjs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

const BLOCK_OF = {
  FREE_TAGS: 'markup-elements',
  PLAIN_ATTRIBUTES: 'markup-elements',
  ALLOWED_ATTRIBUTES: 'markup-elements',
  ALLOWED_AT_RULES: 'css-at-rules',
  ICON_NAMES: 'icon-names',
  PAGE_AREAS: 'page-areas',
  REPLY_MAX_LENGTH: 'reply-max-length',
  MAX_ROWS: 'data-set-max-rows',
};

const NOT_A_PROMPT_LIST = new Set([
  'ICON_SETS',
  'SITE_ICONS',
  'ICONS_DIR',
  'DRAWN_SET',
  'ADOPTED_SVGS',
  'PAGE_FILE',
  'PAGE_DIR',
  'CHANGES_FILE',
  'START_PAGE_ID',
  'REJECT_REPLY',
  'FREE_SECTION_REFUSAL',
  'FREE_PAGES_REFUSAL',
  'FREE_PAGE_JSON',
  'AGENT_REPLIES_MAX',
  'DATA_DIR',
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
    ...FREE_TAGS.map((tag) => `${tag}`),
    ...PLAIN_ATTRIBUTES,
    ...Object.entries(ALLOWED_ATTRIBUTES).flatMap(([tag, attributes]) => [`\`${tag}\` (`, ...attributes]),
    ...ALLOWED_AT_RULES.map((name) => `\`@${name}\``),
    ...ICON_NAMES.map((name) => `\`${name}\``),
    ...PAGE_AREAS.map((name) => `\`${name}\``),
    ...themeVarsOf().map((name) => `\`${name}\``),
    `over ${REPLY_MAX_LENGTH}`,
    `at most ${MAX_ROWS}`,
  ].filter((value) => !/^`--space-\d+`$/u.test(value) || /-(1|7)`$/u.test(value));

  for (const value of values) assert.ok(prompt.includes(value), value);
});
