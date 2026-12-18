export type NewProductBase = 'sdk' | null;

export type NewProductForm = { choosing: boolean; base: NewProductBase };

export const closedNewProductForm: NewProductForm = { choosing: false, base: 'sdk' };

export const openNewProductForm = (): NewProductForm => ({ choosing: true, base: 'sdk' });

export const chooseNewProductBase = (form: NewProductForm, base: NewProductBase): NewProductForm => ({
  ...form,
  base,
});

export const newProductFormAfterSwitch = (): NewProductForm => closedNewProductForm;

export const NEW_PRODUCT_LABEL = 'Neues Produkt';

export type ProductEntry = { key: string; name: string };

export const productEntriesOf = (
  products: readonly { id: string; name: string }[],
  chats: readonly { key: string; productId: string | null }[],
): ProductEntry[] => [
  ...products.map((product) => ({
    key: chats.find((chat) => chat.productId === product.id)?.key ?? product.id,
    name: product.name,
  })),
  ...chats.filter((chat) => !chat.productId).map((chat) => ({ key: chat.key, name: NEW_PRODUCT_LABEL })),
];
