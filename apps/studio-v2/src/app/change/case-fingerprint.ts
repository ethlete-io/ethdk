import {
  ComponentRef,
  createComponent,
  CSP_NONCE,
  DOCUMENT,
  EnvironmentInjector,
  inject,
  RendererFactory2,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { STATE_INPUT } from '../axis-rows.mjs';
import { inputsOnly, SwitchValues } from '../direction-switches';
import { LoadedDirection } from '../direction-themes';
import { forceRenderedStyles, forceStyleElements } from '../forced-styles';
import { forceStateTarget } from '../state-target';
import { CASE_STATES, CaseInteraction, caseSelectorsOf, caseTargetsOf, forceCaseInteraction } from './case-interaction';
import { interactionDifferenceOf, renderFingerprintOf, RenderSnapshot, renderSnapshotOf } from './render-fingerprint';

export type CaseRender = {
  probe: HTMLElement;
  loaded: LoadedDirection;
  values: SwitchValues;
  width: number | null;
  scale?: Record<string, string>;
};

type MountedCase = { ref: ComponentRef<unknown>; probe: HTMLElement; scope: HTMLElement };

const injectCaseMount = () => {
  const environmentInjector = inject(EnvironmentInjector);
  const renderer = injectRenderer();
  const nonce = inject(CSP_NONCE, { optional: true });

  forceRenderedStyles(inject(RendererFactory2));

  const unmount = ({ ref, probe, scope }: MountedCase) => {
    ref.destroy();
    renderer.removeChild(probe, scope);
  };

  const mount = (
    { probe, loaded, values, width, scale }: CaseRender,
    mode: 'plain' | 'compare' | 'fit' = 'plain',
  ): MountedCase => {
    const compare = mode === 'compare';
    const fit = mode === 'fit';
    const scope = renderer.createElement('div');

    if (fit && width === null) {
      renderer.setStyle(scope, { width: 'max-content' });
      renderer.setAttribute(scope, 'data-sk-measure-case', '');
    }
    if (width !== null) renderer.setStyle(scope, { width: `${width}px`, containerType: 'inline-size' });
    for (const [name, value] of Object.entries(scale ?? {})) renderer.setCssProperty(scope, name, value);

    if (loaded.themeStyles || compare) {
      const style = renderer.createElement('style');

      if (nonce) renderer.setAttribute(style, 'nonce', nonce);
      renderer.setTextContent(
        style,
        [
          loaded.themeStyles,
          compare ? '@scope { :scope, *, *::before, *::after { transition: none !important; } }' : null,
        ].join('\n'),
      );
      renderer.appendChild(scope, style);
    }
    renderer.appendChild(probe, scope);

    const mounted = {
      ref: createComponent(loaded.type, { environmentInjector, elementInjector: loaded.injector }),
      probe,
      scope,
    };

    try {
      const root = elementOf(mounted);

      for (const [key, value] of Object.entries(inputsOnly(loaded.type, values))) mounted.ref.setInput(key, value);
      renderer.appendChild(scope, root);
      mounted.ref.changeDetectorRef.detectChanges();

      if (compare) forceStyleElements(root);
      if (compare && loaded.stateTarget && STATE_INPUT in values)
        forceStateTarget(root, {
          target: loaded.stateTarget,
          owners: loaded.stateOwners,
          state: values[STATE_INPUT],
          renderer: renderer.renderer,
        });
    } catch (error) {
      unmount(mounted);
      throw error;
    }

    return mounted;
  };

  return { mount, unmount };
};

const elementOf = ({ ref }: MountedCase): Element => ref.location.nativeElement;

/** Returns a function that renders one case of a loaded direction off screen under `probe` and fingerprints it. */
export const injectCaseFingerprint = () => {
  const { mount, unmount } = injectCaseMount();

  return (render: CaseRender) => {
    const mounted = mount(render);

    try {
      return renderFingerprintOf(elementOf(mounted), 'plain');
    } finally {
      unmount(mounted);
    }
  };
};

/**
 * Returns a function that fingerprints many cases at once: it renders every case before it reads any style, so the
 * page recalculates its styles once instead of once per case.
 */
export const injectCaseFingerprints = () => {
  const { mount, unmount } = injectCaseMount();

  return (renders: readonly CaseRender[]) => {
    const mounted: MountedCase[] = [];

    try {
      for (const render of renders) mounted.push(mount(render));

      return mounted.map((item) => renderFingerprintOf(elementOf(item), 'plain'));
    } finally {
      mounted.forEach(unmount);
    }
  };
};

/** Returns a function that renders every case at the width its content takes, off screen, and reads that width in px. */
export const injectCaseWidths = () => {
  const { mount, unmount } = injectCaseMount();

  return (renders: readonly CaseRender[]) => {
    const mounted: MountedCase[] = [];

    try {
      for (const render of renders) mounted.push(mount(render, 'fit'));

      return mounted.map(({ scope }) => Math.ceil(scope.getBoundingClientRect().width));
    } finally {
      mounted.forEach(unmount);
    }
  };
};

export const injectCompareCaseRenders = () => {
  const { mount, unmount } = injectCaseMount();
  const { renderer } = injectRenderer();
  const document = inject(DOCUMENT);

  const differenceOf = ({
    root,
    rest,
    interaction,
  }: {
    root: Element;
    rest: RenderSnapshot;
    interaction: CaseInteraction;
  }) => {
    const reset = forceCaseInteraction({ root, interaction, renderer });

    try {
      return interactionDifferenceOf(rest, renderSnapshotOf(root));
    } finally {
      reset();
    }
  };

  const compareInteractions = ({
    before,
    after,
    rest,
    selectors,
  }: {
    before: Element;
    after: Element;
    rest: [RenderSnapshot, RenderSnapshot];
    selectors: ReturnType<typeof caseSelectorsOf>;
  }) => {
    const beforeTargets = caseTargetsOf(before, selectors);
    const afterTargets = caseTargetsOf(after, selectors);
    const changed: CaseInteraction[] = [];

    for (const state of CASE_STATES) {
      const targets = new Map(
        [...beforeTargets[state], ...afterTargets[state]].map((target) => [target.path.join('.'), target]),
      );
      const seen = new Set<string>();

      for (const target of targets.values()) {
        const interaction = { ...target, state };
        const old = JSON.stringify(differenceOf({ root: before, rest: rest[0], interaction }));
        const next = JSON.stringify(differenceOf({ root: after, rest: rest[1], interaction }));
        const pair = JSON.stringify([old, next]);

        if (old === next || seen.has(pair)) continue;
        seen.add(pair);
        changed.push(interaction);
      }
    }

    return changed;
  };

  return (pairs: readonly (readonly [CaseRender, CaseRender])[]) => {
    const mounted: MountedCase[] = [];

    try {
      const roots = pairs.map(([before, after]) => {
        const left = mount(before, 'compare');
        mounted.push(left);
        const right = mount(after, 'compare');
        mounted.push(right);

        return {
          before: elementOf(left),
          after: elementOf(right),
          explicit: STATE_INPUT in before.values || STATE_INPUT in after.values,
        };
      });

      const selectors = caseSelectorsOf(document);

      return roots.map(({ before, after, explicit }) => {
        const rest: [RenderSnapshot, RenderSnapshot] = [renderSnapshotOf(before), renderSnapshotOf(after)];

        return {
          changed: JSON.stringify(rest[0]) !== JSON.stringify(rest[1]),
          interactions: explicit ? [] : compareInteractions({ before, after, rest, selectors }),
        };
      });
    } finally {
      mounted.forEach(unmount);
    }
  };
};
