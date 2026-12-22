import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { navTwinFindingsOf } from './markup-rules.mjs';

const TWIN_PAGE = readFileSync(new URL('./fixtures/b1989-per-breakpoint/page.html', import.meta.url), 'utf8');

test('nav-twin: a desktop nav and a phone bar with the same link texts pass, also in another order', () => {
  assert.deepEqual(navTwinFindingsOf(TWIN_PAGE), []);
  const swapped = TWIN_PAGE.replace('<span>Themen</span>', '<span>@</span>')
    .replace('<span>Merkliste</span>', '<span>Themen</span>')
    .replace('<span>@</span>', '<span>Merkliste</span>');
  assert.deepEqual(navTwinFindingsOf(swapped), []);
});

test('nav-twin: one label renamed in the phone bar only names both places and both entries', () => {
  const found = navTwinFindingsOf(TWIN_PAGE.replace('<span>Merkliste</span>', '<span>Gemerkt</span>'));
  assert.deepEqual(
    found.map(({ rule }) => rule),
    ['nav-twin'],
  );
  assert.match(found[0].agentText, /„Kopfzeile“ › nav\.top-nav \(nur Desktop\)/u);
  assert.match(found[0].agentText, /„Leiste“ \(nur Mobil\)/u);
  assert.match(found[0].agentText, /nur Desktop „Merkliste“; nur Mobil „Gemerkt“/u);
});

test('nav-twin: link lists on one device or with other destinations are no twins', () => {
  const footer =
    '<footer data-section="fuss" data-only="phone"><a class="f" href="#">Impressum</a><a class="f" href="#">Datenschutz</a></footer>';
  assert.deepEqual(navTwinFindingsOf(`${TWIN_PAGE}${footer}`), []);
  assert.deepEqual(navTwinFindingsOf(TWIN_PAGE.replaceAll('data-only="phone"', '')), []);
});
