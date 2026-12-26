import { Component, destroyPlatform, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication, ɵBrowserDomAdapter } from '@angular/platform-browser';
import { provideServerRendering, renderApplication, ɵDominoAdapter } from '@angular/platform-server';
import { RichTextViewerComponent } from './rich-text-viewer.component';

@Component({
  selector: 'et-server-page',
  template: `<et-rich-text-viewer [value]="BODY" valueFormat="html" />`,
  imports: [RichTextViewerComponent],
})
class PageComponent {
  protected readonly BODY =
    '<p style="text-align: center; color: #ff0000" onclick="x()">Styled</p><script>x()</script><table><tr><td colspan="2">Cell</td></tr></table>';
}

const renderOnServer = async () => {
  ɵDominoAdapter.makeCurrent();
  vi.stubGlobal('DOMParser', undefined);

  try {
    return await renderApplication(
      (context) =>
        bootstrapApplication(
          PageComponent,
          { providers: [provideZonelessChangeDetection(), provideServerRendering()] },
          context,
        ),
      { document: '<html><head></head><body><et-server-page></et-server-page></body></html>', url: '/' },
    );
  } finally {
    vi.unstubAllGlobals();
    destroyPlatform();
    ɵBrowserDomAdapter.makeCurrent();
  }
};

describe('RichTextViewerComponent on the server', () => {
  it('renders an HTML value with its styles and without its scripts', async () => {
    const page = await renderOnServer();
    const viewer = /<et-rich-text-viewer[^>]*>([\s\S]*)<\/et-rich-text-viewer>/.exec(page)?.[1] ?? '';

    expect(viewer).toMatch(/<p style="[^"]*text-align: ?center[^"]*">Styled<\/p>/);
    expect(viewer).toMatch(/color: ?(?:#ff0000|rgb\(255, 0, 0\))/);
    expect(viewer).toContain('<td colspan="2">Cell</td>');
    expect(viewer).not.toMatch(/onclick|script|data-et-paste-style/);
  });
});
