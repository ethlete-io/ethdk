/** An error whose sentence is written for the person: the window shows it word for word, of any other error only that it failed. */
export const refusalOf = (text) => Object.assign(new Error(text), { name: 'RefusalError' });
