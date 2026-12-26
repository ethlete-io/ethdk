import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitComponentsOf } from './split-components.mjs';

const CSS = '.zeile { display: flex; gap: 1rem } .platz { padding: 1rem } .blatt { padding: 2rem }';
const cut = (html, options) => splitComponentsOf({ html, css: CSS }, options);
const section = (name, inner) =>
  `<section data-section="${name}" data-name="${name}"><h2>${name}</h2><p>Text zu ${name}</p>${inner}</section>`;
const namesIn = ({ components }) => components.map(({ key }) => key);

const workshop = (own = ['', '']) =>
  section(
    'auftrag',
    `<div class="zeile">${own[0]}<a et-button href="#" variant="tonal">Alle Aufträge</a></div><ul><li>Eiche</li></ul>`,
  ) +
  section(
    'angebot',
    `<div class="zeile">${own[1]}@if (offen()) {<button et-button type="button" (click)="weiter()"><svg viewBox="0 0 8 8"><path d="M0 0h8"/></svg><span>Nächstes Angebot</span></button>}<a et-button href="#" variant="tonal">Zum Angebot</a></div>`,
  );

const controlRoom = (own = '') =>
  section(
    'tore',
    `<ol>@for (tor of tore(); track tor.id) {<li class="platz">${own}<et-badge>{{ tor.stand }}</et-badge><button et-icon-button type="button" [attr.aria-label]="tor.name"><i etIcon="et-times"></i></button></li>}</ol>`,
  );

test('two wrappers of nothing but SDK buttons are no component, with a text of their own they are', () => {
  assert.deepEqual(namesIn(cut(workshop())), []);
  assert.deepEqual(namesIn(cut(workshop(['<h3>Heute</h3><p>Drei offen</p>', '<h3>Morgen</h3><p>Zwei offen</p>']))), [
    'div.zeile',
  ]);
});

test('a repeated row of nothing but SDK parts is no component, with a text of its own it is', () => {
  assert.deepEqual(namesIn(cut(controlRoom())), []);
  assert.deepEqual(namesIn(cut(controlRoom('<strong>{{ tor.name }}</strong>'))), ['li.platz']);
});

test('own markup inside an SDK part, or under a directive that only sets a theme, is content of the group', () => {
  const inCard = (one) =>
    `<div class="blatt"><et-card><h3>${one}</h3><p>Text ${one}</p></et-card><et-badge>${one}</et-badge></div>`;
  assert.ok(namesIn(cut(section('lager', inCard('A') + inCard('B')))).length);
  const themed = (one) =>
    `<div class="blatt"><div etProvideSurface="dark"><h3>${one}</h3><p>Text ${one}</p></div><et-badge>${one}</et-badge></div>`;
  assert.ok(namesIn(cut(section('lager', themed('A') + themed('B')))).length);
});

test('a component of nothing but SDK parts that the product has keeps its places', () => {
  const { components: known } = cut(controlRoom().replace('class="platz"', 'class="platz" data-component="Tor"'));
  assert.deepEqual(
    known.map(({ name }) => name),
    ['Tor'],
  );
  const { components, reused } = cut(controlRoom(), { known });
  assert.deepEqual(components, []);
  assert.deepEqual(
    reused.map(({ id, uses }) => [id, uses]),
    [['tor', 1]],
  );
});
