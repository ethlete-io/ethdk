import { StaticProvider, Type } from '@angular/core';
import { OverlayConfig } from '@ethlete/components';
import { studioDialogConfigOf } from '../design-parts/studio-menu/studio-menu-dialogs';
import { updateDialogConfigOf } from '../components/update-dialog/update-dialog.component';
import { ABOUT_DIALOG_LABELS, REMOVE_PROJECT_DIALOG_LABELS, SHORTCUTS_DIALOG_LABELS } from '../i18n/shell-labels';
import { agentConnectDialogConfig } from '../agent-mcp/agent-mcp-dialog';
import { SYSTEM_LABELS } from '../i18n/system-labels';
import { SHELL_LABELS } from '../i18n/shell-labels';
import { CANVAS_LIVE_REST_MS } from '../components/design-canvas/design-canvas.component';
import { FRAME_UNREPORTED_PAINT_MS } from '../components/design-canvas/frame-paint';
import {
  DEVELOPER_REASONS_SAMPLE,
  BuildReadySample,
  LEGACY_CALL_SAMPLE,
  LISTING_ERROR_SAMPLE,
  FOLDED_STATES_SAMPLE,
  SYSTEM_COMMENT_WRITER_SAMPLE,
  THEME_SWITCHES_SAMPLE,
} from '../design-parts/system-page/system-page-sample';
import {
  FARN_SYSTEM_COMMENTS,
  FARN_SYSTEM_EXCEPTIONS,
  FARN_SYSTEM_OPEN_POINTS,
  FARN_SYSTEM_PART,
  FARN_SYSTEM_TREE,
  farnBuildReadyOf,
  farnSystemThreadOf,
} from './design-harness-system-farn';
import { DesignHarnessSketchShotsComponent } from './design-harness-sketch-shots.component';
import { DesignHarnessSystemShotComponent } from './design-harness-system-shot.component';
import { DesignHarnessUpdateStageComponent } from './design-harness-update-stage.component';
import {
  SKETCH_ADDED_STATE,
  SKETCH_AGENT_RUNS,
  SKETCH_CURRENT,
  SKETCH_EDIT_SAMPLE,
  SKETCH_NEIGHBOURS_SAMPLE,
  SKETCH_MERGE_PORTS,
  SKETCH_COMMENT_DRAFT_SAMPLE,
  SKETCH_COMMENT_DRAFT_TEXT,
  SKETCH_COMMENTS_SAMPLE,
  SKETCH_NARROW_SAMPLE,
  SKETCH_MANY_SAMPLE,
  SKETCH_PHONE_SAMPLE,
  SKETCH_POINTS_SAMPLE,
  SKETCH_ROWS,
  SKETCH_SCREEN_SAMPLE,
  SKETCH_WIDE_STATE,
  SKETCH_WITHDRAWN,
  sketchMultiSampleOf,
  SketchRow,
} from '../design-parts/sketches/sketches-sample';
import { SHELL_SAMPLE } from '../design-parts/shell-main/shell-page.component';
import { CanvasPin, FramePoint } from '../components/design-canvas/canvas-pin';
import { CommentThread } from '../design-parts/comment-flow/thread-card.component';
import { FlowsPageFrame, FlowsPageLine, FlowsPageNote } from '../design-parts/flows-page/flows-page.component';
import { inboxThreadSampleOf } from '../design-parts/inbox/inbox-sample';
import { CommentSendPhase } from '../design-parts/system-page/comment-draft.component';

type Props = Record<string, unknown>;

const sketchRowsOf = (
  rows: SketchRow[],
  { same = [], comparing = false, known = [] }: { same?: string[]; comparing?: boolean; known?: string[] },
) =>
  rows.map((row) =>
    row.key === SKETCH_CURRENT || (!comparing && !same.includes(row.key))
      ? row
      : {
          ...row,
          shots: row.shots.map((shot) =>
            comparing
              ? known.includes(shot.state)
                ? shot
                : { ...shot, changed: null }
              : {
                  ...shot,
                  changed: false,
                  height: rows[0]?.shots.find((first) => first.state === shot.state)?.height ?? shot.height,
                },
          ),
        },
  );

const withAddedState = (rows: SketchRow[]) =>
  rows.map((row) =>
    SKETCH_ADDED_STATE.in.includes(row.key)
      ? {
          ...row,
          shots: [...row.shots, { state: SKETCH_ADDED_STATE.state, changed: true, height: SKETCH_ADDED_STATE.height }],
        }
      : row,
  );

const withWideState = (rows: SketchRow[]) =>
  rows.map((row) =>
    row.key === SKETCH_WIDE_STATE.key
      ? {
          ...row,
          shots: [
            ...row.shots,
            {
              state: SKETCH_WIDE_STATE.state,
              changed: true,
              height: SKETCH_WIDE_STATE.height,
              width: SKETCH_WIDE_STATE.width,
            },
          ],
        }
      : row,
  );

const SKETCH_PART_SAMPLES: Record<string, { rows: SketchRow[]; looks: Record<string, string> }> = {
  wide: { rows: SKETCH_ROWS, looks: {} },
  narrow: SKETCH_NARROW_SAMPLE,
  edit: SKETCH_EDIT_SAMPLE,
  neighbours: SKETCH_NEIGHBOURS_SAMPLE,
  many: SKETCH_MANY_SAMPLE,
  phone: SKETCH_PHONE_SAMPLE,
};

type FrameSize = { width: number; height: number };

const paintedPageOf = ({ width, height }: FrameSize) =>
  `data:text/html,<script>parent.postMessage({ type: 'design-explore:height', height: ${height}, width: ${width} }, '*');parent.postMessage({ type: 'design-explore:painted' }, '*')</script>`;

const LOADING_PAGE = `data:text/html,<script>parent.postMessage({ type: 'design-explore:loading' }, '*')</script>`;

const frameShotOf = ({ width, height }: FrameSize) =>
  `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`;

const GRID_FRAME_SIZE = { width: 944, height: 224 };

const LOADING_FRAME_SIZE = { width: 560, height: 288 };

const DESIGN_MCP_SAMPLE_ENTRY = '/opt/ethlete-studio/design/cli.mjs';

const REFUSED_PAGE = 'http://127.0.0.1:9/';

const CANVAS_FRAME_SOURCES = {
  rest: { src: paintedPageOf(GRID_FRAME_SIZE), screenshot: frameShotOf(GRID_FRAME_SIZE) },
  selected: { src: paintedPageOf(GRID_FRAME_SIZE), screenshot: frameShotOf(GRID_FRAME_SIZE) },
  active: { src: paintedPageOf(GRID_FRAME_SIZE), screenshot: frameShotOf(GRID_FRAME_SIZE) },
  loading: { src: LOADING_PAGE, screenshot: frameShotOf(LOADING_FRAME_SIZE) },
  failed: { src: REFUSED_PAGE, screenshot: frameShotOf(GRID_FRAME_SIZE) },
};

type CanvasRound = { key: string; title: string; note: string; columns: { label: string; note: string }[] };

const CANVAS_ROUNDS: [CanvasRound, CanvasRound] = [
  {
    key: 'round-1',
    title: 'Runde 1 · Fenstertasten',
    note: 'Kachel oder runde Taste unter Windows',
    columns: [
      { label: 'a', note: 'Caption-Form im SDK' },
      { label: 'b', note: 'Nur in Studio' },
    ],
  },
  {
    key: 'round-2',
    title: 'Runde 2 · Kombination',
    note: 'Kachel aus a, Fokus aus b',
    columns: [{ label: 'c', note: 'Kombination' }],
  },
];

const ROUND_FRAME_SIZE = { width: 556, height: 132 };

const ROUND_HEADS_ROOM = 68;

const ROUND_GROUP_HEAD_SCREEN = 27.5;

const ROUND_COLUMN_HEAD_SCREEN = 1.4 * (16 + 12.8);

const ROUND_HEADS_SCREEN = ROUND_GROUP_HEAD_SCREEN + ROUND_COLUMN_HEAD_SCREEN;

const openColumnsOf = (part: string, round: CanvasRound) => {
  const group = {
    key: round.key,
    label: round.title,
    note: round.note,
    switch: { label: 'Unveränderte Zustände zeigen', on: false },
  };

  return {
    columns: round.columns.map(({ label, note }) => ({ key: label, label, note, group })),
    frames: round.columns.map(({ label }) => ({
      id: `${part}-${label}`,
      label: `${part} · ${label}`,
      column: label,
      src: paintedPageOf(ROUND_FRAME_SIZE),
      screenshot: frameShotOf(ROUND_FRAME_SIZE),
    })),
  };
};

const roundsOf = (part: string, heads: 'open' | 'folded') => {
  const [first, second] = CANVAS_ROUNDS;

  if (heads === 'open') return { arrangement: 'matrix', ...openColumnsOf(part, first) };

  const open = openColumnsOf(part, second);

  return {
    arrangement: 'matrix',
    columns: [{ key: first.key, label: first.title, folded: { width: 240, note: first.note } }, ...open.columns],
    frames: open.frames,
  };
};

const DIFF_CELL_SIZE = { width: 196, height: 96 };

const DIFF_INTERACTIONS = ['rest', 'hover', 'active', 'focus-visible'];

const DIFF_ROWS = ['count', 'add'] as const;

const DIFF_BOXES = {
  count: { x: 38, y: 8, width: 28, height: 30 },
  add: { x: 96, y: 8, width: 88, height: 30 },
};

const diffUrlOf = (box: (typeof DIFF_BOXES)[keyof typeof DIFF_BOXES]) =>
  `data:application/json,${encodeURIComponent(JSON.stringify({ box, frame: DIFF_CELL_SIZE }))}`;

const diffBoxOf = (row: (typeof DIFF_ROWS)[number], interaction: string) =>
  interaction === 'rest' ? null : DIFF_BOXES[row];

const diffFramesOf = (part: string) => [
  {
    id: part,
    src: '',
    label: part,
    grid: {
      sheet: 'table',
      columns: DIFF_INTERACTIONS,
      rows: [...DIFF_ROWS],
      cells: DIFF_ROWS.flatMap((row) =>
        DIFF_INTERACTIONS.map((interaction) => {
          const box = diffBoxOf(row, interaction);

          return {
            id: `${part}-${row}-${interaction}`,
            row,
            column: interaction,
            label: `${row} · ${interaction}`,
            src: paintedPageOf(DIFF_CELL_SIZE),
            screenshot: frameShotOf(DIFF_CELL_SIZE),
            ...(box ? { diff: diffUrlOf(box) } : {}),
          };
        }),
      ),
    },
  },
];

const FARN_FLOW = 'Pflanze bestellen';

const FARN_FRAMES: FlowsPageFrame[] = [
  { id: 'start', title: 'Shop · Monstera', src: '', col: 0, row: 0 },
  { id: 'plant', title: 'Shop · Calathea', src: '', col: 1, row: 0 },
  { id: 'pot', title: 'Shop · Geigenfeige', src: '', col: 1, row: 1 },
  { id: 'basket', title: 'Shop · Zamioculcas', src: '', col: 2, row: 0 },
];

const FARN_LINES: FlowsPageLine[] = [
  { from: 'start', to: 'plant', label: "Nutzer klickt 'Calathea' in der Liste" },
  { from: 'start', to: 'pot', label: "Nutzer klickt 'Geigenfeige'" },
  { from: 'plant', to: 'basket', label: "Nutzer klickt 'In den Korb'" },
];

const FARN_PIN_TEXT = 'Der Korb-Knopf ist hier zu leise.';

const FARN_DRAFT: FramePoint = { frameId: 'plant', point: { x: 900, y: 520 } };

const FARN_PINS: CanvasPin[] = [
  {
    id: 'flow-pin',
    frameId: 'plant',
    label: '1',
    text: FARN_PIN_TEXT,
    author: 'Hanna',
    initials: 'H',
    count: 1,
    point: { x: 520, y: 301 },
  },
];

const FARN_THREAD: CommentThread = {
  id: 'flow-pin',
  place: 'pages/shop › 2',
  messages: [
    { author: 'Hanna', initials: 'H', when: 'vor 2 Std.', text: FARN_PIN_TEXT },
    { author: 'human', initials: 'H', own: true, when: 'vor 1 Std.', text: 'Ich ziehe ihn eine Stufe an.' },
  ],
};

const FARN_NOTES: FlowsPageNote[] = [
  { id: 'gap', text: 'Hier fehlt noch der Weg, wenn der Korb leer bleibt.', x: 790, y: 262 },
  { id: 'new', text: '', x: 0, y: 262 },
];

const FARN_ORPHANS: FlowsPageNote[] = [
  { id: 'lost-1', text: 'Rückweg bei leerem Korb', x: 1420, y: 60 },
  { id: 'lost-2', text: 'Lieferzeit klären', x: 1420, y: 300 },
];

/** Replaces a design-only prop that picks sample data with the inputs that data needs. */
export const DESIGN_HARNESS_SAMPLES: Record<string, (props: Props) => Props> = {
  'pages/flows': ({ notes, orphans, comments, thread, draft, ...props }) => ({
    ...props,
    shell: { ...SHELL_SAMPLE, product: 'farn' },
    flows: [FARN_FLOW, 'Konto anlegen', 'Retoure melden'],
    selected: FARN_FLOW,
    presets: [
      { value: 'desktop', label: 'Desktop · 1440 × 900' },
      { value: 'phone', label: 'Handy · 390 × 844' },
    ],
    preset: 'desktop',
    frames: FARN_FRAMES,
    lines: FARN_LINES,
    ...(comments ? { pins: FARN_PINS } : {}),
    ...(thread ? { thread: FARN_THREAD } : {}),
    ...(draft === undefined ? {} : { draft: FARN_DRAFT, draftText: draft }),
    notes: [...(notes ? FARN_NOTES : FARN_NOTES.filter((note) => note.text)), ...(orphans ? FARN_ORPHANS : [])],
  }),
  'components/comment-pin': ({ class: extra, ...props }) => ({
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} p-space-2`,
  }),
  'components/comment-target': ({ action: _action, interaction: _interaction, class: extra, ...props }) => ({
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} relative h-30 w-80`,
  }),
  'elements/variant-cell': ({
    shot: _shot,
    arrows: _arrows,
    look: _look,
    place: _place,
    sample: _sample,
    overlay: _overlay,
    class: extra,
    ...props
  }) => ({
    scale: 1,
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} w-60`,
  }),
  'components/shell-resize-handle': ({ class: extra, ...props }) => ({
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} relative block h-30 w-2 bg-et-surface-background`,
  }),
  'components/shell-system-picker': ({ class: extra, option: _option, interaction: _interaction, ...props }) => ({
    products: ['studio', 'timetrack', 'docs'],
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} relative box-border flex w-62 p-space-2`,
  }),
  'components/shell-collapse': ({ class: extra, ...props }) => ({
    ...props,
    class: `${typeof extra === 'string' ? extra : ''} p-space-2`,
  }),
  'components/agent-connect-dialog': (props) => ({ entry: DESIGN_MCP_SAMPLE_ENTRY, ...props }),
  'elements/shell-main': (props) => ({ products: SHELL_SAMPLE.products, ...props }),
  'elements/studio-menu': (props) => ({
    project: SHELL_SAMPLE.project,
    projects: SHELL_SAMPLE.projects,
    ...props,
  }),
  'elements/canvas-frames': ({
    zoom,
    class: extra,
    part,
    states: _states,
    target: _target,
    interaction: _interaction,
    mark,
    heads,
    diff,
    ...props
  }) => {
    const scale = parseFloat(String(zoom ?? '100%')) / 100;
    const id = String(part);
    const kind = (mark ?? 'rest') as keyof typeof CANVAS_FRAME_SOURCES;

    return {
      ...props,
      class: `${typeof extra === 'string' ? extra : ''} min-h-120`,
      ...(diff
        ? { frames: diffFramesOf('quantity-stepper') }
        : heads === 'open' || heads === 'folded'
          ? roundsOf(id, heads)
          : { frames: [{ id, label: id, ...CANVAS_FRAME_SOURCES[kind] }] }),
      selectedId: mark === 'selected' || mark === 'active' ? id : null,
      activeId: mark === 'active' ? id : null,
      cameraKey: 'elements/canvas-frames',
      restoredCamera: {
        x: 40 * scale,
        // The design rounds the room above its round bodies to 4 canvas px.
        y: (heads ? 48 + Math.round((ROUND_HEADS_ROOM + ROUND_HEADS_SCREEN / scale) / 4) * 4 : 48) * scale,
        zoom: scale,
      },
    };
  },
  'pages/sketches': ({
    part,
    same,
    comparing,
    known,
    added,
    wideState,
    withdrawn,
    points,
    pointsOpen,
    screen,
    multi,
    agent,
    blank,
    port,
    comments,
    confirm,
    ...props
  }) => {
    const { wholeScreen, ...screenSample } = SKETCH_SCREEN_SAMPLE;
    const kind = String(part ?? 'wide');
    const partSample = SKETCH_PART_SAMPLES[kind];

    if (!partSample) throw new Error(`no sample for prop part=${kind} of part pages/sketches`);

    const run = agent === undefined ? undefined : SKETCH_AGENT_RUNS[String(agent) as keyof typeof SKETCH_AGENT_RUNS];
    const merge = port === undefined ? undefined : SKETCH_MERGE_PORTS[String(port) as keyof typeof SKETCH_MERGE_PORTS];

    if (agent !== undefined && !run)
      throw new Error(`no sample for prop agent=${String(agent)} of part pages/sketches`);
    if (port !== undefined && !merge) throw new Error(`no sample for prop port=${String(port)} of part pages/sketches`);

    const { looks: _looks, ...sample } = screen
      ? { ...screenSample, looks: {}, wholeScreens: screen === 'whole' ? [wholeScreen] : [] }
      : partSample;
    const drawn = added ? withAddedState(sample.rows) : wideState ? withWideState(sample.rows) : sample.rows;
    const rows = sketchRowsOf(drawn, {
      same: same as string[] | undefined,
      comparing: comparing === true,
      known: known as string[] | undefined,
    }).map((row) =>
      withdrawn && row.key === SKETCH_WITHDRAWN.key ? { ...row, withdrawn: SKETCH_WITHDRAWN.reason } : row,
    );
    const shown = blank === true ? rows.map((row) => ({ ...row, shots: [] })) : rows;

    return {
      ...props,
      ...sample,
      rows: shown,
      ...(withdrawn ? { withdrawn } : {}),
      ...(points ? { openPoints: SKETCH_POINTS_SAMPLE, pointsClosed: pointsOpen !== true } : {}),
      ...(multi === 'three' || multi === 'many' ? sketchMultiSampleOf(multi) : {}),
      ...(run ? { agent: run } : {}),
      ...(merge ? { port: merge } : {}),
      ...(comments
        ? {
            comments: SKETCH_COMMENTS_SAMPLE,
            selectedComment: comments === 'listed' ? (SKETCH_COMMENTS_SAMPLE[0]?.id ?? null) : null,
            commentMode: comments !== 'listed',
            ...(comments === 'draft'
              ? { commentDraft: SKETCH_COMMENT_DRAFT_SAMPLE, draftText: SKETCH_COMMENT_DRAFT_TEXT }
              : {}),
          }
        : {}),
      ...(confirm === 'merge' || confirm === 'discard' ? { confirm } : {}),
    };
  },
  'pages/inbox': ({ thread, ...props }) => {
    const opened = thread as { id: string; text?: string; phase?: CommentSendPhase; reason?: string } | undefined;

    return opened
      ? { ...props, selectedId: opened.id, thread: inboxThreadSampleOf(opened), replyText: opened.text ?? '' }
      : props;
  },
  'pages/system': ({ build, call, listingError, folded, comments, developer, thread, selectedThread, ...props }) => {
    const exceptions = FARN_SYSTEM_EXCEPTIONS;
    const openCount = FARN_SYSTEM_OPEN_POINTS.reduce((sum, group) => sum + group.lines.length, exceptions.length);
    const selected = (thread ?? selectedThread ?? 0) as number;

    return {
      exceptions,
      openPoints: FARN_SYSTEM_OPEN_POINTS,
      ...props,
      shell: { ...SHELL_SAMPLE, product: 'farn' },
      tree: FARN_SYSTEM_TREE,
      part: `components/${FARN_SYSTEM_PART}`,
      frame: FARN_SYSTEM_PART,
      listingError: listingError ? LISTING_ERROR_SAMPLE : null,
      call: call ? { ...LEGACY_CALL_SAMPLE, transferred: call === 'transferred' } : null,
      themeSwitches: call ? THEME_SWITCHES_SAMPLE : [],
      foldedStates: folded ? FOLDED_STATES_SAMPLE : 0,
      ...(props['noted']
        ? {
            tree: { layers: [] },
            noteTitle: SYSTEM_LABELS.serverDown,
            noteHint: SHELL_LABELS.startServer,
          }
        : {}),
      ...(comments
        ? {
            comments: FARN_SYSTEM_COMMENTS,
            selectedComment: props['draft'] === undefined ? (FARN_SYSTEM_COMMENTS[selected]?.id ?? null) : null,
            writer: SYSTEM_COMMENT_WRITER_SAMPLE,
            thread: thread === undefined ? null : farnSystemThreadOf(thread as number),
          }
        : {}),
      buildReady: {
        ...farnBuildReadyOf(
          (build as BuildReadySample | undefined) ?? (props['nothingOpen'] ? 'ready' : 'blocked'),
          openCount,
        ),
        ...(developer ? { developer: DEVELOPER_REASONS_SAMPLE } : {}),
      },
    };
  },
};

/** Template inputs a part takes, read from `templates()` of a component the harness creates beside it. */
export const DESIGN_HARNESS_TEMPLATES: Record<string, Type<{ templates: () => Record<string, unknown> }>> = {
  'pages/sketches': DesignHarnessSketchShotsComponent,
  'pages/system': DesignHarnessSystemShotComponent,
};

/** Providers the harness mounts a part with, beside its own. */
export const DESIGN_HARNESS_PROVIDERS: Record<string, StaticProvider[]> = {
  'elements/canvas-frames': [
    { provide: FRAME_UNREPORTED_PAINT_MS, useValue: 0 },
    { provide: CANVAS_LIVE_REST_MS, useValue: 0 },
  ],
};

export type DesignHarnessDialog = {
  config: (origin: Element | null) => OverlayConfig;
  stage?: Type<{ origin: () => Element | null }>;
};

export const DESIGN_HARNESS_DIALOGS: Record<string, DesignHarnessDialog> = {
  'components/about-dialog': { config: () => studioDialogConfigOf(ABOUT_DIALOG_LABELS.title) },
  'components/agent-connect-dialog': { config: () => agentConnectDialogConfig() },
  'components/remove-project-dialog': { config: () => studioDialogConfigOf(REMOVE_PROJECT_DIALOG_LABELS.title) },
  'components/shortcuts-dialog': { config: () => studioDialogConfigOf(SHORTCUTS_DIALOG_LABELS.title) },
  'components/update-dialog': {
    config: (origin) => updateDialogConfigOf(origin),
    stage: DesignHarnessUpdateStageComponent,
  },
};
