import { Component, getDebugNode } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { injectColorThemes, injectSurfaceThemes } from '@ethlete/core';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { THEMES } from '../themes';
import { appConfig } from './app.config';
import { AboutDialogComponent } from './design-parts/about-dialog/about-dialog.component';
import { injectStudioMenuDialogs } from './design-parts/studio-menu/studio-menu-dialogs';

vi.mock('../host/window', () => ({ provideWindowChrome: () => [] }));
vi.mock('../host/about', () => ({ studioVersion$: () => of('1.0.0'), openHelp$: () => of(undefined) }));

@Component({ template: '' })
class DialogHostComponent {
  public dialogs = injectStudioMenuDialogs();
}

describe('appConfig themes', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: appConfig.providers }));

  it('registers exactly one default colour theme, Studio own', () => {
    const themes = TestBed.runInInjectionContext(() => injectColorThemes());
    const defaults = themes.filter((theme) => theme.isDefault).map((theme) => theme.name);

    expect(defaults).toEqual([THEMES.find((theme) => theme.isDefault)?.name]);
  });

  it('registers exactly one default surface theme', () => {
    const themes = TestBed.runInInjectionContext(() => injectSurfaceThemes());

    expect(themes.filter((theme) => theme.isDefault)).toHaveLength(1);
  });
});

describe('appConfig overlays', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: appConfig.providers }));
  afterEach(() => document.querySelectorAll('ethlete-about-dialog').forEach((node) => node.remove()));

  it('opens a modal dialog with the overlay scroll blocker, so the page behind it does not scroll', async () => {
    const warn = vi.spyOn(console, 'warn');
    const fixture = TestBed.createComponent(DialogHostComponent);

    document.body.appendChild(fixture.nativeElement);
    fixture.componentInstance.dialogs.about();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const dialog = document.querySelector('ethlete-about-dialog');

      expect(dialog && getDebugNode(dialog)?.componentInstance).toBeInstanceOf(AboutDialogComponent);
    });

    expect(warn.mock.calls.flat().filter((line) => String(line).startsWith('[Overlay]'))).toEqual([]);
  });
});
