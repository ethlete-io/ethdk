import { basename, dirname, join, relative } from 'node:path';
import { frameDiffOf, steadyDiffOf } from './frame-diff.mjs';
import { START_PAGE_ID } from './page.mjs';
import { sectionRoundTagOf } from './round-check.mjs';

const OTHER_SIZE = { phone: 'desktop', desktop: 'phone' };
const SIZE_TEXT = { phone: 'Mobil', desktop: 'Desktop' };
const ROUND = 1;
const SIZE_REASON = { phone: 'ändert sich auch die mobile Ansicht', desktop: 'ändert sich auch die Desktop-Ansicht' };
const PAGE_NOW = 'jetzt';
const AGAIN = 'nochmal';

/** `id` differs for each component: a frame that keeps its id counts as ready with the component drawn before, and the shot shows that one. */
export const shotOf = async ({ state, id, component, device, renderBitmaps, drawn = null }) => {
  const variant = { name: id, recommended: true, ...drawn, id, page: { ...(drawn?.page ?? state.page), component } };
  const layoutRounds = [{ number: ROUND, note: '', replies: [], files: 1, variants: [variant] }];
  const { shots, findings = [] } = await renderBitmaps({ ...state, layoutRounds }, ROUND, id, { device });
  if (!shots?.[0]) throw new Error(`the page is not drawn on ${device}`);

  return { ...shots[0], data: shots[0].bitmap, sections: shots[0].sections ?? [], findings };
};

/** A render that fails gets one more try; the second failure reaches the caller. */
const twice = (render) => render().catch(render);

const placeOf = (diff, before, after) => {
  if (diff.size) {
    const height = ({ sections }, id) => Math.round(sections.find((section) => section.id === id)?.height ?? 0);
    const resized = [...new Set([...before.sections, ...after.sections].map(({ id }) => id))]
      .filter((id) => height(before, id) !== height(after, id))
      .map((id) => `Abschnitt „${id}“ ist ${height(after, id)} statt ${height(before, id)} px hoch`);

    return resized.length ? resized.join(', ') : `die Seite ist ${after.height} statt ${before.height} px hoch`;
  }
  const { x, y, width, height } = diff.box;
  const touched = after.sections
    .filter((one) => one.x < x + width && one.x + one.width > x && one.y < y + height && one.y + one.height > y)
    .map(({ id }) => `„${id}“`);

  return `${touched.length ? `Abschnitt ${touched.join(', ')}` : 'die Seite'} sieht anders aus (${width}×${height} px ab x ${x}, y ${y} der Seite)`;
};

/** Whether `alternative`, listed in the state of another page, is of the start page: its frame shows there. */
const isOfStartPage = ({ component }, { folder, pageId }) =>
  pageId !== START_PAGE_ID && relative(folder, component.file).startsWith(join('pages', START_PAGE_ID, '/'));

/** Whether a check of `state` leaves an alternative out that only the state of the start page can be compared with. */
export const needsStartPage = ({ folder, state }) =>
  (state.sectionRounds ?? []).some(({ alternatives }) =>
    alternatives.some((one) => one.only && one.component?.file && isOfStartPage(one, { folder, pageId: state.pageId })),
  );

/** Per alternative file in `state` its findings: none, or that it changes the page on the other screen size than the one it names in `only`. The whole page counts, so a component on several places and a rule that leaks out of the section are found. Only an alternative with `only` is rendered. One that differs is drawn a second time, and so is the page: what either does not draw the same way twice is no change. */
export const sizeFindingsOf = async ({ folder, state, renderBitmaps }) => {
  const found = new Map();
  const pageNow = new Map();
  const shownNow = (device, id = PAGE_NOW) => {
    const key = `${id}:${device}`;
    if (!pageNow.has(key)) {
      pageNow.set(
        key,
        twice(() => shotOf({ state, id, component: state.page.component, device, renderBitmaps })),
      );
    }

    return pageNow.get(key);
  };
  for (const round of state.sectionRounds ?? []) {
    for (const alternative of round.alternatives) {
      const { id, name, only, component } = alternative;
      if (!component?.file || isOfStartPage(alternative, { folder, pageId: state.pageId })) continue;
      found.set(component.file, []);
      if (!only || !state.page?.component || component.error || component.refusals?.length) continue;
      const device = OTHER_SIZE[only];
      try {
        const before = await shownNow(device);
        const shownAfter = (suffix = '') =>
          twice(() =>
            shotOf({ state, id: `${round.section}-${round.number}-${id}${suffix}`, component, device, renderBitmaps }),
          );
        const after = await shownAfter();
        if (!frameDiffOf(before, after)) continue;
        const pageAgain = await shownNow(device, `${PAGE_NOW}-${AGAIN}`);
        const diff = steadyDiffOf([before, pageAgain], [after, await shownAfter(`-${AGAIN}`)]);
        if (!diff) continue;
        const file = join(dirname(relative(folder, component.file)), id);
        found.set(component.file, [
          {
            ...(round.direct ? { direct: true } : {}),
            rule: 'other-size',
            reason: SIZE_REASON[device],
            key: `round:${file}:other-size`,
            round: sectionRoundTagOf(round),
            variant: name,
            text: `${file}.*, Variante „${name}“ soll nur ${SIZE_TEXT[only]} ändern ("only": "${only}"), ändert aber auch ${SIZE_TEXT[device]}: ${placeOf(diff, before, after)}. Lass ${SIZE_TEXT[device]} genau, wie es ist.`,
          },
        ]);
      } catch (error) {
        console.error(`Studio v3: ${basename(folder)}, ${id}: the other size is not checked: ${error.message}`);
      }
    }
  }

  return found;
};
