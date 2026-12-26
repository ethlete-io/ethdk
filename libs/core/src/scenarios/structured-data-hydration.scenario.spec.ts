import {
  ApplicationRef,
  Component,
  destroyPlatform,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { bootstrapApplication, provideClientHydration, ɵBrowserDomAdapter } from '@angular/platform-browser';
import { provideServerRendering, renderApplication, ɵDominoAdapter } from '@angular/platform-server';
import { applyStructuredDataBinding, JsonLD } from '../index';

type StructuredData = JsonLD.WithContext<JsonLD.Thing>;

const schema = (type: string, name: string) =>
  ({ '@context': 'https://schema.org', '@type': type, name }) as StructuredData;

const names = () =>
  Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
    (script) => JSON.parse(script.textContent ?? '').name,
  );

const page = signal<StructuredData | null>(null);
const product = signal<StructuredData | null>(null);

@Component({ selector: 'et-scenario-structured-data', template: '<p>Page</p>' })
class PageComponent {
  constructor() {
    applyStructuredDataBinding(page);
    applyStructuredDataBinding(product);
  }
}

@Component({ selector: 'et-scenario-structured-data', template: '<p>Page</p>' })
class ProductOnlyComponent {
  constructor() {
    applyStructuredDataBinding(product);
  }
}

const HOST = '<et-scenario-structured-data></et-scenario-structured-data>';

const renderOnServer = async () => {
  ɵDominoAdapter.makeCurrent();

  try {
    const html = await renderApplication(
      (context) =>
        bootstrapApplication(
          PageComponent,
          { providers: [provideServerRendering(), provideZonelessChangeDetection(), provideClientHydration()] },
          context,
        ),
      { document: `<html><head></head><body>${HOST}</body></html>`, url: '/' },
    );

    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  } finally {
    destroyPlatform();
    ɵBrowserDomAdapter.makeCurrent();
  }
};

const bootOnClient = async (component: Type<unknown> = PageComponent): Promise<ApplicationRef> => {
  const app = await bootstrapApplication(component, {
    providers: [provideZonelessChangeDetection(), provideClientHydration()],
  });

  await app.whenStable();

  return app;
};

describe('scenario: structured data of a server-rendered page', () => {
  beforeEach(() => {
    page.set(schema('WebPage', 'Teams'));
    product.set(schema('Product', 'Shirt'));
  });

  afterEach(() => {
    destroyPlatform();
    document.body.innerHTML = '';
  });

  it('holds each block once after hydration and removes it with its owner', async () => {
    await renderOnServer();
    expect(names()).toEqual(['Teams', 'Shirt']);

    const app = await bootOnClient();

    expect(names()).toEqual(['Teams', 'Shirt']);

    app.destroy();

    expect(names()).toEqual([]);
  });

  it('replaces a block whose data differs on the client', async () => {
    await renderOnServer();
    product.set(schema('Product', 'Shoe'));

    const app = await bootOnClient();

    expect(names()).toEqual(['Teams', 'Shoe']);

    app.destroy();
  });

  it('replaces a block whose data arrives after hydration', async () => {
    await renderOnServer();
    product.set(null);

    const app = await bootOnClient();

    product.set(schema('Product', 'Shirt'));
    await app.whenStable();

    expect(names()).toEqual(['Teams', 'Shirt']);

    app.destroy();
  });

  it('keeps the block of a part that is not hydrated yet', async () => {
    await renderOnServer();

    const app = await bootOnClient(ProductOnlyComponent);

    expect(names()).toEqual(['Teams', 'Shirt']);

    app.destroy();
  });
});
