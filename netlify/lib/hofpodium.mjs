// Hall-of-Fame-Bild auf der Podest-Vorlage (assets/hof-podium.png, 841 × 1001):
// Die eingebrannte Cup-Nummer wird an allen Stellen übermalt und durch die aktuelle ersetzt,
// auf Platz 1–3 stehen die Logos der Top-3-Teams (ohne Namen).
import { createCanvas, loadImage } from "@napi-rs/canvas";
import path from "node:path";
import { fonts, assetDir } from "./image.mjs";
import { teamLogo, drawFit } from "./teamlogo.mjs";

// Stellen der Zahl in der Vorlage [x, y, w, h]; dark = dunkle Schrift auf hellem Grund (Bälle)
const SPOTS = [
  { r: [399, 259, 70, 27] },            // großes Logo Mitte
  { r: [145, 211, 59, 29] },            // Banner links
  { r: [666, 209, 59, 27] },            // Banner rechts
  { r: [242, 713, 29, 16] },            // Podest 2
  { r: [467, 708, 32, 19] },            // Podest 1
  { r: [674, 713, 31, 18] },            // Podest 3
  { r: [497, 751, 53, 25] },            // Leiste unten
  { r: [31, 709, 24, 11], dark: true }, // Ball links
  { r: [806, 709, 24, 11], dark: true }, // Ball rechts
];
// Plätze: Mitte x, Oberseite des Podests (Logo steht darauf), Logo-Größe – alles in Vorlagen-Pixeln
const PLACES = [
  { cx: 430, bottom: 556, logo: 178, glow: "255,190,60" },   // Gold
  { cx: 213, bottom: 602, logo: 142, glow: "225,235,255" }, // Silber
  { cx: 645, bottom: 612, logo: 142, glow: "255,140,70" },  // Bronze
];
const S = 2; // Ausgabe in doppelter Größe (1682 × 2002), damit Schrift scharf ist

/** Hellste (bzw. dunkelste) Pixel im Feld mitteln = Schriftfarbe der Stelle */
function textColor(d, W, [x, y, w, h], dark) {
  const px = [];
  for (let Y = y; Y < y + h; Y++) for (let X = x; X < x + w; X++) { const i = (Y * W + X) * 4; px.push([d[i], d[i + 1], d[i + 2]]); }
  px.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  const part = dark ? px.slice(0, Math.max(1, px.length / 6 | 0)) : px.slice(-Math.max(1, px.length / 6 | 0));
  return part.reduce((a, p) => [a[0] + p[0] / part.length, a[1] + p[1] / part.length, a[2] + p[2] / part.length], [0, 0, 0]).map(Math.round);
}

/** Feld übermalen: jede Zeile verläuft von der Farbe links neben dem Feld zur Farbe rechts daneben */
function patch(x, d, W, [rx, ry, rw, rh]) {
  const p = 2, X0 = rx - p, X1 = rx + rw + p, Y0 = ry - p, Y1 = ry + rh + p;
  const at = (X, Y) => { const i = (Y * W + X) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const avg = (a, b) => a.map((v, k) => (v + b[k]) / 2);
  const img = x.getImageData(X0, Y0, X1 - X0, Y1 - Y0);
  for (let Y = Y0; Y < Y1; Y++) {
    const L = avg(at(X0 - 1, Y), at(X0 - 2, Y)), R = avg(at(X1, Y), at(X1 + 1, Y));
    for (let X = X0; X < X1; X++) {
      const t = (X - X0) / (X1 - X0 - 1 || 1), i = ((Y - Y0) * (X1 - X0) + (X - X0)) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = L[k] + (R[k] - L[k]) * t;
    }
  }
  // senkrecht glätten (gegen Streifen)
  const out = new Uint8ClampedArray(img.data), w = X1 - X0, h = Y1 - Y0;
  for (let Y = 1; Y < h - 1; Y++) for (let X = 0; X < w; X++) for (let k = 0; k < 3; k++) {
    const i = (Y * w + X) * 4 + k; out[i] = (img.data[i - w * 4] + img.data[i] * 2 + img.data[i + w * 4]) / 4;
  }
  img.data.set(out);
  x.putImageData(img, X0, Y0);
}

const shade = (c, f) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)))).join(",")})`;

function fit(x, text, font, size, maxW, min = 10) {
  let s = size;
  do { x.font = font.replace("{s}", s); if (x.measureText(text).width <= maxW) break; s -= 1; } while (s > min);
  return s;
}

/** Logo freistellen: einfarbigen Hintergrund (von den Ecken aus) durchsichtig machen + sichtbaren Bereich messen */
function cutout(img, N) {
  const c = createCanvas(N, N), x = c.getContext("2d");
  drawFit(x, img, 0, 0, N);
  const id = x.getImageData(0, 0, N, N), d = id.data;
  const px = (X, Y) => (Y * N + X) * 4;
  // Ecken des sichtbaren Bildes (nicht quadratische Logos haben durchsichtige Ränder)
  let a0 = N, b0 = N, a1 = 0, b1 = 0;
  for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) if (d[px(X, Y) + 3] > 200) { if (X < a0) a0 = X; if (X > a1) a1 = X; if (Y < b0) b0 = Y; if (Y > b1) b1 = Y; }
  const ins = 2;
  const corners = a1 > a0 ? [px(a0 + ins, b0 + ins), px(a1 - ins, b0 + ins), px(a0 + ins, b1 - ins), px(a1 - ins, b1 - ins)].filter((i) => d[i + 3] > 200) : [];
  const near = (i, j, tol) => Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) < tol;
  if (corners.length >= 3 && corners.every((i) => near(i, corners[0], 60))) {
    const ref = corners[0], seen = new Uint8Array(N * N), stack = [];
    for (let k = 0; k < N; k++) stack.push([k, 0], [k, N - 1], [0, k], [N - 1, k]);
    while (stack.length) {
      const [X, Y] = stack.pop();
      if (X < 0 || Y < 0 || X >= N || Y >= N || seen[Y * N + X]) continue;
      seen[Y * N + X] = 1;
      const i = px(X, Y);
      if (d[i + 3] < 20 || near(i, ref, 70)) { d[i + 3] = 0; stack.push([X + 1, Y], [X - 1, Y], [X, Y + 1], [X, Y - 1]); }
    }
    // weiche Kante
    for (let Y = 1; Y < N - 1; Y++) for (let X = 1; X < N - 1; X++) {
      const i = px(X, Y); if (!d[i + 3]) continue;
      if (!seen[Y * N + X - 1] && !seen[Y * N + X + 1] && !seen[(Y - 1) * N + X] && !seen[(Y + 1) * N + X]) continue;
      if (near(i, ref, 140)) d[i + 3] = Math.min(d[i + 3], 120);
    }
    x.putImageData(id, 0, 0);
  }
  let x0 = N, y0 = N, x1 = 0, y1 = 0;
  for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) if (d[px(X, Y) + 3] > 40) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  if (x1 < x0) { x0 = 0; y0 = 0; x1 = N - 1; y1 = N - 1; }
  return { canvas: c, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/**
 * podium: [{ club, mgr }] Platz 1–3 · cupNr: Nummer, die überall statt 685 steht
 * title / sub: Zeile ganz unten (z. B. „Bomber Cup · Freitag“ · „Finale: A 2:1 B“)
 */
export async function hofPodiumImage({ podium = [], cupNr = null, title = "", sub = "" }) {
  fonts();
  const bg = await loadImage(path.join(assetDir(), "hof-podium.png"));
  const W0 = bg.width, H0 = bg.height;
  const base = createCanvas(W0, H0), b = base.getContext("2d");
  b.drawImage(bg, 0, 0);
  const d = b.getImageData(0, 0, W0, H0).data;
  const nr = cupNr != null ? String(cupNr) : null;
  const cols = SPOTS.map((s) => textColor(d, W0, s.r, s.dark));
  if (nr) for (const s of SPOTS) patch(b, d, W0, s.r);

  const c = createCanvas(W0 * S, H0 * S), x = c.getContext("2d");
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  x.drawImage(base, 0, 0, W0 * S, H0 * S);

  // Neue Nummer an jeder Stelle, in der Farbe der alten Schrift
  if (nr) SPOTS.forEach((s, k) => {
    const [rx, ry, rw, rh] = s.r.map((v) => v * S), col = cols[k];
    const small = s.r[3] < 20; // Podest-Schilder: etwas kleiner, damit Abstand zu „CUP“ bleibt
    const size = Math.round((rh * (small ? 0.92 : 1)) / 0.7); // Ziffernhöhe von Bebas Neue ≈ 0,7 × Schriftgröße
    x.font = `${size}px "Bebas Neue"`; x.textAlign = "center"; x.textBaseline = "alphabetic";
    const tw = x.measureText(nr).width, sx = Math.min(small ? 1 : 1.25, (rw * (nr.length > 3 ? 1.3 : small ? 0.9 : 1.05)) / tw);
    x.save(); x.translate(rx + rw / 2, ry + rh); x.scale(sx, 1);
    const g = x.createLinearGradient(0, -rh, 0, 0);
    if (s.dark) { g.addColorStop(0, shade(col, 1)); g.addColorStop(1, shade(col, 0.8)); }
    else { g.addColorStop(0, shade(col, 1.25)); g.addColorStop(0.55, shade(col, 1)); g.addColorStop(1, shade(col, 0.78)); }
    if (!s.dark) { x.shadowColor = "rgba(0,0,0,.55)"; x.shadowBlur = 3 * S; x.shadowOffsetY = 1 * S; }
    x.fillStyle = g; x.fillText(nr, 0, 0);
    x.shadowColor = "transparent"; x.lineWidth = Math.max(1, rh * 0.045); x.strokeStyle = g; x.strokeText(nr, 0, 0); // etwas fetter wie im Original
    x.restore();
  });

  // Top 3: großes Logo frei auf dem Podest, mit Lichtschein in Gold / Silber / Bronze
  for (let i = 0; i < 3; i++) {
    const p = podium[i], pl = PLACES[i];
    if (!p) continue;
    const cx = pl.cx * S, size = pl.logo * S, bottom = pl.bottom * S;
    const raw = await teamLogo(p.club).catch(() => null);
    // Logo so wie hochgeladen (nicht freigestellt) als Kachel mit Rahmen in Gold / Silber / Bronze – so ist jedes Logo gut zu sehen, auch dunkle
    const logo = raw;
    const gy = bottom - size * 0.5;
    const halo = x.createRadialGradient(cx, gy, 0, cx, gy, size * 0.95);
    halo.addColorStop(0, `rgba(${pl.glow},.55)`); halo.addColorStop(0.5, `rgba(${pl.glow},.18)`); halo.addColorStop(1, `rgba(${pl.glow},0)`);
    x.fillStyle = halo; x.fillRect(cx - size, gy - size, size * 2, size * 2);
    if (logo) {
      const d = size * 0.92, X = cx - d / 2, Y = bottom - d, r = d * 0.12, bw = Math.max(3, d * 0.035);
      const rr = () => { x.beginPath(); x.roundRect(X, Y, d, d, r); };
      x.save(); x.shadowColor = `rgba(${pl.glow},.95)`; x.shadowBlur = 28 * S; x.fillStyle = "#0b0b0f"; rr(); x.fill(); x.restore();
      x.save(); rr(); x.clip(); x.fillStyle = "#0b0b0f"; x.fillRect(X, Y, d, d); drawFit(x, logo, X, Y, d); x.restore();
      x.save(); x.lineWidth = bw; x.strokeStyle = `rgb(${pl.glow})`; x.shadowColor = `rgba(${pl.glow},.9)`; x.shadowBlur = 12 * S; rr(); x.stroke(); x.restore();
    } else {
      // kein Logo: Kürzel im Schild
      const ini = String(p.club).replace(/[^A-Za-z0-9ÄÖÜäöü ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((t) => t[0]).join("").toUpperCase() || "?";
      x.font = `${Math.round(size * 0.5)}px "Bebas Neue"`; x.textAlign = "center"; x.textBaseline = "alphabetic";
      x.save(); x.shadowColor = `rgba(${pl.glow},.9)`; x.shadowBlur = 20 * S; x.fillStyle = "#ffe9b0"; x.fillText(ini, cx, bottom - size * 0.25); x.restore();
    }
  }

  // Zeile ganz unten
  const line = [title, sub].filter(Boolean).join("   ·   ");
  if (line) {
    x.textAlign = "center"; x.textBaseline = "middle";
    const fs_ = fit(x, line, "600 {s}px Montserrat", 15 * S, (W0 - 80) * S, 9);
    const lw = x.measureText(line).width, ly = (H0 - 34) * S, bh = fs_ + 18 * S;
    x.fillStyle = "rgba(14,8,3,.82)"; x.beginPath(); x.roundRect(W0 * S / 2 - lw / 2 - 16 * S, ly - bh / 2, lw + 32 * S, bh, bh / 2); x.fill();
    x.strokeStyle = "rgba(243,166,50,.9)"; x.lineWidth = 1.5 * S; x.stroke();
    x.fillStyle = "#f3eadb"; x.fillText(line, W0 * S / 2, ly + 1 * S);
  }
  return c.toBuffer("image/png");
}
