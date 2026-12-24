import { DataRow } from '../app/studio-bridge';

/** The data sets of a product by id, each the type of its json; `data-sets.d.ts` of the product names them. */
// eslint-disable-next-line @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type, ethlete/consistent-type-definitions
export interface StudioSets {}

type RowOf<TSet> = TSet extends { fields: infer TFields; rows: readonly (infer TRow)[] }
  ? {
      readonly [TField in keyof TFields as undefined extends FieldIn<TRow, TField> ? never : TField]: string;
    } & {
      readonly [TField in keyof TFields as undefined extends FieldIn<TRow, TField> ? TField : never]?: string;
    }
  : Readonly<DataRow>;
type FieldIn<TRow, TField> = TRow extends unknown ? (TField extends keyof TRow ? TRow[TField] : undefined) : never;

/** One row of the product's data set `TId`; a field that some rows leave out is optional. */
export type StudioRow<TId extends string> = TId extends keyof StudioSets ? RowOf<StudioSets[TId]> : Readonly<DataRow>;
