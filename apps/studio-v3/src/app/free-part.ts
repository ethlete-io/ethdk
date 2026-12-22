import { partStyleOf } from './free-section';
import { FALLBACK_SDK_PART, headlessOf, SDK_PARTS, SdkPartKind, sdkPartRowOf, SdkPartTier } from './sdk-parts';
import { PartRecord } from './studio-bridge';

type SdkPartInputsOf<TKind extends SdkPartKind> = {
  [TInput in keyof (typeof SDK_PARTS)[TKind]['inputs']]: (typeof SDK_PARTS)[TKind]['inputs'][TInput] extends {
    values: readonly (infer TValue)[];
  }
    ? TValue
    : never;
};

export type FreePart = {
  [TKind in SdkPartKind]: {
    id: string;
    kind: TKind;
    tier?: SdkPartTier;
    inputs: SdkPartInputsOf<TKind>;
    style: Record<string, string>;
    icon?: string;
  };
}[SdkPartKind];

/** The SDK host a `studio-part` ref renders as: the registry row of the part's kind with its inputs, the fallback family for a part the product does not know. */
export const freePartOf = (parts: readonly PartRecord[], ref: string): FreePart => {
  const part = parts.find((candidate) => candidate.id === ref);
  const kind = part && sdkPartRowOf(part.kind) ? (part.kind as SdkPartKind) : FALLBACK_SDK_PART;
  const appearance = part?.appearance ?? {};
  const inputs = Object.fromEntries(
    Object.entries(SDK_PARTS[kind].inputs).map(([name, input]) => {
      const value = appearance[name];

      return [
        name,
        value !== undefined && (input.values as readonly string[]).includes(value) ? value : input.fallback,
      ];
    }),
  );

  const tier = headlessOf(kind, part?.tier) ? { tier: 'headless' as const } : {};

  const icon = appearance['icon'];

  return { id: ref, kind, ...tier, inputs, style: partStyleOf(appearance), ...(icon ? { icon } : {}) } as FreePart;
};
