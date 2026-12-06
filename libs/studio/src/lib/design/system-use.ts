import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';
import { callsRootOf, DESIGN_DIR } from './design-config';

/** The values of `CallStage` in `design/define-call.ts`; a spec keeps the two lists equal. */
export const CALL_STAGES = ['themes', 'ci', 'wireframe', 'component', 'element', 'page', 'prototype', 'sketch'];

const STAGES_ON_THE_SYSTEM = new Set(['element', 'page', 'prototype']);

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

/** Whether a variant of the call imports anything from its project's design system. */
export const drawsFromSystem = (options: { target: string; slug: string }) => {
  const { target, slug } = options;
  const project = slug.split('/')[0] ?? '';
  const system = resolve(target, DESIGN_DIR, 'system', project);
  const folder = resolve(callsRootOf(target), slug);

  if (!existsSync(folder)) return false;

  return readdirSync(folder)
    .filter((name) => /^variant-.*\.ts$/.test(name))
    .some((name) =>
      [...readFileSync(resolve(folder, name), 'utf8').matchAll(SPECIFIER)]
        .map((match) => match[1] ?? '')
        .filter((specifier) => specifier.startsWith('.'))
        .some((specifier) => {
          const inside = relative(system, resolve(dirname(resolve(folder, name)), specifier));

          return !inside.startsWith('..') && !isAbsolute(inside);
        }),
    );
};

/** The warning for a call whose stage builds on the design system but draws nothing from it. */
export const systemWarningOf = (options: { target: string; slug: string; stage: string | null }) => {
  const { target, slug, stage } = options;

  if (!stage || !STAGES_ON_THE_SYSTEM.has(stage) || drawsFromSystem({ target, slug })) return null;

  return (
    `WARNING ${slug} is a ${stage} call but no variant imports from ` +
    `${DESIGN_DIR}/system/${slug.split('/')[0]}/ - it draws no design-system entry, so its parts ` +
    `may not match the system.`
  );
};

/** The warning for an inventory on a call that is no wireframe call. */
export const inventoryWarningOf = (options: { slug: string; stage: string | null; hasInventory: boolean }) => {
  const { slug, stage, hasInventory } = options;

  if (!hasInventory || stage === 'wireframe') return null;

  return `WARNING ${slug} has an inventory, but only a wireframe call takes one.`;
};

/** The problem with a call that declares no known stage and is no legacy call, or null. */
export const stageProblemOf = (options: { slug: string; stage: string | null; legacy: boolean }) => {
  const { slug, stage, legacy } = options;

  if (stage === null) {
    if (legacy) return null;

    return (
      `NO STAGE on ${slug} - set one of ${CALL_STAGES.join(', ')}. ` + `A quick exploration of an idea takes 'sketch'.`
    );
  }

  if (!CALL_STAGES.includes(stage)) return `BAD STAGE "${stage}" on ${slug} - use one of ${CALL_STAGES.join(', ')}.`;

  return null;
};
