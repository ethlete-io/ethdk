import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickTargetHintOf, stateTargetExportOf } from './click-targets.mts';

const partOf = (template: string, body = '') =>
  `@Component({ selector: 'et-x', template: \`${template}\` })\nexport class X {${body}}\n`;

const HEADER = partOf(
  `<header>
    <a class="logo" href="#" aria-label="Startseite"><et-logo-mark /></a>
    <nav>
      @for (item of items; track item.key) {
        <a href="#" [class.current]="current() === item.key">{{ item.label }}</a>
      }
    </nav>
    <a class="phone" href="#">0177 1727220</a>
  </header>`,
  `\n  items = [\n    { key: 'start', label: 'Start' },\n    { key: 'preise', label: 'Preise' },\n` +
    `    { key: 'modding', label: 'Modding' },\n    { key: 'kontakt', label: 'Kontakt' },\n  ] as const;\n`,
);

test('a header with a looped nav names each click target kind as a sub-part candidate', () => {
  assert.equal(clickTargetHintOf(HEADER), 'a.logo "Startseite", a ×4 "Start", "Preise", …, a.phone "0177 1727220"');
  assert.equal(stateTargetExportOf(HEADER), null);
});

test('handwritten sibling links that differ only in text and current state are one kind', () => {
  const nav = partOf(
    `<nav><a href="#" aria-current="page">Start</a><a href="#">Preise</a><a href="#">Modding</a></nav>`,
  );

  assert.equal(clickTargetHintOf(nav), 'a ×3 "Start", "Preise", …');
});

test('one own click target gets a state target; SDK buttons and tabindex -1 do not count', () => {
  const card = partOf(
    `<article><a class="more" href="#">Mehr</a><button et-button>Buchen</button><div tabindex="-1">x</div></article>`,
  );
  assert.equal(clickTargetHintOf(card), null);
  assert.equal(
    stateTargetExportOf(card),
    '\nexport const ɵetStateTarget = {"tag":"a","attributes":[["class","more"],["href","#"]]};\n',
  );
});

test('a part that wires its interaction switch itself keeps its own states', () => {
  const wired =
    partOf(`<a href="#" [attr.data-et-force]="interaction()">Mehr</a>`) +
    "export const switches = { interaction: ['rest', 'hover'] } as const;\n";

  assert.equal(stateTargetExportOf(wired), null);
});
