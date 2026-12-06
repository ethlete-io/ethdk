import { provideZonelessChangeDetection, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { injectOverlayManager } from '@ethlete/components';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { of } from 'rxjs';
import { THEMES } from '../../../themes';
import { AboutDialogComponent } from '../about-dialog/about-dialog.component';
import { AgentConnectDialogComponent } from '../agent-connect-dialog/agent-connect-dialog.component';
import { ShortcutsDialogComponent } from '../shortcuts-dialog/shortcuts-dialog.component';
import { DesignServerAction, DesignServerStatus, StudioMenuComponent } from './studio-menu.component';

const openMenu = async (options: {
  project: string;
  projects: string[];
  server?: DesignServerStatus;
  busy?: boolean;
  winter?: boolean;
}) => {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), provideColorThemesWithTailwind4(THEMES)],
  });

  const fixture = TestBed.createComponent(StudioMenuComponent);
  const events: string[] = [];

  const manager = TestBed.runInInjectionContext(() => injectOverlayManager());
  const open = manager.open.bind(manager);

  vi.spyOn(manager, 'open').mockImplementation(((component: Type<object>, config?: object) => {
    if (
      ![ShortcutsDialogComponent, AboutDialogComponent, AgentConnectDialogComponent].some(
        (stubbed) => stubbed === component,
      )
    ) {
      return open(component, config);
    }

    events.push(`opens:${component.name}`);
    return { afterClosed: () => of(undefined), close: () => undefined };
  }) as typeof manager.open);

  fixture.componentRef.setInput('project', options.project);
  fixture.componentRef.setInput('projects', options.projects);
  fixture.componentRef.setInput('server', options.server ?? 'running');
  fixture.componentRef.setInput('busy', options.busy ?? false);
  fixture.componentRef.setInput('winter', options.winter ?? false);
  fixture.componentRef.setInput('open', true);
  fixture.componentInstance.projectChange.subscribe((name: string) => events.push(`project:${name}`));
  fixture.componentInstance.openProject.subscribe(() => events.push('openProject'));
  fixture.componentInstance.serverAction.subscribe((action: DesignServerAction) => events.push(`server:${action}`));
  fixture.componentInstance.reload.subscribe(() => events.push('reload'));
  fixture.componentInstance.scanProjects.subscribe(() => events.push('scanProjects'));
  fixture.componentInstance.removeProject.subscribe(() => events.push('removeProject'));
  fixture.componentInstance.openHelp.subscribe(() => events.push('openHelp'));
  await fixture.whenStable();

  const rows = () =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], .et-menu-group-label')].map(
      (row) => row.textContent?.trim().replace(/\s+/g, ' '),
    );
  const row = (text: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')].find(
      (candidate) => candidate.textContent?.trim().replace(/\s+/g, ' ') === text,
    );
  const serverMenu = async () => {
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((candidate) => candidate.textContent?.trim().startsWith('Design-Server ·'))
      ?.click();
    await fixture.whenStable();
  };
  return { fixture, events, rows, row, serverMenu };
};

const dialogButton = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('ethlete-remove-project-dialog button')].find(
    (button) => button.textContent?.trim() === text,
  ) as HTMLElement;

describe('StudioMenuComponent', () => {
  it('lists the projects apart from the actions, the server as a submenu and removal last', async () => {
    const { rows } = await openMenu({ project: 'b', projects: ['a', 'b', 'c', 'd'] });

    expect(rows()).toEqual([
      'Projekt',
      'a',
      'b',
      'c',
      'd',
      'Projekt öffnen…',
      'Checkouts suchen…',
      'Design-Server · läuft',
      'Agent verbinden (MCP)',
      'Projekt entfernen',
      'Tastenkürzel',
      'Hilfe',
      'Über Studio',
    ]);
  });

  it('marks the removal as dangerous', async () => {
    const { row } = await openMenu({ project: 'b', projects: ['a', 'b'] });

    expect(row('Projekt entfernen')?.getAttribute('variant')).toBe('destructive');
  });

  it('opens the server rows in a submenu', async () => {
    const { fixture, rows, row } = await openMenu({ project: 'a', projects: ['a'] });

    row('Design-Server · läuft')?.click();
    await fixture.whenStable();

    expect(rows()).toContain('Neu laden');
    expect(rows()).toContain('Design-Server neu starten');
    expect(rows()).toContain('Design-Server stoppen');
  });

  describe('client runs', () => {
    const own = '/home/tom/dev/tomflix';
    const early = '/home/tom/dev/client-runs/2026-11-24-0056/tomflix';
    const late = '/home/tom/dev/client-runs/2026-11-24-1109/tomflix';

    it('keeps them out of the project list and names each run in a submenu', async () => {
      const { fixture, rows, row } = await openMenu({ project: own, projects: [early, own, late] });

      expect(rows().slice(0, 4)).toEqual(['Projekt', 'tomflix', 'Kunden-Läufe', 'Projekt öffnen…']);

      row('Kunden-Läufe')?.click();
      await fixture.whenStable();

      expect(rows()).toContain('tomflix24.11. 00:56');
      expect(rows()).toContain('tomflix24.11. 11:09');
    });

    it('emits the path of the run picked', async () => {
      const { fixture, events, row } = await openMenu({ project: own, projects: [early, own, late] });

      row('Kunden-Läufe')?.click();
      await fixture.whenStable();
      row('tomflix24.11. 11:09')?.click();
      await fixture.whenStable();

      expect(events).toEqual([`project:${late}`]);
    });
  });

  describe('two projects with the same folder name', () => {
    const run = '/home/tom/work/tomflix';
    const own = '/home/tom/dev/tomflix';

    const checked = () =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].map((item) =>
        item.getAttribute('aria-checked'),
      );

    it('checks only the shown one and tells them apart', async () => {
      const { rows } = await openMenu({ project: own, projects: [run, own] });

      expect(checked()).toEqual(['false', 'true']);
      expect(rows().slice(1, 3)).toEqual(['tomflixtom/work', 'tomflixtom/dev']);
    });

    it('emits the path of the one picked', async () => {
      const { fixture, events } = await openMenu({ project: own, projects: [run, own] });

      document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')[0]?.click();
      await fixture.whenStable();

      expect(events).toEqual([`project:${run}`]);
    });
  });

  it('names a stale server and offers the restart first', async () => {
    const { rows, serverMenu } = await openMenu({ project: 'a', projects: ['a'], server: 'stale' });

    await serverMenu();

    expect(rows().slice(-3)).toEqual(['Design-Server neu starten', 'Neu laden', 'Design-Server stoppen']);
  });

  it('names an outdated cli build and offers its rebuild first', async () => {
    const { fixture, events, rows, row, serverMenu } = await openMenu({
      project: 'a',
      projects: ['a'],
      server: 'cli-outdated',
    });

    expect(rows()).toContain('Design-Server · CLI-Build veraltet');

    await serverMenu();

    expect(rows().slice(-3)).toEqual(['CLI bauen und neu starten', 'Neu laden', 'Design-Server stoppen']);

    row('CLI bauen und neu starten')?.click();
    await fixture.whenStable();

    expect(events).toEqual(['server:rebuild']);
  });

  it('names a stopped server and offers no reload', async () => {
    const { rows, serverMenu } = await openMenu({ project: 'a', projects: ['a'], server: 'stopped' });

    await serverMenu();

    expect(rows()).toContain('Design-Server · gestoppt');
    expect(rows()).not.toContain('Neu laden');
  });

  it('emits the reload and the scan, and keeps the reload enabled while an action runs', async () => {
    const { fixture, events, row, serverMenu } = await openMenu({ project: 'a', projects: ['a'], busy: true });

    await serverMenu();

    expect(row('Neu laden')?.getAttribute('aria-disabled')).not.toBe('true');
    expect(row('Checkouts suchen…')?.getAttribute('aria-disabled')).toBe('true');
    row('Neu laden')?.click();
    await fixture.whenStable();

    expect(events).toEqual(['reload']);

    fixture.componentRef.setInput('busy', false);
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    row('Checkouts suchen…')?.click();

    expect(events).toEqual(['reload', 'scanProjects']);
  });

  it('disables the removal for the last project', async () => {
    const { row } = await openMenu({ project: 'a', projects: ['a'] });

    expect(row('Projekt entfernen')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('disables the removal while an action runs', async () => {
    const { row } = await openMenu({ project: 'a', projects: ['a', 'b'], busy: true });

    expect(row('Projekt entfernen')?.getAttribute('aria-disabled')).toBe('true');
  });

  // Removal without a confirm must fail: a click on the row alone never removes the root.
  it('does not remove the open project before the dialog is confirmed', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    row('Projekt entfernen')?.click();
    await fixture.whenStable();

    expect(events).toEqual([]);
    expect(document.body.textContent).toContain('a aus der Liste entfernen? Der Ordner bleibt.');
  });

  it('removes the open project once the dialog is confirmed', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    row('Projekt entfernen')?.click();
    await fixture.whenStable();
    dialogButton('Entfernen').click();
    await fixture.whenStable();

    expect(events).toEqual(['removeProject']);
  });

  it('keeps the project when the dialog is cancelled', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    row('Projekt entfernen')?.click();
    await fixture.whenStable();
    dialogButton('Abbrechen').click();
    await fixture.whenStable();

    expect(events).toEqual([]);
    expect(document.body.textContent).not.toContain('Der Ordner bleibt.');
  });

  it('checks the open project', async () => {
    const { row } = await openMenu({ project: 'b', projects: ['a', 'b'] });

    expect(row('b')?.getAttribute('aria-checked')).toBe('true');
    expect(row('a')?.getAttribute('aria-checked')).toBe('false');
  });

  it('draws a pressed project row with the shared press fill, also the open one', async () => {
    const { row } = await openMenu({ project: 'b', projects: ['a', 'b', 'c'] });

    for (const name of ['a', 'b', 'c']) {
      expect(row(name)?.classList).toContain('active:not-aria-disabled:bg-state-press');
    }
    expect(row('Projekt öffnen…')?.classList).not.toContain('active:not-aria-disabled:bg-state-press');
  });

  it('offers only the start while the server is stopped', async () => {
    const { row, serverMenu } = await openMenu({ project: 'a', projects: ['a'], server: 'stopped' });

    await serverMenu();

    expect(row('Design-Server starten')).toBeDefined();
    expect(row('Design-Server stoppen')).toBeUndefined();
  });

  it('emits another project and open project', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    row('b')?.click();
    await fixture.whenStable();
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    row('Projekt öffnen…')?.click();

    expect(events).toEqual(['project:b', 'openProject']);
  });

  it('emits a server action from the submenu', async () => {
    const { fixture, events, row, serverMenu } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    await serverMenu();
    row('Design-Server stoppen')?.click();
    await fixture.whenStable();

    expect(events).toEqual(['server:stop']);
  });

  it('emits nothing when the open project is chosen again', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a', 'b'] });

    row('a')?.click();
    await fixture.whenStable();

    expect(events).toEqual([]);
  });

  // Studio menu rows without a target are hidden.
  it('hides the rows without a target: no submenu, no Einstellungen', async () => {
    const { rows } = await openMenu({ project: 'a', projects: ['a'] });

    expect(rows()).not.toContain('Einstellungen');
    expect(rows()).not.toContain('Erscheinungsbild');
    expect(rows()).not.toContain('Kunden-Läufe');
    expect(document.querySelectorAll('[aria-haspopup="menu"][role="menuitem"]')).toHaveLength(1);
  });

  it('opens the dialogs and emits help, also while an action runs', async () => {
    const { fixture, events, row } = await openMenu({ project: 'a', projects: ['a'], busy: true });

    for (const label of ['Tastenkürzel', 'Hilfe', 'Über Studio']) {
      fixture.componentInstance.open.set(true);
      await fixture.whenStable();
      expect(row(label)?.getAttribute('aria-disabled')).not.toBe('true');
      row(label)?.click();
      await fixture.whenStable();
    }

    await vi.waitFor(() =>
      expect(events).toEqual(['opens:ShortcutsDialogComponent', 'openHelp', 'opens:AboutDialogComponent']),
    );
  });

  it('opens the agent dialog from the row under the design server, also while an action runs', async () => {
    const { fixture, events, row, rows } = await openMenu({ project: 'a', projects: ['a'], busy: true });
    const all = rows();

    expect(all[all.indexOf('Agent verbinden (MCP)') - 1]).toBe('Design-Server · läuft');
    expect(row('Agent verbinden (MCP)')?.getAttribute('aria-disabled')).not.toBe('true');
    row('Agent verbinden (MCP)')?.click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(events).toEqual(['opens:AgentConnectDialogComponent']));
  });

  it('closes with Escape', async () => {
    const { fixture } = await openMenu({ project: 'a', projects: ['a'] });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('keeps the mark with blinking eyes in the busy tile and disables every action row', async () => {
    const { fixture, events, row, serverMenu } = await openMenu({
      project: 'b',
      projects: ['a', 'b', 'c'],
      busy: true,
    });
    const root = (fixture.nativeElement as HTMLElement).querySelector('[etMenu]');
    const trigger = root?.querySelector('button');

    row('a')?.click();
    row('Projekt öffnen…')?.click();
    await serverMenu();
    row('Design-Server neu starten')?.click();
    await fixture.whenStable();

    expect(trigger?.getAttribute('aria-busy')).toBe('true');
    expect(trigger?.disabled).toBe(false);
    expect(trigger?.querySelector('et-spinner')).toBeNull();
    expect(trigger?.querySelector('svg[viewBox="0 0 32 32"] rect')).not.toBeNull();
    const morph = trigger?.querySelector('[data-studio-busy-morph]');
    expect(morph?.querySelectorAll('svg > g > path')).toHaveLength(3);
    expect(morph?.querySelectorAll('animate[attributeName="d"]')).toHaveLength(9);
    expect(morph?.querySelectorAll('animate[repeatCount="indefinite"]')).toHaveLength(3);
    expect(morph?.querySelector('animate')?.getAttribute('dur')).toBe('1.1s');
    expect(morph?.getAttribute('class')).toContain('motion-reduce:hidden');
    expect(trigger?.querySelector('svg:not([data-et-drawing])')?.getAttribute('class')).toContain('motion-safe:hidden');
    expect(morph?.querySelector('svg rect')?.getAttribute('fill')).toBe('var(--st-tile)');
    expect(row('a')?.getAttribute('aria-disabled')).toBe('true');
    expect(row('b')?.getAttribute('aria-disabled')).not.toBe('true');
    expect(row('Projekt öffnen…')?.getAttribute('aria-disabled')).toBe('true');
    expect(row('Design-Server stoppen')?.getAttribute('aria-disabled')).toBe('true');
    expect(events).toEqual([]);
  });

  it('shows the mark and no busy flag while idle', async () => {
    const { fixture } = await openMenu({ project: 'a', projects: ['a'] });
    const root = (fixture.nativeElement as HTMLElement).querySelector('[etMenu]');
    const trigger = root?.querySelector('button');

    expect(trigger?.hasAttribute('aria-busy')).toBe(false);
    expect(trigger?.querySelector('et-spinner')).toBeNull();
    expect(trigger?.querySelectorAll('svg path')).toHaveLength(1);
    expect(trigger?.querySelector('svg path')?.getAttribute('fill-rule')).toBe('evenodd');
    expect(trigger?.querySelector('[data-studio-busy-morph]')).toBeNull();
    expect(trigger?.querySelector('animate')).toBeNull();
  });

  it('caps the idle mark with snow and lets five flakes fall in winter, held still with reduced motion', async () => {
    const { fixture } = await openMenu({ project: 'a', projects: ['a'], winter: true });
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('[etMenu] button');
    const flakes = trigger?.querySelector('[data-studio-snow-flakes]');

    expect(trigger?.querySelector('[data-studio-snow-cap]')?.getAttribute('fill')).toBe('var(--st-snow, #fff)');
    expect(flakes?.querySelectorAll('circle.motion-reduce\\:hidden animate[repeatCount="indefinite"]')).toHaveLength(
      10,
    );
    expect(flakes?.querySelectorAll('circle.motion-safe\\:hidden')).toHaveLength(5);
    expect(flakes?.querySelector('animate')?.getAttribute('dur')).toBe('2.6s');
  });

  describe('leaving busy', () => {
    const beginElement = vi.fn();

    beforeEach(() => {
      beginElement.mockClear();
      Object.defineProperty(SVGElement.prototype, 'beginElement', { value: beginElement, configurable: true });
    });

    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(SVGElement.prototype, 'beginElement');
    });

    it('starts the exit at the next loop boundary and shows the idle mark once it is done', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
      const { fixture } = await openMenu({ project: 'a', projects: ['a'], busy: true });
      const trigger = (fixture.nativeElement as HTMLElement).querySelector('[etMenu] button');
      const loop = trigger?.querySelector(
        '[data-studio-busy-morph] animate[attributeName="d"][repeatCount="indefinite"]',
      );

      fixture.componentRef.setInput('busy', false);
      await fixture.whenStable();

      expect(beginElement).not.toHaveBeenCalled();
      expect(trigger?.querySelector('[data-studio-busy-morph]')).not.toBeNull();

      loop?.dispatchEvent(new Event('repeatEvent'));
      expect(beginElement).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1500);
      await fixture.whenStable();

      expect(trigger?.querySelector('[data-studio-busy-morph]')).toBeNull();
      expect(trigger?.querySelectorAll('svg path')).toHaveLength(1);
    });

    it('keeps the same five ambient flake nodes from idle through busy and back', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
      const { fixture } = await openMenu({ project: 'a', projects: ['a'], winter: true });
      const trigger = (fixture.nativeElement as HTMLElement).querySelector('[etMenu] button')!;
      const ambientFlakes = () => [
        ...trigger.querySelectorAll('[data-studio-snow-flakes] circle.motion-reduce\\:hidden'),
      ];
      const svg = trigger.querySelector('svg');
      const flakes = ambientFlakes();

      expect(flakes).toHaveLength(5);

      fixture.componentRef.setInput('busy', true);
      await fixture.whenStable();

      const busyFlakes = ambientFlakes();
      expect(busyFlakes).toHaveLength(5);
      busyFlakes.forEach((flake, index) => expect(flake).toBe(flakes[index]));
      expect(trigger.querySelectorAll('svg')).toHaveLength(1);
      expect(trigger.querySelector('svg')).toBe(svg);

      const enter = trigger.querySelector('[data-studio-busy-morph] animate[id$="enter"]');
      expect(enter?.getAttribute('begin')).toBe('indefinite');
      expect(beginElement.mock.contexts).toEqual([enter]);

      fixture.componentRef.setInput('busy', false);
      await fixture.whenStable();
      trigger
        .querySelector('[data-studio-busy-morph] animate[attributeName="d"][repeatCount="indefinite"]')
        ?.dispatchEvent(new Event('repeatEvent'));
      vi.advanceTimersByTime(4100);
      await fixture.whenStable();

      expect(trigger.querySelector('[data-studio-busy-morph]')).toBeNull();
      const idleFlakes = ambientFlakes();
      expect(idleFlakes).toHaveLength(5);
      idleFlakes.forEach((flake, index) => expect(flake).toBe(flakes[index]));
      expect(trigger.querySelector('svg')).toBe(svg);
    });

    it('starts the winter exit on the body loop and keeps the morph through the cap rebuild', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
      const { fixture } = await openMenu({ project: 'a', projects: ['a'], busy: true, winter: true });
      const trigger = (fixture.nativeElement as HTMLElement).querySelector('[etMenu] button');
      const morph = trigger?.querySelector('[data-studio-busy-morph]');
      const loop = morph?.querySelector('animate[attributeName="d"][repeatCount="indefinite"]');
      const flakeLoop = trigger?.querySelector('circle > animate[attributeName="cy"][repeatCount="indefinite"]');
      expect(flakeLoop).toBeTruthy();
      beginElement.mockClear();

      fixture.componentRef.setInput('busy', false);
      await fixture.whenStable();

      flakeLoop?.dispatchEvent(new Event('repeatEvent'));
      expect(beginElement).not.toHaveBeenCalled();
      loop?.dispatchEvent(new Event('beginEvent'));
      expect(beginElement).toHaveBeenCalledTimes(1);
      expect(beginElement.mock.contexts).toEqual([morph?.querySelector('animate[id$="exit"]')]);

      vi.advanceTimersByTime(4099);
      await fixture.whenStable();

      expect(trigger?.querySelector('[data-studio-busy-morph]')).toBe(morph);

      vi.advanceTimersByTime(1);
      await fixture.whenStable();

      expect(trigger?.querySelector('[data-studio-busy-morph]')).toBeNull();
      expect(trigger?.querySelector('[data-studio-snow-cap]')).not.toBeNull();
    });

    it('keeps the busy mark when busy returns before the exit starts', async () => {
      const { fixture } = await openMenu({ project: 'a', projects: ['a'], busy: true });
      const trigger = (fixture.nativeElement as HTMLElement).querySelector('[etMenu] button');
      const loop = trigger?.querySelector(
        '[data-studio-busy-morph] animate[attributeName="d"][repeatCount="indefinite"]',
      );

      fixture.componentRef.setInput('busy', false);
      await fixture.whenStable();
      fixture.componentRef.setInput('busy', true);
      await fixture.whenStable();
      loop?.dispatchEvent(new Event('repeatEvent'));

      expect(beginElement).not.toHaveBeenCalled();
      expect(trigger?.querySelector('[data-studio-busy-morph]')).not.toBeNull();
    });
  });
});
