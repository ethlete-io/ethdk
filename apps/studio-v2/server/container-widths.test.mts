import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { forgetStudioUrl, recordStudioUrl } from './cell-picture.mts';
import { containerWidthsOf } from './container-widths.mts';
import { writeFileMaking } from './sketch-actions.mts';

test('container measurements open the merged user preview before waiting for its frame', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-container-widths-'));
  const product = 'example';
  const part = 'components/card';
  const user = 'components/rail';
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);

  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  writeFileMaking(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: 'a', [user]: 'a' }));
  writePart(part, "@Component({ selector: 'et-test-card' })\nexport class Card {}\n");
  writePart(user, `import { Card } from '@design/${part}';\nexport default class Rail {}\n`);
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  let opened = false;
  const frame = {
    first: () => frame,
    locator: () => ({
      first: () => ({
        waitFor: async () => {
          if (!opened) throw new Error('The preview frame has not been mounted');
        },
      }),
    }),
    evaluate: async () => 320,
  };
  const openButton = {
    and: () => openButton,
    click: async () => {
      opened = true;
    },
  };
  const page = {
    goto: async () => undefined,
    locator: () => frame,
    getByRole: (_role: string, { name, exact }: { name: string; exact: boolean }) => {
      assert.equal(name, user);
      assert.equal(exact, true);
      return openButton;
    },
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    close: async () => undefined,
  };
  context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

  assert.deepEqual(await containerWidthsOf(designRoot, product, part), [{ user, width: 320 }]);
});

test('container measurements skip users that render no piece of the part and measure each user once', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-container-widths-'));
  const product = 'example';
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);
  const uses = (name: string, used: string) =>
    writePart(
      name,
      `import { ${used.split('/')[1]} } from '@design/${used}';\n@Component({ selector: 'et-test-${name.split('/')[1]}' })\nexport class ${name.split('/')[1]} {}\n`,
    );

  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  const parts = ['foundations/icons', 'components/card', 'components/rail', 'components/shelf', 'components/grid'];
  writeFileMaking(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries(parts.map((p) => [p, 'a']))),
  );
  writePart('foundations/icons', 'export const icons = [];\n');
  writePart(
    'components/card',
    "import { icons } from '@design/foundations/icons';\n@Component({ selector: 'et-test-card' })\nexport class card {}\n",
  );
  uses('components/rail', 'components/card');
  writePart(
    'components/shelf',
    "import { card } from '@design/components/card';\nimport { rail } from '@design/components/rail';\n@Component({ selector: 'et-test-shelf' })\nexport class shelf {}\n",
  );
  writePart(
    'components/grid',
    "import { rail } from '@design/components/rail';\nimport { shelf } from '@design/components/shelf';\n@Component({ selector: 'et-test-grid' })\nexport class grid {}\n",
  );
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  const opened: string[] = [];
  const frame = {
    first: () => frame,
    locator: () => ({ first: () => ({ waitFor: async () => undefined }) }),
    evaluate: async () => null,
  };
  const openButton = { and: () => openButton, click: async () => undefined };
  const pageFor = () => ({
    goto: async (url: string) => {
      opened.push(decodeURIComponent(url.split('#')[1] ?? ''));
    },
    locator: () => frame,
    getByRole: () => openButton,
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    close: async () => undefined,
  });
  context.mock.method(chromium, 'launch', async () => ({
    newPage: async () => pageFor(),
    close: async () => undefined,
  }));

  await containerWidthsOf(designRoot, product, 'foundations/icons');
  assert.deepEqual(opened, []);

  await containerWidthsOf(designRoot, product, 'components/card');
  assert.deepEqual([...opened].sort(), [
    'example:components/card',
    'example:components/rail',
    'example:components/shelf',
  ]);
});

test('a foundation gives every user its own stored width, never null', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-container-widths-'));
  const product = 'example';
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);

  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const parts = ['foundations/icons', 'components/hero', 'pages/home'];
  writeFileMaking(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries(parts.map((p) => [p, 'a']))),
  );
  writePart('foundations/icons', 'export const icons = [];\n');
  writePart(
    'components/hero',
    "import { icons } from '@design/foundations/icons';\n@Component({ selector: 'et-test-hero' })\nexport class hero {}\n",
  );
  writePart(
    'pages/home',
    "import { icons } from '@design/foundations/icons';\nimport { hero } from '@design/components/hero';\n@Component({ selector: 'et-test-home' })\nexport class home {}\n",
  );

  const widths = await containerWidthsOf(designRoot, product, 'foundations/icons');
  assert.deepEqual(widths.map(({ user, width }) => `${user} ${width}`).sort(), [
    'components/hero 1440',
    'components/hero 390',
    'pages/home 1440',
    'pages/home 390',
  ]);
});

test('a user with no case widths and no users of its own is measured at the product widths', async (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-container-widths-'));
  const product = 'tomflix';
  const part = 'components/rating-badge';
  const user = 'components/hero-banner';
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);

  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
  });
  writeFileMaking(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: 'a', [user]: 'a' }));
  writePart(part, "@Component({ selector: 'et-tomflix-rating-badge' })\nexport class RatingBadge {}\n");
  writePart(
    user,
    `import { Component } from '@angular/core';
import { RatingBadge } from '@design/${part}';

@Component({
  selector: 'et-tomflix-hero-banner-board',
  imports: [RatingBadge],
  template: '<section><p>Jetzt im Fokus</p><h1>Die Nacht der Sterne</h1><et-tomflix-rating-badge /></section>',
})
export default class FilmRatingHostComponent {}
`,
  );
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  const frame = {
    first: () => frame,
    locator: () => ({ first: () => ({ waitFor: async () => undefined }) }),
    evaluate: async (_run: unknown, { userWidth }: { userWidth: number | null }) =>
      userWidth === null ? null : userWidth - 32,
  };
  const openButton = { and: () => openButton, click: async () => undefined };
  const page = {
    goto: async () => undefined,
    locator: () => frame,
    getByRole: () => openButton,
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    close: async () => undefined,
  };
  context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

  assert.deepEqual(await containerWidthsOf(designRoot, product, part), [
    { user, width: 358 },
    { user, width: 1408 },
  ]);
});
