import { provideHttpClient, withFetch } from '@angular/common/http';
import { CSP_NONCE, DOCUMENT, inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideOverlay } from '@ethlete/components';
import { injectRenderer, provideColorThemesWithTailwind4, provideSurfaceThemesWithTailwind4 } from '@ethlete/core';
import { themeCss } from '@ethlete/core/design/theme-css';
import { AppComponent } from './app/app.component';
import { SURFACE_THEMES } from './surface-themes';
import { THEMES } from './themes';
import './styles.css';

// @ethlete/* may resolve to the project's own, older SDK (vite.config projectSdk), whose components read
// other token names than the static themes.css. Its layer sits below themes.css, so a name both define
// keeps the format the shell's utilities expect.
const provideShellThemeTokens = () =>
  provideAppInitializer(() => {
    const document = inject(DOCUMENT);
    const renderer = injectRenderer();
    const nonce = inject(CSP_NONCE, { optional: true });
    const style = renderer.createElement('style');

    if (nonce) renderer.setAttribute(style, 'nonce', nonce);
    renderer.setTextContent(
      style,
      `@layer sdk-tokens {\n${themeCss({ colorThemes: THEMES, surfaceThemes: SURFACE_THEMES })}\n}`,
    );
    renderer.appendChild(document.head, style);
  });

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch()),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideOverlay(),
    provideShellThemeTokens(),
  ],
}).catch((error) => console.error(error));
