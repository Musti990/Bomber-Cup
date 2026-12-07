// Team-Logos verkleinern: große Handy-Fotos/Screenshots (bis 10 MB) werden auf max. 512 px gebracht und als PNG gespeichert.
// So bleibt der Speicher klein und Logos laden schnell. Klappt das Verkleinern nicht, bleibt das Original (wenn es klein genug ist).
import { createCanvas, loadImage } from "@napi-rs/canvas";

export const LOGO_MAX_UPLOAD = 10 * 1024 * 1024; // so groß darf die hochgeladene Datei sein
const MAX_PX = 512, MAX_KEEP = 2 * 1024 * 1024;

/** buf → { type, buf } (verkleinert) oder null, wenn das Bild nicht lesbar ist */
export async function shrinkLogo(buf, type = "image/png") {
  try {
    const img = await loadImage(buf);
    const s = Math.min(1, MAX_PX / Math.max(img.width, img.height));
    if (s === 1 && buf.length <= 300 * 1024) return { type, buf }; // schon klein genug
    const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
    const c = createCanvas(w, h), x = c.getContext("2d");
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, w, h);
    return { type: "image/png", buf: await c.encode("png") };
  } catch {
    return buf.length <= MAX_KEEP ? { type, buf } : null;
  }
}
