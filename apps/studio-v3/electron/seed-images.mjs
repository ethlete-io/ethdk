import { existsSync } from 'node:fs';
import { copyFile, mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, dataSetOf } from './data-sets.mjs';
import { IMAGES_FILE, imageRecordOf } from './images.mjs';

const CHECKOUT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));

const MAX_BYTES = 8 * 1024 * 1024;

const TITLE_FIELD = 'titel';

const MOCK_LOGO = 'mocklogo-l.png';

const IMAGE_FIELDS = [
  { field: 'poster', label: 'Poster', source: 'poster' },
  { field: 'cover', label: 'Cover', source: 'backdrop' },
  { field: 'titelart', label: 'Titel-Art', source: 'logo' },
];

const GENRE_LABELS = {
  action: 'Action',
  adventure: 'Abenteuer',
  animation: 'Animation',
  comedy: 'Komödie',
  crime: 'Krimi',
  documentary: 'Dokumentation',
  drama: 'Drama',
  family: 'Familie',
  fantasy: 'Fantasy',
  history: 'Historie',
  horror: 'Horror',
  'martial-arts': 'Kampfkunst',
  music: 'Musik',
  mystery: 'Mystery',
  romance: 'Liebesfilm',
  'science-fiction': 'Science-Fiction',
  suspense: 'Spannung',
  thriller: 'Thriller',
  'tv-movie': 'TV-Film',
  war: 'Krieg',
  western: 'Western',
};

const NEWEST_COUNT = 40;

const SET_KINDS = [
  { test: /krimi|crime|thriller/u, genres: ['crime', 'thriller'] },
  { test: /famil|kinder|kids/u, genres: ['family'] },
  { test: /neu|new/u, newest: true },
  { test: /highlight|hero|titelbild/u, hero: true },
];

const TRANSLITERATED = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ø: 'o', æ: 'ae', å: 'a' };

/** The image-id slug of a title: `Nordlicht über Tromsø` → `nordlicht-ueber-tromso`. */
export const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/[äöüßøæå]/gu, (char) => TRANSLITERATED[char])
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

const isInside = (child, parent) => {
  const path = relative(parent, child);

  return path === '' || (!path.startsWith('..') && !path.startsWith(sep) && path !== '..');
};

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const realLogoOf = (entry) => [entry.logo, entry.logoEn].find((logo) => logo && logo !== MOCK_LOGO) ?? null;

/** The titles of a tomflix server folder (`www/catalog.json`, `www/titles/<kind>-<slug>.json`, `images/`): each with its poster (2:3, the large one when there is one), backdrop (16:9), title art (the logo, null for none or the mock logo) and overview; titles without poster or backdrop file are left out. */
export async function catalogOf(dir) {
  const root = resolve(dir);
  const index = join(root, 'www', 'catalog.json');
  if (!existsSync(index)) throw new Error(`${root} ist kein tomflix-Katalog (www/catalog.json fehlt)`);
  const { entries } = JSON.parse(await readFile(index, 'utf8'));
  const titles = [];
  for (const entry of entries) {
    const detailPath = join(root, 'www', 'titles', `${entry.path.replace(/\/+$/u, '').replaceAll('/', '-')}.json`);
    const detail = existsSync(detailPath) ? JSON.parse(await readFile(detailPath, 'utf8')) : {};
    const merged = { ...entry, ...detail };
    const file = (name) => (name && existsSync(join(root, 'images', name)) ? join(root, 'images', name) : null);
    const poster = file(merged.posterLarge) ?? file(merged.poster);
    const backdrop = file(merged.backdrop);
    if (!poster || !backdrop) continue;
    titles.push({ ...merged, images: { poster, backdrop, logo: file(realLogoOf(merged)) } });
  }

  return titles;
}

const kindsOf = (setId, name) =>
  SET_KINDS.filter(({ test }) => test.test(`${setId} ${name ?? ''}`.toLowerCase())).reduce(
    (kind, next) => ({ ...kind, ...next }),
    {},
  );

const durationOf = (entry) => {
  if (entry.kind === 'series') {
    const seasons = entry.seasonCount ?? 1;

    return `${seasons} ${seasons === 1 ? 'Staffel' : 'Staffeln'}`;
  }
  const minutes = entry.runtimeMinutes ?? 0;
  const hours = Math.floor(minutes / 60);

  return hours ? `${hours} Std. ${minutes % 60} Min.` : `${minutes} Min.`;
};

const shortTextOf = (overview) => {
  const text = String(overview ?? '').trim();
  const sentence = /^.+?[.!?…](?=\s|$)/u.exec(text)?.[0] ?? text;
  if (sentence.length <= 160) return sentence;
  const cut = sentence.slice(0, 159);

  return `${cut.slice(0, cut.lastIndexOf(' '))} …`;
};

const genreOf = (entry, wanted = []) => {
  const genre = entry.genres.find((name) => wanted.includes(name)) ?? entry.genres.find((name) => GENRE_LABELS[name]);

  return genre ? GENRE_LABELS[genre] : '';
};

const episodeOf = (entry, old) => {
  if (entry.kind !== 'series') return 'Film';
  const [, season = '1', episode = '1'] = /S(\d+)\s*·\s*F(\d+)/u.exec(String(old ?? '')) ?? [];

  return `S${Math.min(Number(season), entry.seasonCount ?? 1)} · F${episode}`;
};

const ART = { movie: 'Film', series: 'Serie' };

const byRating = (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.title.localeCompare(b.title);

const pickTitles = (wants, catalog) => {
  const byTitle = new Map(catalog.map((entry) => [entry.title, entry]));
  const newest = new Set(
    [...catalog]
      .sort((a, b) => b.addedOn.localeCompare(a.addedOn) || byRating(a, b))
      .slice(0, NEWEST_COUNT)
      .map((entry) => entry.title),
  );
  const ranked = [...catalog].sort(byRating);
  const used = new Set();
  const picked = new Map();
  for (const [title] of wants) {
    const own = byTitle.get(title);
    if (own && !used.has(own.title)) {
      picked.set(title, own);
      used.add(own.title);
    }
  }
  const order = [...wants].sort(
    ([, a], [, b]) => b.genres.length + b.sets - (a.genres.length + a.sets) || Number(b.hero) - Number(a.hero),
  );
  for (const [title, want] of order) {
    if (picked.has(title)) continue;
    const fits = [
      (entry) => entry.images.logo && (!want.kind || entry.kind === want.kind),
      (entry) => entry.images.logo,
      () => !want.hero,
    ];
    const genreOk = (entry) => want.genres.every((group) => group.some((genre) => entry.genres.includes(genre)));
    const newOk = (entry) => !want.newest || newest.has(entry.title);
    const levels = [
      ...fits.map((fit) => (entry) => fit(entry) && genreOk(entry) && newOk(entry)),
      ...fits.map((fit) => (entry) => fit(entry) && genreOk(entry)),
      (entry) => Boolean(entry.images.logo),
      () => true,
    ];
    for (const level of levels) {
      const entry = ranked.find((candidate) => !used.has(candidate.title) && level(candidate));
      if (!entry) continue;
      picked.set(title, entry);
      used.add(entry.title);
      break;
    }
    if (!picked.has(title)) throw new Error(`Der Katalog hat zu wenige Titel für "${title}"`);
  }

  return picked;
};

const replaceTitles = (text, renames) =>
  [...renames].reduce((value, [from, to]) => (from === to ? value : value.split(from).join(to)), String(text ?? ''));

const fileTypeOf = async (path) => {
  const handle = await open(path, 'r');
  const head = Buffer.alloc(12);
  await handle.read(head, 0, 12, 0);
  await handle.close();
  if (head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP')
    return '.webp';
  if (head[0] === 0x89 && head.subarray(1, 4).toString('latin1') === 'PNG') return '.png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return '.jpg';

  return null;
};

/** Replaces the titles of every data set with a field `titel` in each product (or `product`) of `project` by real titles from the tomflix server folder `catalog`, picked to fit the set (Krimi, Familie, Neu, Titelbild), the same title in several sets keeps one pick; fills art, jahr, genre, dauer, text and folge from the title when the set has them. Every row gets `poster` (2:3), `cover` (the 16:9 backdrop) and `titelart` (the transparent logo, empty when the title has none), copied to `assets/images/` and recorded in `assets/images.json`. Idempotent; refuses a project inside the SDK checkout. Resolves the image ids per product. */
export async function seedImages({ project, product = null, catalog }) {
  const target = resolve(project);
  if (isInside(target, CHECKOUT))
    throw new Error(`${target} liegt im SDK-Checkout; seed-images schreibt nur in Testprojekte`);
  if (!catalog) throw new Error('seed-images braucht --catalog <tomflix-Serverordner>');
  const titles = await catalogOf(catalog);
  const root = join(target, '.ethlete', 'design');
  if (!existsSync(root)) throw new Error(`${target} hat kein .ethlete/design`);
  const ids = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'product.json')))
    .map((entry) => entry.name)
    .filter((id) => product === null || id === product);
  if (!ids.length) throw new Error(product ? `${target} hat kein Produkt "${product}"` : `${target} hat kein Produkt`);

  const seeded = {};
  for (const id of ids) {
    const folder = join(root, id);
    const sets = [];
    for (const file of (await readdir(join(folder, DATA_DIR)).catch(() => [])).sort()) {
      if (!file.endsWith('.json')) continue;
      const setId = file.slice(0, -'.json'.length);
      const path = join(folder, DATA_DIR, file);
      const text = await readFile(path, 'utf8');
      const raw = JSON.parse(text);
      if (!(TITLE_FIELD in dataSetOf(text, setId).fields)) continue;
      sets.push({ setId, path, text, raw, kind: kindsOf(setId, raw.name) });
    }

    const wants = new Map();
    for (const { raw, kind } of sets) {
      for (const row of raw.rows) {
        const title = String(row[TITLE_FIELD] ?? '').trim();
        if (!title) continue;
        const want = wants.get(title) ?? { genres: [], sets: 0, newest: false, hero: false, kind: null };
        want.sets++;
        if (kind.genres) want.genres.push(kind.genres);
        want.newest ||= Boolean(kind.newest);
        want.hero ||= Boolean(kind.hero);
        const art = String(row.art ?? '').trim();
        if (art === 'Serie') want.kind = 'series';
        if (art === 'Film') want.kind = 'movie';
        wants.set(title, want);
      }
    }
    const picks = pickTitles(wants, titles);
    const renames = [...picks].map(([from, entry]) => [from, entry.title]).sort(([a], [b]) => b.length - a.length);

    const wanted = new Map();
    for (const { setId, path, text, raw, kind } of sets) {
      const fields = { ...raw.fields };
      for (const { field, label } of IMAGE_FIELDS) fields[field] ??= label;
      const images = [...new Set([...(raw.images ?? []), ...IMAGE_FIELDS.map(({ field }) => field)])];
      const derived = new Set([TITLE_FIELD, 'art', 'jahr', 'genre', 'dauer', 'text', 'folge', ...images]);
      let rows = raw.rows.map((row) => {
        const entry = picks.get(String(row[TITLE_FIELD] ?? '').trim());
        if (!entry) return { row, entry: null };
        const next = Object.fromEntries(
          Object.entries(row).map(([key, value]) => [key, derived.has(key) ? value : replaceTitles(value, renames)]),
        );
        next[TITLE_FIELD] = entry.title;
        if ('art' in fields) next.art = ART[entry.kind] ?? 'Film';
        if ('jahr' in fields) next.jahr = String(entry.year ?? '');
        if ('genre' in fields) next.genre = genreOf(entry, kind.genres);
        if ('dauer' in fields) next.dauer = durationOf(entry);
        if ('text' in fields && entry.overview) next.text = shortTextOf(entry.overview);
        if ('folge' in fields) next.folge = episodeOf(entry, row.folge);
        const slug = slugOf(entry.title);
        for (const { field, source } of IMAGE_FIELDS) {
          const file = entry.images[source];
          next[field] = file ? `${field}-${slug}` : '';
          if (file) wanted.set(next[field], file);
        }

        return { row: next, entry };
      });
      if (kind.newest) {
        const sorted = rows.filter((item) => item.entry).sort((a, b) => b.entry.addedOn.localeCompare(a.entry.addedOn));
        rows = rows.map((slot) => {
          if (!slot.entry) return slot;
          const moved = sorted.shift();
          const keys = Object.keys({ ...moved.row, ...slot.row });

          return {
            row: Object.fromEntries(keys.map((key) => [key, derived.has(key) ? moved.row[key] : slot.row[key]])),
            entry: moved.entry,
          };
        });
      }
      const updated = { ...raw, fields, images, rows: rows.map((item) => item.row) };
      const next = json(updated);
      dataSetOf(next, setId);
      if (next !== text) await writeFile(path, next);
    }

    const recordPath = join(folder, IMAGES_FILE);
    const record = existsSync(recordPath) ? imageRecordOf(await readFile(recordPath, 'utf8')) : {};
    await mkdir(join(folder, 'assets', 'images'), { recursive: true });
    for (const [imageId, source] of wanted) {
      if (record[imageId] && existsSync(join(folder, 'assets', record[imageId].file))) continue;
      const type = await fileTypeOf(source);
      if (!type || (type === '.jpg' && !['.jpg', '.jpeg'].includes(extname(source))))
        throw new Error(`${source}: kein webp, png oder jpg`);
      if ((await stat(source)).size > MAX_BYTES) throw new Error(`${source}: das Bild ist größer als 8 MB`);
      const file = `images/${imageId}${type}`;
      await copyFile(source, join(folder, 'assets', file));
      record[imageId] = { file };
    }
    const recordText = json({ images: record });
    if (recordText !== (await readFile(recordPath, 'utf8').catch(() => null))) await writeFile(recordPath, recordText);
    seeded[id] = [...wanted.keys()];
  }

  return seeded;
}

const argOf = (args, name) => {
  const at = args.indexOf(name);

  return at === -1 ? null : (args[at + 1] ?? null);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const project = argOf(args, '--project');
  const catalog = argOf(args, '--catalog');
  if (!project || !catalog) {
    console.error(
      'Aufruf: node apps/studio-v3/electron/seed-images.mjs --project <Ordner> --catalog <tomflix .dev/srv> [--product <id>]',
    );
    process.exit(2);
  }
  seedImages({ project, catalog, product: argOf(args, '--product') }).then(
    (seeded) => {
      for (const [id, images] of Object.entries(seeded)) console.log(`${id}: ${images.length} Bilder`);
    },
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
