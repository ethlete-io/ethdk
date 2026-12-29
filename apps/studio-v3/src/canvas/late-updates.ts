import { Type, ViewRef, ɵɵreplaceMetadata as replaceMetadata } from '@angular/core';

type ReplaceMetadata = typeof replaceMetadata;
type Apply = (type: Type<unknown>, ...rest: unknown[]) => void;
type Template = object | null;
type Def = { tView: Template; styles?: readonly string[] };
type Behind = { root: unknown[]; templates: Map<Type<unknown>, { template: Template; meta: ImportMeta; id: string }> };

export type LateFrame = {
  view: () => ViewRef | null;
  canWait: () => boolean;
};

const FLAGS = 2;
const IS_ROOT = 512;

const defOf = (type: Type<unknown>) => (type as unknown as { ɵcmp: Def }).ɵcmp;
const rootOf = ({ view }: LateFrame) => (view() as unknown as { _lView: unknown[] } | null)?._lView ?? null;
const setRoot = (root: unknown[], isRoot: boolean) =>
  (root[FLAGS] = isRoot ? Number(root[FLAGS]) | IS_ROOT : Number(root[FLAGS]) & ~IS_ROOT);

/**
 * Workaround: `ɵɵreplaceMetadata` of Angular redraws every view of a component in one call and has no public way to
 * leave one out. It looks only into views marked as a root (`LViewFlags.IsRoot`), so a frame that waits loses that mark
 * for the call.
 */
export class LateUpdates<TFrame extends LateFrame> {
  private behind = new Map<TFrame, Behind>();
  private frames: ReadonlySet<TFrame>;

  public constructor(frames: ReadonlySet<TFrame>) {
    this.frames = frames;
  }

  public replace(...[type, apply, namespaces, locals, meta, id]: Parameters<ReplaceMetadata>) {
    for (const frame of this.waiting()) if (!frame.canWait()) this.catchUp(frame);
    const component = type as Type<unknown>;
    const { tView: template, styles } = defOf(component);
    const waiting: unknown[][] = [];
    const applyAndHold: Apply = (...args) => {
      (apply as unknown as Apply)(...args);
      // The old and the new styles of a component share their selectors: a frame that waits would keep the old ones alive for all.
      if (String(defOf(component).styles) !== String(styles)) return;
      for (const frame of this.frames) {
        const root = frame.canWait() ? rootOf(frame) : null;
        if (!root) continue;
        const templates = this.behindOf(frame, root).templates;
        if (template && !templates.has(component))
          templates.set(component, { template, meta: meta as ImportMeta, id: id as string });
        setRoot(root, false);
        waiting.push(root);
      }
    };
    try {
      replaceMetadata(type, applyAndHold as unknown as typeof apply, namespaces, locals, meta, id);
    } finally {
      for (const root of waiting) setRoot(root, true);
    }
  }

  public waiting() {
    for (const [frame, { root, templates }] of this.behind)
      if (!this.frames.has(frame) || rootOf(frame) !== root || !templates.size) this.behind.delete(frame);

    return [...this.behind.keys()];
  }

  public catchUp(frame: TFrame) {
    if (!this.waiting().includes(frame)) return;
    const { templates } = this.behind.get(frame) as Behind;
    this.behind.delete(frame);
    const others = [...this.frames].flatMap((other) => {
      const root = other === frame ? null : rootOf(other);

      return root ? [root] : [];
    });
    for (const root of others) setRoot(root, false);
    try {
      for (const [type, { template, meta, id }] of templates) {
        const now = { ...defOf(type) };
        defOf(type).tView = template;
        replaceMetadata(
          type,
          ((own: { ɵcmp: Def }) => (own.ɵcmp = now)) as unknown as Parameters<ReplaceMetadata>[1],
          [],
          [],
          meta,
          id,
        );
      }
    } finally {
      for (const root of others) setRoot(root, true);
    }
  }

  private behindOf(frame: TFrame, root: unknown[]) {
    const known = this.behind.get(frame);
    if (known?.root === root) return known;
    const behind: Behind = { root, templates: new Map() };
    this.behind.set(frame, behind);

    return behind;
  }
}
