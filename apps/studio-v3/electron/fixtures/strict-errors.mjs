import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NgtscProgram } from '@angular/compiler-cli';
import ts from 'typescript';

const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));

/** What strict Angular reports about the pages, sections and components of `product`, one line for each error. */
export const strictErrorsOf = async (product) => {
  const files = (await readdir(product, { recursive: true }))
    .filter((path) =>
      /^(?:pages\/[^/]+\/(?:page|content)|(elements|components)\/([^/]+)\/\2)\.component\.ts$/u.test(path),
    )
    .map((path) => join(product, path));
  const options = {
    strict: true,
    strictTemplates: true,
    skipLibCheck: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
    ignoreDeprecations: '6.0',
    types: [],
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    baseUrl: pathOf('../../../../node_modules'),
    paths: {
      'studio:design': [pathOf('../../src/canvas/studio-design.ts')],
      '@ethlete/*': [`${pathOf('../../../../libs')}/*/src/index.ts`],
      '*': ['./*'],
    },
  };
  const sets = (await readdir(product)).filter((name) => name === 'data-sets.d.ts').map((name) => join(product, name));
  const program = new NgtscProgram([...files, ...sets], options, ts.createCompilerHost(options));
  await program.compiler.analyzeAsync();

  return [
    ...program.getTsOptionDiagnostics(),
    ...program.getTsSyntacticDiagnostics(),
    ...program.getTsSemanticDiagnostics(),
    ...program.getNgStructuralDiagnostics(),
    ...program.getNgSemanticDiagnostics(),
  ]
    .filter(({ file }) => file?.fileName.startsWith(product))
    .map(({ file, start, messageText }) => {
      const line = start === undefined ? '' : `:${file.getLineAndCharacterOfPosition(start).line + 1}`;

      return `${file.fileName.slice(product.length + 1)}${line}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
    });
};
