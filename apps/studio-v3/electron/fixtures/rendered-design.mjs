import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NgtscProgram } from '@angular/compiler-cli';
import ts from 'typescript';

const MODULES = fileURLToPath(new URL('../../../../node_modules', import.meta.url));

/** Compiles the generated files as Angular does and renders the page class of `file` to HTML. */
export const renderedOf = async (product, file, outName = 'out') => {
  const out = join(product, outName);
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    baseUrl: MODULES,
    paths: { '*': ['./*'] },
    rootDir: product,
    outDir: out,
    noEmitOnError: false,
    types: [],
  };
  const program = new NgtscProgram([file], options, ts.createCompilerHost(options));
  await program.compiler.analyzeAsync();
  program.emit();
  for (const name of await readdir(out, { recursive: true })) {
    const path = join(out, name);
    if (!name.endsWith('.js') || !(await stat(path)).isFile()) continue;
    const source = await readFile(path, 'utf8');
    await writeFile(
      path,
      source.replace(/(from\s+["'])([^"']+)(["'])/gu, (_, before, from, end) => {
        const to = from.startsWith('.')
          ? pathToFileURL(join(dirname(path), `${from}.js`)).href
          : import.meta.resolve(from);

        return `${before}${to}${end}`;
      }),
    );
  }
  await writeFile(join(out, 'package.json'), '{ "type": "module" }');
  await import('@angular/compiler');
  const { reflectComponentType, provideZonelessChangeDetection } = await import('@angular/core');
  const { bootstrapApplication } = await import('@angular/platform-browser');
  const { provideServerRendering, renderApplication } = await import('@angular/platform-server');
  const module = await import(pathToFileURL(file.replace(product, out).replace(/\.ts$/u, '.js')).href);
  const page = Object.values(module).find((one) => reflectComponentType(one));
  const { selector } = reflectComponentType(page);

  return renderApplication(
    (context) =>
      bootstrapApplication(page, { providers: [provideServerRendering(), provideZonelessChangeDetection()] }, context),
    { document: `<html><head></head><body><${selector}></${selector}></body></html>` },
  );
};
