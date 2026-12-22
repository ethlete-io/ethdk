/* eslint-disable ethlete/no-dom-query -- a free page's sections are the agent's own markup; no Angular query sees its data-section elements */
export const freeSectionIdOf = (element: Element) => element.getAttribute('data-section')?.trim() || null;

export type LocalRect = { left: number; top: number; width: number; height: number };

export type FreeSectionDevice = 'phone' | 'desktop';

export type FreeSectionMeta = { id: string; name: string; only?: FreeSectionDevice };

/** A free page's sections as one document or rendered frame holds them; `error` names the first broken rule, German, and `sections` is then empty. */
export type FreeSectionsRead = { sections: FreeSectionMeta[]; error: string | null };

/** The sections one canvas frame shows, with the component file mounted in it; `file` is null for a page without a component and while none is mounted. */
export type FrameSectionsRead = FreeSectionsRead & { file: string | null };

const SECTION_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const ONLY_DEVICES: readonly string[] = ['phone', 'desktop'];

const refused = (error: string): FreeSectionsRead => ({ sections: [], error });

/** The outermost `data-section` elements under `root` in document order. */
export const outermostSectionsOf = (root: ParentNode) =>
  [...root.querySelectorAll('[data-section]')].filter((element) => !element.parentElement?.closest('[data-section]'));

/** The ordered sections of a free page in `root`, a parsed source or a rendered frame: each outermost `data-section` element with its id, its `data-name` (else the id) and its `data-only`; refused when there is none, an id is invalid or repeated, or a `data-only` is not `phone` or `desktop`. */
export const freeSectionsOf = (root: ParentNode): FreeSectionsRead => {
  const elements = outermostSectionsOf(root);
  const ids = elements.map((element) => element.getAttribute('data-section')?.trim() ?? '');
  if (!ids.length) return refused('Kein Teil der Seite trägt data-section="<id>"');
  const invalid = ids.find((id) => !SECTION_ID.test(id));
  if (invalid !== undefined) {
    return refused(`data-section="${invalid}" ist keine id: Kleinbuchstaben, Ziffern und Bindestriche`);
  }
  const twin = ids.find((id, at) => ids.indexOf(id) !== at);
  if (twin) {
    return refused(
      `data-section="${twin}" steht mehrmals: jeder Abschnitt braucht eine eigene id. Gibt es ihn je Gerät anders, schreib zwei Abschnitte mit eigener id und je einem data-only="desktop" und data-only="phone"`,
    );
  }
  const unknown = [...root.querySelectorAll('[data-only]')]
    .map((element) => element.getAttribute('data-only') ?? '')
    .find((only) => !ONLY_DEVICES.includes(only));
  if (unknown !== undefined) return refused(`data-only="${unknown}" gibt es nicht: nur "phone" oder "desktop"`);

  return {
    error: null,
    sections: ids.map((id, at) => {
      const element = elements[at] as Element;
      const only = element.getAttribute('data-only') as FreeSectionDevice | null;

      return { id, name: element.getAttribute('data-name')?.trim() || id, ...(only ? { only } : {}) };
    }),
  };
};
