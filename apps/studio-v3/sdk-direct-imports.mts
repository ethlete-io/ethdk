import { existsSync, readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { parseSync, type Plugin } from 'vite';

type Origin = { file: string; name: string };
type Exports = { own: Set<string>; named: Map<string, { from: string; name: string }>; all: string[] };

const withoutQuery = (id: string) => id.split('?')[0] ?? id;

const moduleFileOf = (path: string) =>
  [path, `${path}.ts`, `${path}/index.ts`].find((file) => file.endsWith('.ts') && existsSync(file)) ?? null;

const nameOf = (node: { name?: string; value?: unknown }) => node.name ?? String(node.value);

const readExports = (file: string): Exports => {
  const exports: Exports = { own: new Set(), named: new Map(), all: [] };
  for (const node of parseSync(file, readFileSync(file, 'utf8')).program.body) {
    if (node.type === 'ExportAllDeclaration' && !node.exported && node.exportKind !== 'type') {
      exports.all.push(node.source.value);
    }
    if (node.type === 'ExportAllDeclaration' && node.exported) exports.own.add(nameOf(node.exported));
    if (node.type !== 'ExportNamedDeclaration' || node.exportKind === 'type') continue;
    for (const { local, exported } of node.specifiers) {
      if (node.source) exports.named.set(nameOf(exported), { from: node.source.value, name: nameOf(local) });
      else exports.own.add(nameOf(exported));
    }
    const { declaration } = node;
    if (declaration && 'id' in declaration && declaration.id && 'name' in declaration.id) {
      exports.own.add(declaration.id.name);
    }
    if (declaration?.type === 'VariableDeclaration') {
      for (const { id } of declaration.declarations) if (id.type === 'Identifier') exports.own.add(id.name);
    }
  }

  return exports;
};

/**
 * Points a named import from an SDK barrel at the file that declares the name, so a window loads only the SDK files it
 * uses. `root` holds packages with `sideEffects: false`: a module nobody reads has no effect.
 */
export function sdkDirectImports(root: string): Plugin {
  const read = new Map<string, Exports>();
  let watch: (file: string) => void = () => undefined;
  const isSdk = (file: string) => file.startsWith(root) && file.endsWith('.ts');

  const exportsOf = (file: string) => {
    const known = read.get(file);
    if (known) return known;
    watch(file);
    const exports = readExports(file);
    read.set(file, exports);

    return exports;
  };

  const originOf = (file: string, name: string, seen = new Set<string>()): (Origin & { path: string[] }) | null => {
    if (seen.has(file)) return null;
    seen.add(file);
    const { own, named, all } = exportsOf(file);
    if (own.has(name)) return { file, name, path: [file] };
    const again = named.get(name);
    const sources = again ? [again.from] : all;
    for (const source of sources) {
      const next = source.startsWith('.') ? moduleFileOf(posix.join(dirname(file), source)) : null;
      const origin = next && originOf(next, again?.name ?? name, seen);
      if (origin) return { ...origin, path: [file, ...origin.path] };
    }

    return null;
  };

  return {
    name: 'studio-sdk-direct-imports',
    apply: 'serve',
    enforce: 'post',
    configureServer({ watcher }) {
      watch = (file) => void watcher.add(file);
      watcher.on('all', (_event, file) => {
        if (isSdk(file.replaceAll('\\', '/'))) read.clear();
      });
    },
    async transform(code, id) {
      if (!/\bfrom\s*["'](?:@ethlete\/|\.)/u.test(code) || id.includes('/node_modules/')) return;
      const lines: { start: number; end: number; text: string }[] = [];
      for (const node of this.parse(code).body) {
        const names =
          node.type === 'ImportDeclaration' || (node.type === 'ExportNamedDeclaration' && node.source)
            ? node.specifiers
            : [];
        if (!names.length || !('source' in node) || !node.source) continue;
        const file = (await this.resolve(String(node.source.value), id))?.id;
        if (!file || !isSdk(file) || file === withoutQuery(id)) continue;
        const isImport = node.type === 'ImportDeclaration';
        const texts: string[] = [];
        const path = new Set<string>();
        for (const one of names) {
          const from =
            one.type === 'ImportSpecifier' ? one.imported : one.type === 'ExportSpecifier' ? one.local : null;
          const to = one.type === 'ExportSpecifier' ? one.exported : one.local;
          const origin = from && originOf(file, nameOf(from));
          if (!origin) break;
          for (const barrel of origin.path.slice(0, -1)) path.add(barrel);
          texts.push(
            `${isImport ? 'import' : 'export'} { ${origin.name} as ${nameOf(to)} } from ${JSON.stringify(origin.file)};`,
          );
        }
        if (texts.length !== names.length || !path.size) continue;
        for (const barrel of path) this.addWatchFile(barrel);
        const { start, end } = node as unknown as { start: number; end: number };
        lines.push({ start, end, text: texts.join(' ') + '\n'.repeat(code.slice(start, end).split('\n').length - 1) });
      }
      if (!lines.length) return;
      let direct = code;
      for (const { start, end, text } of lines.reverse()) direct = direct.slice(0, start) + text + direct.slice(end);

      return { code: direct, map: null };
    },
    hotUpdate: {
      order: 'pre',
      handler({ file, modules, timestamp }) {
        if (!isSdk(file)) return;
        for (const { importers } of modules) {
          for (const importer of importers)
            this.environment.moduleGraph.invalidateModule(importer, new Set(), timestamp);
        }
      },
    },
  };
}
