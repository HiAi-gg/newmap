import { isPicture } from '../map/icons';
/** Turn an image file into a small square PNG or WebP. Drawing it again drops scripts, metadata and the original size. */
export async function smallPicture(file: File): Promise<string | undefined> {
  if (!/^image\/(?:png|jpeg|webp|gif|svg\+xml|avif)$/.test(file.type) || file.size > 10_000_000) return;
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file);
  });
  const img = new Image(); img.src = source;
  try { await img.decode(); } catch { return; }
  // An SVG without its own size reports zero in some browsers.
  const w = img.naturalWidth || 96, h = img.naturalHeight || 96;
  for (const size of [96, 72, 48]) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!, k = size / Math.max(w, h);
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
    for (const type of ['image/webp', 'image/png']) { const url = canvas.toDataURL(type, .85); if (isPicture(url)) return url; }
  }
}
