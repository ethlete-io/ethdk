import { ComponentRef, createComponent, CSP_NONCE, EnvironmentInjector, inject } from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { inputsOnly, SwitchValues } from '../direction-switches';
import { LoadedDirection } from '../direction-themes';
import { renderFingerprintOf } from './render-fingerprint';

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

  const unmount = ({ ref, probe, scope }: MountedCase) => {
    ref.destroy();
    renderer.removeChild(probe, scope);
  };

  const mount = ({ probe, loaded, values, width, scale }: CaseRender): MountedCase => {
    const scope = renderer.createElement('div');

    if (width !== null) renderer.setStyle(scope, { width: `${width}px`, containerType: 'inline-size' });
    for (const [name, value] of Object.entries(scale ?? {})) renderer.setCssProperty(scope, name, value);

    if (loaded.themeStyles) {
      const style = renderer.createElement('style');

      if (nonce) renderer.setAttribute(style, 'nonce', nonce);
      renderer.setTextContent(style, loaded.themeStyles);
      renderer.appendChild(scope, style);
    }
    renderer.appendChild(probe, scope);

    const mounted = {
      ref: createComponent(loaded.type, { environmentInjector, elementInjector: loaded.injector }),
      probe,
      scope,
    };

    try {
      for (const [key, value] of Object.entries(inputsOnly(loaded.type, values))) mounted.ref.setInput(key, value);
      renderer.appendChild(scope, mounted.ref.location.nativeElement);
      mounted.ref.changeDetectorRef.detectChanges();
    } catch (error) {
      unmount(mounted);
      throw error;
    }

    return mounted;
  };

  return { mount, unmount };
};

/** Returns a function that renders one case of a loaded direction off screen under `probe` and fingerprints it. */
export const injectCaseFingerprint = () => {
  const { mount, unmount } = injectCaseMount();

  return (render: CaseRender) => {
    const mounted = mount(render);

    try {
      return renderFingerprintOf(mounted.ref.location.nativeElement);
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

      return mounted.map(({ ref }) => renderFingerprintOf(ref.location.nativeElement));
    } finally {
      mounted.forEach(unmount);
    }
  };
};
