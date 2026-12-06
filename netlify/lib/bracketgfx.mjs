// Turnierbaum (K.-o.-Phase) als Bild im Bomber-Cup-Look: Achtel-/Viertel-/Halbfinale, Finale + Spiel um Platz 3
import { BRAND as __B } from "./data.mjs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import path from "node:path";
import { assetDir, fonts } from "./image.mjs";
import { KO_NAME } from "./data.mjs";
import { teamLogo, drawFit } from "./teamlogo.mjs";

const ACC = __B.accent, GOLD = "#f2c94c", TEXT = "#f2f2f5", MUTED = "#8d8f9c", LINE = __B.line;
const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
function fit(x, t, font, size, maxW, min = 12) { let s = size; do { x.font = font.replace("{s}", s); s--; } while (x.measureText(t).width > maxW && s > min); }
const winnerOf = (m) => (m?.status !== "fertig" ? null : m.h > m.a || (m.h === m.a && m.pen && m.pen[0] > m.pen[1]) ? m.home : m.away);

async function teamRow(x, name, score, X, Y, W, h, state) {
  // state: "win" | "lose" | "open" | "empty"
  const empty = !name;
  if (!empty) {
    const l = await teamLogo(name).catch(() => null);
    const s = h - 14;
    if (l) drawFit(x, l, X + 12, Y + 7, s);
    else { x.fillStyle = "#2a2d38"; x.beginPath(); x.arc(X + 12 + s / 2, Y + h / 2, s / 2, 0, 7); x.fill(); x.fillStyle = MUTED; x.font = `${Math.round(s * 0.55)}px "Bebas Neue"`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(name)[0].toUpperCase(), X + 12 + s / 2, Y + h / 2 + 1); }
  }
  x.textAlign = "left"; x.textBaseline = "middle";
  const label = empty ? "–" : String(name);
  fit(x, label, '{s}px "Bebas Neue"', 24, W - 110);
  x.fillStyle = empty ? MUTED : state === "lose" ? MUTED : TEXT;
  x.fillText(label, X + (empty ? 24 : h + 6), Y + h / 2 + 1);
  if (score != null) {
    x.textAlign = "right"; x.font = '26px "Bebas Neue"'; x.fillStyle = state === "win" ? ACC : MUTED;
    x.fillText(String(score), X + W - 14, Y + h / 2 + 1);
  }
  x.textAlign = "left";
}

async function matchBox(x, m, X, Y, W, rowH, highlight) {
  const H = rowH * 2;
  x.fillStyle = "rgba(20,22,30,.94)"; rr(x, X, Y, W, H, 6); x.fill();
  x.strokeStyle = highlight ? GOLD : m?.status === "fertig" ? LINE : "rgba(255,255,255,.14)"; x.lineWidth = highlight ? 2.5 : 1.5; rr(x, X, Y, W, H, 6); x.stroke();
  x.fillStyle = "rgba(255,255,255,.08)"; x.fillRect(X + 1, Y + rowH, W - 2, 1);
  const w = winnerOf(m);
  const pens = m?.pen ? [m.pen[0], m.pen[1]] : null;
  const sc = (k) => (m?.status === "fertig" ? `${k === 0 ? m.h : m.a}${pens ? "*" : ""}` : null);
  await teamRow(x, m?.home, sc(0), X, Y, W, rowH, !w ? "open" : w === m.home ? "win" : "lose");
  await teamRow(x, m?.away, sc(1), X, Y + rowH, W, rowH, !w ? "open" : w === m.away ? "win" : "lose");
}

/**
 * t: Turnier in/nach der K.-o.-Phase.
 * Zwei Seiten: obere Hälfte des Baums läuft von links zur Mitte, untere Hälfte von rechts zur Mitte.
 * In der Mitte: Turniersieger (wenn feststeht), Finale, Spiel um Platz 3.
 */
export async function bracketImage(t) {
  fonts();
  const size = Math.max(4, t.koSize || 8);
  const rounds = Math.round(Math.log2(size)); // 8 → 3 Runden (VF, HF, F)
  const side = rounds - 1;                    // Spalten pro Seite (ohne Finale)
  const ko = t.matches.filter((m) => m.phase === "ko");
  const at = (r, s) => ko.find((m) => m.round === r && m.slot === s && !m.p3) || null;
  const p3 = ko.find((m) => m.p3) || null;
  const fin = at(rounds, 0), champ = winnerOf(fin);

  const rowH = 42, boxH = rowH * 2, gap = 24, boxW = 280, step = 330, finW = 320, M = 50;
  const W = 2 * M + 2 * side * step + finW + 40;
  const n1 = size / 4;                                   // Spiele der ersten Runde pro Seite
  const bracketH = n1 * (boxH + gap) - gap;
  const above = 40 + 110 + 26;                           // über dem Finale: Rundenname + Siegerfeld
  const topY = Math.max(230, 250 + above + boxH / 2 - bracketH / 2);
  const cy = topY + bracketH / 2;                        // Mitte des Baums = Höhe des Finales
  const finX = W / 2 - finW / 2, finY = cy - boxH / 2;
  const p3Y = finY + boxH + 64;
  const H = Math.max(topY + bracketH + 80, p3Y + boxH + 70);

  const c = createCanvas(W, H), x = c.getContext("2d");
  // Hintergrund
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#07080c"); g.addColorStop(0.5, "#11131b"); g.addColorStop(1, "#050507"); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const gl = x.createRadialGradient(W / 2, cy, 10, W / 2, cy, W * 0.45); gl.addColorStop(0, "rgba(255,90,31,.20)"); gl.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = gl; x.fillRect(0, 0, W, H);
  x.strokeStyle = ACC; x.lineWidth = 3; const cm = (a, b, cc, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(cc, b); x.moveTo(a, b); x.lineTo(a, d); x.stroke(); };
  cm(10, 10, 46, 46); cm(W - 10, 10, W - 46, 46); cm(10, H - 10, 46, H - 46); cm(W - 10, H - 10, W - 46, H - 46);
  // Kopf: Logo links, Titel mittig
  try { const lg = await loadImage(path.join(assetDir(), "logo.png")); x.save(); x.shadowColor = "rgba(255,90,31,.5)"; x.shadowBlur = 24; x.drawImage(lg, 40, 26, 150, 150 * lg.height / lg.width); x.restore(); } catch {}
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  x.font = '78px "Bebas Neue"'; x.fillStyle = "#fff"; x.shadowColor = "rgba(255,90,31,.55)"; x.shadowBlur = 22; x.fillText("TURNIERBAUM", W / 2, 104); x.shadowBlur = 0;
  x.font = "800 16px Montserrat"; x.fillStyle = ACC; x.fillText(`${String(t.name).toUpperCase()} · K.-O.-RUNDE`, W / 2, 138);
  x.fillRect(W / 2 - 50, 152, 100, 4);

  // Position einer Box: Runde r (1 … side), Slot s → { X, Y, right }
  const pos = (r, s) => {
    const cnt = size / 2 ** r, half = cnt / 2, right = s >= half, loc = right ? s - half : s;
    const span = (boxH + gap) * 2 ** (r - 1);
    const Y = topY + loc * span + (span - gap) / 2 - boxH / 2;
    const X = right ? W - M - boxW - (r - 1) * step : M + (r - 1) * step;
    return { X, Y, right };
  };
  const label = (txt, X, w, Y) => { x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = '24px "Bebas Neue"'; x.fillStyle = ACC; x.fillText(txt, X + w / 2, Y - 12); };

  for (let r = 1; r <= side; r++) {
    const n = size / 2 ** (r - 1), cnt = n / 2, name = (KO_NAME[n] || `Runde ${r}`).toUpperCase();
    // Rundenname über der ersten Box jeder Seite
    const L0 = pos(r, 0), R0 = pos(r, cnt / 2);
    label(name, L0.X, boxW, L0.Y); label(name, R0.X, boxW, R0.Y);
    for (let s = 0; s < cnt; s++) {
      const m = at(r, s), { X, Y, right } = pos(r, s);
      // Linie zur nächsten Runde (zur Mitte hin)
      let nx, ny;
      if (r < side) { const nb = pos(r + 1, Math.floor(s / 2)); nx = right ? nb.X + boxW : nb.X; ny = nb.Y + boxH / 2; }
      else { nx = right ? finX + finW : finX; ny = cy; }
      const sx = right ? X : X + boxW, midX = sx + (nx - sx) / 2;
      x.strokeStyle = winnerOf(m) ? LINE : "rgba(255,255,255,.18)"; x.lineWidth = 2;
      x.beginPath(); x.moveTo(sx, Y + boxH / 2); x.lineTo(midX, Y + boxH / 2); x.lineTo(midX, ny); x.lineTo(nx, ny); x.stroke();
      await matchBox(x, m, X, Y, boxW, rowH, false);
    }
  }

  // Mitte: Siegerfeld, Finale, Spiel um Platz 3
  if (champ) {
    const Y = finY - 40 - 110;
    const gg = x.createLinearGradient(0, Y, 0, Y + 96); gg.addColorStop(0, "rgba(242,201,76,.24)"); gg.addColorStop(1, "rgba(242,201,76,.05)");
    x.fillStyle = gg; rr(x, finX, Y, finW, 96, 10); x.fill(); x.strokeStyle = GOLD; x.lineWidth = 2.5; rr(x, finX, Y, finW, 96, 10); x.stroke();
    x.textAlign = "center"; x.textBaseline = "middle"; x.font = "800 13px Montserrat"; x.fillStyle = GOLD; x.fillText("TURNIERSIEGER", finX + finW / 2, Y + 22);
    const l = await teamLogo(champ).catch(() => null);
    fit(x, champ.toUpperCase(), '{s}px "Bebas Neue"', 42, finW - (l ? 80 : 30));
    const tw = x.measureText(champ.toUpperCase()).width, ls = 36, blockW = tw + (l ? ls + 10 : 0), lx = finX + finW / 2 - blockW / 2, ty = Y + 60;
    if (l) drawFit(x, l, lx, ty - ls / 2, ls);
    x.textAlign = "left"; x.fillStyle = "#fff"; x.shadowColor = "rgba(242,201,76,.6)"; x.shadowBlur = 18; x.fillText(champ.toUpperCase(), lx + (l ? ls + 10 : 0), ty + 2); x.shadowBlur = 0;
  } else {
    // Platzhalter, solange der Sieger noch nicht feststeht
    const Y = finY - 40 - 110;
    x.fillStyle = "rgba(242,201,76,.04)"; rr(x, finX, Y, finW, 96, 10); x.fill();
    x.setLineDash([8, 6]); x.strokeStyle = "rgba(242,201,76,.35)"; x.lineWidth = 2; rr(x, finX, Y, finW, 96, 10); x.stroke(); x.setLineDash([]);
    x.textAlign = "center"; x.textBaseline = "middle"; x.font = "800 13px Montserrat"; x.fillStyle = "rgba(242,201,76,.7)"; x.fillText("TURNIERSIEGER", finX + finW / 2, Y + 22);
    x.font = '40px "Bebas Neue"'; x.fillStyle = "rgba(255,255,255,.28)"; x.fillText("?", finX + finW / 2, Y + 62);
  }
  label("FINALE", finX, finW, finY);
  await matchBox(x, fin, finX, finY, finW, rowH, fin?.status === "fertig");
  label("SPIEL UM PLATZ 3", finX, finW, p3Y);
  await matchBox(x, p3, finX, p3Y, finW, rowH, false);

  x.textAlign = "right"; x.textBaseline = "alphabetic"; x.font = "600 13px Montserrat"; x.fillStyle = MUTED; x.fillText("* nach Elfmeterschießen", W - 40, H - 26);
  return c.toBuffer("image/png");
}
