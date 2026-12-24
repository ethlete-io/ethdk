import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { __unstable__loadDesignSystem } from '@tailwindcss/node';
import { ROOT_FONT_PX } from './tailwind-css.mjs';
import { classIndexOf, keysOf, withClassIndex } from './tailwind-equals.mjs';

const base = fileURLToPath(new URL('../src/canvas', import.meta.url));
const css = readFileSync(`${base}/design-tailwind.css`, 'utf8');
const loadWith = (theme) => __unstable__loadDesignSystem(`${css}\n@theme inline { ${theme} }`, { base });

const CLASSES = [
  'p-[8px]',
  'md:hover:p-[8px]',
  'mt-[-8px]',
  'before:gap-[12px]!',
  'w-[100%]',
  'h-[73px]',
  'rounded-[8px]',
  'text-[14px]',
  'text-[14px]/[20px]',
  'bg-[#fff]',
  'bg-[#fff]/50',
  'opacity-[0.5]',
  'z-[1]',
  '[padding:8px]',
  '[border:0]',
  '[display:flex]',
  '[color:#fff]',
  '[font-weight:700]',
  '[grid-column:1/-1]',
  '[align-content:start]',
];

test('the index gives the same names as a look at every class, for any token values', async () => {
  const index = classIndexOf(await loadWith(''));
  const answers = [];
  for (const theme of ['--spacing: 0.4rem; --radius-md: 0.8rem;', '--spacing: 0.7rem; --text-sm: 1.4rem;']) {
    const full = await loadWith(theme);
    const wanted = new Set(CLASSES.flatMap((name) => keysOf(full, name)));
    const indexed = withClassIndex(await loadWith(theme), index, wanted);
    const [all, few] = [full, indexed].map((design) =>
      CLASSES.map((name) => design.canonicalizeCandidates([name], { rem: ROOT_FONT_PX })[0]),
    );
    assert.deepEqual(few, all);
    answers.push(all.join(' '));
  }
  assert.notEqual(answers[0], answers[1]);
  assert.notEqual(answers[0], CLASSES.join(' '));
});
