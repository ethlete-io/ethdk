import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { describe, expect, it } from 'vitest';
import { removeBracketDependencyFromManifest, rewriteBracketImportsInFile } from './bracket-entry-point';
import migrateBracketEntryPoint from './migration';

describe('migrate-bracket-entry-point', () => {
  it('rewrites static, type, re-export and dynamic imports', () => {
    const result = rewriteBracketImportsInFile(
      [
        "import { createBracket } from '@ethlete/bracket';",
        'import type { BracketMatch } from "@ethlete/bracket";',
        "export * from '@ethlete/bracket';",
        "const lazy = () => import('@ethlete/bracket');",
      ].join('\n'),
    );

    expect(result).toBe(
      [
        "import { createBracket } from '@ethlete/components/bracket';",
        'import type { BracketMatch } from "@ethlete/components/bracket";',
        "export * from '@ethlete/components/bracket';",
        "const lazy = () => import('@ethlete/components/bracket');",
      ].join('\n'),
    );
  });

  it('leaves other @ethlete packages and an already moved import alone', () => {
    expect(
      rewriteBracketImportsInFile(
        "import { BRACKET_IMPORTS } from '@ethlete/components';\nimport { createBracket } from '@ethlete/components/bracket';",
      ),
    ).toBeNull();
  });

  it('removes the dependency and keeps the indent of the manifest', () => {
    const manifest = JSON.stringify(
      { dependencies: { '@ethlete/bracket': '1.0.0-next.2', '@ethlete/components': '1.0.0-next.66' } },
      null,
      4,
    );

    expect(removeBracketDependencyFromManifest(`${manifest}\n`)).toBe(
      `${JSON.stringify({ dependencies: { '@ethlete/components': '1.0.0-next.66' } }, null, 4)}\n`,
    );
    expect(removeBracketDependencyFromManifest('{ "dependencies": { "rxjs": "^7.8.0" } }')).toBeNull();
  });

  it('rewrites the files in the tree and drops the dependency from every manifest', async () => {
    const tree = createTreeWithEmptyWorkspace();

    tree.write(
      'apps/shop/src/app/bracket.ts',
      "import { createBracket } from '@ethlete/bracket';\n\nexport const bracket = createBracket;\n",
    );
    tree.write('package.json', JSON.stringify({ dependencies: { '@ethlete/bracket': '1.0.0-next.2' } }, null, 2));
    tree.write('apps/shop/package.json', JSON.stringify({ devDependencies: { '@ethlete/bracket': '^1.0.0' } }));

    await migrateBracketEntryPoint(tree, { skipFormat: true });

    expect(tree.read('apps/shop/src/app/bracket.ts', 'utf-8')).toBe(
      "import { createBracket } from '@ethlete/components/bracket';\n\nexport const bracket = createBracket;\n",
    );
    expect(JSON.parse(tree.read('package.json', 'utf-8') ?? '')).toEqual({ dependencies: {} });
    expect(JSON.parse(tree.read('apps/shop/package.json', 'utf-8') ?? '')).toEqual({ devDependencies: {} });
  });

  it('keeps the dependency while a file outside the scope still imports the old package', async () => {
    const tree = createTreeWithEmptyWorkspace();

    tree.write('apps/shop/src/a.ts', "import { createBracket } from '@ethlete/bracket';\n");
    tree.write('apps/admin/src/b.ts', "import { createBracket } from '@ethlete/bracket';\n");
    tree.write('package.json', JSON.stringify({ dependencies: { '@ethlete/bracket': '1.0.0-next.2' } }));

    await migrateBracketEntryPoint(tree, { include: ['apps/shop'], skipFormat: true });

    expect(tree.read('apps/shop/src/a.ts', 'utf-8')).toContain("'@ethlete/components/bracket'");
    expect(tree.read('apps/admin/src/b.ts', 'utf-8')).toContain("'@ethlete/bracket'");
    expect(JSON.parse(tree.read('package.json', 'utf-8') ?? '').dependencies).toEqual({
      '@ethlete/bracket': '1.0.0-next.2',
    });
  });
});
