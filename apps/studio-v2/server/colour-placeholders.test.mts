import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { accentThemeOf, withColourRolesSwapped } from './colour-placeholders.mts';

const fixture = (name: string) =>
  readFileSync(new URL(`../agent/fixtures/${name}.direction.component.ts.txt`, import.meta.url), 'utf8');

// Generalprobe radwerk-8 (B1691): the swapped logo accent resolved to the surface's default tone and vanished on dark.
test('a swapped logo accent puts the product accent theme on the logo host', () => {
  const accentTheme = accentThemeOf(fixture('radwerk-colors'));
  const swapped = withColourRolesSwapped(fixture('radwerk-logo'), { ownColours: true, accentTheme });

  assert.equal(accentTheme, 'brand');
  assert.ok(swapped.includes('--logo-accent: var(--et-tone-fill);'));
  assert.ok(swapped.includes(`host: { class: 'et-color--brand', '[style.font-size.px]': 'px()' }`), swapped);
});

test('a logo with a host class keeps it and a logo without a host gets one', () => {
  const withClass = `@Component({\n  host: { class: 'x' },\n  styles: \`:host { --logo-accent: #fff; }\`,\n})\nexport class A {}`;
  const withoutHost = `@Component({\n  styles: \`:host { --logo-accent: #fff; }\`,\n})\nexport class A {}`;

  assert.ok(
    withColourRolesSwapped(withClass, { ownColours: true, accentTheme: 'brand' }).includes(
      `class: 'x et-color--brand'`,
    ),
  );
  assert.ok(
    withColourRolesSwapped(withoutHost, { ownColours: true, accentTheme: 'brand' }).includes(
      `host: { class: 'et-color--brand' }`,
    ),
  );
});

test('a logo without an accent role gets no theme class', () => {
  const source = `@Component({\n  styles: \`:host { --logo-text: #fff; }\`,\n})\nexport class A {}`;

  assert.equal(
    withColourRolesSwapped(source, { ownColours: true, accentTheme: 'brand' }).includes('et-color--'),
    false,
  );
});
