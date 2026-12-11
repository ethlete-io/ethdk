const refusalOf = (entry: string) =>
  fetch(`/api/sample-import?entry=${encodeURIComponent(entry)}`)
    .then((response) => (response.ok ? (response.json() as Promise<{ refusal: string | null }>) : null))
    .then((reply) => reply?.refusal ?? null)
    .catch(() => null);

/** A failed import of a design entry, with the located refusal when it or a helper imports a sample. */
export const withSampleImportRefusal = <T,>(entry: string, load: Promise<T>): Promise<T> =>
  load.catch((error: unknown) =>
    refusalOf(entry).then((refusal) => {
      throw refusal ? new Error(refusal) : error;
    }),
  );
