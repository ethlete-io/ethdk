/// <reference types="vite/client" />
import { afterNextRender, Component, DOCUMENT, ElementRef, inject, ViewEncapsulation } from '@angular/core';
import { provideOverlay } from '@ethlete/components';
import {
  provideColorThemesWithTailwind4,
  ProvideSurfaceDirective,
  provideSurfaceThemesWithTailwind4,
  setInputSignal,
} from '@ethlete/core';
import { applicationConfig, componentWrapperDecorator, moduleMetadata, type Preview } from '@storybook/angular';
import cdkStyles from '../src/styles/cdk.css?inline';
import { SURFACE_THEMES } from '../src/surface-themes';
import { THEMES } from '../src/themes';

const STORYBOOK_ROOT_SELECTOR = 'ethlete-sb-root';

/**
 * Opt this document into the VirtualKeyboard API when the story URL asks for it (`&vk=1`), so the
 * keyboard-aware components (the rich text editor's docked toolbar) can be checked on a device against
 * `env(keyboard-inset-*)` - the browser's own keyboard geometry - instead of viewport arithmetic.
 *
 * Behind a flag rather than always on, for two reasons: opting in also turns off the browser's
 * scroll-the-focused-field-into-view (that becomes the page's job), and leaving it off keeps the
 * default, harder path - which is what most apps run - the one stories are verified against. It only
 * has an effect when the story is opened directly (`/iframe.html?id=…`), since the API belongs to the
 * top-level document, not to Storybook's preview iframe inside the manager.
 */
const maybeEnableVirtualKeyboardOverlay = () => {
  if (!new URLSearchParams(location.search).has('vk')) return;

  const virtualKeyboard = (navigator as Navigator & { virtualKeyboard?: { overlaysContent: boolean } }).virtualKeyboard;

  if (virtualKeyboard) virtualKeyboard.overlaysContent = true;
};

maybeEnableVirtualKeyboardOverlay();

const syncStorybookDocumentStyles = (documentRef: Document, rootElement?: HTMLElement | null) => {
  const hostElement = rootElement ?? documentRef.querySelector(STORYBOOK_ROOT_SELECTOR);

  if (!(hostElement instanceof HTMLElement)) {
    return;
  }

  const styles = getComputedStyle(hostElement);
  const background = styles.getPropertyValue('--et-surface-background').trim();
  const color = styles.getPropertyValue('--et-surface-text').trim();

  if (background) {
    if (documentRef.documentElement.style.background !== background) {
      documentRef.documentElement.style.background = background;
    }
  }

  if (color) {
    if (documentRef.documentElement.style.color !== color) {
      documentRef.documentElement.style.color = color;
    }
  }

  if (documentRef.documentElement.style.colorScheme !== 'dark') {
    documentRef.documentElement.style.colorScheme = 'dark';
  }
};

const customViewports = {
  sm: {
    name: 'SM',
    styles: {
      width: '640px',
      height: '480px',
    },
  },
  md: {
    name: 'MD',
    styles: {
      width: '768px',
      height: '576px',
    },
  },
  lg: {
    name: 'LG',
    styles: {
      width: '1024px',
      height: '960px',
    },
  },
  xl: {
    name: 'XL',
    styles: {
      width: '1280px',
      height: '1024px',
    },
  },
  '2xl': {
    name: '2XL',
    styles: {
      width: '1536px',
      height: '1280px',
    },
  },
  iPhoneSE: {
    name: 'iPhone SE',
    styles: {
      width: '375px',
      height: '667px',
    },
  },
  iPhone12Pro: {
    name: 'iPhone 12 Pro',
    styles: {
      width: '390px',
      height: '844px',
    },
  },
  iPadMini: {
    name: 'iPad Mini',
    styles: {
      width: '768px',
      height: '1024px',
    },
  },
  iPadAir: {
    name: 'iPad Air',
    styles: {
      width: '820px',
      height: '1180px',
    },
  },
};

@Component({
  selector: 'ethlete-sb-root',
  template: '<ng-content />',
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [ProvideSurfaceDirective],
  host: {
    style: 'display: contents',
  },
})
class StorybookRootComponent {
  private provideSurface = inject(ProvideSurfaceDirective);
  private document = inject(DOCUMENT);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    setInputSignal(this.provideSurface.surface, 'dark');

    afterNextRender(() => {
      syncStorybookDocumentStyles(this.document, this.elementRef.nativeElement);
    });
  }
}

const mountCdkStyles = () => {
  const style = document.createElement('style');
  style.textContent = cdkStyles;
  document.head.prepend(style);

  return () => style.remove();
};

const preview: Preview = {
  beforeEach: ({ title }) => (title.startsWith('CDK/') ? mountCdkStyles() : undefined),

  parameters: {
    options: {
      // @ts-expect-error cant use types here
      storySort: (a, b) => {
        // Always put "Overview" first in any folder
        if (a.title.endsWith('/Overview')) return -1;
        if (b.title.endsWith('/Overview')) return 1;

        // Otherwise sort alphabetically
        return a.title.localeCompare(b.title);
      },
    },
    viewport: { viewports: customViewports },
    backgrounds: {
      default: 'dark',
      values: [
        {
          name: 'dark',
          value: '#333',
        },
      ],
    },
  },

  decorators: [
    applicationConfig({
      providers: [
        ...provideColorThemesWithTailwind4(THEMES),
        ...provideSurfaceThemesWithTailwind4(SURFACE_THEMES),
        // an app calls this at bootstrap; without it no story locks the page behind a modal overlay
        ...provideOverlay(),
      ],
    }),
    moduleMetadata({
      imports: [StorybookRootComponent],
    }),
    componentWrapperDecorator((story) => `<ethlete-sb-root>${story}</ethlete-sb-root>`),
  ],
  tags: ['autodocs'],
};

export default preview;
