import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { VariantCellComponent } from './variant-cell.component';

@Component({
  selector: 'ethlete-variant-cell-host',
  imports: [VariantCellComponent],
  template: `<ethlete-variant-cell [loading]="busy" [width]="200" [height]="50" state="rest"
    ><div data-shot></div
  ></ethlete-variant-cell>`,
})
class HostComponent {
  protected busy = true;
}

const setup = async (inputs: Record<string, unknown>) => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });

  const fixture = TestBed.createComponent(VariantCellComponent);

  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
};

describe('VariantCellComponent', () => {
  it('draws the cut hint on each edge the crop cuts and on no other edge (B1094)', async () => {
    const cell = await setup({ state: 'winter', width: 200, height: 100, crop: 'scale(2)', cut: ['top', 'left'] });
    const edges = [...cell.querySelectorAll<HTMLElement>('[data-sk-frame] [data-sk-cut]')];

    expect(edges.map((edge) => edge.dataset['skCut'])).toEqual(['top', 'left']);
    expect(edges.every((edge) => edge.classList.contains('border-dashed'))).toBe(true);
  });

  it('draws no cut hint on a frame that shows the whole picture (B1094)', async () => {
    const cell = await setup({ state: 'winter', width: 200, height: 100 });

    expect(cell.querySelector('[data-sk-cut]')).toBeNull();
  });

  // Tom's B1213 decision: the sketch frame edge is the design edge.
  it('draws no ring around the frame, so its box is the box of the scaled design (B1213)', async () => {
    const cell = await setup({ state: 'series-season', width: 170, height: 300, scale: 0.5 });
    const frame = cell.querySelector<HTMLElement>('[data-sk-frame]');

    expect(frame?.style.width).toBe('85px');
    expect(frame?.style.height).toBe('150px');
    expect([...(frame?.classList ?? [])].filter((name) => name.startsWith('after:'))).toEqual([]);
  });

  it('shows the state name and sizes the frame by the scale', async () => {
    const cell = await setup({ state: 'hover-focus-visible', width: 300, height: 90, scale: 0.4 });
    const frame = cell.querySelector<HTMLElement>('[data-sk-frame]');

    expect(cell.querySelector('[data-sk-label]')?.textContent).toContain('hover-focus-visible');
    expect(frame?.style.width).toBe('120px');
    expect(frame?.style.height).toBe('36px');
  });

  // The compare view shows only what differs; it renders no note about states that look the same.
  it('renders no note about states that look the same', async () => {
    const cell = await setup({ state: 'film', width: 168, height: 250, crop: 'scale(2)' });

    expect(cell.querySelector('[data-sk-same-as-rest], [data-sk-crop-stack], [data-sk-stack-states]')).toBeNull();
    expect(cell.querySelector('[data-sk-label]')?.textContent?.trim()).toBe('film');
  });

  it('wraps the label row at the frame width, so the full state name and the chips stay visible', async () => {
    const cell = await setup({
      state: 'default · phone',
      width: 300,
      height: 90,
      scale: 0.2,
    });
    const row = cell.querySelector<HTMLElement>('[data-sk-label]');

    expect(row?.classList.contains('flex-wrap')).toBe(true);
    expect(row?.classList.contains('whitespace-nowrap')).toBe(false);
    expect(cell.querySelector('[data-sk-label-text]')?.classList.contains('wrap-anywhere')).toBe(true);
    expect(row?.classList.contains('overflow-hidden')).toBe(false);
    expect(cell.querySelector('[data-sk-label-text]')?.classList.contains('truncate')).toBe(false);
  });

  // The human decided Studio does not show the changed badge or the first-change line.
  it('draws no changed badge and no first-change line on a changed cell', async () => {
    const cell = await setup({ state: 'rest-hover', changed: 'b', width: 200, height: 50 });

    expect(cell.textContent).not.toContain('geändert');
    expect(cell.textContent).not.toContain('erste Änderung');
    expect(cell.querySelector('[data-sk-changed-mark], [data-sk-first-change]')).toBeNull();
  });

  it('dims an unchanged state and reads unverändert', async () => {
    const cell = await setup({ state: 'rest', same: true, width: 200, height: 50 });

    expect(cell.querySelector('[data-sk-label]')?.textContent).toContain('rest · unverändert');
    expect(cell.querySelector('[data-sk-frame]')?.classList.contains('opacity-50')).toBe(true);
  });

  it('marks the selected frame without a selection outline', async () => {
    const cell = await setup({ state: 'a', selected: true, width: 200, height: 50 });

    expect(cell.querySelector('[data-sk-frame]')?.getAttribute('data-selected')).toBe('');
    expect(cell.querySelector('[data-frame-border]')?.className).not.toContain('outline');
  });

  it('draws a crop mark on each changed area of a cropped cell', async () => {
    const cell = await setup({
      state: 'a',
      width: 200,
      height: 100,
      shown: 40,
      crop: 'scale(2)',
      marks: [
        { left: 1, top: 2, width: 30, height: 20 },
        { left: 60, top: 2, width: 30, height: 20 },
      ],
      scale: 0.5,
    });

    expect(cell.querySelector('[data-sk-frame]')?.hasAttribute('data-sk-cropped')).toBe(true);
    expect(cell.querySelectorAll('[data-sk-crop-mark]').length).toBe(2);
  });

  it('holds a maximize icon button inside the frame of a cropped cell that can show the whole screen', async () => {
    const cell = await setup({ state: 'a', width: 200, height: 100, crop: 'scale(2)', screen: 'crop' });
    const button = cell.querySelector<HTMLButtonElement>('[data-sk-frame] [data-sk-screen-toggle] button');

    expect(button?.getAttribute('aria-label')).toBe('Ganze Ansicht zeigen');
    expect(button?.getAttribute('data-sk-screen')).toBe('crop');
    expect(button?.textContent?.trim()).toBe('');
  });

  it('asks the host to switch the screen when the toggle is clicked', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(VariantCellComponent);
    fixture.componentRef.setInput('screen', 'whole');
    let toggled = 0;
    fixture.componentInstance.screenToggle.subscribe(() => toggled++);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-sk-screen-toggle] button',
    );

    expect(button?.getAttribute('aria-label')).toBe('Nur die Änderung zeigen');
    button?.click();
    expect(toggled).toBe(1);
  });

  it('draws no screen toggle on a cell that cannot switch', async () => {
    const cell = await setup({ state: 'a', width: 200, height: 100, crop: 'scale(2)' });

    expect(cell.querySelector('[data-sk-screen-toggle]')).toBeNull();
  });

  it('hides the label row when the labels are too small', async () => {
    const cell = await setup({ state: 'a', labelHidden: true, width: 100, height: 20 });

    expect(cell.querySelector('[data-sk-label]')?.classList.contains('hidden')).toBe(true);
  });

  it('shows an aria-busy box and the loading badge while keeping the projected shot mounted', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });

    const fixture = TestBed.createComponent(HostComponent);

    await fixture.whenStable();

    const cell = fixture.nativeElement as HTMLElement;

    expect(cell.querySelector('[data-loading][aria-busy="true"]')).not.toBeNull();
    expect(cell.querySelector('[data-loading-badge] et-spinner')).toBeNull();
    expect(cell.querySelector('[data-loading-badge]')?.textContent).toContain('Lädt');
    expect(cell.querySelector('[data-sk-label] [data-loading-badge]')).toBeNull();
    expect(cell.querySelector('[data-sk-frame]')?.contains(cell.querySelector('[data-loading-badge]'))).toBe(true);
    expect(cell.querySelector('[data-shot]')).not.toBeNull();
    expect(cell.querySelector('[data-shot]')?.parentElement?.classList.contains('invisible')).toBe(true);
  });

  it('shows no loading box or badge by default', async () => {
    const cell = await setup({ state: 'rest', width: 200, height: 50 });

    expect(cell.querySelector('[data-loading]')).toBeNull();
    expect(cell.querySelector('[data-loading-badge]')).toBeNull();
  });
});
