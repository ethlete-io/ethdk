/** The row count of a data set as text: `1 Zeile`, `4 Zeilen`. */
export const rowCountLabelOf = (count: number) => `${count} ${count === 1 ? 'Zeile' : 'Zeilen'}`;
