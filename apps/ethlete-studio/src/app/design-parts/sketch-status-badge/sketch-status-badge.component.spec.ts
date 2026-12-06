import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { THEMES } from '../../../themes';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';
import { SketchStatusBadgeComponent } from './sketch-status-badge.component';
import { SKETCH_STATUS_ICONS, SketchBadgeStatus } from '../../icons/sketch-status-icons';

const render = async (status: SketchBadgeStatus, note: string | null = null) => {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), ...provideColorThemesWithTailwind4(THEMES)],
  });

  const fixture = TestBed.createComponent(SketchStatusBadgeComponent);

  fixture.componentRef.setInput('status', status);
  fixture.componentRef.setInput('note', note);
  await fixture.whenStable();

  return { fixture, host: fixture.nativeElement as HTMLElement };
};

describe('SketchStatusBadgeComponent', () => {
  it.each(Object.keys(SKETCHES_LABELS.statusTip) as SketchBadgeStatus[])(
    'shows %s as an icon button with no text',
    async (status) => {
      const { host } = await render(status);
      const button = host.querySelector<HTMLElement>('[data-sk-status-button]');

      expect(button?.classList).toContain('et-icon-button');
      expect(button?.getAttribute('aria-label')).toBe(SKETCHES_LABELS.statusTip[status].label);
      expect(host.textContent?.trim()).toBe('');
      expect(host.querySelector('.rounded-full')).toBeNull();
    },
  );

  it.each(Object.keys(SKETCHES_LABELS.statusTip) as SketchBadgeStatus[])(
    'draws the %s icon through the SDK icon directive',
    async (status) => {
      const { host } = await render(status);
      const icon = host.querySelector<HTMLElement>('[data-sk-status-icon]');

      expect(icon?.classList).toContain('et-icon');
      expect(icon?.classList).toContain(`et-icon--${SKETCH_STATUS_ICONS[status].name}`);
      expect(icon?.querySelector('svg')).not.toBeNull();
    },
  );

  it('keeps the same button classes in every status, so the bar never changes width', async () => {
    const classes = new Set<string>();

    for (const status of Object.keys(SKETCHES_LABELS.statusTip) as SketchBadgeStatus[]) {
      TestBed.resetTestingModule();
      classes.add((await render(status)).host.querySelector('[data-sk-status-button]')?.className ?? '');
    }

    expect(classes.size).toBe(1);
  });

  it('hugs its icon button instead of filling the width of a block parent', async () => {
    const { host } = await render('waiting');
    const wrapper = host.querySelector<HTMLElement>('[data-sk-status]');

    expect(wrapper?.classList).toContain('inline-flex');
    expect(wrapper?.classList).not.toContain('flex');
  });

  it('opens a toggletip with the word, the detail and the note', async () => {
    const { fixture, host } = await render('paused', 'Wartet auf B1');

    host.querySelector<HTMLElement>('[data-sk-status-button]')?.click();
    await fixture.whenStable();

    const tip = document.querySelector('[data-sk-status-tip]')?.textContent ?? '';

    expect(tip).toContain(SKETCHES_LABELS.statusTip.paused.label);
    expect(tip).toContain(SKETCHES_LABELS.statusTip.paused.detail);
    expect(tip).toContain('Wartet auf B1');

    host.querySelector<HTMLElement>('[data-sk-status-button]')?.click();
    await fixture.whenStable();
  });

  it('puts only the failed badge in the error colour theme and autoMerge in success', async () => {
    const failed = (await render('failed')).host.querySelector('[data-sk-status]')?.className;

    TestBed.resetTestingModule();

    const autoMerge = (await render('autoMerge')).host.querySelector('[data-sk-status]')?.className;

    TestBed.resetTestingModule();

    const waiting = (await render('waiting')).host.querySelector('[data-sk-status]')?.className;

    expect(failed).toContain('et-color--');
    expect(autoMerge).toContain('et-color--success');
    expect(failed).not.toBe(autoMerge);
    expect(waiting).toContain('et-color--inherited');
  });
});
