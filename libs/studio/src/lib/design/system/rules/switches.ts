import { Problem } from '../problem';
import { ResolvedProduct } from '../resolve-product';
import { impossibleOf, switchesOf } from '../sketch/part-definition';
import { switchCombinationsOf } from '../switch-combinations';

export const THEME_TYPES = ['default', 'error', 'success', 'warning', 'surface'] as const;

const COLOR_SWITCHES = ['color', 'colour', 'theme'];

/**
 * A part whose `switches` or `impossible` are not written as literals, whose `impossible` entry names an unknown switch
 * or value or gives no reason, or whose colour switch lists a theme name instead of a theme type.
 */
export const switchProblemsOf = (product: ResolvedProduct): Problem[] =>
  product.parts.flatMap((part) => {
    const problem = (rule: string, message: string): Problem => ({ rule, file: part.file, message });
    const switches = switchesOf(part.source);
    const impossible = impossibleOf(part.source);

    if (switches === null) return [problem('SWITCH-LITERAL', 'switches must map each input to an array of literals')];
    if (impossible === null)
      return [problem('SWITCH-LITERAL', "impossible must be an array of { when: { … }, reason: '…' } literals")];

    const types: readonly unknown[] = THEME_TYPES;
    const colorNames = Object.entries(switches).flatMap(([name, values]) =>
      COLOR_SWITCHES.includes(name)
        ? values.filter((value) => !types.includes(value)).map((value) => [name, value])
        : [],
    );

    return [
      ...switchCombinationsOf({ switches, impossible }).problems.map((message) =>
        problem('SWITCH-IMPOSSIBLE', message),
      ),
      ...colorNames.map(([name, value]) =>
        problem(
          'SWITCH-COLOR-NAME',
          `switch "${name}" lists ${JSON.stringify(value)} - colour comes from the theme, so a switch lists only the ` +
            `theme types ${THEME_TYPES.join(', ')}; theme names belong to the app`,
        ),
      ),
    ];
  });
