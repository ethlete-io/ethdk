import { join } from 'path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const DEFINE_PART = join(__dirname, '../../../design/define-part.ts');

const diagnosticsOf = (source: string) => {
  const file = join(__dirname, 'b1088-probe.ts');
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.Preserve,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.dom.d.ts', 'lib.es2022.d.ts'],
  };
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile;
  host.readFile = (name) => (name === file ? source : readFile(name));
  host.fileExists = (
    (exists) => (name: string) =>
      name === file || exists(name)
  )(host.fileExists);

  return ts
    .getPreEmitDiagnostics(ts.createProgram([file], options, host))
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
    .join('\n');
};

describe('definePart diagnostics', () => {
  it('names the missing describe, not the data fields of a list part', () => {
    const text = diagnosticsOf(
      `import { definePart, drawing } from '${DEFINE_PART.replace(/\.ts$/u, '')}';
       export default definePart({ note: 'n', states: { all: {} }, render: () => drawing({ body: '<i></i>' }) });`,
    );

    expect(text).toContain("Property 'describe' is missing");
    expect(text).not.toContain(': data, dataStates');
  });
});
