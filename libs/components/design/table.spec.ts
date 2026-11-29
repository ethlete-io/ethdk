import { table } from './table';

const selectCheckbox = () => {
  const root = document.createElement('div');
  root.innerHTML = table({
    errorColor: 'danger',
    tracks: '1fr',
    columns: [{ header: 'Name' }],
    rows: [{ cells: ['Lena Hoffmann'] }],
    selection: 'unchecked',
  });

  return root.querySelector('.et-table-cell et-checkbox') as Element;
};

describe('table select checkbox', () => {
  it('carries the focus ring and interactive classes the checkbox component sets', () => {
    expect(selectCheckbox().classList).toContain('et-focus-ring');
    expect(selectCheckbox().classList).toContain('et-color-interactive');
  });
});
