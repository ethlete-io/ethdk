export type SdkPartShape = 'content' | 'template' | 'items' | 'wrapped';

export type SdkPartInput = {
  readonly values: readonly string[];
  readonly fallback: string;
  readonly about?: Readonly<Record<string, string>>;
};

export type SdkPartRole = {
  readonly tag: string;
  readonly directive?: string;
  readonly attrs?: Readonly<Record<string, string>>;
  readonly inputs?: readonly string[];
  readonly place: 'host' | 'anywhere';
  readonly each?: { readonly tag: string; readonly directive: string };
  readonly required?: boolean;
  readonly about: string;
};

export type SdkPartItem = {
  readonly tag: string;
  readonly directive?: string;
  readonly label?: string;
  readonly inner?: { readonly tag: string; readonly directive: string };
};

export type SdkPartHeadless = {
  readonly host: { readonly tag: string; readonly directive: string };
  readonly component: string;
  readonly imports: readonly string[];
  readonly roles: Readonly<Record<string, SdkPartRole>>;
};

export type SdkPartRow = {
  readonly component: string;
  readonly shape: SdkPartShape;
  readonly host: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly imports: string | readonly string[];
  readonly inputs: Readonly<Record<string, SdkPartInput>>;
  readonly vars: readonly string[];
  readonly disables?: boolean;
  readonly slide?: string;
  readonly item?: SdkPartItem;
  readonly headless?: SdkPartHeadless;
};

/** A family as written by hand: which inputs of `component` a part sets, with an optional note per value; values and default come from the SDK. */
export type SdkPartFamily = Omit<SdkPartRow, 'inputs'> & {
  readonly inputs: Readonly<Record<string, { readonly about?: Readonly<Record<string, string>> }>>;
};
