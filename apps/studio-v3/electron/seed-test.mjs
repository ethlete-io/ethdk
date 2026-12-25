import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PRODUCT_FILES = ['product.json'];
const PRODUCT_DIRS = [join('foundations', 'logo'), 'data'];
const ASSET_SKIPPED = new Set(['images.json', 'images', 'icons', 'fonts']);
const START_KEPT =
  /^(brief|answers|questions)\.json$|^questions\.settled$|^logo-round-\d+(\.json|(-[a-z0-9]+)+\.svg)$/u;

const designRootOf = (project) => join(project, '.ethlete', 'design');

const productIdsOf = async (root) =>
  (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'product.json')))
    .map((entry) => entry.name);

/** Copies the brief, picked logo, assets and data of every product (or `product`) of project `from` into the new project `to`; every other foundation, pages, parts, chat and agent sessions stay out, so Studio opens as after the logo pick, at the Startseite before its first round. Refuses an existing `to`; never writes `from`. Resolves the seeded product ids. */
export async function seedTest({ from, to, product = null }) {
  const source = designRootOf(from);
  if (!existsSync(source)) throw new Error(`${from} hat kein .ethlete/design`);
  if (existsSync(to)) throw new Error(`${to} gibt es schon; seed-test schreibt nur in einen neuen Ordner`);
  const ids = (await productIdsOf(source)).filter((id) => product === null || id === product);
  if (!ids.length) throw new Error(product ? `${from} hat kein Produkt "${product}"` : `${from} hat kein Produkt`);

  const target = designRootOf(to);
  await mkdir(target, { recursive: true });
  const config = JSON.parse(await readFile(join(source, 'config.json'), 'utf8'));
  config.products = Object.fromEntries(Object.entries(config.products ?? {}).filter(([id]) => ids.includes(id)));
  await writeFile(join(target, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  for (const id of ids) {
    const folder = join(source, id);
    const seeded = join(target, id);
    await mkdir(join(seeded, 'start'), { recursive: true });
    for (const file of PRODUCT_FILES) await cp(join(folder, file), join(seeded, file));
    for (const dir of PRODUCT_DIRS) {
      if (existsSync(join(folder, dir))) await cp(join(folder, dir), join(seeded, dir), { recursive: true });
    }
    for (const file of await readdir(join(folder, 'start')).catch(() => [])) {
      if (START_KEPT.test(file)) await cp(join(folder, 'start', file), join(seeded, 'start', file));
    }
    const adopted = JSON.parse(await readFile(join(folder, 'start', 'adopted.json'), 'utf8').catch(() => '{}'));
    if (adopted.logo) await writeFile(join(seeded, 'start', 'adopted.json'), JSON.stringify({ logo: adopted.logo }));
    if (existsSync(join(folder, 'assets'))) {
      await cp(join(folder, 'assets'), join(seeded, 'assets'), {
        recursive: true,
        filter: (path) => !ASSET_SKIPPED.has(relative(join(folder, 'assets'), path).split(sep)[0]),
      });
    }
  }
  return ids;
}

const argOf = (args, name) => {
  const at = args.indexOf(name);

  return at === -1 ? null : (args[at + 1] ?? null);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const from = argOf(args, '--from');
  const to = argOf(args, '--to');
  if (!from || !to) {
    console.error(
      'Aufruf: node apps/studio-v3/electron/seed-test.mjs --from <altes Testprojekt> --to <neuer Ordner> [--product <id>]',
    );
    process.exit(2);
  }
  seedTest({ from, to, product: argOf(args, '--product') }).then(
    (ids) => console.log(`${to}: ${ids.join(', ')} bei der Startseite, vor der ersten Runde`),
    (error) => {
      console.error(`seed-test: ${error.message}`);
      process.exit(1);
    },
  );
}
