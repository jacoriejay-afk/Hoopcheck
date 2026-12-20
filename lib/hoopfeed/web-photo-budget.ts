/** Four photos still leave ample room for multipart fields on the shared route. */
export const FEED_PHOTO_MAX_BYTES = 750_000;
export const FEED_PHOTO_MAX_COUNT = 4;

export async function encodeFeedPhoto(
  encode: (quality: number, scale: number) => Promise<Blob | null>,
): Promise<Blob> {
  for (const [quality, scale] of [[0.82, 1], [0.68, 1], [0.52, 1], [0.68, 0.75], [0.52, 0.56]]) {
    let result: Blob | null;
    try { result = await encode(quality, scale); }
    catch {
      console.warn("HoopFeed photo encoder failed.");
      throw new Error("This photo could not be processed. Choose another photo.");
    }
    if (!result || result.type !== "image/jpeg" || result.size < 1) {
      throw new Error("This photo could not be processed. Choose another photo.");
    }
    if (result.size <= FEED_PHOTO_MAX_BYTES) return result;
  }
  throw new Error("This photo is still too large after compression. Choose a smaller photo.");
}
