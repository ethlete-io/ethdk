import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mergeSketch, writeFileMaking } from '../../server/sketch-actions.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-change-config-'));

describe('element copies: use-element, drop-restyles, share-style', () => {
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));

  const partSource = (selector, template, styles, piece) => `import { Component } from '@angular/core';
${piece ? `@Component({ selector: '${piece}', template: \`${template}\`, styles: \`${styles}\` })\nexport class Piece {}\n` : ''}
@Component({ selector: '${selector}', template: \`${piece ? `<${piece}>x</${piece}>` : template}\`, ${piece ? 'imports: [Piece], ' : ''}styles: \`${piece ? ':host { display: block; }' : styles}\` })
export default class DirectionComponent {}
`;

  test('merging elements/label names components/card, which still carries the label rule as .caps', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1413-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    const product = join(project, '.ethlete', 'design', 'app-a');
    const write = (part, source) => {
      mkdirSync(join(product, part), { recursive: true });
      writeFileSync(join(product, part, 'direction.component.ts'), source);
    };
    write(
      'elements/label',
      partSource(
        'et-app-a-label-board',
        '<span class="label"><ng-content /></span>',
        '.label { display: inline-flex; font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }',
        'et-app-a-label',
      ),
    );
    write(
      'components/card',
      partSource(
        'et-app-a-card-board',
        '<article><p class="caps">Kicker</p><h2>Title</h2></article>',
        '.caps { font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; } h2 { margin: 0; }',
      ),
    );
    const at = '2026-12-09T21:00:00.000Z';
    writeFileSync(
      join(product, 'merged.json'),
      JSON.stringify({
        'components/card': { variant: 'a', round: 'r1', decidedBy: 'user', at },
        'elements/label': { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-09T21:05:00.000Z' },
      }),
    );

    const open = spawnSync(process.execPath, [script, 'open', '--product', 'app-a'], {
      cwd: project,
      encoding: 'utf8',
    });
    assert.equal(open.status, 0, open.stderr);
    const line = open.stdout.split('\n').find((entry) => entry.includes('components/card') && /label/u.test(entry));
    assert.ok(line, `open names no copy of elements/label:\n${open.stdout}`);
    assert.match(line, /\.caps/u);
  });

  const seedCopies = (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1413-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    const designRoot = join(project, '.ethlete', 'design');
    const product = join(designRoot, 'app-a');
    const write = (part, source) => {
      mkdirSync(join(product, part), { recursive: true });
      writeFileSync(join(product, part, 'direction.component.ts'), source);
    };
    const caps = '.caps { font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }';
    write(
      'elements/label',
      partSource(
        'et-app-a-label-board',
        '<span class="label"><ng-content /></span>',
        '.label { display: inline-flex; font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }',
        'et-app-a-label',
      ),
    );
    write(
      'components/card',
      partSource('et-app-a-card-board', '<article><p class="caps">Card</p></article>', `${caps} h2 { margin: 0; }`),
    );
    write(
      'components/hero',
      partSource(
        'et-app-a-hero-board',
        '<section><p class="caps">Hero</p><a et-button>Go</a></section>',
        `${caps} [et-button].fine { border-radius: 0; } [et-button].fine:hover { opacity: 0.8; }`,
      ),
    );
    const entry = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-09T21:00:00.000Z' };
    writeFileSync(
      join(product, 'merged.json'),
      JSON.stringify({ 'components/card': entry, 'components/hero': entry, 'elements/label': entry }),
    );
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8' });

    return { designRoot, product, run };
  };

  const readyChange = (product, sketch, edit) => {
    const dir = join(product, 'sketches', sketch);
    const json = JSON.parse(readFileSync(join(dir, 'sketch.json'), 'utf8'));
    for (const { direction } of json.change.parts) {
      const file = join(dir, direction, 'direction.component.ts');
      writeFileSync(file, edit(readFileSync(file, 'utf8')));
    }
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ ...json, status: 'ready' }));

    return json;
  };

  const useLabel = (source) =>
    source
      .replace(/<p class="caps">(\w+)<\/p>/u, '<et-app-a-label>$1</et-app-a-label>')
      .replace(/\.caps \{[^}]*\}/u, '');

  test('the use-element change replaces the copy in every part with one merge', (t) => {
    const { designRoot, product, run } = seedCopies(t);
    const open = run('open', '--product', 'app-a');
    assert.match(open.stdout, /use-element --product app-a --element elements\/label/u);

    const created = run('use-element', '--product', 'app-a', '--element', 'elements/label');
    assert.equal(created.status, 0, created.stderr);
    const json = readyChange(product, 'uses-label', useLabel);
    assert.equal(json.change.title, 'Label statt Kopien');
    assert.deepEqual(
      json.change.parts.map(({ part }) => part),
      ['components/card', 'components/hero'],
    );

    const result = mergeSketch({
      designRoot,
      product: 'app-a',
      sketch: 'uses-label',
      isRed: () => false,
      write: writeFileMaking,
    });
    assert.deepEqual(result, { ok: true });
    for (const part of ['components/card', 'components/hero']) {
      const source = readFileSync(join(product, part, 'direction.component.ts'), 'utf8');
      assert.match(source, /<et-app-a-label>/u, part);
      assert.doesNotMatch(source, /\.caps \{/u, part);
      assert.match(source, new RegExp(`selector: 'et-app-a-${part.split('/')[1]}-board'`, 'u'), part);
    }
    const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'));
    assert.ok(merged['components/card'].changedAt && merged['components/hero'].changedAt);
    assert.equal(merged['elements/label'].changedAt, undefined);
    assert.ok(!existsSync(join(product, 'sketches', 'uses-label')));
  });

  test('a change part that cannot be read leaves every part and the sketch as they were', (t) => {
    const { designRoot, product, run } = seedCopies(t);
    assert.equal(run('use-element', '--product', 'app-a', '--element', 'elements/label').status, 0);
    readyChange(product, 'uses-label', useLabel);
    const card = readFileSync(join(product, 'components/card/direction.component.ts'), 'utf8');
    const mergedBefore = readFileSync(join(product, 'merged.json'), 'utf8');
    rmSync(join(product, 'components/hero/direction.component.ts'));
    mkdirSync(join(product, 'components/hero/direction.component.ts'));

    const result = mergeSketch({
      designRoot,
      product: 'app-a',
      sketch: 'uses-label',
      isRed: () => false,
      write: writeFileMaking,
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /Nichts gemergt/u);
    assert.equal(readFileSync(join(product, 'components/card/direction.component.ts'), 'utf8'), card);
    assert.equal(readFileSync(join(product, 'merged.json'), 'utf8'), mergedBefore);
    assert.ok(existsSync(join(product, 'sketches', 'uses-label', 'sketch.json')));
  });

  test('drop-restyles removes the unused [et-button].fine rules and their states', (t) => {
    const { product, run } = seedCopies(t);
    const open = run('open', '--product', 'app-a');
    assert.match(open.stdout, /drop-restyles --product app-a/u);
    assert.match(
      run('wait', '--once', '--product', 'app-a').stdout,
      /^Unused control restyles in app-a, .*\(a hint, nothing blocks on it\): \d+ parts?\. Next: /mu,
    );

    const created = run('drop-restyles', '--product', 'app-a');
    assert.equal(created.status, 0, created.stderr);
    const dir = join(product, 'sketches', 'drop-restyles');
    const json = JSON.parse(readFileSync(join(dir, 'sketch.json'), 'utf8'));
    assert.deepEqual(json.change.parts, [{ part: 'components/hero', direction: 'a' }]);
    assert.equal(json.change.title, 'Ungenutzte Button-Stile entfernen');
    const source = readFileSync(join(dir, 'a', 'direction.component.ts'), 'utf8');
    assert.doesNotMatch(source, /\.fine/u);
    assert.match(source, /\.caps \{/u);
  });

  test('a part held by an open change stays out of the next change', (t) => {
    const { run } = seedCopies(t);
    assert.equal(run('use-element', '--product', 'app-a', '--element', 'elements/label').status, 0);

    const dropped = run('drop-restyles', '--product', 'app-a');
    assert.notEqual(dropped.status, 0);
    assert.match(dropped.stderr, /Finish the open sketch of components\/hero first/u);
  });

  test('share-style moves a button restyle that two parts share into one new element with one merge', (t) => {
    const { designRoot, product, run } = seedCopies(t);
    const fine = '[et-button].fine { border-radius: 0; } [et-button].fine:hover { opacity: 0.8; }';
    for (const [part, text] of [
      ['components/card', 'Card'],
      ['components/hero', 'Hero'],
    ])
      writeFileSync(
        join(product, part, 'direction.component.ts'),
        partSource(
          `et-app-a-${part.split('/')[1]}-board`,
          `<section><a et-button class="fine">${text}</a></section>`,
          fine,
        ),
      );
    const open = run('open', '--product', 'app-a');
    assert.match(open.stdout, /share-style --product app-a --selector '\[et-button\]\.fine'/u);

    const created = run('share-style', '--product', 'app-a', '--selector', '[et-button].fine');
    assert.equal(created.status, 0, created.stderr);
    const dir = join(product, 'sketches', 'shares-fine-button');
    const json = JSON.parse(readFileSync(join(dir, 'sketch.json'), 'utf8'));
    assert.equal(json.change.title, 'Button-Stil .fine in einem Element');
    assert.deepEqual(json.change.parts, [
      { part: 'components/card', direction: 'a' },
      { part: 'components/hero', direction: 'b' },
      { part: 'elements/fine-button', direction: 'c', created: true },
    ]);
    assert.match(readFileSync(join(dir, 'c', 'direction.component.ts'), 'utf8'), /\[et-button\]\.fine:hover/u);
    assert.doesNotMatch(readFileSync(join(dir, 'c', 'direction.component.ts'), 'utf8'), /@ethlete\/components/u);

    readyChange(product, 'shares-fine-button', (source) =>
      source.includes('et-button].fine')
        ? source.replace(
            'export default class',
            '@Component({ selector: \'et-app-a-fine-button\', template: `<a et-button class="fine"><ng-content /></a>`, ' +
              'styles: `[et-button].fine { border-radius: 0; }` })\nexport class FineButton {}\nexport default class',
          )
        : source.replace(/<a et-button class="fine">(\w+)<\/a>/u, '<et-app-a-fine-button>$1</et-app-a-fine-button>'),
    );
    const result = mergeSketch({
      designRoot,
      product: 'app-a',
      sketch: 'shares-fine-button',
      isRed: () => false,
      write: writeFileMaking,
    });
    assert.deepEqual(result, { ok: true });
    for (const part of ['components/card', 'components/hero'])
      assert.doesNotMatch(readFileSync(join(product, part, 'direction.component.ts'), 'utf8'), /\.fine/u, part);
    const element = readFileSync(join(product, 'elements/fine-button/direction.component.ts'), 'utf8');
    assert.match(element, /selector: 'et-app-a-fine-button-board'/u);
    assert.match(element, /\[et-button\]\.fine/u);
    const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'));
    assert.equal(merged['elements/fine-button'].variant, 'c');
    assert.ok(!existsSync(dir));
  });
});
