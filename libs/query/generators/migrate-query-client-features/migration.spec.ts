import { Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import migration from './migration';

describe('migrate-query-client-features', () => {
  let tree: Tree;

  beforeEach(() => {
    tree = createTreeWithEmptyWorkspace();
    vi.spyOn(console, 'log').mockImplementation(() => {
      // noop
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {
      // noop
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const run = async (content: string) => {
    tree.write('client.ts', content);
    await migration(tree, {});

    return {
      client: tree.read('client.ts', 'utf-8') ?? '',
      report: tree.read('query-client-features-migration-tasks.md', 'utf-8') ?? '',
    };
  };

  it('adds both features to a client that configured neither option', async () => {
    const { client } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'https://api.example.com', name: 'api' });\n`,
    );

    expect(client).toContain('features: [withMultiTabSync(), withQueryPersistence()]');
    expect(client).toContain(
      `import { createQueryClient, withMultiTabSync, withQueryPersistence } from '@ethlete/query';`,
    );
  });

  it('drops a feature that was turned off and passes a config object through', async () => {
    const { client } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({\n  baseUrl: 'https://api.example.com',\n  name: 'api',\n  multiTabSync: false,\n  persistence: { maxAge: 1000 },\n});\n`,
    );

    expect(client).toContain('features: [withQueryPersistence({ maxAge: 1000 })]');
    expect(client).not.toContain('withMultiTabSync');
    expect(client).not.toContain('multiTabSync');
    expect(client).toContain(`import { createQueryClient, withQueryPersistence } from '@ethlete/query';`);
  });

  it('adds no features array when both options were off', async () => {
    const { client } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({\n  baseUrl: 'https://api.example.com',\n  name: 'api',\n  multiTabSync: false,\n  persistence: false,\n});\n`,
    );

    expect(client).not.toContain('features:');
    expect(client).not.toContain('persistence');
  });

  it('reports a non-literal config instead of rewriting it', async () => {
    const { client, report } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nconst config = { baseUrl: 'https://api.example.com', name: 'api' };\n\nexport const CLIENT = createQueryClient(config);\n`,
    );

    expect(client).toContain('createQueryClient(config)');
    expect(report).toContain('QCF-001');
    expect(report).toContain('non-literal config');
    expect(report).toContain('behavior preserving');
  });

  it('reports a spread config', async () => {
    const { report } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ ...base, name: 'api' });\n`,
    );

    expect(report).toContain('spreads another object');
  });

  it('warns about an option value it cannot classify', async () => {
    const { client, report } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', persistence: persistenceConfig });\n`,
    );

    expect(client).toContain('withQueryPersistence(persistenceConfig)');
    expect(report).toContain('not a literal');
  });

  it('leaves an existing features array alone and reports a removed option next to it', async () => {
    const { client, report } = await run(
      `import { createQueryClient, withMultiTabSync } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', persistence: false, features: [withMultiTabSync()] });\n`,
    );

    expect(client).toContain('persistence: false, features: [withMultiTabSync()]');
    expect(report).toContain('already has a features array');
  });

  it('writes an empty report and skips formatting when asked', async () => {
    tree.write('unrelated.ts', `const a    = 1;\n`);

    await migration(tree, { skipFormat: true });

    expect(tree.read('unrelated.ts', 'utf-8')).toContain('a    = 1');
    expect(tree.read('query-client-features-migration-tasks.md', 'utf-8')).toContain('No open follow-up tasks');
  });
  it('keeps a feature that was explicitly turned on', async () => {
    const { client } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', multiTabSync: true, persistence: false });\n`,
    );

    expect(client).toContain('features: [withMultiTabSync()]');
    expect(client).not.toContain('multiTabSync: true');
    expect(client).not.toContain('withQueryPersistence');
  });

  it('migrates every client in a file', async () => {
    const { client } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const API = createQueryClient({ baseUrl: 'a', name: 'api', persistence: false });\n\nexport const CMS = createQueryClient({ baseUrl: 'b', name: 'cms', multiTabSync: false });\n`,
    );

    expect(client).toContain(`createQueryClient({ baseUrl: 'a', name: 'api', features: [withMultiTabSync()] })`);
    expect(client).toContain(`createQueryClient({ baseUrl: 'b', name: 'cms', features: [withQueryPersistence()] })`);
    expect(client).toContain(
      `import { createQueryClient, withMultiTabSync, withQueryPersistence } from '@ethlete/query';`,
    );
  });

  it('groups repeated findings into one task and lists every location', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      // noop
    });

    const { report } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const API = createQueryClient(apiConfig);\nexport const CMS = createQueryClient(cmsConfig);\nexport const AUTH = createQueryClient({ ...base });\n`,
    );

    expect(report).toContain('QCF-001 - createQueryClient called with a non-literal config');
    expect(report).toContain('QCF-002 - createQueryClient config spreads another object');
    expect(report).not.toContain('QCF-003');
    expect(report).toContain('- client.ts:3\n- client.ts:4');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Generated 2 follow-up tasks'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('(client.ts:3, client.ts:4)'));
  });

  it('changes nothing and records no task on a second run', async () => {
    const { client: first } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', persistence: false });\n`,
    );
    const { client: second, report } = await run(first);

    expect(second).toBe(first);
    expect(report).toContain('No open follow-up tasks');
  });

  it('leaves a file without a query client untouched', async () => {
    const source = `import { createQueryClient } from '@ethlete/query';\n\nexport const nothing = 1;\n`;
    const { client, report } = await run(source);

    expect(client).toBe(source);
    expect(report).toContain('No open follow-up tasks');
  });

  it('keeps the open tasks of an earlier run when a second run finds nothing new', async () => {
    const { client, report: first } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', persistence: persistenceConfig });\n`,
    );
    const { report: second } = await run(client);

    expect(first).toContain('QCF-001 - Client option value is not a literal');
    expect(second).toBe(first);
  });

  it('does not record a repeated manual review again after its line moved', async () => {
    const { client, report: first } = await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const API = createQueryClient({ baseUrl: 'x', name: 'api' });\nexport const CMS = createQueryClient(cmsConfig);\n`,
    );
    const { report: second } = await run(`\n\n${client}`);

    expect(first).toContain('createQueryClient called with a non-literal config');
    expect(second).toBe(first);
  });

  it('appends new tasks behind the open ones and keeps notes added by hand', async () => {
    await run(
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CLIENT = createQueryClient({ baseUrl: 'x', name: 'api', persistence: persistenceConfig });\n`,
    );

    const path = 'query-client-features-migration-tasks.md';
    tree.write(path, (tree.read(path, 'utf-8') ?? '').replace('- Status: open', '- Status: open, asked the API team'));
    tree.write(
      'cms.ts',
      `import { createQueryClient } from '@ethlete/query';\n\nexport const CMS = createQueryClient(cmsConfig);\n`,
    );
    await migration(tree, {});

    const report = tree.read(path, 'utf-8') ?? '';

    expect(report).toContain('- Status: open, asked the API team');
    expect(report.match(/### QCF-\d+ - .+/g)).toEqual([
      '### QCF-001 - Client option value is not a literal',
      '### QCF-002 - createQueryClient called with a non-literal config',
    ]);
    expect(report.match(/- id: QCF-\d+/g)).toEqual(['- id: QCF-001', '- id: QCF-002']);
    expect(report.trimEnd().endsWith('```')).toBe(true);
  });
});
