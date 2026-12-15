import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser } from '@playwright/test';

const entry = fileURLToPath(new URL('./clipped-content.ts', import.meta.url));
let browser: Browser;
let script = '';

before(async () => {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'clipped',
  });
  script = outputFiles[0]?.text ?? '';
  browser = await chromium.launch();
});

after(async () => {
  await browser.close();
});

const strip = (overflow: string) => `
<style>body{margin:0}</style><div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px">
    <div style="display:flex;gap:8px;overflow-x:${overflow};width:390px">
      <div style="flex:none;width:200px;height:40px">Action</div>
      <div style="flex:none;width:200px;height:40px">Sci-Fi</div>
      <div style="flex:none;width:200px;height:40px">Animation</div>
    </div>
  </main>
</div>`;

const factsOf = async (html: string, ownPart = '') => {
  const page = await browser.newPage();
  try {
    await page.setContent(html);
    await page.addScriptTag({ content: script });
    return await page.evaluate(
      (selector) =>
        (
          window as unknown as {
            clipped: {
              layoutFactsOf: (
                r: HTMLElement,
                scope: { frame: HTMLElement; ownPart?: string },
              ) => { kind: string; label: string; colourTheme?: string }[];
            };
          }
        ).clipped
          .layoutFactsOf(document.getElementById('root') as HTMLElement, {
            frame: document.getElementById('frame') as HTMLElement,
            ownPart: selector,
          })
          .map(({ kind, label, colourTheme }) => `${kind}:${label}${colourTheme ? `:${colourTheme}` : ''}`),
      ownPart,
    );
  } finally {
    await page.close();
  }
};

test('low contrast text reports the nearest rendered colour theme class', async () => {
  const html = `<div id="frame"><main id="root" style="background:white;color:#777">
    <div class="et-color--warning"><et-badge class="et-color--success"><span>Fertig</span></et-badge></div>
    <div class="et-color-interactive"><span>Offen</span></div>
  </main></div>`;

  assert.deepEqual(await factsOf(html), [
    'contrast:span "Fertig" 4.4:1 (braucht 4.5:1):et-color--success',
    'contrast:span "Offen" 4.4:1 (braucht 4.5:1)',
  ]);
});

test('a horizontal scroller reports nothing for children past its edge', async () => {
  assert.deepEqual(await factsOf(strip('auto')), []);
  assert.deepEqual(await factsOf(strip('scroll')), []);
});

test('overflow hidden reports the children nobody can scroll to', async () => {
  const facts = await factsOf(strip('hidden'));

  assert.deepEqual(facts, ['cut:div > div "Animation" bei 390px, abgeschnitten vom Rand der Zelle um 226px']);
});

test('a scroller wider than the root still reports its cut children', async () => {
  const wide = strip('auto').replace('width:390px">\n      <div', 'width:600px">\n      <div');

  assert.ok((await factsOf(wide)).length > 0);
});

const segmentStrip = `
<style>body{margin:0;font:16px sans-serif}.track{display:flex;width:304px;overflow-x:auto;overflow-y:hidden}
.buttons{display:grid;grid-auto-flow:column;grid-auto-columns:max-content;gap:2px;padding:3px;flex:1 0 auto}
.segment{display:flex;padding:4px 14px;white-space:nowrap}.label{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px;padding:0 43px;box-sizing:border-box">
    <div class="track"><div class="buttons">
      <span class="segment"><span class="label">Stadtrad</span></span>
      <span class="segment"><span class="label">E-Bike</span></span>
      <span class="segment"><span class="label">Rennrad</span></span>
      <span class="segment"><span class="label">Kinderrad</span></span>
    </div></div>
  </main>
</div>`;

test('a text cut mid-word at the edge of a scroller at rest reports a scroll hint (radwerk-6 Rad-Typ strip)', async () => {
  const facts = await factsOf(segmentStrip);

  assert.deepEqual(facts, [
    'scroll:div.track > div.buttons > span.segment > span.label "Kinderrad" bei 390px, abgeschnitten von div.track (overflow: auto hidden) um 41px',
  ]);
});

test('a single-line ellipsis names the original text, visible prefix and cell width', async () => {
  const html = `
<div id="frame" style="width:390px;transform:scale(.75)">
  <main id="root" style="width:390px">
    <span style="display:block;width:7.1ch;padding:0 1ch;font:16px monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Kinderrad</span>
  </main>
</div>`;

  assert.deepEqual(await factsOf(html), ['ellipsis:span "Kinderrad" → "Kinder…" bei 390px']);
  assert.deepEqual(await factsOf(html.replace('Kinderrad', 'Kinder<!-- -->rad')), [
    'ellipsis:span "Kinderrad" bei 390px',
  ]);
});

const slide = `
<style>body{margin:0}.slide{flex:none;width:320px;height:200px;position:relative;overflow:hidden}
.copy{position:absolute;left:20px;top:0}.art{display:block;width:320px;height:40px;margin:0;white-space:nowrap;text-indent:290px}</style>
<div id="frame" style="width:320px;height:200px;position:relative">
  <main id="root" style="width:320px;height:200px">
    <div style="display:flex;overflow-x:auto;width:320px">
      <article class="slide"><h2>Title</h2><div class="copy"><p class="art">Banner</p></div></article>
      <article class="slide"><h2>Title</h2><div class="copy"><p class="art">Banner</p></div></article>
    </div>
  </main>
</div>`;

test('a cut element is named by path, cell width, clipper and overhang', async () => {
  const facts = await factsOf(slide);

  assert.deepEqual(facts, [
    'cut:article.slide:nth-child(1) > div.copy > p.art "Banner" bei 320px, abgeschnitten von article.slide:nth-child(1) (overflow: hidden) um 20px',
    'cut:article.slide:nth-child(2) > div.copy > p.art "Banner" bei 320px, abgeschnitten von article.slide:nth-child(2) (overflow: hidden) um 20px',
  ]);
});

const bleed = (leaf: string) => `
<style>body{margin:0}.slide{flex:none;width:320px;height:200px;position:relative;overflow:hidden}
.copy{position:absolute;left:20px;top:0}.art{display:block;width:320px;height:40px}</style>
<div id="frame" style="width:320px;height:200px;position:relative">
  <main id="root" style="width:320px;height:200px">
    <article class="slide"><div class="copy">${leaf}</div></article>
  </main>
</div>`;

test('an image or a surface running past the cell edge is bleed and reports nothing', async () => {
  assert.deepEqual(await factsOf(bleed('<img class="art" alt="" width="320" height="40">')), []);
  assert.deepEqual(await factsOf(bleed('<div class="art" style="background:red"></div>')), []);
});

test('a text box running past the cell edge with its glyphs inside reports nothing', async () => {
  assert.deepEqual(await factsOf(bleed('<p class="art" style="margin:0">Hi</p>')), []);
});

const fadeIn = (rest: string) => `
<style>body{margin:0;background:#fff} .hero{color:#111;opacity:0.1;transition:opacity 400ms linear} .hero.on{opacity:${rest}}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px"><p class="hero" id="text">Recently added</p></main>
</div>`;

const contrastFactsMidFade = async (rest: string) => {
  const html =
    rest === 'script'
      ? fadeIn('1').replace('opacity:0.1;transition:opacity 400ms linear', 'opacity:var(--fade,0.1)')
      : fadeIn(rest);
  const page = await browser.newPage();
  try {
    await page.setContent(html);
    await page.addScriptTag({ content: script });
    return await page.evaluate(async (rest) => {
      const { layoutFactsOf, settledLayoutFacts$ } = (
        window as unknown as {
          clipped: {
            layoutFactsOf: (r: HTMLElement, scope: { frame: HTMLElement }) => { kind: string }[];
            settledLayoutFacts$: (
              r: HTMLElement,
              scope: { frame: HTMLElement },
            ) => { subscribe: (next: (v: { kind: string }[]) => void) => void };
          };
        }
      ).clipped;
      const root = document.getElementById('root') as HTMLElement;
      const frame = document.getElementById('frame') as HTMLElement;
      const text = document.getElementById('text') as HTMLElement;
      text.getBoundingClientRect();
      if (rest === 'script') {
        const started = performance.now();
        const step = () => {
          const t = Math.min(1, (performance.now() - started) / 400);
          text.style.setProperty('--fade', String(0.1 + 0.9 * t));
          if (t < 1) requestAnimationFrame(step);
        };
        step();
      } else text.classList.add('on');
      const midFade = layoutFactsOf(root, { frame }).map(({ kind }) => kind);
      const settled = (
        await new Promise<{ kind: string }[]>((resolve) => settledLayoutFacts$(root, { frame }).subscribe(resolve))
      ).map(({ kind }) => kind);

      return { midFade, settled };
    }, rest);
  } finally {
    await page.close();
  }
};

test('a text fading in by an opacity transition measures at its resting opacity, not mid-fade', async () => {
  const { midFade, settled } = await contrastFactsMidFade('1');

  assert.ok(midFade.includes('contrast'), 'the unsettled read sees the low contrast of the fade');
  assert.deepEqual(settled, []);
});

test('a text that rests faint after its transition still warns', async () => {
  const { settled } = await contrastFactsMidFade('0.3');

  assert.ok(settled.includes('contrast'));
});

test('a text faded by a script-driven opacity measures after the drawing stops changing', async () => {
  const { midFade, settled } = await contrastFactsMidFade('script');

  assert.ok(midFade.includes('contrast'), 'the unsettled read sees the low contrast of the fade');
  assert.deepEqual(settled, []);
});

const scrollFade = (rest: string) => `
<style>body{margin:0;background:#fff}
@keyframes fade{0%{opacity:1}50%{opacity:0.1}100%{opacity:${rest}}}
#root{timeline-scope:--slides}
.slides{display:flex;overflow-x:auto;width:390px;scroll-timeline:--slides x}
.slides>div{flex:none;width:390px;height:40px}
.hero{color:#111;animation:fade linear both;animation-timeline:--slides}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px">
    <p class="hero" id="text">Recently added</p>
    <div class="slides" id="slides"><div></div><div></div></div>
  </main>
</div>`;

const contrastFactsMidScroll = async (rest: string) => {
  const page = await browser.newPage();
  try {
    await page.setContent(scrollFade(rest));
    await page.addScriptTag({ content: script });
    return await page.evaluate(async () => {
      const { layoutFactsOf, settledLayoutFacts$ } = (
        window as unknown as {
          clipped: {
            layoutFactsOf: (r: HTMLElement, scope: { frame: HTMLElement }) => { kind: string }[];
            settledLayoutFacts$: (
              r: HTMLElement,
              scope: { frame: HTMLElement },
            ) => { subscribe: (next: (v: { kind: string }[]) => void) => void };
          };
        }
      ).clipped;
      const root = document.getElementById('root') as HTMLElement;
      const frame = document.getElementById('frame') as HTMLElement;
      const slides = document.getElementById('slides') as HTMLElement;
      const end = slides.scrollWidth - slides.clientWidth;
      const started = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - started) / 600);
        slides.scrollLeft = end * t;
        if (t < 1) requestAnimationFrame(step);
      };
      await new Promise((done) => requestAnimationFrame(done));
      step();
      await new Promise((done) => setTimeout(done, 250));
      const midScroll = layoutFactsOf(root, { frame }).map(({ kind }) => kind);
      const settled = (
        await new Promise<{ kind: string }[]>((resolve) => settledLayoutFacts$(root, { frame }).subscribe(resolve))
      ).map(({ kind }) => kind);

      return { midScroll, settled, scrolled: slides.scrollLeft === end };
    });
  } finally {
    await page.close();
  }
};

test('a text faded by a scroll timeline measures after the scroll comes to rest, not mid-scroll', async () => {
  const { midScroll, settled, scrolled } = await contrastFactsMidScroll('1');

  assert.ok(midScroll.includes('contrast'), 'the unsettled read sees the low contrast of the fade');
  assert.deepEqual(settled, []);
  assert.ok(scrolled, 'the settled read came after the scroll ended');
});

test('a text that rests faint after its scroll timeline still warns', async () => {
  const { settled } = await contrastFactsMidScroll('0.3');

  assert.ok(settled.includes('contrast'));
});

const filledBadge = (onColor: string) => `
<style>body{margin:0}et-badge{display:inline-flex;padding:2px 8px;font-size:12px;background:rgb(236,106,76);color:${onColor}}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px"><et-badge variant="filled">Neu</et-badge></main>
</div>`;

test('a text whose colour is too light for its own fill warns', async () => {
  const facts = (await factsOf(filledBadge('rgb(255,235,230)'))).filter((fact) => !fact.startsWith('small:'));

  assert.equal(facts.length, 1);
  assert.match(facts[0] ?? '', /^contrast:/);
});

test('a text whose colour reads on its own fill reports nothing', async () => {
  assert.deepEqual(
    (await factsOf(filledBadge('rgb(27,13,17)'))).filter((fact) => !fact.startsWith('small:')),
    [],
  );
});

const fills = (percent: number) => `
<style>body{margin:0}.track{display:block;width:100px;height:3px;background:#999}.fill{display:block;height:100%;background:red;width:${percent}%}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px"><div style="padding-left:290px"><span class="track"><span class="fill"></span></span></div></main>
</div>`;

test('a percent fill inside its narrow track reports nothing', async () => {
  assert.deepEqual(await factsOf(fills(100)), []);
});

test('a percent fill wider than its track and the cell is a surface and reports nothing', async () => {
  assert.deepEqual(await factsOf(fills(140)), []);
});

const siblings = `
<style>body{margin:0}et-hero,et-row{display:block;width:390px}et-hero{height:40px}</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px">
    <et-hero><span style="display:block;margin-left:380px;width:60px;height:20px;white-space:nowrap">Hero</span></et-hero>
    <et-row><span style="display:block;width:60px;height:20px">Row</span></et-row>
  </main>
</div>`;

test('a view of one part lists only the findings inside that part', async () => {
  assert.equal((await factsOf(siblings)).length, 1);
  assert.deepEqual(await factsOf(siblings, 'et-row'), []);
  assert.equal((await factsOf(siblings, 'et-hero')).length, 1);
});

const segmentedCss = ['segmented-button-group', 'segmented-button']
  .map((name) =>
    readFileSync(
      fileURLToPath(
        new URL(
          `../../../../libs/components/src/lib/forms/selection-list/segmented-button-group/${name}.component.css`,
          import.meta.url,
        ),
      ),
      'utf8',
    ),
  )
  .join('\n');

const segments = (fill: string) => `
<style>${segmentedCss}</style>
<style>
  body{margin:0;background:rgb(255 255 255)}
  #frame{--et-surface-text:rgb(23 23 23);--et-surface-text-muted:rgb(82 82 82);--et-surface-tint:rgb(82 82 82);--et-tone-fill:${fill};--et-tone-on-fill:rgb(255 255 255)}
</style>
<div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px">
    <et-segmented-button-group class="et-segmented-button-group" role="radiogroup">
      <div class="et-segmented-button-group-buttons">
        <et-segmented-button class="et-segmented-button" role="radio" aria-checked="true">
          <div class="et-segmented-button-bg"></div><span class="et-segmented-button-label">Alle</span>
        </et-segmented-button>
        <et-segmented-button class="et-segmented-button" role="radio" aria-checked="false">
          <div class="et-segmented-button-bg"></div><span class="et-segmented-button-label">Neu</span>
        </et-segmented-button>
      </div>
    </et-segmented-button-group>
  </main>
</div>`;

test('a selected segment measures its text on the fill layer painted behind it, not on the track', async () => {
  assert.deepEqual(await factsOf(segments('rgb(23 23 23)')), []);
});

test('a selected segment whose fill layer is as light as its text still warns', async () => {
  assert.deepEqual(await factsOf(segments('rgb(240 240 240)')), ['contrast:span "Alle" 1.1:1 (braucht 4.5:1)']);
});

test('text under 14px is reported with its computed size, body text and hidden text are not', async () => {
  const html = `<style>body{margin:0}</style><div id="frame" style="width:390px;height:300px"><main id="root">
    <span style="font-size:10px">Offen</span><span style="font-size:10px">Offen</span>
    <span style="font-size:13px">Titel</span><et-badge><span style="font-size:11px">Neu</span></et-badge><p style="font-size:15px">Fließtext</p>
    <span style="font-size:8px;visibility:hidden">Versteckt</span></main></div>`;

  assert.deepEqual(
    (await factsOf(html)).filter((fact) => fact.startsWith('small:')),
    ['small:span "Offen" 10px', 'small:span "Offen" 10px', 'small:span "Titel" 13px', 'small:et-badge "Neu" 11px'],
  );
});
