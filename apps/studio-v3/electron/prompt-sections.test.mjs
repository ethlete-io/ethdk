import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { instructionsOf, lentInstructionsOf } from './agent-process.mjs';
import { sessionStepOf } from './agent-session.mjs';
import { ROUNDS_KEY_OF_STEP } from './product-state.mjs';
import { SECTIONS_OF_STEP } from './prompt-sections.mjs';

const text = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
const titles = text.match(/^#{1,3} .+$/gmu);
const roundFileOf = {
  logo: 'start/logo-round-1.json',
  farben: 'start/colors-round-<n>.json',
  schrift: 'start/typography-round-<n>.json',
  abstaende: 'start/spacing-round-<n>.json',
  icons: 'start/icons-round-<n>.json',
  startseite: 'pages/start/layouts-round-1/',
};

const SESSION_STEPS = Object.keys(ROUNDS_KEY_OF_STEP).filter((step) => sessionStepOf(step) === step);
const titlesOf = (prompt) => prompt.match(/^#{1,3} .+$/gmu).filter((title) => titles.includes(title));

test('every section of the prompt is read by a step, and every step names only sections that exist', () => {
  assert.deepEqual([...new Set(Object.values(SECTIONS_OF_STEP).flat())].sort(), [...titles].sort());
});

test('a session reads how to write the round of its step and no other round file but the ones its own sections name', () => {
  assert.deepEqual(Object.keys(roundFileOf).sort(), [...SESSION_STEPS].sort());
  for (const step of SESSION_STEPS) {
    const prompt = instructionsOf(true, step);
    assert.ok(prompt.includes(roundFileOf[step]), step);
    assert.match(prompt, /start\/questions\.json/u);
    assert.doesNotMatch(prompt, /<!-- /u);
    assert.deepEqual(titlesOf(prompt), SECTIONS_OF_STEP[step], step);
  }
  assert.ok(!instructionsOf(true, 'startseite').includes(roundFileOf.logo));
  assert.ok(!instructionsOf(true, 'farben').includes('### Page files'));
});

test('the interview writes the first logos, and the logo reads the fonts it may use', () => {
  assert.ok(instructionsOf(false, sessionStepOf('start')).includes(roundFileOf.logo));
  assert.match(instructionsOf(false, 'logo'), /`Playfair Display`/u);
});

test('a message of another step brings the sections the running session lacks, one of its own step none', () => {
  assert.equal(lentInstructionsOf(true, 'startseite', 'startseite'), '');
  assert.equal(lentInstructionsOf(true, 'startseite', 'farben'), '');
  const lent = lentInstructionsOf(true, 'startseite', 'logo');
  assert.ok(lent.startsWith('## Logo') && lent.includes(roundFileOf.logo));
  assert.doesNotMatch(lent, /## Questions/u);
});

test('every session that draws a page on the SDK reads how an area gets a surface level', () => {
  for (const step of ['startseite', 'page']) assert.match(instructionsOf(true, step), /`etProvideSurface="<level>"`/u);
  assert.match(lentInstructionsOf(true, 'icons', 'startseite'), /`etProvideSurface="<level>"`/u);
});

test('the prompt leaves the number of variants to the wish, promises nothing after a pick and names the status colours', () => {
  const prompt = instructionsOf(true, 'startseite');
  assert.match(
    prompt,
    /From here on the wish sets the number of\s+variants of every page, section and component round/u,
  );
  assert.doesNotMatch(
    prompt.slice(prompt.indexOf('From here on')),
    /(?:two|three|four|two or three|up to four) (?:whole )?(?:variants|alternatives|different answers|files)/u,
  );
  assert.doesNotMatch(prompt, /Startseite ist\s+fertig/u);
  assert.doesNotMatch(instructionsOf(true, 'farben'), /adds the switch later/u);
  for (const step of ['startseite', 'page'])
    assert.match(instructionsOf(true, step), /`etProvideColor` takes `success`, `warning` and `danger`/u);
});

test('praise says what the next design holds, and a new round joins the praised parts of several variants', () => {
  for (const step of ['logo', 'startseite']) {
    const comments = instructionsOf(true, step).split('## Comments')[1].split('\n## ')[0];
    assert.match(comments, /Praise says what the next design holds, a wish what changes in it/u);
    assert.match(comments, /on several variants of a round, every option of a new round joins them/u);
    assert.doesNotMatch(comments, /round of one/u, 'the number of options is said per kind of round');
    assert.doesNotMatch(comments, /change what they ask\s+for and keep the rest/u);
  }
  assert.match(instructionsOf(true, 'startseite'), /one when it asks for one or joins praised parts/u);
});

test('the chat line of a direct change names its section once: Studio writes it, the name does not', () => {
  assert.match(text, /shows the line\s+`<name of the section>: <name>\.`/u);
  assert.match(text, /`name` says only what changed[^.]*never names the section/u);
});
