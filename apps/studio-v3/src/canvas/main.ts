import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideColorScheme, provideColorThemesWithTailwind4, provideSurfaceThemesWithTailwind4 } from '@ethlete/core';
import { SURFACE_THEMES } from '../surface-themes';
import { THEMES } from '../themes';
import { CanvasFramesComponent } from './canvas-frames.component';
import { provideCanvasErrorHandler } from './design-frames';
import { provideDesignRenderers } from './design-renderers';
import './canvas.css';
import './design-tailwind.css';

bootstrapApplication(CanvasFramesComponent, {
  providers: [
    provideZonelessChangeDetection(),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideColorScheme({ mode: 'dark' }),
    provideCanvasErrorHandler(),
    provideDesignRenderers(),
  ],
}).catch((error) => console.error(error));
