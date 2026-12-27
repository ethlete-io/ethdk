import { observedInClockOf } from './page-clock';

/* eslint-disable ethlete/no-dom-query -- the watched elements are the agent's own markup; no Angular query sees them */
const RESTING_PAGE = '[data-frame-key]:not([data-screen]) [data-frame-scroll]';
/** Room above and below for a page of any length; the sides stay, so what a row holds beside its edge is still out of sight. */
const WHOLE_PAGE = '1000000px 0px';

/** For a page on the canvas every place counts as scrolled to, as a finished picture shows it. Call it before a page is drawn. */
export const showPagesAsScrolled = ({ defaultView: win }: Document) => {
  if (!win) return;
  const Native = win.IntersectionObserver;

  win.IntersectionObserver = class extends Native {
    private report: IntersectionObserverCallback;
    private options: IntersectionObserverInit;
    private pages = new Map<Element, IntersectionObserver>();

    public constructor(
      ...[report, options = {}]: [report: IntersectionObserverCallback, options?: IntersectionObserverInit]
    ) {
      super(report, options);
      this.report = report;
      this.options = options;
    }

    public override observe(target: Element) {
      const page = target.closest(RESTING_PAGE);
      const { root } = this.options;
      if (!page || (root && root !== win.document && root !== page)) {
        super.observe(target);

        return;
      }
      const observer =
        this.pages.get(page) ??
        new Native((entries) => observedInClockOf(entries[0]?.target ?? page, () => this.report(entries, this)), {
          ...this.options,
          root: page,
          rootMargin: WHOLE_PAGE,
        });
      this.pages.set(page, observer);
      observer.observe(target);
    }

    public override unobserve(target: Element) {
      super.unobserve(target);
      for (const observer of this.pages.values()) observer.unobserve(target);
    }

    public override disconnect() {
      super.disconnect();
      for (const observer of this.pages.values()) observer.disconnect();
      this.pages.clear();
    }

    public override takeRecords() {
      return [...super.takeRecords(), ...[...this.pages.values()].flatMap((observer) => observer.takeRecords())];
    }
  };
};
