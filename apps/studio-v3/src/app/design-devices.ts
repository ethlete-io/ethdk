export const PAGE_DESKTOP_W = 1280;
export const PAGE_PHONE_W = 390;
export const PAGE_PHONE_H = 844;
const DESKTOP_H = 800;

/** The screen each design frame device stands for: size media features of a design stylesheet are evaluated against it. */
export const DESIGN_DEVICES = {
  desktop: { width: PAGE_DESKTOP_W, height: DESKTOP_H },
  phone: { width: PAGE_PHONE_W, height: PAGE_PHONE_H },
} as const;

/** The px of `1vh` per frame device: a design frame sets it as `--studio-vh`, which the transformed css reads. */
export const DESIGN_FRAME_VH = {
  desktop: DESIGN_DEVICES.desktop.height / 100,
  phone: DESIGN_DEVICES.phone.height / 100,
} as const;

/** The px of `1vw` per frame device: a design frame sets it as `--studio-vw`, which the transformed css reads. */
export const DESIGN_FRAME_VW = {
  desktop: DESIGN_DEVICES.desktop.width / 100,
  phone: DESIGN_DEVICES.phone.width / 100,
} as const;
