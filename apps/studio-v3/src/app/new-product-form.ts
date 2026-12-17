export type NewProductBase = 'sdk' | null;

export type NewProductForm = { choosing: boolean; base: NewProductBase };

export const closedNewProductForm: NewProductForm = { choosing: false, base: 'sdk' };

export const openNewProductForm = (): NewProductForm => ({ choosing: true, base: 'sdk' });

export const chooseNewProductBase = (form: NewProductForm, base: NewProductBase): NewProductForm => ({
  ...form,
  base,
});

export const newProductFormAfterSwitch = (): NewProductForm => closedNewProductForm;
