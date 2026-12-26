import { Tree } from '@nx/devkit';

export const MIGRATION_TASK_KIND = {
  WARNING: 'warning',
  MANUAL_REVIEW: 'manual-review',
  FOLLOW_UP: 'follow-up',
} as const;

export type MigrationTaskKind = (typeof MIGRATION_TASK_KIND)[keyof typeof MIGRATION_TASK_KIND];

export type MigrationTaskLocation = {
  filePath: string;
  line?: number;
};

export type MigrationTask = {
  id: string;
  kind: MigrationTaskKind;
  title: string;
  summary: string;
  action: string;
  locations: MigrationTaskLocation[];
  source: string;
  dedupeKey: string;
};

type AddMigrationTaskInput = {
  kind: MigrationTaskKind;
  title: string;
  summary: string;
  action: string;
  locations?: MigrationTaskLocation[];
  source: string;
  dedupeKey?: string;
};

export type MigrationTaskReportConfig = {
  path: string;
  idPrefix: string;
  title: string;
  generatorName: string;
  context: readonly string[];
};

const renderLocation = ({ filePath, line }: MigrationTaskLocation) => `${filePath}${line ? `:${line}` : ''}`;

const renderTaskLocations = (locations: readonly MigrationTaskLocation[]) => {
  if (locations.length === 0) {
    return '- None recorded';
  }

  return locations.map((location) => `- ${renderLocation(location)}`).join('\n');
};

const TASK_HEADING = /^### ([A-Z]+)-(\d+) - (.+)$/;
const MACHINE_SUMMARY_HEADING = '## Machine Summary';

const formatTaskId = (idPrefix: string, index: number) => `${idPrefix}-${String(index).padStart(3, '0')}`;

const parseRecordedTasks = (report: string, idPrefix: string) => {
  const recorded: { index: number; title: string; locations: string[] }[] = [];
  const [tasksSection = ''] = report.split(MACHINE_SUMMARY_HEADING);

  for (const line of tasksSection.split(/\r?\n/)) {
    const [, prefix, index, title] = TASK_HEADING.exec(line) ?? [];

    if (prefix === idPrefix && index && title) {
      recorded.push({ index: Number(index), title: title.trim(), locations: [] });
    } else if (line.startsWith('- ')) {
      recorded.at(-1)?.locations.push(line.slice(2).trim());
    }
  }

  return recorded;
};

const isInFile = (location: string, filePath: string) =>
  location === filePath || (location.startsWith(`${filePath}:`) && /^\d+$/.test(location.slice(filePath.length + 1)));

const withoutRecordedLocations = (task: MigrationTask, recordedLocations: readonly string[]) => {
  if (task.kind !== MIGRATION_TASK_KIND.MANUAL_REVIEW) {
    return task.locations.filter((location) => !recordedLocations.includes(renderLocation(location)));
  }

  // A manual review is raised again on every run, and its line may have moved since it was recorded.
  return task.locations.filter((location, index) => {
    const nth = task.locations.slice(0, index).filter(({ filePath }) => filePath === location.filePath).length;

    return nth >= recordedLocations.filter((recorded) => isInFile(recorded, location.filePath)).length;
  });
};

export class MigrationTaskReport {
  tasks: MigrationTask[] = [];

  constructor(private readonly config: MigrationTaskReportConfig) {}

  addTask(input: AddMigrationTaskInput) {
    const dedupeKey = input.dedupeKey ?? `${input.kind}:${input.title}:${input.summary}:${input.action}`;
    const existing = this.tasks.find((task) => task.dedupeKey === dedupeKey);

    if (existing) {
      existing.locations.push(...(input.locations ?? []));
      return;
    }

    this.tasks.push({
      id: formatTaskId(this.config.idPrefix, this.tasks.length + 1),
      kind: input.kind,
      title: input.title,
      summary: input.summary,
      action: input.action,
      locations: input.locations ?? [],
      source: input.source,
      dedupeKey,
    });
  }

  addWarning(input: Omit<AddMigrationTaskInput, 'kind'>) {
    this.addTask({ ...input, kind: MIGRATION_TASK_KIND.WARNING });
  }

  addManualReview(input: Omit<AddMigrationTaskInput, 'kind'>) {
    this.addTask({ ...input, kind: MIGRATION_TASK_KIND.MANUAL_REVIEW });
  }

  addFollowUp(input: Omit<AddMigrationTaskInput, 'kind'>) {
    this.addTask({ ...input, kind: MIGRATION_TASK_KIND.FOLLOW_UP });
  }

  printSummary() {
    if (this.tasks.length === 0) {
      return;
    }

    console.warn(`\n⚠️ Generated ${this.tasks.length} follow-up task${this.tasks.length === 1 ? '' : 's'}:`);

    this.tasks.forEach((task) => {
      const locations = task.locations
        .map((location) => `${location.filePath}${location.line ? `:${location.line}` : ''}`)
        .join(', ');

      console.warn(` - ${task.id} [${task.kind}] ${task.title}${locations ? ` (${locations})` : ''}`);
    });

    console.warn(`\n📄 See ${this.config.path} for the AI-ready follow-up list.`);
  }

  writeToTree(tree: Tree) {
    const { path, idPrefix } = this.config;
    const existing = tree.read(path, 'utf-8') ?? '';
    const recorded = parseRecordedTasks(existing, idPrefix);

    if (recorded.length === 0) {
      tree.write(path, renderMigrationReportMarkdown(this.config, this.tasks));
      return;
    }

    const highestIndex = Math.max(...recorded.map(({ index }) => index));

    this.tasks = this.tasks
      .map((task) => {
        const recordedLocations = recorded.filter(({ title }) => title === task.title).flatMap((r) => r.locations);

        return { ...task, locations: withoutRecordedLocations(task, recordedLocations) };
      })
      .filter((task) => task.locations.length > 0)
      .map((task, index) => ({ ...task, id: formatTaskId(idPrefix, highestIndex + index + 1) }));

    if (this.tasks.length > 0) {
      tree.write(path, appendTasks(existing, this.tasks));
    }
  }
}

const renderTasks = (tasks: readonly MigrationTask[]) =>
  tasks
    .map((task) =>
      [
        `### ${task.id} - ${task.title}`,
        '',
        '- Status: open',
        `- Kind: ${task.kind}`,
        `- Source: ${task.source}`,
        `- Summary: ${task.summary}`,
        `- Suggested action: ${task.action}`,
        '- Locations:',
        renderTaskLocations(task.locations),
        '',
      ].join('\n'),
    )
    .join('');

const renderMachineTasks = (tasks: readonly MigrationTask[]) =>
  tasks.flatMap((task) => {
    const nestedLocations = task.locations.flatMap((location) => {
      const lines = [`      - filePath: ${location.filePath}`];

      if (location.line) {
        lines.push(`        line: ${location.line}`);
      }

      return lines;
    });

    return [
      `  - id: ${task.id}`,
      `    status: open`,
      `    kind: ${task.kind}`,
      `    source: ${task.source}`,
      `    title: ${task.title}`,
      `    summary: ${task.summary}`,
      `    action: ${task.action}`,
      `    locations:`,
      ...(nestedLocations.length > 0 ? nestedLocations : ['      []']),
    ];
  });

const appendTasks = (report: string, tasks: readonly MigrationTask[]) => {
  const summaryStart = report.indexOf(MACHINE_SUMMARY_HEADING);
  const tasksPart = summaryStart === -1 ? report : report.slice(0, summaryStart);
  const summaryPart = summaryStart === -1 ? '' : report.slice(summaryStart);
  const fenceEnd = summaryPart.lastIndexOf('```');
  const summary =
    fenceEnd === -1
      ? summaryPart
      : `${summaryPart.slice(0, fenceEnd)}${renderMachineTasks(tasks).join('\n')}\n${summaryPart.slice(fenceEnd)}`;

  return `${tasksPart.trimEnd()}\n\n${renderTasks(tasks)}\n${summary}`;
};

const renderMigrationReportMarkdown = (config: MigrationTaskReportConfig, tasks: readonly MigrationTask[]) => {
  const header = [
    `# ${config.title}`,
    '',
    `This file is generated by the \`${config.generatorName}\` generator.`,
    '',
    '## Context',
    '',
    ...config.context,
    '',
    '## AI Instructions',
    '',
    '1. Re-read the referenced files before changing anything. The migration output is only a starting point.',
    '2. Prefer minimal fixes that align with the current runtime APIs in `@ethlete/query`.',
    '3. Update or remove a task only after the code and tests confirm that it is resolved.',
    '4. If a task is still ambiguous after inspection, keep it open and append a short note instead of guessing.',
    '',
    '## Task Format',
    '',
    '- `Status`: always treat generated tasks as `open` until verified manually or by tests.',
    '- `Kind`: `warning`, `manual-review`, or `follow-up`.',
    '- `Source`: which migration phase raised the task.',
    '',
  ].join('\n');

  if (tasks.length === 0) {
    return `${header}## Tasks\n\nNo open follow-up tasks were recorded during this migration run.\n`;
  }

  const machineSection = [
    MACHINE_SUMMARY_HEADING,
    '',
    '```yaml',
    'tasks:',
    ...renderMachineTasks(tasks),
    '```',
    '',
  ].join('\n');

  return `${header}## Tasks\n\n${renderTasks(tasks)}${machineSection}`;
};
