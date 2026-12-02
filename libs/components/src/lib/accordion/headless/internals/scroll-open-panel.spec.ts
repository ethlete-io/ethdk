import { scrollOpenPanel } from './scroll-open-panel';

const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top });

const setup = (options: { scrollPaddingTop?: string; header: [number, number]; panel: [number, number] }) => {
  document.documentElement.style.scrollPaddingTop = options.scrollPaddingTop ?? '';
  Object.defineProperty(document.documentElement, 'clientHeight', { value: 600, configurable: true });
  Object.defineProperty(document.documentElement, 'scrollTop', { value: 0, configurable: true, writable: true });
  const scrollTo = vi.fn();
  document.documentElement.scrollTo = scrollTo;

  const accordion = document.createElement('div');
  const header = document.createElement('button');
  const panel = document.createElement('div');
  document.body.append(accordion);
  header.getBoundingClientRect = () => rect(...options.header) as DOMRect;
  panel.getBoundingClientRect = () => rect(...options.panel) as DOMRect;

  scrollOpenPanel({ accordion, header, panel, reducedMotion: true });
  accordion.remove();

  return scrollTo;
};

describe('scrollOpenPanel', () => {
  afterEach(() => {
    document.documentElement.style.scrollPaddingTop = '';
  });

  it('scrolls a header below the viewport up to the top when the panel is long', () => {
    expect(setup({ header: [700, 740], panel: [740, 1500] })).toHaveBeenCalledWith({ top: 700, behavior: 'instant' });
  });

  it('stops the header below the scroller scroll-padding-top', () => {
    expect(setup({ scrollPaddingTop: '100px', header: [700, 740], panel: [740, 1500] })).toHaveBeenCalledWith({
      top: 600,
      behavior: 'instant',
    });
  });

  it('does not scroll when the header is below the inset and the panel start is in the viewport', () => {
    expect(setup({ scrollPaddingTop: '100px', header: [300, 340], panel: [340, 1500] })).not.toHaveBeenCalled();
  });

  it('stays put under the inset and scrolls once the panel start is off screen', () => {
    expect(setup({ scrollPaddingTop: '100px', header: [40, 80], panel: [80, 1500] })).not.toHaveBeenCalled();
    expect(setup({ scrollPaddingTop: '100px', header: [650, 690], panel: [690, 1500] })).toHaveBeenCalled();
  });
});
