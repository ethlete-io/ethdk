import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { installedSdkComponentOf, overrideHandler, sdkFoundationsOf } from './sdk-override.mts';
import { partSource, sdkProject } from './sdk-use.fixture.mts';
import { writeFileMaking } from './sketch-actions.mts';

const AGENT = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const BUTTON_METADATA = `
import { NgTemplateOutlet } from "@angular/common";
class SpinnerComponent {}
i0.ɵɵngDeclareClassMetadata({ minVersion: "12.0.0", ngImport: i0, type: ButtonComponent, decorators: [{ type: Component, args: [{
			selector: "[et-button]",
			template: \`<div class="et-button-contents"><ng-content /></div>\`,
			imports: [NgTemplateOutlet, SpinnerComponent],
			styles: ["@layer components{.et-button{background:rgb(var(--et-theme-color-primary-rgb));gap:var(--et-button-gap)}}"]
		}] }] });
export { ButtonComponent, SpinnerComponent };
`;

const shop = () => {
  const project = sdkProject({
    'elements/kopfleiste': partSource(['ButtonComponent'], '<button et-button>Suchen</button>'),
  });
  const root = join(project.designRoot, '..', '..');
  writeFileSync(
    join(project.designRoot, 'config.json'),
    JSON.stringify({ products: { shop: { base: '@ethlete/components' } } }),
  );
  appendFileSync(
    join(root, 'node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs'),
    BUTTON_METADATA,
  );

  return { ...project, root, sketchDir: join(project.designRoot, 'shop', 'sketches', 'components-button') };
};

const post = (designRoot: string, body: unknown) =>
  new Promise<{ status: number; reply: { ok: boolean; reason?: string } }>((resolve) => {
    const req = Object.assign(Readable.from([JSON.stringify(body)]), { method: 'POST' }) as unknown as IncomingMessage;
    let status = 0;
    const res = {
      writeHead: (code: number) => (status = code),
      end: (text: string) => resolve({ status, reply: JSON.parse(text) }),
    };

    overrideHandler(
      () => designRoot,
      writeFileMaking,
      () => undefined,
    )(req, res as unknown as ServerResponse, () => undefined);
  });

const agent = (root: string, reason: string) =>
  spawnSync(
    process.execPath,
    [AGENT, 'override', '--project', root, '--product', 'shop', '--component', 'button', '--reason', reason],
    {
      encoding: 'utf8',
    },
  );

// Tom (11.12.): an override is a change sketch with a required reason; without it Studio refuses.
test('Studio refuses an override without a reason and starts one with it', async () => {
  const { designRoot, sketchDir, remove } = shop();

  try {
    assert.deepEqual(await post(designRoot, { product: 'shop', part: 'components/button', reason: '  ' }), {
      status: 409,
      reply: { ok: false, reason: 'Der Grund fehlt.' },
    });
    assert.equal(existsSync(sketchDir), false);

    const started = await post(designRoot, { product: 'shop', part: 'components/button', reason: 'Kantiger' });
    assert.equal(started.status, 200);

    const json = JSON.parse(readFileSync(join(sketchDir, 'sketch.json'), 'utf8'));
    assert.deepEqual(json.change, {
      part: 'components/button',
      notes: [],
      override: { className: 'ButtonComponent', reason: 'Kantiger', sdkVersion: '0.0.0' },
    });

    const source = readFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'utf8');
    assert.match(source, /export class SdkButton extends ButtonComponent \{\}/u);
    assert.match(source, /import \{ NgTemplateOutlet \} from '@angular\/common';/u);
    assert.match(source, /<button et-button>Suchen<\/button>/u);
  } finally {
    remove();
  }
});

// Tom (11.12.): the agent overrides only from the user's open note on that component, its text the reason.
test('the agent CLI refuses an override without a reason or without the note, and starts one from the note', () => {
  const { designRoot, root, sketchDir, remove } = shop();

  try {
    const empty = agent(root, '');
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /override needs --reason/u);

    const unasked = agent(root, 'Kantiger');
    assert.notEqual(unasked.status, 0);
    assert.match(unasked.stderr, /override refused: Ohne offene Notiz/u);
    assert.equal(existsSync(sketchDir), false);

    mkdirSync(join(designRoot, 'shop', 'comments'), { recursive: true });
    const noteFile = join(designRoot, 'shop', 'comments', '20261211T120000Z-abcd.json');
    writeFileSync(
      noteFile,
      JSON.stringify({ part: 'components/button', state: 'rest', size: 'fitted', text: 'Kantiger', createdAt: 'x' }),
    );

    const started = agent(root, 'Kantiger');
    assert.equal(started.status, 0, started.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(sketchDir, 'sketch.json'), 'utf8')).change.notes, [
      '20261211T120000Z-abcd',
    ]);
    assert.equal(JSON.parse(readFileSync(noteFile, 'utf8')).addressed.reason, 'override');
  } finally {
    remove();
  }
});

test('the installed SDK component brings its template, imports and styles, and names the foundations it reads', () => {
  const { root, remove } = shop();

  try {
    const copied = installedSdkComponentOf(root, 'ButtonComponent');
    assert.deepEqual(copied?.names, ['NgTemplateOutlet', 'SpinnerComponent']);
    assert.deepEqual(copied?.importLines, [
      "import { NgTemplateOutlet } from '@angular/common';",
      "import { SpinnerComponent } from '@ethlete/components';",
    ]);
    assert.deepEqual(sdkFoundationsOf(copied?.styles ?? '', 'button'), ['foundations/colors', 'foundations/tokens']);
    assert.equal(installedSdkComponentOf(root, 'SelectComponent'), null);
  } finally {
    remove();
  }
});
