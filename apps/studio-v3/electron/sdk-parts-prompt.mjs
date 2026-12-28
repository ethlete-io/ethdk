import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { SDK_DOCS_DIR, sdkFunctionPagesBeside } from './sdk-docs.mjs';
import { sdkClasses, sdkClassesOn } from './sdk-hosts.mjs';

const EXAMPLES_FILE = fileURLToPath(new URL('./sdk-tag-examples.json', import.meta.url));

const examplesOfFile = () => JSON.parse(readFileSync(EXAMPLES_FILE, 'utf8'));

const tagsIntroOf = () =>
  `Every SDK part has a page with all its inputs (values, default, what each does), content places, headless directives, variables and the functions a class calls (more of them: ${sdkFunctionPagesBeside(
    new Set(sdkClasses().map(({ part }) => part)),
  )
    .map((page) => `\`${page}\``)
    .join(
      ', ',
    )}): \`${SDK_DOCS_DIR}/<part>.md\`. An example below shows one use of its kind, not what its inputs are for: when you need a part to look or behave in any way the example does not show, read its page first; \`|\` parts the values an input takes, and \`more:\` names the parts in it, each with the inputs the example does not show. Studio refuses an input or value a tag does not take and names the ones it takes. In a page the copy, the links and the state are yours: a value in \`[(value)]\` or \`[(checked)]\` is a signal of the class.`;

const valuesOf = (inputs) =>
  Object.entries(inputs)
    .map(([name, { values }]) => `\`${name}\` ${values.join('|')}`)
    .join(', ');

const SOURCE_TEMPLATE = /^\s*template: '(.*)',$/mu;

/** The SDK classes of an example, in the order its markup and then the template of its source name them. */
const classesIn = ({ html, source = [] }) => {
  const found = new Set();
  class Hosts extends TmplAstRecursiveVisitor {
    visitElement(element) {
      for (const one of sdkClassesOn(element)) found.add(one);
      super.visitElement(element);
    }
    visitTemplate(template) {
      for (const one of sdkClassesOn(template)) found.add(one);
      super.visitTemplate(template);
    }
  }
  for (const text of [html, SOURCE_TEMPLATE.exec(source.join('\n'))?.[1] ?? ''])
    tmplAstVisitAll(new Hosts(), parseTemplate(text, 'example.html').nodes);

  return found;
};

/** The parts of an example, each with the inputs of its classes that neither it nor an earlier example names. */
const moreOf = (example, shown, told) => {
  const isShown = (input) =>
    shown.includes(input) ||
    example.about.includes(`\`${input}\``) ||
    new RegExp(`[\\s[(]${input}[\\])=]`, 'u').test(example.html);
  const more = new Map();
  for (const { name, part, inputs } of classesIn(example)) {
    const names = more.get(part) ?? new Set();
    more.set(part, names);
    if (told.has(name)) continue;
    told.add(name);
    for (const input of Object.keys(inputs)) if (!isShown(input)) names.add(input);
  }

  return [...more].map(([part, names]) => [`\`${part}\``, [...names].join(', ')].filter(Boolean).join(': ')).join('; ');
};

const tagOf = (kind, example, inputs, told) => {
  const { about, html, source } = example;
  const values = valuesOf(inputs);
  const code = source ? `\n  \`\`\`ts\n${source.map((line) => (line ? `  ${line}` : '')).join('\n')}\n  \`\`\`` : '';

  return `- ${kind}: ${about}${values ? ` ${values}.` : ''} \`${html}\` more: ${moreOf(example, Object.keys(inputs), told)}${code}`;
};

const otherPartsOf = (examples) => {
  const named = new Set(Object.values(examples).flatMap((example) => [...classesIn(example)].map(({ part }) => part)));
  const others = new Set(sdkClasses().flatMap(({ part }) => (named.has(part) ? [] : [part])));

  return `- The parts without an example here: ${[...others].map((part) => `\`${part}\``).join(', ')}.`;
};

/** The prompt list of the SDK tags a page writes itself: per kind one sentence, the values of its inputs, one example and the names of its other inputs, then every other part by its page. */
export const sdkTagsPromptOf = (rows = SDK_PARTS, examples = examplesOfFile()) => {
  const told = new Set();
  const tags = Object.entries(examples).map(([kind, example]) => tagOf(kind, example, rows[kind]?.inputs ?? {}, told));

  return [tagsIntroOf(), ...tags, otherPartsOf(examples)].join('\n');
};
