import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from '../design-config';
import {
  actionFailureOf,
  actionInputsOf,
  type ActionInput,
  ActionElement,
  actionScanScriptOf,
  componentSelectorOf,
  drawsStateAlreadyOf,
  elementNameOf,
  embeddedOwnersScriptOf,
  embeddersOf,
  enclosingControlsScriptOf,
  exemptFromDeclaringOf,
  isHostElementOf,
  accessibleNameDriftsOf,
  accessibleNameFailureOf,
  nearMissesOf,
  ownScopeOf,
  openedFromOf,
  openedPartKeyOf,
  pairElementsOf,
  parseAction,
  resolveActionOf,
  targetStateOf,
} from './actions';
import { checkActions, designActions, failureLineOf, runActionInput } from './actions-command';

const NO_SAMPLES = new Set<string>();

const element = (found: Partial<ActionElement>): ActionElement => ({
  key: 'button "Go"',
  occurrence: 0,
  probe: 0,
  action: null,
  control: null,
  ...found,
});

describe('actions', () => {
  it('parses a state or an emitted output, and names a state the part lacks', () => {
    expect(parseAction(null, ['rest'])).toBeNull();
    expect(parseAction('open', ['rest', 'open'])).toEqual({ kind: 'state', state: 'open' });
    expect(parseAction('emit:collapse', [])).toEqual({ kind: 'emit', output: 'collapse' });
    expect(parseAction('emit:', [])).toBe('data-et-action="emit:" names no output');
    expect(parseAction('shut', ['rest'])).toBe('data-et-action="shut" names no state of the part - its states: rest');
  });

  // The action opens:<part> names the part it opens.
  it('parses opens:<part> as an action that opens another part, and finds that part by key or name', () => {
    expect(parseAction('opens:command-palette', [])).toEqual({ kind: 'opens', part: 'command-palette' });
    expect(parseAction('opens:components/command-palette', ['rest'])).toEqual({
      kind: 'opens',
      part: 'components/command-palette',
    });
    expect(parseAction('opens:', [])).toBe('data-et-action="opens:" names no part');
    expect(
      resolveActionOf({
        value: 'opens:command-palette',
        owners: [{ part: 'components/title-search', states: ['rest'] }],
        page: { part: 'components/title-bar', states: ['rest'] },
      }),
    ).toEqual({ action: { kind: 'opens', part: 'command-palette' }, owner: 'components/title-bar' });

    const keys = ['components/command-palette', 'components/title-search', 'pages/search', 'elements/search'];

    expect(openedPartKeyOf({ part: 'command-palette', keys })).toBe('components/command-palette');
    expect(openedPartKeyOf({ part: 'pages/search', keys })).toBe('pages/search');
    expect(openedPartKeyOf({ part: 'search', keys })).toBe(
      'data-et-action="opens:search" names 2 parts (pages/search, elements/search) - write the full key',
    );
    expect(openedPartKeyOf({ part: 'palette', keys })).toBe(
      'data-et-action="opens:palette" names no part of the product',
    );

    const opens = { kind: 'opens', part: 'command-palette' } as const;
    const outcome = { emitted: [], prevented: false, compare: null };

    expect(
      actionFailureOf({ action: opens, target: '', input: 'click', outcome: { ...outcome, opened: true } }),
    ).toBeNull();
    expect(actionFailureOf({ action: opens, target: '', input: 'Enter', outcome: { ...outcome, opened: false } })).toBe(
      'does not open command-palette',
    );
  });

  it('reads a dblclick: prefix as a double click on the same action', () => {
    const dbl = parseAction('dblclick:open', ['rest', 'open']);

    expect(dbl).toEqual({ kind: 'state', state: 'open', gesture: 'dblclick' });
    expect(parseAction('dblclick:emit:fit', [])).toEqual({ kind: 'emit', output: 'fit', gesture: 'dblclick' });
    expect(parseAction('dblclick:shut', ['rest'])).toBe(
      'data-et-action="dblclick:shut" names no state of the part - its states: rest',
    );
    expect(actionInputsOf('button "Go"', dbl)).toEqual(['dblclick']);
    expect(actionInputsOf('button "Go"')).toEqual(['click', 'Enter', 'Space']);
  });

  it('presses a checkable control with click and Space only, every other element with Enter too', () => {
    expect(actionInputsOf('switch "Erledigtezeigen"')).toEqual(['click', 'Space']);
    expect(actionInputsOf('checkbox "Alle"')).toEqual(['click', 'Space']);
    expect(actionInputsOf('radio "Hell"')).toEqual(['click', 'Space']);
    expect(actionInputsOf('input-checkbox "Alle"')).toEqual(['click', 'Space']);
    expect(actionInputsOf('input-radio "Hell"')).toEqual(['click', 'Space']);
    expect(actionInputsOf('button "Speichern"')).toEqual(['click', 'Enter', 'Space']);
    expect(actionInputsOf('menuitemcheckbox "Raster"')).toEqual(['click', 'Enter', 'Space']);
  });

  it('presses an option with click and Enter only, since Space types into the combobox that owns it', () => {
    expect(actionInputsOf('option "TitlebarPart"', parseAction('emit:choose', []))).toEqual(['click', 'Enter']);
    expect(actionInputsOf('option "Hell"')).toEqual(['click', 'Enter']);
  });

  it('moves a focusable separator or slider with the arrow keys instead of pressing it', () => {
    const emit = parseAction('emit:sideWidthChange', []);

    expect(actionInputsOf('separator "BreitederSeitenleiste"', emit)).toEqual(['ArrowRight', 'ArrowLeft']);
    expect(actionInputsOf('slider "Zoom"')).toEqual(['ArrowRight', 'ArrowLeft']);
  });

  it('sends a key press to the focus-visible row of the declared state where the part draws one', () => {
    const states = ['rest', 'open', 'open-focus-visible', 'closed'];

    expect(targetStateOf({ state: 'open', input: 'click', states })).toBe('open');
    expect(targetStateOf({ state: 'open', input: 'Enter', states })).toBe('open-focus-visible');
    expect(targetStateOf({ state: 'closed', input: 'Space', states })).toBe('closed');
  });

  it('pairs design and app elements by key and occurrence, and lists declared design elements the app lacks', () => {
    const design = [
      element({ action: 'emit:a' }),
      element({ occurrence: 1, action: 'emit:b' }),
      element({ key: 'link "Help"', action: 'emit:help' }),
    ];
    const app = [element({ probe: 3 }), element({ key: 'tab "X"' })];

    expect(pairElementsOf({ design, app, samples: NO_SAMPLES })).toEqual({
      paired: [
        { app: app[0], design: design[0] },
        { app: app[1], design: null },
      ],
      missing: [design[1], design[2]],
    });
  });

  it('drops a hidden app element the design draws none of, and keeps one the design declares an action on', () => {
    const take = element({ key: 'button "Übernehmen"', probe: 1, hidden: true });
    const app = [element({ key: 'button "Ganze Ansicht"' }), take];

    expect(pairElementsOf({ design: [element({ key: 'button "Ganze Ansicht"' })], app, samples: NO_SAMPLES })).toEqual({
      paired: [{ app: app[0], design: element({ key: 'button "Ganze Ansicht"' }) }],
      missing: [],
    });

    const declared = element({ key: 'button "Übernehmen"', action: 'emit:confirmChange' });

    expect(pairElementsOf({ design: [declared], app: [take], samples: NO_SAMPLES }).paired).toEqual([
      { app: take, design: declared },
    ]);
  });

  it('adds the last reason of a captured Playwright call log to a timed-out click', () => {
    const messages = JSON.parse(
      readFileSync(join(__dirname, '__fixtures__/b1022-click-timeouts/messages.json'), 'utf8'),
    ) as Record<'outsideViewport' | 'navIntercepts' | 'textareaIntercepts', string>;

    expect(failureLineOf(new Error(messages.outsideViewport))).toBe(
      'locator.click: Timeout 15000ms exceeded. (element is outside of the viewport)',
    );
    expect(failureLineOf(new Error(messages.navIntercepts))).toMatch(
      /^locator\.click: Timeout 15000ms exceeded\. \(<nav .*intercepts pointer events\)$/u,
    );
    expect(failureLineOf(new Error(messages.textareaIntercepts))).toMatch(
      /\(<textarea .* subtree intercepts pointer events\)$/u,
    );
    expect(failureLineOf(new Error('the element is gone after a fresh load'))).toBe(
      'the element is gone after a fresh load',
    );
    expect(failureLineOf(new Error('harness failed\n  - build diagnostics'))).toBe('harness failed');
  });

  it('pairs the only unpaired design and app elements of a role when their accessible names differ', () => {
    const design = [
      element({ key: 'combobox "Runde1·Mehr"' }),
      element({ key: 'button "A"' }),
      element({ key: 'button "B"' }),
    ];
    const app = [element({ key: 'combobox "Runde"' }), element({ key: 'button "C"' }), element({ key: 'button "D"' })];

    expect(pairElementsOf({ design, app, samples: NO_SAMPLES }).paired).toEqual([
      { app: app[0], design: design[0] },
      { app: app[1], design: null },
      { app: app[2], design: null },
    ]);
  });

  it('reports a paired element whose accessible name differs, and none whose name matches', () => {
    const design = [element({ key: 'combobox "Desktop·1440"' }), element({ key: 'button "Go"', occurrence: 0 })];
    const app = [element({ key: 'combobox "Bildschirmgröße"' }), element({ key: 'button "Go"' })];
    const drifts = accessibleNameDriftsOf(pairElementsOf({ design, app, samples: NO_SAMPLES }).paired, NO_SAMPLES);

    expect(drifts).toEqual([{ app: app[0], design: design[0] }]);
    expect(accessibleNameFailureOf(drifts[0]!)).toBe(
      'ACCESSIBLE-NAME: the design names it combobox "Desktop·1440", the app names it combobox "Bildschirmgröße"',
    );
    expect(accessibleNameDriftsOf([{ app: app[1]!, design: null }], NO_SAMPLES)).toEqual([]);
  });

  it('exempts an element without an action that an embedded part or a control declared with a part draws', () => {
    const controls = { canvas: { kind: 'field', part: 'components/canvas-viewport' }, close: { kind: 'button' } };

    expect(exemptFromDeclaringOf({ owners: [], within: ['canvas'], controls })).toBe(true);
    expect(exemptFromDeclaringOf({ owners: ['components/select'], within: [], controls })).toBe(true);
    expect(exemptFromDeclaringOf({ owners: [], within: ['close'], controls })).toBe(false);
    expect(exemptFromDeclaringOf({ owners: [], within: [], controls: undefined })).toBe(false);
    expect(exemptFromDeclaringOf({ owners: [], within: [], controls, consumerAction: 'a button its host wires' })).toBe(
      true,
    );
    expect(exemptFromDeclaringOf({ owners: [], within: [], controls, consumerAction: '  ' })).toBe(false);
  });

  it('names the parts that declare a control drawn by the part, never the part itself', () => {
    expect(
      embeddersOf({
        part: 'components/tree-row',
        controls: {
          'elements/part-tree': { row: { kind: 'row', part: 'components/tree-row' } },
          'components/tree-row': { row: { kind: 'row', part: 'components/tree-row' } },
          'elements/shell': { collapse: { kind: 'button', part: 'components/shell-collapse' } },
          'components/plain': undefined,
        },
      }),
    ).toEqual(['elements/part-tree']);
    expect(embeddersOf({ part: 'components/shell-collapse', controls: { 'elements/shell': 'broken' } })).toEqual([]);
  });

  it('resolves a state an embedded part already draws against the page that has it too', () => {
    const page = { part: 'elements/part-b', states: ['open', 'picker'] };
    const owners = [{ part: 'components/part-a', states: ['closed', 'open'] }];

    expect(resolveActionOf({ value: 'open', owners, page, settled: ['components/part-a'] }).owner).toBe(
      'elements/part-b',
    );
    expect(resolveActionOf({ value: 'closed', owners, page, settled: ['components/part-a'] }).owner).toBe(
      'components/part-a',
    );
  });

  it('tells a state whose expanded controls the start drawing already shows', () => {
    expect(drawsStateAlreadyOf({ expected: { 'button "A"': 'true' }, current: { 'button "A"': 'true' } })).toBe(true);
    expect(drawsStateAlreadyOf({ expected: { 'button "A"': 'true' }, current: { 'button "A"': 'false' } })).toBe(false);
    expect(drawsStateAlreadyOf({ expected: {}, current: {} })).toBe(false);
  });

  it('expects a surface opened from another state over that state, with the opening props only', () => {
    const states = {
      rest: { panel: 'open' },
      picker: { panel: 'open', picker: 'open' },
      stopped: { panel: 'open', server: 'stopped' },
      gone: { picker: 'open' },
    };
    const open = { control: 'project', from: 'rest' };

    expect(openedFromOf({ goal: 'picker', start: 'stopped', states, open })).toEqual({ picker: 'open' });
    expect(openedFromOf({ goal: 'picker', start: 'rest', states, open })).toBeNull();
    expect(openedFromOf({ goal: 'picker', start: 'picker', states, open })).toBeNull();
    expect(openedFromOf({ goal: 'picker', start: 'stopped', states, open: undefined })).toBeNull();
    expect(openedFromOf({ goal: 'gone', start: 'stopped', states, open })).toBeNull();
  });

  it('resolves a state declared inside an embedded part against the innermost part that has it, the page last', () => {
    const page = { part: 'pages/page-a', states: ['open', 'busy'] };
    const owners = [
      { part: 'components/part-a', states: ['rest', 'open'] },
      { part: 'elements/part-b', states: ['open', 'picker'] },
    ];

    expect(resolveActionOf({ value: 'open', owners, page })).toEqual({
      action: { kind: 'state', state: 'open' },
      owner: 'components/part-a',
    });
    expect(resolveActionOf({ value: 'picker', owners, page })).toEqual({
      action: { kind: 'state', state: 'picker' },
      owner: 'elements/part-b',
    });
    expect(resolveActionOf({ value: 'busy', owners, page }).owner).toBe('pages/page-a');
    expect(resolveActionOf({ value: 'emit:x', owners, page }).action).toEqual({ kind: 'emit', output: 'x' });
    expect(resolveActionOf({ value: 'gone', owners: [], page }).action).toBe(
      'data-et-action="gone" names no state of the part - its states: open, busy',
    );
  });

  it("reads the element selector of an app component's decorator", () => {
    expect(componentSelectorOf("@Component({\n  selector: 'app-part-a',\n  template: ''\n})\nexport class A {}")).toBe(
      'app-part-a',
    );
    expect(componentSelectorOf("@Component({ template: '' })\nexport class A {}")).toBeNull();
  });

  it('fails a missed output or state, and names a prevented keydown only for a key', () => {
    const emit = { kind: 'emit' as const, output: 'collapse' };
    const outcome = { emitted: ['other'], prevented: true, compare: null };

    expect(
      actionFailureOf({ action: emit, target: '', input: 'click', outcome: { ...outcome, emitted: ['collapse'] } }),
    ).toBeNull();
    expect(actionFailureOf({ action: emit, target: '', input: 'click', outcome })).toBe(
      'fired no collapse output (fired other)',
    );
    expect(actionFailureOf({ action: emit, target: '', input: 'Space', outcome })).toBe(
      'fired no collapse output (fired other); its keydown default was prevented',
    );
    expect(
      actionFailureOf({
        action: { kind: 'state', state: 'open' },
        target: 'open-focus-visible',
        input: 'Enter',
        outcome: { emitted: [], prevented: false, compare: { ok: false, detail: 'DIFF 12 px' } },
      }),
    ).toBe('does not reach state open-focus-visible (DIFF 12 px)');
    expect(
      actionFailureOf({
        action: { kind: 'state', state: 'open' },
        target: 'open',
        input: 'Space',
        outcome: {
          emitted: [],
          prevented: true,
          compare: { ok: false, detail: 'DIFF 456 px' },
          reached: 'reaches state fit instead',
        },
      }),
    ).toBe('does not reach state open (DIFF 456 px); reaches state fit instead; its keydown default was prevented');
  });

  it('needs no go, prints a line per element and input and exits 1 on any failure', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-actions-'));
    const design = join(target, DESIGN_DIR);
    const lines: string[] = [];

    mkdirSync(join(design, 'app-a/components/chip'), { recursive: true });
    writeFileSync(
      join(design, 'app-a/components/chip/chip.ts'),
      "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {} } });\n",
    );
    writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));
    vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation((line) => void lines.push(String(line)));

    const check = vi.fn<typeof checkActions>(async () => ({
      lines: [
        { state: 'default', element: 'button "Go"', input: 'click', failure: null },
        { state: 'default', element: 'button "Go"', input: 'Space', failure: 'fired no go output' },
      ],
      pictures: null,
    }));
    const run = () =>
      designActions({
        target,
        argv: ['components/chip', '--product', 'app-a', '--url', 'http://localhost:9'],
        invocation: 'et design',
        check,
      });

    expect(await run()).toBe(1);
    expect(lines).toEqual([
      'default button "Go" click ok',
      'default button "Go" Space FAILED fired no go output',
      'components/chip: 1 of 2 action check(s) failed',
    ]);

    check.mockResolvedValueOnce({ lines: [], pictures: null });
    expect(await run()).toBe(0);
  });

  it('prints a line as soon as the check reports it, once, with the summary last', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-actions-'));
    const design = join(target, DESIGN_DIR);
    const lines: string[] = [];

    mkdirSync(join(design, 'app-a/components/chip'), { recursive: true });
    writeFileSync(
      join(design, 'app-a/components/chip/chip.ts'),
      "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {} } });\n",
    );
    writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));
    vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));

    const first = { state: 'default', element: 'button "A"', input: 'click' as const, failure: null };
    const second = { state: 'default', element: 'button "B"', input: 'click' as const, failure: 'fired no go output' };
    const seen: string[][] = [];
    const check = vi.fn<typeof checkActions>(async ({ onLine }) => {
      onLine?.(first);
      seen.push([...lines]);
      onLine?.(second);
      seen.push([...lines]);

      return { lines: [first, second], pictures: null };
    });

    expect(
      await designActions({
        target,
        argv: ['components/chip', '--product', 'app-a', '--url', 'http://localhost:9'],
        invocation: 'et design',
        check,
      }),
    ).toBe(1);
    expect(seen).toEqual([
      ['default button "A" click ok'],
      ['default button "A" click ok', 'default button "B" click FAILED fired no go output'],
    ]);
    expect(lines).toEqual([...seen[1]!, 'components/chip: 1 of 2 action check(s) failed']);
  });
});

describe('runActionInput', () => {
  let browser: Browser | undefined;
  let server: Server;
  let url = '';

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
    server = createServer((_, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(`<body><div data-design-harness-host>
        <button aria-label="Go" onclick="__etDesignEmits.push({ output: 'go' })">Go</button>
        <button aria-label="Hide" onclick="__etDesignEmits.push({ output: 'hide' })">Hide</button>
        <button aria-label="Off" disabled>Off</button>
        <input role="combobox" aria-label="Search" oninput="__etDesignEmits.push({ output: 'queryChange' })" />
        <input role="combobox" aria-label="Find" aria-controls="find-list" onkeydown="if (event.key === 'ArrowDown') this.setAttribute('aria-activedescendant', this.getAttribute('aria-activedescendant') === 'find-a' ? 'find-b' : 'find-a'); if (event.key === 'Enter') __etDesignEmits.push({ output: 'choose:' + this.getAttribute('aria-activedescendant') })" />
        <div id="find-list" role="listbox"><div id="find-a" role="option" aria-label="A">A</div><div id="find-b" role="option" aria-label="B">B</div></div>
        <select aria-label="Size" onchange="__etDesignEmits.push({ output: 'sizeChange' })"><option>S</option><option>M</option></select>
        <div style="position: relative; width: 120px; height: 60px"><div role="button" tabindex="0" aria-label="Cell" style="position: absolute; inset: 0" onclick="__etDesignEmits.push({ output: 'cellClick' })"></div><textarea aria-label="Draft" style="position: absolute; left: 30px; top: 10px; width: 60px; height: 40px"></textarea></div>
        <button role="combobox" aria-label="Mode" aria-controls="mode-list" onclick="document.getElementById('mode-list').hidden = false">Auto</button>
        <div id="mode-list" role="listbox" hidden><div role="option" aria-selected="true">Auto</div><div role="option" aria-label="Dark" onclick="__etDesignEmits.push({ output: 'modeChange' })">Dark</div></div>
        <app-part-a><button aria-label="Pick" onclick="__etDesignEmits.push({ output: 'pageAction' }); listeners.forEach((listener) => listener())">Pick</button></app-part-a>
      </div>
      <div class="et-overlay-runtime-root">
        <button onclick="document.getElementById('reason').hidden = false">Gründe</button>
        <button id="reason" hidden onclick="__etDesignEmits.push({ output: 'reason' })">Read reason</button>
      </div>
      <script>
        const listeners = [];
        const partA = { picked: { subscribe: (listener) => listeners.push(listener) } };
        window.ng = {
          getComponent: (element) => (element.localName === 'app-part-a' ? partA : null),
          getDirectiveMetadata: () => ({ outputs: { x: 'picked' } }),
        };
        window.__etDesignEmits = [];
        document.addEventListener('keydown', (event) => { if (event.key === ' ' && event.target.ariaLabel === 'Hide') event.preventDefault(); });
      </script></body>`);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  });

  const press = (key: string, input: ActionInput) =>
    runActionInput({
      browser: browser as Browser,
      url,
      start: { state: 'rest', props: {}, opener: null },
      pick: { key, occurrence: 0 },
      input,
      size: null,
      shoot: null,
      timeout: 10_000,
    });

  it('records the outputs a click, Enter and Space fire', async (context) => {
    if (!browser) return context.skip('no browser');

    for (const input of ['click', 'Enter', 'Space'] as const)
      expect(await press('button "Go"', input)).toEqual({ emitted: ['go'], prevented: false, app: null });
  });

  it('wheels a button beyond the viewport into view before the fresh-page click, as on pages/sketches page-100', async (context) => {
    if (!browser) return context.skip('no browser');

    const canvas = createServer((_, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(`<body style="margin: 0"><div data-design-harness-host id="clip" style="position: fixed; inset: 32px 0 0 340px; overflow: clip">
        <div id="world" style="width: 3000px; height: 1500px; position: relative">
          <button style="position: absolute; left: 1617px; top: 400px" aria-label="Take" onclick="__etDesignEmits.push({ output: 'confirmChange' })">Take</button>
        </div></div>
        <script>
          window.__etDesignEmits = [];
          const camera = { x: 0, y: 0 };
          clip.addEventListener('wheel', (event) => {
            event.preventDefault();
            camera.x -= event.deltaX;
            camera.y -= event.deltaY;
            world.style.transform = 'translate(' + camera.x + 'px, ' + camera.y + 'px)';
          }, { passive: false });
        </script></body>`);
    });

    await new Promise<void>((resolve) => canvas.listen(0, '127.0.0.1', resolve));

    try {
      const result = await runActionInput({
        browser,
        url: `http://127.0.0.1:${(canvas.address() as AddressInfo).port}/`,
        start: { state: 'page-100', props: {}, opener: null },
        pick: { key: 'button "Take"', occurrence: 0 },
        input: 'click',
        size: null,
        shoot: null,
        timeout: 4000,
      });

      expect(result.emitted).toEqual(['confirmChange']);
    } finally {
      await new Promise((resolve) => canvas.close(resolve));
    }
  });

  it('counts a press that sets the declared model to the value it holds, as on pages/sketches merge-confirm', async (context) => {
    if (!browser) return context.skip('no browser');

    const model = createServer((_, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(`<body><div data-design-harness-host><app-sketches>
        <button aria-label="Take" onclick="confirm.set('merge')">Take</button>
      </app-sketches></div>
      <script>
        let value = 'merge';
        const confirm = Object.assign(() => value, { set: (next) => { value = next; } });
        window.ng = {
          getComponent: (element) => (element.localName === 'app-sketches' ? { confirm } : null),
          getDirectiveMetadata: () => ({ outputs: { confirmChange: 'confirm' } }),
        };
        window.__etDesignEmits = [];
      </script></body>`);
    });

    await new Promise<void>((resolve) => model.listen(0, '127.0.0.1', resolve));

    try {
      const result = await runActionInput({
        browser,
        url: `http://127.0.0.1:${(model.address() as AddressInfo).port}/`,
        start: { state: 'merge-confirm', props: {}, opener: null },
        pick: { key: 'button "Take"', occurrence: 0 },
        input: 'click',
        size: null,
        shoot: null,
        timeout: 4000,
        output: 'confirmChange',
      });

      expect(result).toMatchObject({ emitted: [], unchanged: ['confirmChange'] });
    } finally {
      await new Promise((resolve) => model.close(resolve));
    }
  });

  it('clicks again when the first click only closed an open surface, as on pages/sketches sketch-only-points-open', async (context) => {
    if (!browser) return context.skip('no browser');

    const popover = createServer((_, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(`<body><div data-design-harness-host>
        <button aria-label="Take" onclick="if (open) { open = false; __etDesignEmits.push({ output: 'pointsClosedChange' }); } else { __etDesignEmits.push({ output: 'confirmChange' }); }">Take</button>
      </div>
      <script>
        let open = true;
        window.__etDesignEmits = [];
      </script></body>`);
    });

    await new Promise<void>((resolve) => popover.listen(0, '127.0.0.1', resolve));

    try {
      const result = await runActionInput({
        browser,
        url: `http://127.0.0.1:${(popover.address() as AddressInfo).port}/`,
        start: { state: 'sketch-only-points-open', props: {}, opener: null },
        pick: { key: 'button "Take"', occurrence: 0 },
        input: 'click',
        size: null,
        shoot: null,
        timeout: 4000,
        output: 'confirmChange',
      });

      expect(result.emitted).toEqual(['pointsClosedChange', 'confirmChange']);
    } finally {
      await new Promise((resolve) => popover.close(resolve));
    }
  });

  it('marks an element in a visibility-hidden subtree as hidden', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    try {
      await page.setContent(
        '<div data-design-harness-host><div class="invisible" style="visibility: hidden"><button>Übernehmen</button></div><button>Go</button></div>',
      );

      expect(
        ((await page.evaluate(actionScanScriptOf(['[data-design-harness-host]']))) as ActionElement[]).map(
          ({ key, hidden }) => ({ key, hidden }),
        ),
      ).toEqual([
        { key: 'button "Übernehmen"', hidden: true },
        { key: 'button "Go"', hidden: undefined },
      ]);
    } finally {
      await page.close();
    }
  });

  it('finds an opener in an overlay root', async (context) => {
    if (!browser) return context.skip('no browser');

    const result = await runActionInput({
      browser,
      url,
      start: { state: 'blockers-open', props: {}, opener: 'button "Gründe"' },
      pick: { key: 'button "Readreason"', occurrence: 0 },
      input: 'click',
      size: null,
      shoot: null,
      timeout: 10_000,
    });

    expect(result.emitted).toEqual(['reason']);
  });

  it('types into a text-entry control that declares an emit and records the output', async (context) => {
    if (!browser) return context.skip('no browser');

    const inputs = actionInputsOf('combobox "Search"', { kind: 'emit', output: 'queryChange' });

    expect(inputs.length).toBeGreaterThan(0);

    for (const input of inputs) expect((await press('combobox "Search"', input)).emitted).toEqual(['queryChange']);
  });

  it('presses Enter for an option on the combobox that owns its listbox, once the option is active there', async (context) => {
    if (!browser) return context.skip('no browser');

    expect((await press('option "B"', 'Enter')).emitted).toEqual(['choose:find-b']);
  });

  it('picks another option of a native select that declares an emit, since it takes no text', async (context) => {
    if (!browser) return context.skip('no browser');

    for (const input of actionInputsOf('combobox "Size"', { kind: 'emit', output: 'sizeChange' }))
      expect((await press('combobox "Size"', input)).emitted).toEqual(['sizeChange']);
  });

  it('clicks a point of a target that a draft card covers at its centre, as the comment target of pages/sketches comments-draft', async (context) => {
    if (!browser) return context.skip('no browser');

    expect((await press('button "Cell"', 'click')).emitted).toEqual(['cellClick']);
  });

  it('picks another option of a custom select trigger that declares an emit, since it takes no text', async (context) => {
    if (!browser) return context.skip('no browser');

    for (const input of actionInputsOf('combobox "Mode"', { kind: 'emit', output: 'modeChange' }))
      expect((await press('combobox "Mode"', input)).emitted).toEqual(['modeChange']);
  });

  it('sees a Space whose keydown default the app prevents, so it fires nothing', async (context) => {
    if (!browser) return context.skip('no browser');

    expect(await press('button "Hide"', 'Space')).toEqual({ emitted: [], prevented: true, app: null });
    expect(await press('button "Hide"', 'Enter')).toEqual({ emitted: ['hide'], prevented: false, app: null });
  });

  it('records the outputs of an embedded component the page re-emits under another name', async (context) => {
    if (!browser) return context.skip('no browser');

    expect((await press('button "Pick"', 'click')).emitted).toEqual(['pageAction']);
    expect(
      (
        await runActionInput({
          browser: browser as Browser,
          url,
          start: { state: 'rest', props: {}, opener: null },
          pick: { key: 'button "Pick"', occurrence: 0 },
          input: 'click',
          size: null,
          shoot: null,
          timeout: 10_000,
          listen: ['app-part-a'],
        })
      ).emitted,
    ).toEqual(['pageAction', 'x']);
  });

  it('names the embedded parts that draw a design element, innermost first, and skips markup passed in as a slot', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    try {
      await page.setContent(`<div data-et-part="pages/page-a">
        <button aria-label="Own">Own</button>
        <div data-et-part="elements/part-b">
          <div data-et-part="components/part-a"><button aria-label="Inner" data-et-action="emit:x">Inner</button></div>
          <div data-et-slot="elements/part-b"><button aria-label="Passed" data-et-slot="elements/part-b">Passed</button></div>
        </div>
      </div>`);

      const found = (await page.evaluate(actionScanScriptOf(['body']))) as ActionElement[];
      const owners = (await page.evaluate(embeddedOwnersScriptOf('pages/page-a'))) as Record<string, string[]>;

      expect(Object.fromEntries(found.map((element) => [element.key, owners[String(element.probe)]]))).toEqual({
        'button "Own"': [],
        'button "Inner"': ['components/part-a', 'elements/part-b'],
        'button "Passed"': [],
      });
    } finally {
      await page.close();
    }
  });

  it('counts the design elements it leaves to embedded parts', () => {
    const design = [
      { ...element({ key: 'button "Own"' }), owners: [] as string[] },
      { ...element({ key: 'button "Close"' }), owners: ['components/title-bar'] },
    ];

    expect(ownScopeOf({ design, app: [], hosts: [], samples: NO_SAMPLES }).embedded).toBe(1);
  });

  it('treats an element whose accessible name a declared host carries as that host, whatever its role', () => {
    const hosts = ['DesignCanvas'];

    expect(isHostElementOf({ key: 'generic "DesignCanvas"', hosts })).toBe(true);
    expect(isHostElementOf({ key: 'region "DesignCanvas"', hosts })).toBe(true);
    expect(isHostElementOf({ key: 'button "DesignCanvasZoom"', hosts })).toBe(false);
    expect(isHostElementOf({ key: 'generic "DesignCanvas"', hosts: [] })).toBe(false);
  });

  it('leaves the elements an embedded part draws, and their app twins, to that part', () => {
    const design = [
      { ...element({ key: 'button "Own"', action: 'emit:own' }), owners: [] as string[] },
      { ...element({ key: 'button "Close"', action: 'emit:close' }), owners: ['components/title-bar'] },
    ];
    const app = [element({ key: 'button "Own"' }), element({ key: 'button "Close"' })];
    const scope = ownScopeOf({ design, app, hosts: [], samples: NO_SAMPLES });

    expect(scope.design).toEqual([design[0]]);
    expect(scope.app).toEqual([app[0]]);
    expect(pairElementsOf({ ...scope, samples: NO_SAMPLES }).missing).toEqual([]);
  });

  it('leaves a lone app element to the embedded part that draws the lone element of its role under another name', () => {
    const design = [
      { ...element({ key: 'button "Own"', action: 'emit:own' }), owners: [] as string[] },
      {
        ...element({ key: 'combobox "Desktop·1440×900"', action: 'emit:presetChange' }),
        owners: ['components/select'],
      },
    ];
    const app = [element({ key: 'button "Own"' }), element({ key: 'combobox "Bildschirmgröße"' })];

    expect(ownScopeOf({ design, app, hosts: [], samples: NO_SAMPLES }).app).toEqual([app[0]]);

    const twoApps = [...app, element({ key: 'combobox "Sprache"' })];

    expect(ownScopeOf({ design, app: twoApps, hosts: [], samples: NO_SAMPLES }).app).toEqual(twoApps);
  });

  it('names the design elements of the same role an unpaired app element may have meant', () => {
    const design = [
      { ...element({ key: 'combobox "Desktop·1440×900"' }), owners: ['components/select'] },
      { ...element({ key: 'combobox "Sprache"' }), owners: [] as string[] },
      { ...element({ key: 'button "Bildschirmgröße"' }), owners: [] as string[] },
    ];
    const app = [element({ key: 'combobox "Bildschirmgröße"' }), element({ key: 'combobox "Sprache"' })];

    expect(nearMissesOf({ element: app[0]!, design, app, samples: NO_SAMPLES })).toEqual([design[0]]);
    expect(nearMissesOf({ element: app[0]!, design: [], app, samples: NO_SAMPLES })).toEqual([]);
  });

  it('skips a declared host only where the design does not draw it, and names it', () => {
    const hosts = ['DesignCanvas'];
    const app = [element({ key: 'generic "DesignCanvas"' }), element({ key: 'button "Own"' })];
    const bare = ownScopeOf({ design: [], app, hosts, samples: NO_SAMPLES });

    expect(bare.app).toEqual([app[1]]);
    expect(bare.skipped).toEqual(['DesignCanvas']);

    const drawn = ownScopeOf({
      design: [{ ...element({ key: 'generic "DesignCanvas"', action: 'emit:x' }), owners: [] as string[] }],
      app,
      hosts,
      samples: NO_SAMPLES,
    });

    expect(drawn.app).toEqual(app);
    expect(drawn.skipped).toEqual([]);
  });

  it('keys an element without a role by its generic role, not its tag, and lists the controls around it', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    try {
      await page.setContent(`<div data-et-control="canvas"><div tabindex="0" aria-label="Design Canvas"></div></div>
        <app-canvas tabindex="0" aria-label="Design Canvas"></app-canvas>`);

      const found = (await page.evaluate(actionScanScriptOf(['body']))) as ActionElement[];
      const within = (await page.evaluate(enclosingControlsScriptOf())) as Record<string, string[]>;

      expect(found.map(({ key, occurrence }) => `${key}#${occurrence}`)).toEqual([
        'generic "DesignCanvas"#0',
        'generic "DesignCanvas"#1',
      ]);
      expect(within).toEqual({ '0': ['canvas'], '1': [] });
    } finally {
      await page.close();
    }
  });

  it('names an element by its accessible name with its spaces, while keying it without them', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    try {
      await page.setContent(`<div role="button" tabindex="0" aria-label="Kommentar zu a reset"></div>
        <div role="button" tabindex="0" aria-label="Kommentar zu a"></div>`);

      const [app, design] = (await page.evaluate(actionScanScriptOf(['body']))) as ActionElement[];

      expect(app?.key).toBe('button "Kommentarzuareset"');
      expect(app && elementNameOf(app)).toBe('button "Kommentar zu a reset"');
      expect(app && design && accessibleNameFailureOf({ app, design })).toBe(
        'ACCESSIBLE-NAME: the design names it button "Kommentar zu a", the app names it button "Kommentar zu a reset"',
      );
    } finally {
      await page.close();
    }
  });

  it('loads the page at the frame size when it takes no shot', async (context) => {
    if (!browser) return context.skip('no browser');

    const wide = createServer((_, response) => {
      response.setHeader('content-type', 'text/html');
      response.end(`<body><style>@media (max-width: 1399px) { button { display: none } }</style>
        <div data-design-harness-host><span>Frame</span><button aria-label="Wide" onclick="__etDesignEmits.push({ output: 'wide' })">Wide</button></div>
        <script>window.__etDesignEmits = [];</script></body>`);
    });

    await new Promise<void>((resolve) => wide.listen(0, '127.0.0.1', resolve));

    try {
      const run = await runActionInput({
        browser: browser as Browser,
        url: `http://127.0.0.1:${(wide.address() as AddressInfo).port}/`,
        start: { state: 'rest', props: {}, opener: null },
        pick: { key: 'button "Wide"', occurrence: 0 },
        input: 'click',
        size: { width: 1440, height: 900 },
        shoot: null,
        timeout: 10_000,
      });

      expect(run.emitted).toEqual(['wide']);
    } finally {
      await new Promise((resolve) => wide.close(resolve));
    }
  });

  it('never presses a disabled element', async (context) => {
    if (!browser) return context.skip('no browser');

    await expect(press('button "Off"', 'click')).rejects.toThrow('the element is gone');
  });
});
