import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideOverlay } from '@ethlete/components';
import { of } from 'rxjs';
import { injectStudioMenuDialogs } from '../studio-menu/studio-menu-dialogs';

vi.mock('../../../host/about', () => ({
  studioVersion$: () => of(''),
  openHelp$: () => of(undefined),
}));

const LONG_NAME = 'ein-sehr-langer-checkout-ordnername-ohne-leerzeichen-zum-umbrechen';

@Component({ template: `<button (click)="open()" type="button">open</button>` })
class HostComponent {
  public dialogs = injectStudioMenuDialogs();
  public confirmed = vi.fn();

  public open() {
    this.dialogs.confirmRemove(LONG_NAME, this.confirmed);
  }
}

const openRemove = async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideOverlay()] });

  const fixture = TestBed.createComponent(HostComponent);

  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();

  const opener = (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;

  opener.focus();
  opener.click();
  await fixture.whenStable();

  const dialog = () => document.querySelector<HTMLElement>('ethlete-remove-project-dialog');

  await vi.waitFor(() => expect(dialog()?.querySelectorAll('button')).toHaveLength(2));

  const buttonOf = (label: string) =>
    [...(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === label,
    );

  return { fixture, opener, dialog, buttonOf };
};

describe('RemoveProjectDialogComponent', () => {
  afterEach(() => document.querySelectorAll('ethlete-remove-project-dialog').forEach((node) => node.remove()));

  it('asks about the given project with a title, Abbrechen and Entfernen, and no close button', async () => {
    const { dialog, buttonOf } = await openRemove();
    const text = dialog()?.textContent?.replace(/\s+/g, ' ');

    expect(dialog()?.closest('[role="dialog"]')?.getAttribute('aria-label')).toBe('Projekt entfernen');
    expect(text).toContain(`${LONG_NAME} aus der Liste entfernen? Der Ordner bleibt.`);
    expect(buttonOf('Abbrechen')).toBeDefined();
    expect(buttonOf('Entfernen')).toBeDefined();
    expect(dialog()?.querySelectorAll('button')).toHaveLength(2);
  });

  it('confirms once on Entfernen and closes', async () => {
    const { fixture, buttonOf, dialog } = await openRemove();

    buttonOf('Entfernen')?.click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(fixture.componentInstance.confirmed).toHaveBeenCalledTimes(1);
  });

  it('closes on Abbrechen without confirming and returns focus to the opener', async () => {
    const { fixture, opener, buttonOf, dialog } = await openRemove();

    buttonOf('Abbrechen')?.click();
    await fixture.whenStable();

    await vi.waitFor(() => {
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(opener);
    });
    expect(fixture.componentInstance.confirmed).not.toHaveBeenCalled();
  });
});
