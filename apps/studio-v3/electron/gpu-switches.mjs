export const gpuSwitchesOf = (env, argv) => {
  const forcedX11 = argv.includes('--ozone-platform=x11');
  const wayland = !forcedX11 && Boolean(env.WAYLAND_DISPLAY);

  return wayland ? [['disable-features', 'Vulkan']] : [];
};
