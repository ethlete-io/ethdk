import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { pngSizeOf } from './contact-sheet';
import { designMotion } from './motion-command';
import { keyframeTimesOf, unionOfBoxes } from './motion-shot';
import { DESIGN_DIR, readConfig } from './design-config';
import { createTestDesignServer } from './design-server.fixtures';
import { createPartShooter } from './shot';
import { createSystemModules } from './system/system-modules';

const STYLES = [
  ':root { --duration-long: 2s; --ease-enter: cubic-bezier(.42, 0, 1, 1); }',
  '.bar { width: 40px; height: 20px; background: rgb(0, 0, 0); transition: width 2000ms linear, background-color 1500ms ease-in; }',
  '.bar--open { width: 200px; }',
  '.bar--late { background: rgb(255, 0, 0); }',
  '@media (prefers-reduced-motion: reduce) { .bar { transition: background-color 1500ms ease-in; } }',
].join('\n');

const PART = `import { definePart, drawing } from '@design-system';

export default definePart({
  note: 'A fixture.',
  states: { closed: { open: false }, open: { open: true } },
  motions: {
    grow: {
      from: 'closed',
      to: 'open',
      at: [300],
      play: (ctx) => ctx.at(1000, () => document.querySelector('.bar')?.classList.add('bar--late')),
    },
  },
  render: (state) =>
    drawing({ body: '<div class="bar' + (state.open ? ' bar--open' : '') + '"></div>', styles: ${JSON.stringify(STYLES)} }),
});
`;

const POP_STYLES = [
  '.dot { width: 40px; height: 20px; transform-origin: left top; transition: transform 1000ms linear; }',
  '.dot--open { transform: scale(3); }',
].join('\n');

const POP = `import { definePart, drawing } from '@design-system';

export default definePart({
  note: 'A fixture.',
  states: { closed: { open: false }, open: { open: true } },
  motions: { pop: { from: 'closed', to: 'open' } },
  render: (state) =>
    drawing({ body: '<div data-et-key="dot" class="dot' + (state.open ? ' dot--open' : '') + '"></div>', styles: ${JSON.stringify(POP_STYLES)} }),
});
`;

const SWING_STYLES = [
  '.swing { width: 40px; height: 20px; background: rgb(0, 0, 0); transition: width 500ms linear; }',
  '.swing--open { width: 240px; transition: width 1000ms linear; }',
].join('\n');

const SWING = `import { definePart, drawing } from '@design-system';

export default definePart({
  note: 'A fixture.',
  states: { closed: { open: false }, open: { open: true } },
  motions: { swing: { from: 'closed', to: 'open', interrupt: 400 } },
  render: (state) =>
    drawing({ body: '<div class="swing' + (state.open ? ' swing--open' : '') + '"></div>', styles: ${JSON.stringify(SWING_STYLES)} }),
});
`;

const SVG_MARKUP = `<svg width="120" height="40">
  <circle id="dot" cx="12" cy="20" r="8">
    <animate id="slide" attributeName="cx" from="12" to="72" dur="400ms" fill="freeze" />
    <animateTransform attributeName="transform" type="translate" from="0 0" to="12 0" begin="slide.end" dur="200ms" />
    <set attributeName="fill" to="red" begin="100ms" dur="150ms" />
  </circle>
  <circle cx="12" cy="20" r="4">
    <animateMotion path="M0 0 L40 0" dur="1s" repeatCount="indefinite" />
  </circle>
</svg>`;

const SVG = `import { definePart, drawing } from '@design-system';

export default definePart({
  note: 'A fixture.',
  states: { idle: { active: false }, active: { active: true } },
  motions: { move: { from: 'idle', to: 'active' } },
  render: ({ active }) => drawing({ body: '<div>' + (active ? ${JSON.stringify(SVG_MARKUP)} : '') + '</div>' }),
});
`;

const EMBEDDED = `<style>body{margin:0}.b{width:20px;height:20px;background:white;transition:background-color 10s linear}.b.on{background:black}</style><div class="b"></div><script>const b=document.querySelector('.b');b.addEventListener('transitionend',()=>parent.document.documentElement.classList.add('done'));requestAnimationFrame(()=>requestAnimationFrame(()=>b.classList.add('on')));</script>`;

const FRAMED_STYLES = [
  '.flag { width: 40px; height: 4px; } :root.done .flag { width: 300px; }',
  '.dot { width: 40px; height: 20px; transition: transform 1000ms linear; } .dot--open { transform: translateX(10px); }',
].join('\n');

const FRAMED = `import { definePart, drawing } from '@design-system';

export default definePart({
  note: 'A fixture.',
  states: { closed: { open: false }, open: { open: true } },
  motions: { pop: { from: 'closed', to: 'open' } },
  render: (state) =>
    drawing({
      body: '<div class="flag"></div><div class="dot' + (state.open ? ' dot--open' : '') + '"></div><iframe srcdoc="' + ${JSON.stringify(EMBEDDED.replace(/"/gu, '&quot;'))} + '" style="border:0;width:20px;height:20px"></iframe>',
      styles: ${JSON.stringify(FRAMED_STYLES)},
    }),
});
`;

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-motion-shot-'));
  const design = join(target, DESIGN_DIR);
  const dir = join(design, 'app-a', 'components', 'bar');

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));
  writeFileSync(join(dir, 'bar.ts'), PART);
  mkdirSync(join(design, 'app-a', 'components', 'dot'), { recursive: true });
  writeFileSync(join(design, 'app-a', 'components', 'dot', 'dot.ts'), POP);
  mkdirSync(join(design, 'app-a', 'components', 'framed'), { recursive: true });
  writeFileSync(join(design, 'app-a', 'components', 'framed', 'framed.ts'), FRAMED);
  mkdirSync(join(design, 'app-a', 'components', 'swing'), { recursive: true });
  writeFileSync(join(design, 'app-a', 'components', 'swing', 'swing.ts'), SWING);
  mkdirSync(join(design, 'app-a', 'components', 'svg'), { recursive: true });
  writeFileSync(join(design, 'app-a', 'components', 'svg', 'svg.ts'), SVG);

  return { target, config: readConfig(target) ?? {} };
};

type Track = {
  kind: string;
  properties: string[];
  start: number;
  duration: number;
  easing: string;
  durationTokens?: string[];
  easingTokens?: string[];
};

const isMissingBrowser = (error: unknown) => error instanceof Error && /chromium|playwright/i.test(error.message);

describe('keyframeTimesOf', () => {
  // A motion shot takes its keyframes at the fixed fractions and the declared times.
  it('takes 0, 25, 50, 75 and 100 % of the end plus the at times, sorted and once each', () => {
    expect(keyframeTimesOf(400, [100, 250, -5])).toEqual([0, 100, 200, 250, 300, 400]);
  });
});

describe('createPartShooter motionOf', () => {
  it('reports SVG animation tracks and draws their poses at the keyframe times', async (context) => {
    const { target, config } = checkout();
    const server = await createTestDesignServer({ target, config, listen: true, port: 0 });

    await server.listen();

    const { port } = server.httpServer?.address() as AddressInfo;
    const shooter = createPartShooter({
      target,
      base: `http://localhost:${port}`,
      system: createSystemModules({ target, config }),
    });

    try {
      const motion = await shooter
        .motionOf({
          product: 'app-a',
          part: 'components/svg',
          state: 'idle',
          preset: null,
          width: null,
          sketch: null,
          interaction: null,
          motion: 'move',
          mode: 'full',
          params: new URLSearchParams(),
        })
        .catch((error: Error) => error);

      if (motion instanceof Error && isMissingBrowser(motion)) return context.skip(motion.message);
      if (motion instanceof Error) throw motion;

      expect(motion.end).toBe(1000);
      expect(motion.tracks).toHaveLength(4);
      expect(motion.tracks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ element: 'circle#dot', properties: ['cx'], duration: 400, end: 400 }),
          expect.objectContaining({ properties: ['transform'], delay: 400, duration: 200, end: 600 }),
          expect.objectContaining({ properties: ['fill'], delay: 100, duration: 150, end: 250 }),
          expect.objectContaining({ properties: ['transform'], duration: 1000, iterations: null, end: null }),
        ]),
      );
      expect(motion.keyframes.map(({ ms }) => ms)).toEqual([0, 250, 500, 750, 1000]);
      expect(new Set(motion.keyframes.map(({ png }) => png.toString('base64'))).size).toBeGreaterThan(1);
    } finally {
      await shooter.close();
      await server.close();
    }
  }, 120_000);

  it('steps a motion: CSS transitions and the ctx.at clock are drawn at each keyframe time', async (context) => {
    const { target, config } = checkout();
    const server = await createTestDesignServer({ target, config, listen: true, port: 0 });

    await server.listen();

    const { port } = server.httpServer?.address() as AddressInfo;
    const shooter = createPartShooter({
      target,
      base: `http://localhost:${port}`,
      system: createSystemModules({ target, config }),
    });

    try {
      const motionOf = (mode: 'full' | 'reduced', part = 'components/bar', motion = 'grow') =>
        shooter.motionOf({
          product: 'app-a',
          part,
          state: 'closed',
          preset: null,
          width: null,
          sketch: null,
          interaction: null,
          motion,
          at: [300],
          mode,
          params: new URLSearchParams(),
        });
      const full = await motionOf('full').catch((error: Error) => error);

      if (full instanceof Error && isMissingBrowser(full)) return context.skip(full.message);
      if (full instanceof Error) throw full;

      const reduced = await motionOf('reduced');
      const tracks = full.tracks as Track[];

      expect(full.end).toBe(2500);
      expect(full.keyframes.map((keyframe) => keyframe.ms)).toEqual([0, 300, 625, 1250, 1875, 2500]);
      expect(full.keyframes.map((keyframe) => pngSizeOf(keyframe.png).width)).toEqual([232, 232, 232, 232, 232, 232]);
      expect(tracks.map(({ kind, properties, start, duration }) => ({ kind, properties, start, duration }))).toEqual(
        expect.arrayContaining([
          { kind: 'transition', properties: ['width'], start: 0, duration: 2000 },
          { kind: 'transition', properties: ['background-color'], start: 1000, duration: 1500 },
        ]),
      );
      expect(
        tracks.map(({ properties, durationTokens, easingTokens }) => ({ properties, durationTokens, easingTokens })),
      ).toEqual(
        expect.arrayContaining([
          { properties: ['width'], durationTokens: ['--duration-long'], easingTokens: undefined },
          { properties: ['background-color'], durationTokens: undefined, easingTokens: ['--ease-enter'] },
        ]),
      );
      expect((reduced.tracks as Track[]).map((track) => track.properties)).toEqual([['background-color']]);
      expect(reduced.keyframes.map((keyframe) => pngSizeOf(keyframe.png).width)).toEqual([
        232, 232, 232, 232, 232, 232,
      ]);

      const pop = await motionOf('full', 'components/dot', 'pop');
      const sizes = pop.keyframes.map((keyframe) => pngSizeOf(keyframe.png));

      expect(new Set(sizes.map(({ width }) => width)).size).toBe(1);
      expect(sizes[0]?.width).toBeGreaterThanOrEqual(136);
      expect((pop.tracks as { element: string }[]).map((track) => track.element)).toEqual(['[data-et-key="dot"]']);

      const framed = await motionOf('full', 'components/framed', 'pop');

      expect(pngSizeOf(framed.keyframes[0]?.png ?? Buffer.alloc(0)).width).toBeGreaterThanOrEqual(300);

      const swing = await motionOf('full', 'components/swing', 'swing');

      expect(swing.end).toBe(600);
      expect(swing.keyframes.map((keyframe) => keyframe.ms)).toEqual([0, 150, 300, 400, 450, 600]);
      expect(
        (swing.tracks as (Track & { end: number })[]).map(({ properties, start, duration, end }) => ({
          properties,
          start,
          duration,
          end,
        })),
      ).toEqual([
        { properties: ['width'], start: 0, duration: 1000, end: 400 },
        { properties: ['width'], start: 400, duration: 200, end: 600 },
      ]);
    } finally {
      await shooter.close();
      await server.close();
    }
  }, 120_000);
});

describe('designMotion', () => {
  it('writes a sheet and the tracks of both modes, and names the motions a part has when one is unknown', async (context) => {
    const { target } = checkout();
    const out = join(target, 'grow.png');
    const errors: string[] = [];
    const error = console.error;
    const log = console.log;

    console.error = (...args: unknown[]) => errors.push(args.join(' '));
    console.log = () => undefined;

    try {
      const unknown = await designMotion({
        target,
        argv: ['shots', 'components/bar', 'fold'],
        invocation: 'et design',
      });

      expect(unknown).toBe(1);
      expect(errors.join('\n')).toContain('has no motion "fold" (motions: grow)');

      const code = await designMotion({
        target,
        argv: ['shots', 'components/bar', 'grow', '--out', out],
        invocation: 'et design',
      });

      if (code !== 0 && errors.some((line) => /chromium|playwright/i.test(line)))
        return context.skip(errors.join('\n'));

      expect(code).toBe(0);

      const report = JSON.parse(readFileSync(join(target, 'grow.json'), 'utf8')) as {
        from: string;
        to: string;
        modes: Record<string, { end: number; keyframes: number[] }>;
      };

      expect(report.from).toBe('closed');
      expect(report.to).toBe('open');
      expect(Object.keys(report.modes)).toEqual(['full', 'reduced']);
      expect(report.modes['full']?.keyframes).toEqual([0, 300, 625, 1250, 1875, 2500]);
      expect(pngSizeOf(readFileSync(out)).width).toBeGreaterThan(0);
    } finally {
      console.error = error;
      console.log = log;
    }
  }, 120_000);
});

describe('unionOfBoxes', () => {
  it('surrounds every box and stops at the page origin', () => {
    expect(
      unionOfBoxes([
        { left: 0, top: 0, right: 72, bottom: 52 },
        { left: -24, top: 10, right: 136, bottom: 90 },
      ]),
    ).toEqual({ x: 0, y: 0, width: 136, height: 90 });
  });
});
