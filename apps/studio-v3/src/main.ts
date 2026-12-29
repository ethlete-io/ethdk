import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication, REMOVE_STYLES_ON_COMPONENT_DESTROY } from '@angular/platform-browser';
import { GERMAN_TREE_LABELS, provideOverlay, provideTreeLabels } from '@ethlete/components';
import { provideColorScheme, provideColorThemesWithTailwind4, provideSurfaceThemesWithTailwind4 } from '@ethlete/core';
import { AppComponent } from './app/app.component';
import { SURFACE_THEMES } from './surface-themes';
import { THEMES } from './themes';
import './styles.css';
import './styles/sdk-properties.css';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideColorScheme({ mode: 'dark' }),
    provideOverlay(),
    // A style sheet that leaves with the last use of its component makes the browser style and lay out the whole page again.
    { provide: REMOVE_STYLES_ON_COMPONENT_DESTROY, useValue: false },
    provideTreeLabels(GERMAN_TREE_LABELS),
  ],
}).catch((error) => console.error(error));
