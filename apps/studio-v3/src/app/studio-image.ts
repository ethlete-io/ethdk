const ASSET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ASPECT = /^([1-9]\d?):([1-9]\d?)$/u;

/** Whether the asset file or address `ref` is a video. */
export const isVideoFile = (ref: string) => /\.(?:mp4|webm|mov)(?:[?#]|$)/iu.test(ref);

export const isAssetId = (value: string) => ASSET_ID.test(value);

export const aspectRatioOf = (aspect: string | undefined) => {
  const match = ASPECT.exec(aspect ?? '');

  return match ? `${match[1]} / ${match[2]}` : null;
};
