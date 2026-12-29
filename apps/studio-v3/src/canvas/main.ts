import { DOCUMENT, inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideColorScheme,
  provideColorThemesWithTailwind4,
  provideLocale,
  provideSurfaceThemesWithTailwind4,
} from '@ethlete/core';
import { SURFACE_THEMES } from '../surface-themes';
import { THEMES } from '../themes';
import { CanvasFramesComponent } from './canvas-frames.component';
import { provideCanvasErrorHandler } from './design-frames';
import { provideDesignRenderers } from './design-renderers';
import { showPagesAsScrolled } from './frame-reveals';
import { installPageClocks } from './page-clock';
import { keepLateMoments, provideHookMoments } from './page-clock-sources';
import { watchPageTimers } from './page-rest';
import './canvas.css';
import '../styles/sdk-properties.css';
import { installPointerHold } from './pointer-hold';
import './design-tailwind.css';

installPointerHold(globalThis.window);
watchPageTimers();
installPageClocks();
keepLateMoments();
bootstrapApplication(CanvasFramesComponent, {
  providers: [
    provideZonelessChangeDetection(),
    provideHookMoments(),
    provideAppInitializer(() => showPagesAsScrolled(inject(DOCUMENT))),
    ...provideLocale(() => {
      const document = inject(DOCUMENT);

      return document.documentElement.lang;
    }),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideColorScheme({ mode: 'dark' }),
    provideCanvasErrorHandler(),
    provideDesignRenderers(),
  ],
}).catch((error) => console.error(error));
