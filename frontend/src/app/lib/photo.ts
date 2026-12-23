const LIMIT = 250 * 1024;

/** Shrinks a camera photo to a small JPEG data URL before it is sent. */
export async function shrinkPhoto(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error('That file is not a photo this browser can read.');
  const canvas = document.createElement('canvas');
  for (const [side, quality] of [[1000, 0.75], [800, 0.65], [640, 0.55]] as const) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', quality);
    // Four characters of base64 carry three bytes.
    if ((url.length - url.indexOf(',') - 1) * 0.75 <= LIMIT) return url;
  }
  throw new Error('That photo is too large. Try another one.');
}
