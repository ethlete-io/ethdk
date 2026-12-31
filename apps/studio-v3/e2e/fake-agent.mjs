#!/usr/bin/env node
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureLooks } from '../electron/fixtures/looks.mjs';

const fixtures = fileURLToPath(new URL('../electron/fixtures/', import.meta.url));
const fixture = (name) => join(fixtures, name);
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';
const NAMES_MARKER = 'Give names to the building blocks of one web page';
const OWN_LOOKS = 'Zeig mir drei Seiten mit eigenem Aussehen';
const LOOKS = ['So sieht deine Variante gerendert aus', 'Das fiel beim Zeichnen auf'];
const QUOTED_REQUEST = /Das hat die Person verlangt:(?:\n|\\n).*?(?=Variante „[^“]*“:(?:\n|\\n))/su;
const PRODUCT_ID = 'fake-produkt';
let created = null;
let counter = 0;

const write = (folder, file, from) => {
  mkdirSync(join(folder, file, '..'), { recursive: true });
  cpSync(fixture(from), join(folder, file), { recursive: true });
};

const LOOK_CSS =
  'background: var(--et-surface-background); color: var(--et-surface-text); font-family: var(--et-font-family);';
const HEADING_CSS = 'h1 { font-family: var(--et-font-family-heading); }\n';

/** With `FAKE_AGENT_FLAT_LOOKS` the surface of every look equals its page background. */
const briefLooks = () =>
  process.env.FAKE_AGENT_FLAT_LOOKS
    ? fixtureLooks().map((look) => ({ ...look, colors: { ...look.colors, surface: look.colors.background } }))
    : fixtureLooks();

const lookBrief = () =>
  JSON.stringify({
    variants: briefLooks().map((foundations, at) => ({
      id: 'abc'[at],
      name: `Entwurf ${at + 1}`,
      recommended: at === 0,
      direction: `Idee ${at + 1}`,
      why: `Aussehen ${at + 1}.`,
      foundations,
    })),
  });

const drawWorker = (folder, text) => {
  const html = /`([^`]+\.html)`/u.exec(text)[1];
  const id = /id `([a-z0-9-]+)`/u.exec(text)[1];
  const level = /`([a-z0-9-]+)` \((?:light|dark), elevation 1/u.exec(text)?.[1];
  writeAll(
    {
      [html]: `<main class="${id}" data-section="inhalt"><studio-logo></studio-logo><h1>Entwurf</h1><p>Der Text der Seite ${id}.</p><p class="stufe"${level ? ` etProvideSurface="${level}"` : ''}><studio-icon name="search"></studio-icon></p></main>\n`,
      [html.replace(/html$/u, 'css')]:
        `.${id} { display: grid; gap: var(--space-4); padding: var(--space-5); min-height: 600px; align-content: start; ${LOOK_CSS} }\n${HEADING_CSS}.stufe { padding: var(--space-4); border-radius: var(--et-radius-md); background: ${level ? 'var(--et-surface-background)' : 'var(--et-surface-next-background)'}; }\n`,
    },
    folder,
  );
};

const drawLooks = (folder) => {
  const pages = join(folder, 'pages', 'start');
  let number = 1;
  while (existsSync(join(pages, `layouts-round-${number}`))) number++;
  const dir = join(pages, `layouts-round-${number}`);
  mkdirSync(dir, { recursive: true });
  fixtureLooks().forEach((foundations, at) => {
    const id = 'abc'[at];
    const name = `Entwurf ${at + 1}`;
    const files = {
      json: JSON.stringify({ name, why: `Aussehen ${at + 1}.`, recommended: at === 0, foundations }),
      html: `<main class="${id}" data-section="inhalt"><studio-logo></studio-logo><h1>${name}</h1><studio-icon name="search"></studio-icon></main>\n`,
      css: `.${id} { display: grid; gap: var(--space-4); padding: var(--space-5); ${LOOK_CSS} }\n${HEADING_CSS}`,
    };
    for (const [ext, content] of Object.entries(files)) writeFileSync(join(dir, `${id}.${ext}`), content);
  });
};

const PICTURE_QUESTION = {
  ready: (folder) =>
    !!process.env.FAKE_AGENT_PICTURE_QUESTION && existsSync(join(folder, 'foundations', 'logo', 'logo.json')),
  done: (folder) => readFileSync(join(folder, 'start', 'answers.json'), 'utf8').includes('pictures:start'),
  run: (folder) =>
    writeFileSync(
      join(folder, 'start', 'questions.json'),
      JSON.stringify({ step: 'startseite', picturesFor: 'start', text: 'Hast du passende Bilder?' }),
    ),
  say: 'Für den Entwurf fehlen noch Bilder.',
};

const NEXT = [
  {
    ready: (folder) => existsSync(join(folder, 'start', 'answers.json')),
    done: (folder) => existsSync(join(folder, 'start', 'logo-round-1.json')),
    run: (folder) => {
      writeFileSync(join(folder, 'start', 'questions.json'), JSON.stringify({ step: 'logo', questions: [] }));
      writeFileSync(
        join(folder, 'start', 'brief.json'),
        JSON.stringify({ idea: 'Fake', wishes: [{ text: 'Kontakt', met: false }] }),
      );
      write(folder, 'start/logo-round-1.json', 'logo-round-1.json');
      for (const id of ['a', 'b', 'c']) {
        write(folder, `start/logo-round-1-${id}.svg`, 'logo-round-1-a.svg');
        write(folder, `start/logo-round-1-${id}-small.svg`, 'logo-round-1-a-small.svg');
      }
    },
    say: 'Drei Logos gezeichnet.',
  },
  PICTURE_QUESTION,
  {
    ready: (folder) => existsSync(join(folder, 'foundations', 'logo', 'logo.json')),
    done: (folder) => existsSync(join(folder, 'pages', 'start', 'layouts-round-1')),
    run: drawLooks,
    say: 'Drei Seiten zur Auswahl gezeichnet.',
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

const tool = (id, file, use = { name: 'Write', input: { file_path: file } }, act = () => undefined) => {
  emit({
    type: 'assistant',
    message: { id: `msg_tool_${id}`, content: [{ type: 'tool_use', id, ...use }] },
  });
  act();
  emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};

const reply = (text, tokens) => {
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
  emit({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: text,
    ...(tokens && { usage: { output_tokens: tokens } }),
  });
};

/** With `FAKE_AGENT_NAMES_GATE` the names wait until that file exists. */
const replyNames = () => {
  const gate = process.env.FAKE_AGENT_NAMES_GATE;
  if (gate && !existsSync(gate)) return setTimeout(replyNames, 50);

  return reply(process.env.FAKE_AGENT_NAMES || '{ "names": {}, "same": [] }');
};

/** `FAKE_AGENT_SCRIPT` names a JSON list of `{ when, said, files, say, error, tokens, gate, steps }`: the first entry whose `when` (a text or a list of texts) a message contains, and whose `said` it ends with, writes its files into the product, once the file `gate` exists; with `error` its session fails instead of saying `say`. Its `steps` (`{ gate, notes, visits, starts, files }`) run first, one after the other; `notes` is what the agent says in between, `visits` are the addresses it opens, `starts` names files it begins to write. A file outside of `starts` comes without a call, as an edit from outside: Studio may show the answer before it. A wish that a look only quotes counts for no entry. `edits` (`{ [file]: { of, from, to } }`) writes the file `of` as it is in that turn, with `from` replaced by `to`. */
const entryOf = (text) => {
  const path = process.env.FAKE_AGENT_SCRIPT;
  const asked = text.replace(QUOTED_REQUEST, '');

  return path && existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8')).find(
        ({ when = [], said = '' }) => [when].flat().every((part) => asked.includes(part)) && asked.endsWith(said),
      )
    : null;
};

const writeAll = (files, folder) => {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), content);
  }
};

const editedOf = (edits, folder) =>
  Object.fromEntries(
    Object.entries(edits)
      .filter(([, { of }]) => existsSync(join(folder, of)))
      .map(([file, { of, from = '', to = '' }]) => [file, readFileSync(join(folder, of), 'utf8').replace(from, to)]),
  );

/** One piece of the input of a `Write` as the CLI streams it; the file itself comes only with the last one. */
const streamed = ({ file, text, isFirst, isLast }, folder) => {
  const event = (one) => emit({ type: 'stream_event', event: one });
  const json = (partial_json) =>
    event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } });
  if (isFirst) {
    event({ type: 'message_start', message: { id: `msg_${++counter}` } });
    const content_block = { type: 'tool_use', id: `tool_${counter}`, name: 'Write', input: {} };
    event({ type: 'content_block_start', index: 0, content_block });
    json(`{"file_path":${JSON.stringify(join(folder, file))},"content":"`);
  }
  json(JSON.stringify(text).slice(1, -1));
  if (!isLast) return;
  json('"}');
  event({ type: 'content_block_stop', index: 0 });
};

const scripted = (entry, folder, steps = entry.steps ?? []) => {
  const [step, ...rest] = steps;
  const { gate, notes = [], visits = [], starts = [], files = {}, stream = null } = step ?? entry;
  if (gate && !existsSync(gate)) return setTimeout(() => scripted(entry, folder, steps), 50);
  for (const text of notes)
    emit({ type: 'assistant', message: { id: `msg_${++counter}`, content: [{ type: 'text', text }] } });
  if (stream) streamed(stream, folder);
  for (const url of visits) tool(`tool_${++counter}`, null, { name: 'WebFetch', input: { url } });
  for (const file of starts)
    tool(`tool_${++counter}`, join(folder, file), undefined, () =>
      writeAll(file in files ? { [file]: files[file] } : {}, folder),
    );
  writeAll(Object.fromEntries(Object.entries(files).filter(([file]) => !starts.includes(file))), folder);
  if (!step) writeAll(editedOf(entry.edits ?? {}, folder), folder);

  if (step) return scripted(entry, folder, rest);
  if (entry.error) return emit({ type: 'result', subtype: 'success', is_error: true, result: entry.error });

  return reply(entry.say, entry.tokens);
};

/** With `FAKE_AGENT_PRODUCT_GATE` the first message makes no product until that file exists. With `FAKE_AGENT_OWN_LOGO` it names the first PNG of that message as the logo. */
const turn = (text) => {
  if (text.includes(NAMES_MARKER)) return replyNames();
  const root = join(process.env.FAKE_AGENT_PROJECT, '.ethlete', 'design');
  if (text.includes(KICKOFF)) return reply('Was möchtest du gestalten?');
  if (process.cwd() === root && !created) {
    const gate = process.env.FAKE_AGENT_PRODUCT_GATE;
    if (gate && !existsSync(gate)) return setTimeout(() => turn(text), 50);
    created = join(root, PRODUCT_ID);
    mkdirSync(join(created, 'start'), { recursive: true });
    writeFileSync(join(created, 'product.json'), JSON.stringify({ name: 'Fake Produkt' }));
    write(created, 'start/questions.json', 'questions.json');
    const logo = process.env.FAKE_AGENT_OWN_LOGO && /^- (\/.+?\.png)/mu.exec(text)?.[1];
    if (logo) writeFileSync(join(created, 'start/own-logo.json'), JSON.stringify({ file: logo }));
    tool('tool_product', join(created, 'product.json'));
    tool('tool_questions', join(created, 'start', 'questions.json'));

    return reply('Produkt angelegt. Ein paar Fragen dazu.');
  }
  const folder = process.cwd() === root ? created : process.cwd();
  const entry = folder && entryOf(text);
  if (entry) return scripted(entry, folder);
  if (LOOKS.some((look) => text.includes(look))) return reply('Passt so.');
  const asksPictures = !!folder && PICTURE_QUESTION.ready(folder) && !PICTURE_QUESTION.done(folder);
  if (folder && !asksPictures && text.includes('answer with only this JSON') && text.includes('"foundations"'))
    return reply(lookBrief());
  if (folder && text.includes('Studio runs one session per variant')) {
    drawWorker(folder, text);

    return reply('Die Seite steht.');
  }
  if (text.includes(OWN_LOOKS) && folder) {
    drawLooks(folder);

    return reply('Drei Seiten mit eigenem Aussehen gezeichnet.');
  }
  const file = folder && join(folder, 'start', 'brief.json');
  const brief = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const further = brief?.wishes?.find((wish) => !wish.met && text.endsWith(wish.text))?.text;
  if (further) {
    drawWholeVariants(folder, further.toLowerCase(), further);
    const wishes = brief.wishes.map((wish) => (wish.text === further ? { ...wish, met: true } : wish));
    writeFileSync(file, JSON.stringify({ ...brief, wishes }));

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
