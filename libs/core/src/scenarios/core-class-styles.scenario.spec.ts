import {
  Component,
  destroyPlatform,
  ElementRef,
  provideZonelessChangeDetection,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideServerRendering, renderApplication, ɵDominoAdapter } from '@angular/platform-server';
import { bootstrapApplication, ɵBrowserDomAdapter } from '@angular/platform-browser';
import { AnimatedLifecycleDirective, useCursorDragScroll } from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-lifecycle-panel',
  template: `<p>Panel</p>`,
  hostDirectives: [AnimatedLifecycleDirective],
})
class LifecyclePanelComponent {}

@Component({
  selector: 'et-scenario-drag-track',
  template: `<div #track></div>`,
})
class DragTrackComponent {
  track = viewChild.required<ElementRef<HTMLElement>>('track');
  drag = useCursorDragScroll(this.track, { canScroll: signal(true) });
}

@Component({
  selector: 'et-scenario-server-page',
  imports: [LifecyclePanelComponent, DragTrackComponent],
  template: `<et-scenario-lifecycle-panel /><et-scenario-drag-track />`,
})
class ServerPageComponent {}

describe('classes core sets are styled by core alone', () => {
  const scenario = useScenario();

  const mountedStyles = () =>
    Array.from(document.querySelectorAll('.et-style-manager > *'), (element) => element.localName);

  it('mounts the et-force-invisible rules once for every animated lifecycle host', () => {
    const s = scenario();

    TestBed.createComponent(LifecyclePanelComponent);
    TestBed.createComponent(LifecyclePanelComponent);
    s.tick();

    expect(mountedStyles().filter((name) => name === 'et-force-invisible-styles')).toHaveLength(1);
  });

  it('mounts the drag scroll rules once for every dragged track', () => {
    const s = scenario();

    TestBed.createComponent(DragTrackComponent);
    TestBed.createComponent(DragTrackComponent);
    s.tick();

    expect(mountedStyles().filter((name) => name === 'et-cursor-drag-scroll-styles')).toHaveLength(1);
  });
});

describe('classes core sets on a server-rendered page', () => {
  it('mounts their rules during the server render', async () => {
    ɵDominoAdapter.makeCurrent();

    try {
      const html = await renderApplication(
        (context) =>
          bootstrapApplication(
            ServerPageComponent,
            { providers: [provideServerRendering(), provideZonelessChangeDetection()] },
            context,
          ),
        {
          document: '<html><head></head><body><et-scenario-server-page></et-scenario-server-page></body></html>',
          url: '/',
        },
      );

      expect(html).toContain('class="et-force-invisible"');
      expect(html).toContain('<et-force-invisible-styles');
      expect(html).toContain('<et-cursor-drag-scroll-styles');
    } finally {
      destroyPlatform();
      ɵBrowserDomAdapter.makeCurrent();
    }
  });
});
