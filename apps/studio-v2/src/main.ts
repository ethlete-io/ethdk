import { provideHttpClient, withFetch } from '@angular/common/http';
import { ErrorHandler, inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideOverlay } from '@ethlete/components';
import { provideColorThemesWithTailwind4, provideSurfaceThemesWithTailwind4 } from '@ethlete/core';
import { AppComponent } from './app/app.component';
import { SURFACE_THEMES } from './surface-themes';
import { THEMES } from './themes';
import { swapDrawingUtilitiesOnChange } from './app/drawing-utilities';
import { ViewLog, ViewLogErrorHandler } from './app/view-log';
import './styles.css';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch()),
    ...provideColorThemesWithTailwind4(THEMES),
    ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
    provideOverlay(),
    provideAppInitializer(() => inject(ViewLog).start()),
    provideAppInitializer(swapDrawingUtilitiesOnChange),
    { provide: ErrorHandler, useClass: ViewLogErrorHandler },
  ],
}).catch((error) => console.error(error));
