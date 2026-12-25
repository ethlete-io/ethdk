import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storeBase } from '../sdk-base.mjs';
import { beforeFirstPage } from './before-first-page.mjs';

const source = fileURLToPath(new URL('./b1958-test-5/', import.meta.url));

const LOOKS = JSON.parse(await readFile(new URL('./first-looks.json', import.meta.url), 'utf8'));
const BRIEF = {
  variants: [
    { id: 'platz', name: 'Auf dem Platz', direction: 'Für Mitglieder, die schnell das nächste Training suchen.', why: 'Das nächste Training zuerst.', foundations: LOOKS[0] },
    {
      id: 'heim',
      name: 'Vereinsheim',
      recommended: true,
      direction: 'Für Familien, die den Verein kennenlernen wollen.',
      why: 'Der Verein stellt sich vor.',
      foundations: LOOKS[1],
    },
  ],
};

const pageOf = (name, broken) => `<header data-section="kopf" data-shared>
  <nav data-only="desktop"><a href="#t">Termine</a><a href="#m">Mannschaften</a><a href="#k">Kontakt</a></nav>
  <nav data-only="phone"><a href="#t">Termine</a><a href="#m">Mannschaften</a><a href="#k">Kontakt</a></nav>
</header>
<main data-section="termine"><h1>${name}${broken ? ' <studio-icon name="wimpel"></studio-icon>' : ''}</h1><p>Training am Dienstag um 18 Uhr.</p></main>
`;

const CSS = `[data-section] { padding: 32px; }
[data-only='phone'] { display: none; }
@media (max-width: 600px) { [data-only='phone'] { display: block; } [data-only='desktop'] { display: none; } }
`;

const agentOf = (dir, gated) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const pageOf = ${pageOf.toString()};
const css = ${JSON.stringify(CSS)};
const brief = ${JSON.stringify(BRIEF)};
const argv = process.argv.slice(2);
const worker = argv[argv.indexOf('--tools') + 1] === 'Read,Write,Edit,Glob,Grep';
let variant = null;
let n = 0;
const reply = (text) => {
  const id = 'msg-' + process.pid + '-' + ++n;
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
};
const draw = (round, { id, name, direction, foundations, recommended = false }, meta) => {
  const target = path.join(process.cwd(), 'pages/start/layouts-round-' + round);
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, id + '.html'), pageOf(name, id === 'platz'));
  fs.writeFileSync(path.join(target, id + '.css'), css);
  if (meta) fs.writeFileSync(path.join(target, id + '.json'), JSON.stringify({ name, why: direction, recommended, foundations }));
};
const open = (gate) => new Promise((resolve) => {
  const file = path.join(${JSON.stringify(dir)}, gate);
  const check = () => (!${gated} || fs.existsSync(file) ? resolve() : setTimeout(check, 50));
  check();
});
let buffer = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const content = JSON.parse(line).message.content;
    const text = typeof content === 'string' ? content : content.map((part) => part.text ?? '').join('');
    fs.appendFileSync(${JSON.stringify(join(dir, 'turns.jsonl'))}, JSON.stringify({ worker, text }) + '\\n');
    if (worker) {
      variant ??= brief.variants.find(({ id }) => text.includes('id \`' + id + '\`'));
      const drawn = variant;
      open('draw').then(() => {
        draw(1, drawn, false);
        reply('Die Seite steht.');
      });
    } else if (text.includes('answer with only this JSON')) open('brief').then(() => reply(JSON.stringify(brief)));
    else if (text.includes('Korrigiere die Runden-Dateien')) setTimeout(() => process.exit(1), 600);
    else if (text.includes('Zeichne eine zweite Runde')) {
      for (const entry of brief.variants) draw(2, entry, true);
      reply('Die zweite Runde steht.');
    } else reply('Gut.');
  }
});
setInterval(() => undefined, 1000);
`;

/** A club product right before its first start page round, with a fake agent whose variant `platz` keeps an unknown icon through every repair. */
export const leftoverRoundCase = async ({ gated = false } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-leftover-'));
  const project = join(dir, 'project');
  const bin = join(dir, 'bin');
  const folder = join(project, '.ethlete', 'design', 'verein');
  await cp(source, project, { recursive: true });
  await rename(join(project, '.ethlete', 'design', 'tomflix'), folder);
  await storeBase(dirname(folder), basename(folder), 'sdk');
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Verein' }));
  await rm(join(folder, 'data'), { recursive: true, force: true });
  await beforeFirstPage(folder, { isLogoPicked: true });
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), agentOf(dir, gated), { mode: 0o755 });

  return {
    dir,
    project,
    folder,
    bin,
    openGate: (gate) => writeFile(join(dir, gate), ''),
    turns: async () =>
      (await readFile(join(dir, 'turns.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line)),
    remove: () => rm(dir, { recursive: true, force: true }),
  };
};
