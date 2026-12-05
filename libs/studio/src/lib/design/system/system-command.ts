import { AddressInfo } from 'net';
import { configPathOf, readConfig } from '../design-config';
import { createDesignServer } from '../serve';
import { WarmDraw } from '../warm-draw';
import { ruleProblemsOf } from './check-system';
import { listSystem, SYSTEM_PATH } from './list-system';
import { argsOf } from './sketch/cli-args';
import { createSketchChecker } from './sketch/sketch-checker';
import { createSystemModules, productModuleIdOf } from './system-modules';

const loopbackBaseOf = ({ address, family, port }: AddressInfo) => {
  if (family === 'IPv6') return `http://[${address === '::' ? '::1' : address}]:${port}`;

  return `http://${address === '0.0.0.0' ? '127.0.0.1' : address}:${port}`;
};

/**
 * `et design system --json [--product <name>]` prints the parts list the design server answers on
 * `/__design/system`, loading each part through the same Vite setup.
 */
export const designSystem = async (options: {
  target: string;
  argv: string[];
  invocation: string;
  warm?: WarmDraw;
}) => {
  const { target, argv, invocation, warm } = options;
  const args = argsOf(argv, { values: ['--product'], switches: ['--json'] });
  const usage = `usage: ${invocation} system --json [--product <name>]`;
  const asked = typeof args === 'string' ? null : (args.values['--product'] ?? null);

  if (typeof args === 'string' || !args.flags.has('--json') || args.positional.length > 0) {
    console.error(typeof args === 'string' ? `${args}\n${usage}` : usage);

    return 2;
  }

  const config = readConfig(target);

  if (!config) {
    console.error(`design-explore: no config at ${configPathOf(target)}`);

    return 1;
  }

  const declared = Object.keys(config.products ?? {});

  if (asked && !declared.includes(asked)) {
    console.error(`NO PRODUCT "${asked}" - config.json declares ${declared.join(', ') || 'none'}.`);

    return 1;
  }

  if (warm) {
    const server = await warm.server(config);
    const answer = await fetch(
      `${loopbackBaseOf(server.httpServer?.address() as AddressInfo)}${SYSTEM_PATH}${asked ? `?product=${encodeURIComponent(asked)}` : ''}`,
    );
    const body = (await answer.json()) as unknown;

    if (!answer.ok) {
      console.error(
        `design-explore: ${(body as { error?: string }).error ?? `system listing answered ${answer.status}`}`,
      );

      return 1;
    }

    console.log(JSON.stringify(body, null, 2));

    return 0;
  }

  const listedNames = asked ? [asked] : declared;
  const checker = createSketchChecker();
  const ruled = new Map(listedNames.map((name) => [name, checker.rules({ target, product: name })]));

  ruled.forEach((problems) => void problems.catch(() => undefined));

  try {
    const vite = await createDesignServer({ target, config, listen: false });

    try {
      const products = await listSystem({
        target,
        system: createSystemModules({ target, config }),
        products: listedNames,
        load: ({ file, product }) => vite.ssrLoadModule(productModuleIdOf({ file, product })),
        problemsOf: (name, product) =>
          (ruled.get(name) ?? Promise.reject(new Error('not asked'))).catch(() => ruleProblemsOf(product)),
      });

      console.log(JSON.stringify(products, null, 2));

      return 0;
    } finally {
      await vite.close();
    }
  } finally {
    await checker.close();
  }
};
