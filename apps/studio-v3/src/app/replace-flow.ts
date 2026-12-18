export type Replacing = { key: string; section: string } | null;

export const replacingKeptOf = (
  replacing: Replacing,
  at: { key: string | undefined; step: string; section: string | null },
) =>
  replacing && at.step === 'startseite' && replacing.key === at.key && replacing.section === at.section
    ? replacing
    : null;

export const replaceSendOf = ({ replacing, text, typed }: { replacing: boolean; text: string; typed: boolean }) => {
  if (!replacing || !typed) return { wish: null, keeps: false };

  return text ? { wish: text, keeps: false } : { wish: null, keeps: true };
};
