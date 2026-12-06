/** The rule a part breaks when it composes other parts and still paints markup of its own. */
export const PARTS_ONLY_RULE = 'PARTS-ONLY';

/** The rule a part breaks when it draws the same painted group two or more times instead of a part. */
export const PART_REPEAT_RULE = 'PART-REPEAT';

export const BUTTON_PART = 'components/button';

/**
 * The statements of the parts-only check inside the frame script of `render-check`. They use `root`, `report`,
 * `ownedOf`, `unseen`, `clippedAway`, `nameOf`, `pathOf` and the frame options of that script.
 *
 * A page always composes. Elements compose when they hold a `data-et-part` root of another part or the root of an SDK
 * component `ng()` rendered (an `et-` element or an `et-` attribute); components only through another part's root, so
 * one wrapping an SDK control may paint its label. A composing part may not paint text, a background, a border, an
 * image or a shadow of its own. Two or more painted sibling groups of a part's own markup with the same structure are
 * one finding. The foundations layer is exempt from both rules.
 *
 * The SDK import transform also gives helper buttons the button part key. The button part's control marker
 * distinguishes its drawing from a direct helper call.
 */
export const PARTS_ONLY_STATEMENTS = `
  {
    const keysOf = (element, name) => (element.getAttribute(name) ?? '').split(' ').filter(Boolean);
    const self = [root, ...root.querySelectorAll('[data-et-part]')].find((element) => keysOf(element, 'data-et-part').includes(options.part));
    const isNgRoot = (element) => element.tagName.startsWith('ET-') || [...element.attributes].some((attribute) => attribute.name.startsWith('et-'));
    const isOwn = (element) => {
      if (!ownedOf(element)) return false;
      for (let at = element; at && at !== root; at = at.parentElement) {
        if (keysOf(at, 'data-et-part').includes(options.part)) return true;
        if (isNgRoot(at)) return false;
      }
      return true;
    };
    const SKIPPED_TAGS = ['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK', 'META'];
    const IMAGE_TAGS = ['IMG', 'PICTURE', 'VIDEO', 'CANVAS', 'svg'];
    const isClear = (color) => color === 'transparent' || (color.startsWith('rgba(') && color.endsWith(', 0)'));
    const visible = (element) =>
      element.getClientRects().length > 0 && !unseen(element) && !clippedAway(element) && !element.closest('[hidden], [data-et-projected]');
    const ownTextOf = (element) =>
      [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(' ').replace(/\\s+/g, ' ').trim();
    const paintsOf = (element) => {
      const style = getComputedStyle(element);
      const paints = [];
      if (ownTextOf(element)) paints.push('text');
      if (!isClear(style.backgroundColor)) paints.push('background');
      if (['Top', 'Right', 'Bottom', 'Left'].some((side) => !['none', 'hidden'].includes(style['border' + side + 'Style']) && parseFloat(style['border' + side + 'Width']) > 0 && !isClear(style['border' + side + 'Color']))) paints.push('border');
      if (IMAGE_TAGS.includes(element.tagName) || style.backgroundImage !== 'none') paints.push('image');
      if (style.boxShadow !== 'none') paints.push('shadow');
      return paints;
    };
    const quoteOf = (text) => (text.length > 40 ? text.slice(0, 39) + '…' : text);
    const PART_NAMES = { LI: 'list-item', TR: 'table-row', ARTICLE: 'card', NAV: 'nav', HEADER: 'header', FOOTER: 'footer', ASIDE: 'aside', DIALOG: 'dialog', BUTTON: 'button', A: 'link', IMG: 'image' };
    const UTILITY_CLASS = /[:[\\]/!]|^-?(?:[mp][xytrblse]?|space-[xy]|gap(?:-[xy])?|[wh]|size|min-[wh]|max-[wh]|inset(?:-[xy])?|top|right|bottom|left|z|order|basis|grow|shrink|col|row|items|justify|self|place|content|text|font|leading|tracking|bg|from|via|to|border|rounded|shadow|ring|outline|opacity|overflow|whitespace|cursor|transition|duration|ease|delay|translate(?:-[xy])?|scale|rotate|aspect|object|divide|line-clamp|list|fill|stroke|decoration|select|pointer-events|animate)(?:-|$)|^(?:flex|grid|block|inline|inline-block|inline-flex|inline-grid|hidden|contents|table|absolute|relative|fixed|sticky|static|truncate|grow|shrink|underline|uppercase|lowercase|capitalize|italic|sr-only|container|border|rounded|shadow|ring|outline|transition)$/;
    const partNameOf = (element) => {
      const named = [...element.classList].find((name) => !/^et-(surface|color)--/.test(name) && !UTILITY_CLASS.test(name));
      if (named) return named.replace(/^[a-z]{2,}-(?=[a-z])/, '').replace(/__|--/g, '-');
      const role = element.getAttribute('data-role') || element.getAttribute('role');
      return PART_NAMES[element.tagName] ?? (role && /^[a-z][a-z-]*$/.test(role) ? role : '<name>');
    };
    const fixOf = (element) => 'sketch new components/' + partNameOf(element);
    const layer = options.part.split('/')[0];
    if (self && layer !== 'foundations') {
      if (options.checkButtonComposition) {
        const buttonPart = '${BUTTON_PART}';
        const helperButtons = ':is(button, a)[data-et-part~="' + buttonPart + '"][data-size][data-variant][data-can-animate]:not([data-et-control="button"])';
        const buttons = new Map();
        const candidates = [...self.querySelectorAll(helperButtons)];
        if (self.matches(helperButtons)) candidates.unshift(self);
        for (const element of candidates) {
          if (!ownedOf(element, buttonPart) || !visible(element)) continue;
          const path = pathOf(element);
          const group = buttons.get(path) ?? [];
          group.push(element);
          buttons.set(path, group);
        }
        for (const [first, ...others] of buttons.values()) {
          const labels = new Set([first, ...others].map((element) =>
            (element.getAttribute('aria-label') || element.textContent).replace(/\\s+/g, ' ').trim(),
          ).filter(Boolean));
          const names = [...labels].map((label) => '"' + quoteOf(label) + '"').join(', ');
          report('${PARTS_ONLY_RULE}', first, 'SDK design helper ' + (others.length ? 'buttons' : 'button') + (names ? ' ' + names : '') + ' - compose ' + buttonPart);
        }
      }
      const subtree = [self, ...self.querySelectorAll('*')].filter((element) => !SKIPPED_TAGS.includes(element.tagName) && !element.parentElement?.closest('svg'));
      const own = new Set(subtree.filter(isOwn));
      const ownTextIn = (element) =>
        [element, ...element.querySelectorAll('*')].filter((inner) => own.has(inner)).map(ownTextOf).filter(Boolean).join(' ');
      const paintedIn = (element) => [element, ...element.querySelectorAll('*')].some((inner) => own.has(inner) && visible(inner) && paintsOf(inner).length > 0);
      const shapeOf = (element) => {
        if (!own.has(element)) return '{' + (keysOf(element, 'data-et-part')[0] ?? element.tagName) + '}';
        const classes = [...element.classList].filter((name) => !/^et-(surface|color)--/.test(name)).sort().join('.');
        if (element.tagName === 'svg') return 'svg';
        return element.tagName + (classes ? '.' + classes : '') + '(' + [...element.children].filter((child) => !SKIPPED_TAGS.includes(child.tagName)).map(shapeOf).join(',') + ')';
      };
      const repeated = [];
      for (const parent of own) {
        const groups = new Map();
        for (const child of parent.children) {
          if (!own.has(child) || !visible(child) || child.children.length === 0) continue;
          const display = getComputedStyle(child).display;
          if (display === 'inline' || display === 'contents') continue;
          const shape = shapeOf(child);
          groups.set(shape, [...(groups.get(shape) ?? []), child]);
        }
        for (const items of groups.values()) {
          if (items.length < 2 || !items.some(paintedIn)) continue;
          repeated.push(...items);
          const [first] = items;
          const texts = items.map(ownTextIn).filter(Boolean).slice(0, 3).map((text) => '"' + quoteOf(text) + '"');
          report('${PART_REPEAT_RULE}', first, items.length + ' × ' + nameOf(first) + ' drawn with the same structure' + (texts.length ? ' (' + texts.join(', ') + ')' : '') + ' - draw it as its own part first: ' + fixOf(first) + ', then embed it once per item');
        }
      }
      const embedsPart = (element) => element !== self && keysOf(element, 'data-et-part').some((key) => key !== options.part);
      const composes = layer === 'pages' || subtree.some((element) => (layer === 'components' ? embedsPart(element) : !own.has(element)));
      const reported = [];
      if (composes)
        for (const element of own) {
          if (repeated.some((item) => item.contains(element)) || reported.some((outer) => outer !== self && outer.contains(element)) || !visible(element)) continue;
          const paints = paintsOf(element);
          if (paints.length === 0) continue;
          reported.push(element);
          const text = element === self ? ownTextOf(element) : ownTextIn(element);
          report('${PARTS_ONLY_RULE}', element, nameOf(element) + (text ? ' "' + quoteOf(text) + '"' : '') + ' paints its own ' + paints.join(', ') + ' outside a sub-part, but ' + options.part + (layer === 'pages' ? ' is a page and may only lay out parts' : ' composes parts and may only lay them out') + ' - draw it as a part: ' + fixOf(element) + ', and embed it');
        }
    }
  }
`;
