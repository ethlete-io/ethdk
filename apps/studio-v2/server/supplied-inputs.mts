import { namedPieceExportsOf } from './merged-parts.mts';

const escapedOf = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const tagOf = (selector: string) =>
  new RegExp(`<${escapedOf(selector)}(?=[\\s/>])((?:"[^"]*"|'[^']*'|[^>"'])*)>`, 'gu');
const BOUND_NAME = /\s\[\(?([A-Za-z_$][\w$]*)\)?\]\s*=/gu;
const PLAIN_NAME = /\s([A-Za-z_$][\w$]*)\s*=/gu;

/** The input names a host template sets on every `<selector …>` it draws, bound or plain. */
export const inputsBoundIn = (hostSource: string, selector: string) =>
  [...hostSource.matchAll(tagOf(selector))].flatMap(([, attributes = '']) => [
    ...[...attributes.matchAll(BOUND_NAME)].map(([, name = '']) => name),
    ...[...attributes.matchAll(PLAIN_NAME)].map(([, name = '']) => name),
  ]);

/** The required inputs of `piece` no switch, sample or user-page binding sets. */
export const unsuppliedInputsOf = (
  source: string,
  piece: string,
  required: readonly string[],
  supplied: { switchKeys: readonly string[]; sampleInputs?: readonly string[]; hostSources?: readonly string[] },
) => {
  const selector = namedPieceExportsOf(source).find(({ name }) => name === piece)?.selector ?? null;
  const bound = selector ? (supplied.hostSources ?? []).flatMap((host) => inputsBoundIn(host, selector)) : [];

  return required.filter(
    (name) => ![...supplied.switchKeys, ...(supplied.sampleInputs ?? []), ...bound].includes(name),
  );
};
