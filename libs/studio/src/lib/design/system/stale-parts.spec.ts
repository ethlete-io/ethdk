import { createHash } from 'crypto';
import { originOf } from './write-origin';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from '../design-config';
import { appFilesOf } from './app-files';
import { checkRules } from './check-system';
import { designHashOf, designHolds, fileHashesOf, hashOfFiles, recordHolds } from './design-hash';
import { readyMarkOf, writePartRecord } from './part-ready';
import { doneParts, markImplemented } from './part-task';
import { readImplemented } from './implemented-record';
import { partKeyOf, resolveProduct } from './resolve-product';
import { partHashesHold, partHashHolds, partHashOf } from './sketch/baseline';
import { staleLineOf, stalePartsOf, UNLISTED_FILES, upgradeLegacyMarksOf } from './stale-parts';
import { gitExec } from '@ethlete/cli-core/git-test-env.fixtures';

const CHIP = 'components/chip';

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-stale-parts-'));
  const design = join(target, DESIGN_DIR);
  const write = (path: string, source: string) => {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), source);
  };

  write(
    `${DESIGN_DIR}/app-a/components/chip/chip.ts`,
    [
      "import { icon } from '@system/elements/icon';",
      "import { mock } from '@ethlete/kit/design';",
      "export default definePart({ implements: 'apps/a/chip/chip.component.ts', states: { default: {} } });",
      '',
    ].join('\n'),
  );
  write(`${DESIGN_DIR}/app-a/elements/icon/icon.ts`, 'export default definePart({ states: { default: {} } });\n');
  write('libs/kit/design/index.ts', "export const mock = 'kit';\n");
  write(
    'tsconfig.base.json',
    `// paths\n${JSON.stringify({ compilerOptions: { paths: { '@x/lib': ['libs/lib/src/index.ts'] } } })}`,
  );
  write('libs/lib/src/index.ts', "export * from './used';\nexport * from './unused';\n");
  write('libs/lib/src/used.ts', "import { helper } from './helper';\nexport const used = helper;\n");
  write('libs/lib/src/helper.ts', 'export const helper = 1;\n');
  write('libs/lib/src/unused.ts', 'export const unused = 2;\n');
  write(
    'apps/a/chip/chip.component.ts',
    [
      "import { used } from '@x/lib';",
      "@Component({ templateUrl: './chip.component.html', styleUrl: './chip.component.css' })",
      'export class ChipComponent { value = used; }',
      '',
    ].join('\n'),
  );
  write('apps/a/chip/chip.component.html', '<span></span>\n');
  write('apps/a/chip/chip.component.css', 'span {}\n');
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));

  return { target, dir: join(design, 'app-a') };
};

const commitAt = (target: string, date: string) => {
  const git = (...args: string[]) =>
    gitExec(args, {
      cwd: target,
      stdio: 'pipe',
      env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
    });

  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
};

const productOf = (target: string) => resolveProduct({ target, name: 'app-a', config: {} });

const chipOf = (target: string) => {
  const product = productOf(target);
  const part = product.parts.find((candidate) => partKeyOf(candidate) === CHIP);

  if (!part) throw new Error('no chip');

  return { product, part };
};

describe('transitive part hash', () => {
  it('covers the imported parts, the SDK design mocks and the folder', () => {
    const { target } = checkout();

    expect(Object.keys(designHashOf(chipOf(target)).files)).toEqual([
      `${DESIGN_DIR}/app-a/components/chip/chip.ts`,
      `${DESIGN_DIR}/app-a/elements/icon/icon.ts`,
      'libs/kit/design/index.ts',
    ]);
  });

  it('marks a check record stale and names the file when an imported part changes, though the folder did not', () => {
    const { target, dir } = checkout();

    expect(writePartRecord({ product: productOf(target), part: CHIP, origin: originOf('spec') })).not.toBeNull();
    markImplemented({
      product: productOf(target),
      part: CHIP,
      states: { default: {} },
      app: appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }),
    });

    const folder = partHashOf({ product: productOf(target), dir: join(dir, 'components/chip') });

    appendFileSync(join(target, 'libs/kit/design/index.ts'), '// moved\n');
    appendFileSync(join(dir, 'elements/icon/icon.ts'), '// moved\n');

    expect(partHashOf({ product: productOf(target), dir: join(dir, 'components/chip') })).toBe(folder);
    expect(readyMarkOf({ product: productOf(target), part: CHIP })).toBeNull();
    expect(stalePartsOf({ product: productOf(target) })).toEqual([
      {
        part: CHIP,
        design: [`${DESIGN_DIR}/app-a/elements/icon/icon.ts`, 'libs/kit/design/index.ts'],
        app: [],
        port: [],
      },
    ]);
  });

  it('names the design files to port when a part is checked at a new hash but implemented at the old one', () => {
    const { target, dir } = checkout();

    writePartRecord({ product: productOf(target), part: CHIP, origin: originOf('spec') });
    markImplemented({
      product: productOf(target),
      part: CHIP,
      states: { default: {} },
      app: appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }),
    });
    appendFileSync(join(dir, 'elements/icon/icon.ts'), '// picked\n');
    writePartRecord({ product: productOf(target), part: CHIP, origin: originOf('spec') });

    const stale = stalePartsOf({ product: productOf(target) });

    expect(stale).toEqual([{ part: CHIP, design: [], app: [], port: [`${DESIGN_DIR}/app-a/elements/icon/icon.ts`] }]);
    expect(staleLineOf('app-a', stale[0] ?? { part: '', design: [], app: [], port: [] })).toBe(
      `STALE app-a ${CHIP}: port ${DESIGN_DIR}/app-a/elements/icon/icon.ts - run design task ${CHIP}`,
    );
    expect(doneParts({ product: productOf(target), parts: [CHIP] })).toEqual([]);
  });

  it('reaches only the barrel files that declare the imported names, plus template and styles', () => {
    const { target } = checkout();

    expect(Object.keys(appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }))).toEqual([
      'apps/a/chip/chip.component.css',
      'apps/a/chip/chip.component.html',
      'apps/a/chip/chip.component.ts',
      'libs/lib/src/helper.ts',
      'libs/lib/src/used.ts',
    ]);
  });

  it('marks a done part stale when a file its app component reaches changes', () => {
    const { target } = checkout();

    writePartRecord({ product: productOf(target), part: CHIP, origin: originOf('spec') });
    markImplemented({
      product: productOf(target),
      part: CHIP,
      states: { default: {} },
      app: appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }),
    });
    appendFileSync(join(target, 'libs/lib/src/unused.ts'), '// not reached\n');

    expect(stalePartsOf({ product: productOf(target) })).toEqual([]);

    appendFileSync(join(target, 'libs/lib/src/helper.ts'), '// moved\n');

    const stale = stalePartsOf({ product: productOf(target) });

    expect(stale).toEqual([{ part: CHIP, design: [], app: ['libs/lib/src/helper.ts'], port: [] }]);
    expect(staleLineOf('app-a', stale[0] ?? { part: '', design: [], app: [], port: [] })).toBe(
      `STALE app-a ${CHIP}: app libs/lib/src/helper.ts`,
    );
    expect(doneParts({ product: productOf(target), parts: [CHIP] })).toEqual([]);
  });

  it('moves a check record stored before file lists to the design hash while its folder hash holds, else lists it stale', () => {
    const { target, dir } = checkout();
    const legacy = partHashOf({ product: productOf(target), dir: join(dir, 'components/chip') });
    const at = '2026-10-01T00:00:00.000Z';

    gitExec(['init', '-q'], { cwd: target });
    commitAt(target, '2026-09-01T00:00:00Z');

    writeFileSync(
      join(dir, 'ready.json'),
      JSON.stringify({ [CHIP]: { hash: legacy, at }, 'elements/icon': { hash: 'old', by: 'human', at } }),
    );
    writeFileSync(join(dir, 'implemented.json'), JSON.stringify({ [CHIP]: { hash: legacy, at, states: {} } }));

    expect(upgradeLegacyMarksOf({ product: productOf(target) })).toEqual([
      { part: CHIP, marks: ['ready', 'implemented'] },
    ]);

    const now = designHashOf(chipOf(target));
    const ready = JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8')) as Record<string, unknown>;
    const implemented = JSON.parse(readFileSync(join(dir, 'implemented.json'), 'utf8')) as Record<string, unknown>;

    expect(ready[CHIP]).toEqual({ hash: now.hash, files: now.files, at });
    expect(ready['elements/icon']).toEqual({ hash: 'old', by: 'human', at });
    expect(implemented[CHIP]).toEqual({ hash: now.hash, at, states: {}, files: now.files, app: expect.any(Object) });
    expect(readyMarkOf({ product: productOf(target), part: CHIP })).not.toBeNull();
    expect(stalePartsOf({ product: productOf(target) })).toEqual([
      { part: 'elements/icon', design: [UNLISTED_FILES], app: [], port: [] },
    ]);
  });

  it('reads an implemented record without a file list as no record', () => {
    const { target, dir } = checkout();
    const now = designHashOf(chipOf(target));

    writeFileSync(
      join(dir, 'implemented.json'),
      JSON.stringify({ [CHIP]: { hash: now.hash, at: '2026-10-01T00:00:00.000Z', states: {} } }),
    );

    expect(readImplemented(dir)).toEqual({});
  });

  it('adds the file list to an implemented record without one while its design hash holds', () => {
    const { target, dir } = checkout();
    const now = designHashOf(chipOf(target));
    const app = appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' });
    const record = { hash: now.hash, at: '2026-10-01T00:00:00.000Z', states: {}, app };

    writeFileSync(join(dir, 'implemented.json'), JSON.stringify({ [CHIP]: record }));

    expect(upgradeLegacyMarksOf({ product: productOf(target) })).toEqual([{ part: CHIP, marks: ['implemented'] }]);
    expect(readImplemented(dir)).toEqual({ [CHIP]: { ...record, files: now.files } });
  });

  it('drops an implemented record without a file list whose design moved since', () => {
    const { target, dir } = checkout();
    const at = '2026-10-01T00:00:00.000Z';

    writeFileSync(
      join(dir, 'implemented.json'),
      JSON.stringify({
        [CHIP]: {
          hash: 'old',
          at,
          states: {},
          app: appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }),
        },
      }),
    );

    expect(upgradeLegacyMarksOf({ product: productOf(target) })).toEqual([{ part: CHIP, marks: ['dropped'] }]);
    expect(JSON.parse(readFileSync(join(dir, 'implemented.json'), 'utf8'))).toEqual({});
    expect(stalePartsOf({ product: productOf(target) })).toEqual([]);
  });

  it('lists a legacy record stale when a file it reaches outside its folder was committed after the record', () => {
    const { target, dir } = checkout();
    const legacy = partHashOf({ product: productOf(target), dir: join(dir, 'components/chip') });
    const at = '2026-10-01T00:00:00.000Z';

    gitExec(['init', '-q'], { cwd: target });
    commitAt(target, '2026-09-01T00:00:00Z');
    writeFileSync(join(dir, 'ready.json'), JSON.stringify({ [CHIP]: { hash: legacy, by: 'human', at } }));
    appendFileSync(join(dir, 'elements/icon/icon.ts'), '// moved\n');
    commitAt(target, '2026-10-15T00:00:00Z');

    expect(upgradeLegacyMarksOf({ product: productOf(target) })).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8'))[CHIP]).toEqual({ hash: legacy, by: 'human', at });
  });

  it('fails check --rules --base on an app file of an implemented part changed in the range since its record', () => {
    const { target } = checkout();

    writePartRecord({ product: productOf(target), part: CHIP, origin: originOf('spec') });
    markImplemented({
      product: productOf(target),
      part: CHIP,
      states: { default: {} },
      app: appFilesOf({ root: target, component: 'apps/a/chip/chip.component.ts' }),
    });
    gitExec(['init', '-q'], { cwd: target });
    commitAt(target, '2026-09-01T00:00:00Z');
    appendFileSync(join(target, 'apps/a/chip/chip.component.html'), '<b aria-label="x"></b>\n');
    appendFileSync(join(target, 'libs/lib/src/unused.ts'), '// not reached\n');
    commitAt(target, '2026-09-02T00:00:00Z');

    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const config = { products: { 'app-a': {} } };
    const run = (base?: string) => {
      errors.mockClear();
      checkRules({ target, config, products: ['app-a'], base, invocation: 'et design' });

      return errors.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith('IMPLEMENTATION-'));
    };

    expect(run()).toEqual([]);
    expect(run('HEAD~1..HEAD')).toEqual([
      `IMPLEMENTATION-UNCOMPARED apps/a/chip/chip.component.html: changed since ${CHIP} was recorded as implemented (${
        JSON.parse(readFileSync(join(target, DESIGN_DIR, 'app-a/implemented.json'), 'utf8'))[CHIP].at
      }) - run et design compare --affected --product app-a to compare and record every affected part`,
    ]);
    vi.restoreAllMocks();
  });
});

describe('IMPLEMENTATION-UNCOMPARED on a part without an implemented record', () => {
  const SKETCHES = 'pages/sketches';
  const FOLDER = 'apps/ethlete-studio/src/app/design-parts/sketches';

  it('fails check --rules --base on the template and a sibling file its component reaches', () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-stale-parts-sketches-'));
    const write = (path: string, source: string) => {
      mkdirSync(dirname(join(target, path)), { recursive: true });
      writeFileSync(join(target, path), source);
    };

    write(
      `${DESIGN_DIR}/studio/pages/sketches/sketches.ts`,
      `export default definePart({ implements: { route: '/', component: '${FOLDER}/sketches.component.ts' }, states: { default: {} } });\n`,
    );
    write(`${DESIGN_DIR}/config.json`, JSON.stringify({ products: { studio: {} } }));
    write(
      `${FOLDER}/sketches.component.ts`,
      [
        "import { cropGroupsOf } from './sketch-crops';",
        "@Component({ templateUrl: './sketches.component.html' })",
        'export class SketchesComponent { groups = cropGroupsOf; }',
        '',
      ].join('\n'),
    );
    write(`${FOLDER}/sketches.component.html`, '<div></div>\n');
    write(`${FOLDER}/sketch-crops.ts`, 'export const cropGroupsOf = () => [];\n');
    write(`${FOLDER}/sketches-sample.ts`, 'export const SAMPLE = 1;\n');
    gitExec(['init', '-q'], { cwd: target });
    commitAt(target, '2026-11-23T00:00:00Z');
    appendFileSync(join(target, `${FOLDER}/sketches.component.html`), '<span></span>\n');
    appendFileSync(join(target, `${FOLDER}/sketch-crops.ts`), 'export const whole = true;\n');
    appendFileSync(join(target, `${FOLDER}/sketches-sample.ts`), '// not reached\n');
    commitAt(target, '2026-11-24T00:00:00Z');

    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    checkRules({
      target,
      config: { products: { studio: {} } },
      products: ['studio'],
      base: 'HEAD~1..HEAD',
      invocation: 'et design',
    });
    const lines = errors.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith('IMPLEMENTATION-'));
    vi.restoreAllMocks();

    const message = `${SKETCHES} implements it and has no implemented record - run et design check --part ${SKETCHES} --product studio, then et design task ${SKETCHES} --product studio --verify to compare and record it; an open point the check names blocks the record`;

    expect(lines).toEqual([
      `IMPLEMENTATION-UNCOMPARED ${FOLDER}/sketch-crops.ts: ${message}`,
      `IMPLEMENTATION-UNCOMPARED ${FOLDER}/sketches.component.html: ${message}`,
    ]);
  });
});

describe('implements link', () => {
  const ICON = 'elements/icon';
  const iconFile = (dir: string) => join(dir, 'elements/icon/icon.ts');
  const linkIcon = (dir: string, link: string) =>
    writeFileSync(
      iconFile(dir),
      `export default definePart({\n  implements: '${link}',\n  states: { default: {} },\n});\n`,
    );
  const partOf = (target: string, key: string) => {
    const product = productOf(target);
    const part = product.parts.find((candidate) => partKeyOf(candidate) === key);

    if (!part) throw new Error(`no ${key}`);

    return { product, part };
  };
  const hashesOf = (target: string, dir: string) => ({
    icon: designHashOf(partOf(target, ICON)).hash,
    chip: designHashOf(chipOf(target)).hash,
    folder: partHashOf({ product: productOf(target), dir: join(dir, 'elements/icon') }),
  });
  const withLinkRecordOf = (target: string, key: string) => {
    const files = fileHashesOf(
      target,
      Object.keys(designHashOf(partOf(target, key)).files).map((path) => join(target, path)),
    );

    return { hash: hashOfFiles(files), files };
  };
  const withLinkFolderHashOf = (dir: string) =>
    createHash('sha256')
      .update('icon.ts\0')
      .update(readFileSync(iconFile(dir)))
      .digest('hex')
      .slice(0, 16);

  it('keeps the design hash of the part and of every part that embeds it when only the link changes', () => {
    const { target, dir } = checkout();

    linkIcon(dir, 'apps/a/icon/icon.component.ts');
    const before = hashesOf(target, dir);

    linkIcon(dir, 'apps/a/other/other.component.ts');
    expect(hashesOf(target, dir)).toEqual(before);

    writeFileSync(iconFile(dir), `export default definePart({\n  states: { default: {} },\n});\n`);
    expect(hashesOf(target, dir)).toEqual(before);
  });

  const madeByIcon = (dir: string, madeBy: string[]) =>
    writeFileSync(
      iconFile(dir),
      `export default definePart({\n  note: 'icon',\n  madeBy: [${madeBy.map((id) => `'${id}'`).join(', ')}],\n  states: { default: {} },\n});\n`,
    );

  it('hashes two contents that differ only in madeBy alike, and keeps a record written with the old hash', () => {
    const { target, dir } = checkout();

    madeByIcon(dir, ['model-a']);
    const before = hashesOf(target, dir);

    madeByIcon(dir, ['model-a', 'model-b']);
    const record = withLinkRecordOf(target, ICON);

    expect(hashesOf(target, dir)).toEqual(before);
    expect(recordHolds(record, designHashOf(partOf(target, ICON)))).toBe(true);

    writeFileSync(
      iconFile(dir),
      `export default definePart({\n  note: 'icon',\n  states: { default: {}, hover: {} },\n});\n`,
    );
    expect(hashesOf(target, dir).icon).not.toEqual(before.icon);
  });

  it('changes the design hash for any other change in the same file', () => {
    const { target, dir } = checkout();

    linkIcon(dir, 'apps/a/icon/icon.component.ts');
    const before = hashesOf(target, dir);

    writeFileSync(
      iconFile(dir),
      `export default definePart({\n  implements: 'apps/a/icon/icon.component.ts',\n  states: { default: {}, hover: {} },\n});\n`,
    );
    const after = hashesOf(target, dir);

    expect(after.icon).not.toBe(before.icon);
    expect(after.chip).not.toBe(before.chip);
    expect(after.folder).not.toBe(before.folder);
  });

  it('holds a record and a merged hash written while the hash still covered the link, also at a link git history held', () => {
    const { target, dir } = checkout();

    gitExec(['init', '-q'], { cwd: target });
    linkIcon(dir, 'apps/a/icon/icon.component.ts');
    commitAt(target, '2026-09-01T00:00:00Z');
    const record = withLinkRecordOf(target, CHIP);
    const folder = withLinkFolderHashOf(dir);

    expect(record.hash).not.toBe(designHashOf(chipOf(target)).hash);
    expect(recordHolds(record, designHashOf(chipOf(target)))).toBe(true);
    expect(designHolds(record.hash, designHashOf(chipOf(target)))).toBe(true);
    expect(partHashHolds({ product: productOf(target), dir: join(dir, 'elements/icon'), hash: folder })).toBe(true);

    linkIcon(dir, 'apps/a/other/other.component.ts');
    commitAt(target, '2026-09-02T00:00:00Z');

    expect(recordHolds(record, designHashOf(chipOf(target)))).toBe(true);
    expect(designHolds(record.hash, designHashOf(chipOf(target)))).toBe(true);
    expect(partHashHolds({ product: productOf(target), dir: join(dir, 'elements/icon'), hash: folder })).toBe(true);
    expect(
      partHashesHold(productOf(target), [
        { dir: join(dir, 'elements/icon'), hash: folder },
        { dir: join(dir, 'elements/icon'), hash: 'other' },
      ]),
    ).toEqual([true, false]);

    writeFileSync(
      join(dir, 'ready.json'),
      JSON.stringify({ [CHIP]: { ...record, by: 'human', at: '2026-09-01T00:00:00Z' } }),
    );
    expect(stalePartsOf({ product: productOf(target) })).toEqual([]);

    appendFileSync(iconFile(dir), '// moved\n');

    expect(recordHolds(record, designHashOf(chipOf(target)))).toBe(false);
    expect(partHashHolds({ product: productOf(target), dir: join(dir, 'elements/icon'), hash: folder })).toBe(false);
    expect(stalePartsOf({ product: productOf(target) })).toEqual([
      { part: CHIP, design: [`${DESIGN_DIR}/app-a/elements/icon/icon.ts`], app: [], port: [] },
    ]);
  });
});
