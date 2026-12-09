import { createComponent, CSP_NONCE, EnvironmentInjector, inject } from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { inputsOnly, SwitchValues } from '../direction-switches';
import { LoadedDirection } from '../direction-themes';
import { renderFingerprintOf } from './render-fingerprint';

export type CaseRender = { probe: HTMLElement; loaded: LoadedDirection; values: SwitchValues; width: number | null };

/** Returns a function that renders one case of a loaded direction off screen under `probe` and fingerprints it. */
export const injectCaseFingerprint = () => {
  const environmentInjector = inject(EnvironmentInjector);
  const renderer = injectRenderer();
  const nonce = inject(CSP_NONCE, { optional: true });

  return ({ probe, loaded, values, width }: CaseRender) => {
    const scope = renderer.createElement('div');

    if (width !== null) renderer.setStyle(scope, { width: `${width}px`, containerType: 'inline-size' });

    if (loaded.themeStyles) {
      const style = renderer.createElement('style');

      if (nonce) renderer.setAttribute(style, 'nonce', nonce);
      renderer.setTextContent(style, loaded.themeStyles);
      renderer.appendChild(scope, style);
    }
    renderer.appendChild(probe, scope);

    const ref = createComponent(loaded.type, { environmentInjector, elementInjector: loaded.injector });

    try {
      for (const [key, value] of Object.entries(inputsOnly(loaded.type, values))) ref.setInput(key, value);
      renderer.appendChild(scope, ref.location.nativeElement);
      ref.changeDetectorRef.detectChanges();

      return renderFingerprintOf(ref.location.nativeElement);
    } finally {
      ref.destroy();
      renderer.removeChild(probe, scope);
    }
  };
};
