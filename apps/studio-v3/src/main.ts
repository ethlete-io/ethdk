import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { GERMAN_TREE_LABELS, provideOverlay, provideTreeLabels } from '@ethlete/components';
import { provideColorScheme, provideColorThemesWithTailwind4, provideSurfaceThemesWithTailwind4 } from '@ethlete/core';
import { AppComponent } from './app/app.component';
import { SURFACE_THEMES } from './surface-themes';
import { THEMES } from './themes';
import './styles.css';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideColorScheme({ mode: 'dark' }),
    provideOverlay(),
    provideTreeLabels(GERMAN_TREE_LABELS),
  ],
}).catch((error) => console.error(error));
