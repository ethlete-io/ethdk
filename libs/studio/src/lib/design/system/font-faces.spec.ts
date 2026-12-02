// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FONT_FACES_SCRIPT } from './font-faces';

class FakeFontFace {
  status = 'unloaded';

  constructor(
    public family: string,
    public source: string,
  ) {}

  async load() {
    this.status = 'loading';

    if (this.source.includes('@assets')) {
      this.status = 'error';
      throw new Error('404 Not Found');
    }

    if (this.source.includes('slow.woff2')) {
      await new Promise((resolve) => setTimeout(resolve, 6000));
    }

    this.status = 'loaded';

    return this;
  }
}

class CSSFontFaceRule {
  constructor(private readonly descriptors: Record<string, string>) {}

  get style() {
    return { getPropertyValue: (name: string) => this.descriptors[name] ?? '' };
  }
}

const problemsOf = (rules: object[]) => {
  vi.stubGlobal('FontFace', FakeFontFace);
  vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ href: null, cssRules: rules }] as never);

  return new Function(`return ${FONT_FACES_SCRIPT}`)() as Promise<{ rule: string; detail: string }[]>;
};

describe('FONT_FACES_SCRIPT', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('immediately names the family and source of a face whose request returns 404', async () => {
    vi.useFakeTimers();

    const problems = await problemsOf([
      new CSSFontFaceRule({ 'font-family': '"Roboto"', src: 'url("@assets/fonts/roboto.woff2") format("woff2")' }),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]?.rule).toBe('FONT-FACE');
    expect(problems[0]?.detail).toContain('"Roboto"');
    expect(problems[0]?.detail).toContain('@assets/fonts/roboto.woff2');
    expect(problems[0]?.detail).toContain('FontFace status error');
  });

  it('passes a face that is still loading after five seconds', async () => {
    vi.useFakeTimers();

    const face = new CSSFontFaceRule({ 'font-family': 'Inter', src: 'url("/fonts/slow.woff2")' });
    const problems = problemsOf([face]);

    await vi.advanceTimersByTimeAsync(6000);

    expect(await problems).toEqual([]);
  });

  it('passes a face that loads, also inside a layer', async () => {
    const face = new CSSFontFaceRule({ 'font-family': 'Inter', src: 'url("/@fs/x/inter.woff2")' });

    expect(await problemsOf([{ cssRules: [face] }])).toEqual([]);
  });
});
