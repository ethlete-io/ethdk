#!/usr/bin/env node
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('../electron/fixtures/', import.meta.url));
const fixture = (name) => join(fixtures, name);
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';
const NAMES_MARKER = 'Give names to the building blocks of one web page';
const LOOK = 'So sieht deine Variante gerendert aus';
const PRODUCT_ID = 'fake-produkt';
let created = null;
let counter = 0;

const write = (folder, file, from) => {
  mkdirSync(join(folder, file, '..'), { recursive: true });
  cpSync(fixture(from), join(folder, file), { recursive: true });
};

const jsonOf = (name) => JSON.parse(readFileSync(fixture(name), 'utf8'));

/** Every direction of the fixture round brings the foundations at its place in the four fixture rounds. */
const writeDirections = (folder) => {
  const round = jsonOf('round-1.json');
  const { palettes } = jsonOf('colors-round-1.json');
  const { pairings } = jsonOf('typography-round-1.json');
  const { scales } = jsonOf('spacing-round-1.json');
  const { sets } = jsonOf('icons-round-1.json');
  const directions = round.directions.map(({ id, name, why, recommended, sample }, at) => {
    const { heading, body } = pairings[at];
    const { base, steps, radius } = scales[at];
    const foundations = {
      colors: palettes[at].colors,
      typography: { heading, body },
      spacing: { base, steps, radius },
      icons: { set: sets[at].set },
    };

    return { id, name, why, recommended, sample, foundations };
  });
  writeFileSync(join(folder, 'start', 'round-1.json'), JSON.stringify({ ...round, directions }));
};

const NEXT = [
  {
    ready: (folder) => existsSync(join(folder, 'start', 'answers.json')),
    done: (folder) => existsSync(join(folder, 'start', 'round-1.json')),
    run: (folder) => {
      writeFileSync(join(folder, 'start', 'questions.json'), JSON.stringify({ step: 'richtung', questions: [] }));
      writeFileSync(join(folder, 'start', 'brief.json'), JSON.stringify({ idea: 'Fake', pages: ['Kontakt'] }));
      writeDirections(folder);
    },
    say: 'Drei Richtungen gezeichnet.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'start', 'direction.json')),
    done: (folder) => existsSync(join(folder, 'start', 'logo-round-1.json')),
    run: (folder) => {
      write(folder, 'start/logo-round-1.json', 'logo-round-1.json');
      for (const id of ['a', 'b', 'c']) {
        write(folder, `start/logo-round-1-${id}.svg`, 'logo-round-1-a.svg');
        write(folder, `start/logo-round-1-${id}-small.svg`, 'logo-round-1-a-small.svg');
      }
    },
    say: 'Drei Logos gezeichnet.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'logo', 'logo.json')),
    done: (folder) =>
      existsSync(join(folder, 'start', 'colors-round-1.json')) ||
      existsSync(join(folder, 'foundations', 'colors', 'colors.json')),
    run: (folder) => write(folder, 'start/colors-round-1.json', 'colors-round-glass.json'),
    say: 'Drei Farbwelten gezeichnet.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'colors', 'colors.json')),
    done: (folder) =>
      existsSync(join(folder, 'start', 'typography-round-1.json')) ||
      existsSync(join(folder, 'foundations', 'typography', 'typography.json')),
    run: (folder) => write(folder, 'start/typography-round-1.json', 'typography-round-1.json'),
    say: 'Drei Schriftpaare gezeichnet.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'typography', 'typography.json')),
    done: (folder) =>
      existsSync(join(folder, 'start', 'spacing-round-1.json')) ||
      existsSync(join(folder, 'foundations', 'spacing', 'spacing.json')),
    run: (folder) => write(folder, 'start/spacing-round-1.json', 'spacing-round-1.json'),
    say: 'Drei Abstandsskalen gezeichnet.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'spacing', 'spacing.json')),
    done: (folder) =>
      existsSync(join(folder, 'start', 'icons-round-1.json')) ||
      existsSync(join(folder, 'foundations', 'icons', 'icons.json')),
    run: (folder) => write(folder, 'start/icons-round-1.json', 'icons-round-1.json'),
    say: 'Drei Icon-Sets gezeigt.',
  },
  {
    ready: (folder) =>
      !!process.env.FAKE_AGENT_PICTURE_QUESTION && existsSync(join(folder, 'foundations', 'icons', 'icons.json')),
    done: (folder) => readFileSync(join(folder, 'start', 'answers.json'), 'utf8').includes('pictures:start'),
    run: (folder) =>
      writeFileSync(
        join(folder, 'start', 'questions.json'),
        JSON.stringify({ step: 'startseite', picturesFor: 'start', text: 'Hast du passende Bilder?' }),
      ),
    say: 'Für den Entwurf fehlen noch Bilder.',
  },
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'icons', 'icons.json')),
    done: (folder) => existsSync(join(folder, 'pages', 'start', 'layouts-round-1')),
    run: (folder) => {
      const dir = join(folder, 'pages', 'start', 'layouts-round-1');
      mkdirSync(dir, { recursive: true });
      ['Ruhig', 'Dicht', 'Bühne'].forEach((name, index) => {
        const id = name.toLowerCase().replace('ü', 'ue');
        writeFileSync(
          join(dir, `${id}.json`),
          JSON.stringify({ name, why: `Aufbau ${name}.`, recommended: index === 0 }),
        );
        writeFileSync(
          join(dir, `${id}.html`),
          `<header class="kopf" data-section="kopf" data-shared><a href="#">Start</a></header>\n<main class="${id}" data-section="inhalt"><h1>${name}</h1></main>\n`,
        );
        writeFileSync(join(dir, `${id}.css`), `.${id} { display: grid; gap: ${16 * (index + 1)}px; }\n`);
      });
    },
    say: 'Drei Aufbauten für die Startseite gezeichnet.',
  },
];

const drawWholeVariants = (folder, id, name) => {
  const dir = join(folder, 'pages', id, 'layouts-round-1');
  mkdirSync(dir, { recursive: true });
  for (const [at, variant] of ['liste', 'raster'].entries()) {
    writeFileSync(
      join(dir, `${variant}.json`),
      JSON.stringify({ name: variant, why: `Aufbau ${variant}.`, recommended: at === 0, page: { name } }),
    );
    writeFileSync(
      join(dir, `${variant}.html`),
      `<main><section data-section="${variant}" data-name="${name}"><h1>${name}</h1></section></main>\n`,
    );
    writeFileSync(join(dir, `${variant}.css`), `h1 { margin: ${16 * (at + 1)}px; }\n`);
  }
};

const tool = (id, file) => {
  emit({
    type: 'assistant',
    message: { id: `msg_tool_${id}`, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file } }] },
  });
  emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};

const reply = (text) => {
  const id = `msg_${++counter}`;
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({
    type: 'stream_event',
    event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  });
  emit({
    type: 'stream_event',
    event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
  });
  emit({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: text });
};

/** With `FAKE_AGENT_NAMES_GATE` the names wait until that file exists. */
const replyNames = () => {
  const gate = process.env.FAKE_AGENT_NAMES_GATE;
  if (gate && !existsSync(gate)) return setTimeout(replyNames, 50);

  return reply(process.env.FAKE_AGENT_NAMES || '{ "names": {}, "same": [] }');
};

/** `FAKE_AGENT_SCRIPT` names a JSON list of `{ when, files, say, gate, steps }`: the first entry whose `when` (a text or a list of texts) a message contains writes its files into the product, once the file `gate` exists. Its `steps` (`{ gate, starts, files }`) run first, one after the other; `starts` names files the agent begins to write. */
const entryOf = (text) => {
  const path = process.env.FAKE_AGENT_SCRIPT;

  return path && existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8')).find(({ when }) => [when].flat().every((part) => text.includes(part)))
    : null;
};

const writeAll = (files, folder) => {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), content);
  }
};

const scripted = (entry, folder, steps = entry.steps ?? []) => {
  const [step, ...rest] = steps;
  const { gate, starts = [], files = {} } = step ?? entry;
  if (gate && !existsSync(gate)) return setTimeout(() => scripted(entry, folder, steps), 50);
  for (const file of starts) tool(`tool_${++counter}`, join(folder, file));
  writeAll(files, folder);

  return step ? scripted(entry, folder, rest) : reply(entry.say);
};

const turn = (text) => {
  if (text.includes(NAMES_MARKER)) return replyNames();
  const root = join(process.env.FAKE_AGENT_PROJECT, '.ethlete', 'design');
  if (text.includes(KICKOFF)) return reply('Was möchtest du gestalten?');
  if (process.cwd() === root && !created) {
    created = join(root, PRODUCT_ID);
    mkdirSync(join(created, 'start'), { recursive: true });
    writeFileSync(join(created, 'product.json'), JSON.stringify({ name: 'Fake Produkt' }));
    write(created, 'start/questions.json', 'questions.json');
    tool('tool_product', join(created, 'product.json'));
    tool('tool_questions', join(created, 'start', 'questions.json'));

    return reply('Produkt angelegt. Ein paar Fragen dazu.');
  }
  const folder = process.cwd() === root ? created : process.cwd();
  const entry = folder && entryOf(text);
  if (entry) return scripted(entry, folder);
  if (text.includes(LOOK)) return reply('Passt so.');
  const further = /Bau die Seite (.+)\./u.exec(text);
  if (further && folder) {
    const id = further[1].toLowerCase();
    drawWholeVariants(folder, id, further[1]);

    return reply('Zwei Aufbauten gezeichnet.');
  }
  const next = folder && NEXT.find((entry) => entry.ready(folder) && !entry.done(folder));
  if (!next) return reply('Verstanden.');
  next.run(folder);

  return reply(next.say);
};

process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\n').filter(Boolean)) {
    const content = JSON.parse(line).message.content;
    if (process.env.FAKE_AGENT_TURN_LOG)
      appendFileSync(process.env.FAKE_AGENT_TURN_LOG, `${JSON.stringify(content)}\n`);
    turn(typeof content === 'string' ? content : JSON.stringify(content));
  }
});
setInterval(() => undefined, 1000);
