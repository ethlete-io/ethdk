import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storeBase } from '../sdk-base.mjs';
import { beforeFirstPage } from './before-first-page.mjs';

const source = fileURLToPath(new URL('./b1958-test-5/', import.meta.url));

const LOOKS = JSON.parse(await readFile(new URL('./first-looks.json', import.meta.url), 'utf8'));
const CLUB = {
  id: 'verein',
  name: 'Verein',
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
  links: ['Termine', 'Mannschaften', 'Kontakt'],
  section: 'termine',
  text: 'Training am Dienstag um 18 Uhr.',
};
const WAREHOUSE = {
  id: 'lager',
  name: 'Lager',
  variants: [
    { id: 'rampe', name: 'An der Rampe', direction: 'Für die Schicht, die Lieferungen annimmt.', why: 'Die nächste Lieferung zuerst.', foundations: LOOKS[1] },
    {
      id: 'regal',
      name: 'Regalplan',
      recommended: true,
      direction: 'Für die Leitung, die den Bestand prüft.',
      why: 'Der Bestand auf einen Blick.',
      foundations: LOOKS[0],
    },
  ],
  links: ['Bestand', 'Lieferungen', 'Schichten'],
  section: 'bestand',
  text: 'In Halle A stehen 412 Paletten.',
};
/** Two unlike products; the first variant of each keeps an unknown icon. */
export const PRODUCTS = [CLUB, WAREHOUSE];

const pageOf = ({ links, section, text }, name, broken) => {
  const nav = links.map((link) => `<a href="#${section}">${link}</a>`).join('');

  return `<header data-section="kopf" data-shared>
  <nav data-only="desktop">${nav}</nav>
  <nav data-only="phone">${nav}</nav>
</header>
<main data-section="${section}"><h1>${name}${broken ? ' <studio-icon name="wimpel"></studio-icon>' : ''}</h1><p>${text}</p></main>
`;
};

const CSS = `[data-section] { padding: 32px; }
[data-only='phone'] { display: none; }
@media (max-width: 600px) { [data-only='phone'] { display: block; } [data-only='desktop'] { display: none; } }
`;

const agentOf = (dir, gated, product) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const pageOf = ${pageOf.toString()};
const css = ${JSON.stringify(CSS)};
const product = ${JSON.stringify(product)};
const brief = { variants: product.variants };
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
  fs.writeFileSync(path.join(target, id + '.html'), pageOf(product, name, id === brief.variants[0].id));
  fs.writeFileSync(path.join(target, id + '.css'), css);
  if (meta) fs.writeFileSync(path.join(target, id + '.json'), JSON.stringify({ name, why: direction, recommended, foundations }));
};
const open = (...gates) => new Promise((resolve) => {
  const files = gates.map((gate) => path.join(${JSON.stringify(dir)}, gate));
  const check = () => (!${gated} || files.some((file) => fs.existsSync(file)) ? resolve() : setTimeout(check, 50));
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
      open('draw', 'draw-' + drawn.id).then(() => {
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

/** A product right before its first start page round, with a fake agent whose first variant keeps an unknown icon through every repair. `gated`: the agent plans once the gate `brief` is open and draws a variant at the gate `draw` or `draw-<id>`. */
export const leftoverRoundCase = async ({ gated = false, product = CLUB } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-leftover-'));
  const project = join(dir, 'project');
  const bin = join(dir, 'bin');
  const folder = join(project, '.ethlete', 'design', product.id);
  await cp(source, project, { recursive: true });
  await rename(join(project, '.ethlete', 'design', 'tomflix'), folder);
  await storeBase(dirname(folder), basename(folder), 'sdk');
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: product.name }));
  await rm(join(folder, 'data'), { recursive: true, force: true });
  await beforeFirstPage(folder, { isLogoPicked: true });
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), agentOf(dir, gated, product), { mode: 0o755 });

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
