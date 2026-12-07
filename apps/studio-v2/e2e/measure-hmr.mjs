import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4510';
const rounds = Number(process.argv[3] ?? 5);
const variants = fileURLToPath(
  new URL('./fixture-project/.ethlete/design/app-a/sketches/components-card/', import.meta.url),
);
const edits = [
  { file: 'a/direction.component.ts', from: '{{ swatch.name }}', to: '{{ swatch.name }} t$n', expect: ' t$n' },
  { file: 'b/direction.component.ts', from: 'Der lange Abend', to: 'Der lange Abend $n', expect: 'Der lange Abend $n' },
  { file: 'c/direction.component.ts', from: '>Serien<', to: '>Serien $n<', expect: 'Serien $n' },
];

const seen = new Set();
const crawl = async (url) => {
  if (seen.has(url)) return;
  seen.add(url);
  const code = await (await fetch(base + url)).text();
  const imports = [
    ...code.matchAll(/(?:import|export)[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g),
  ]
    .map((m) => m[1] ?? m[2])
    .filter((spec) => spec.startsWith('/') && !spec.includes('/node_modules/.vite/deps/'));
  await Promise.all(imports.map((spec) => crawl(spec.split('?')[0])));
};
const coldStart = performance.now();
await crawl('/src/main.ts');
for (const edit of edits) await crawl(`/@fs${variants}${edit.file}`);
console.log(`cold load of the app graph: ${seen.size} modules in ${Math.round(performance.now() - coldStart)} ms`);
const client = await (await fetch(`${base}/@vite/client`)).text();
const token = /const wsToken = "([^"]+)"/.exec(client)?.[1];
const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/?token=${token}`, 'vite-hmr');
const messages = [];
let notify = () => undefined;
socket.addEventListener('message', (event) => {
  messages.push(JSON.parse(String(event.data)));
  notify();
});
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve);
  socket.addEventListener('error', reject);
});

const nextMessage = (match, timeout = 15000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no HMR message')), timeout);
    notify = () => {
      const found = messages.find(match);
      if (found) {
        clearTimeout(timer);
        messages.length = 0;
        resolve(found);
      }
    };
  });

for (const edit of edits) {
  const path = variants + edit.file;
  const original = readFileSync(path, 'utf8');
  const times = [];
  try {
    for (let n = 1; n <= rounds; n++) {
      const text = edit.expect.replace('$n', String(n));
      messages.length = 0;
      const start = performance.now();
      writeFileSync(path, original.replace(edit.from, edit.to.replace('$n', String(n))));
      const message = await nextMessage(
        (m) => m.type === 'custom' || m.type === 'update' || m.type === 'full-reload' || m.type === 'error',
      );
      const event = message.type === 'custom' ? message.event : message.type;
      if (event !== 'angular:component-update') {
        times.push(`${event} ${Math.round(performance.now() - start)}`);
        continue;
      }
      const id = message.data.id;
      const response = await fetch(`${base}/@ng/component?c=${id}&t=${Date.now()}`);
      const body = await response.text();
      const total = Math.round(performance.now() - start);
      if (!response.ok || !body.includes(text))
        throw new Error(`${edit.file}: update module lacks "${text}" (${response.status})`);
      times.push(total);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  } finally {
    writeFileSync(path, original);
    await new Promise((resolve) => setTimeout(resolve, 500));
    messages.length = 0;
  }
  console.log(`${edit.file}: ${times.join(', ')} ms (edit -> HMR event -> compiled update module)`);
}
socket.close();
