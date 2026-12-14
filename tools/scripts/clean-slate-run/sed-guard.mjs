#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const shellWords = (text) => {
  const words = [];
  let word = null;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < text.length) word += text[++i];
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      word ??= '';
    } else if (ch === '\\' && i + 1 < text.length) {
      word = (word ?? '') + text[++i];
    } else if (/\s/u.test(ch)) {
      if (word !== null) words.push(word);
      word = null;
    } else word = (word ?? '') + ch;
  }
  if (word !== null) words.push(word);
  return words;
};

export const commandParts = (command) => {
  const parts = [];
  let part = '';
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = null;
      part += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      part += ch;
    } else if (ch === ';' || ch === '|' || (ch === '&' && command[i + 1] === '&')) {
      parts.push(part);
      part = '';
      if (ch !== ';' && command[i + 1] === ch) i++;
    } else part += ch;
  }
  parts.push(part);
  return parts.map((p) => p.trim()).filter(Boolean);
};

const skipDelimited = (script, i, delimiter) => {
  for (; i < script.length; i++) {
    if (script[i] === '\\') i++;
    else if (script[i] === delimiter) return i + 1;
  }
  return i;
};

const skipAddress = (script, i) => {
  if (script[i] === '$') return i + 1;
  if (/\d/u.test(script[i] ?? '')) {
    while (/[\d~]/u.test(script[i] ?? '')) i++;
    return i;
  }
  if (script[i] === '/') return skipDelimited(script, i + 1, '/');
  if (script[i] === '\\') return skipDelimited(script, i + 2, script[i + 1]);
  return i;
};

export const sedScriptWrites = (script) => {
  let i = 0;
  while (i < script.length) {
    while (/[\s;{}!]/u.test(script[i] ?? '')) i++;
    if (i >= script.length) break;
    i = skipAddress(script, i);
    while (/\s/u.test(script[i] ?? '')) i++;
    if (script[i] === ',') {
      i++;
      while (/\s/u.test(script[i] ?? '')) i++;
      if (script[i] === '+' || script[i] === '~') i++;
      i = skipAddress(script, i);
    }
    while (/[\s!]/u.test(script[i] ?? '')) i++;
    const command = script[i++];
    if (command === undefined) break;
    if ('wWrRe'.includes(command)) return true;
    if (command === 's' || command === 'y') {
      const delimiter = script[i];
      i = skipDelimited(script, i + 1, delimiter);
      i = skipDelimited(script, i, delimiter);
      if (command === 's') {
        const flagsStart = i;
        while (i < script.length && !/[;\n}]/u.test(script[i])) i++;
        if (/[we]/u.test(script.slice(flagsStart, i))) return true;
      }
    } else if ('aic'.includes(command)) {
      while (i < script.length && script[i] !== '\n') i++;
    } else if (':btT'.includes(command)) {
      while (i < script.length && !/[;\n]/u.test(script[i])) i++;
    }
  }
  return false;
};

export const sedPartWrites = (part) => {
  const words = shellWords(part);
  if (words[0] !== 'sed') return false;
  const scripts = [];
  let positional = null;
  for (let k = 1; k < words.length; k++) {
    const word = words[k];
    if (word === '-e' || word === '--expression') scripts.push(words[++k] ?? '');
    else if (word.startsWith('--expression=')) scripts.push(word.slice('--expression='.length));
    else if (word === '-f' || word.startsWith('--file') || /^-[^-]*f/u.test(word)) return true;
    else if (word === '-i' || word.startsWith('--in-place') || /^-[^-]*i/u.test(word)) return true;
    else if (/^-[^-]*e$/u.test(word)) scripts.push(words[++k] ?? '');
    else if (word.startsWith('-')) continue;
    else if (positional === null) positional = word;
  }
  if (scripts.length === 0 && positional !== null) scripts.push(positional);
  return scripts.some(sedScriptWrites);
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const command = input.tool_input?.command ?? '';
  if (commandParts(command).some(sedPartWrites)) {
    process.stderr.write('sed may only read here: no -i, -f, w/W/r/R/e commands or s///w, s///e flags.\n');
    process.exit(2);
  }
}
