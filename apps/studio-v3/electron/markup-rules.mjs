import { JSDOM } from 'jsdom';
import { innermostOf, tooSmall } from '../src/app/content-size.ts';

const ONLY_WORDS = { desktop: 'nur Desktop', phone: 'nur Mobil' };

const labelOf = (link) =>
  link.textContent.replace(/\s+/gu, ' ').trim() || link.getAttribute('aria-label')?.trim() || '';

const linkOf = (item) => (item.matches('a') ? item : item.querySelector('a'));

const STATE_CLASS = /^(?:is|has)-/u;
const NUMBERED_CLASS = /-\d+$/u;

const classKeyOf = (element) => {
  const names = [...element.classList].filter((name) => !STATE_CLASS.test(name) && !name.includes('--'));
  const unnumbered = names.filter((name) => !NUMBERED_CLASS.test(name));

  return (unnumbered.length ? unnumbered : names).sort().join('.');
};

const headOf = (element) => `${element.localName}.${classKeyOf(element)}`;

/** Whether `element` is a list: two or more entries of the same tag and classes inside its innermost wrapper, each too small for a Baustein of its own. */
export const isPureList = (element) => {
  const items = [...innermostOf(element).children];

  return items.length >= 2 && items.every((item) => headOf(item) === headOf(items[0]) && tooSmall(item));
};

const linkListsOf = (document) => {
  const found = [];
  for (const element of document.body.querySelectorAll('*')) {
    if (element.localName === 'studio-part') {
      const links = [...element.querySelectorAll('a')];
      if (links.length >= 2) found.push({ root: element, links });
      continue;
    }
    const root = innermostOf(element);
    if (found.some((list) => list.root === root) || !isPureList(element)) continue;
    const items = [...root.children];
    if (items.every(linkOf)) found.push({ root, links: items.map(linkOf) });
  }

  return found.filter(({ root }) => !found.some((other) => other.root !== root && other.root.contains(root)));
};

const placeOf = (root, declared) => {
  const section = root.closest('[data-section]');
  const sectionName = section?.getAttribute('data-name')?.trim() || section?.getAttribute('data-section')?.trim();
  const node =
    declared === section
      ? null
      : declared.getAttribute('data-name')?.trim() ||
        (declared.localName === 'studio-part'
          ? `studio-part ref="${declared.getAttribute('ref')}"`
          : [declared.localName, declared.classList[0]].filter(Boolean).join('.'));
  const where = [sectionName && `„${sectionName}“`, node].filter(Boolean).join(' › ');

  return `${where} (${ONLY_WORDS[declared.getAttribute('data-only')]})`;
};

/** The findings of a free page whose navigation exists twice, once per device: two link lists (or a menu or sheet trigger holding links) under complementary `data-only` that share most of their link texts must hold the same ones. Each `{ rule, key, agentText }` names both places and the differing entries. */
export const navTwinFindingsOf = (html) => {
  const { document } = new JSDOM(html).window;
  const lists = linkListsOf(document).flatMap(({ root, links }) => {
    const declared = root.closest('[data-only]');
    const only = declared?.getAttribute('data-only');
    if (!(only in ONLY_WORDS)) return [];

    return [{ only, place: placeOf(root, declared), labels: [...new Set(links.map(labelOf).filter(Boolean))] }];
  });
  const pairs = lists
    .filter((list) => list.only === 'desktop')
    .flatMap((desktop) =>
      lists
        .filter((list) => list.only === 'phone')
        .map((phone) => ({
          desktop,
          phone,
          shared: desktop.labels.filter((label) => phone.labels.includes(label)).length,
        })),
    )
    .filter(
      ({ desktop, phone, shared }) => shared > 0 && shared * 2 >= Math.min(desktop.labels.length, phone.labels.length),
    )
    .sort((a, b) => b.shared - a.shared);
  const used = new Set();
  const found = [];
  for (const { desktop, phone } of pairs) {
    if (used.has(desktop) || used.has(phone)) continue;
    used.add(desktop);
    used.add(phone);
    const onlyOf = (list, other) => list.labels.filter((label) => !other.labels.includes(label));
    const differing = [
      [ONLY_WORDS.desktop, onlyOf(desktop, phone)],
      [ONLY_WORDS.phone, onlyOf(phone, desktop)],
    ].filter(([, labels]) => labels.length);
    if (!differing.length) continue;
    found.push({
      rule: 'nav-twin',
      key: `nav-twin:${desktop.place}|${phone.place}`,
      agentText:
        `${desktop.place} und ${phone.place} sind dieselbe Navigation für Desktop und Mobil, führen aber nicht zu denselben Zielen: ` +
        `${differing.map(([words, labels]) => `${words} ${labels.map((label) => `„${label}“`).join(', ')}`).join('; ')}. ` +
        'Gib beiden dieselben Links mit denselben Texten und ändere beide Stellen gleich.',
    });
  }

  return found;
};
