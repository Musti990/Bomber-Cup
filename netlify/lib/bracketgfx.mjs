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
  // Vorschau: statt Ergebnis den Tabellenplatz (z. B. „A1“) rechts zeigen
  await teamRow(x, m?.home, sc(0) ?? m?.codes?.[0] ?? null, X, Y, W, rowH, !w ? "open" : w === m.home ? "win" : "lose");
  await teamRow(x, m?.away, sc(1) ?? m?.codes?.[1] ?? null, X, Y + rowH, W, rowH, !w ? "open" : w === m.away ? "win" : "lose");
}

// ---------- Turniersieger (Mitte über dem Finale) ----------
const CW = 430, CH = 172; // Größe des Siegerfelds

/** Abgeschrägte Ecken (wie eine Plakette) */
function bevel(x, X, Y, w, h, k) {
  x.beginPath();
  x.moveTo(X + k, Y); x.lineTo(X + w - k, Y); x.lineTo(X + w, Y + k); x.lineTo(X + w, Y + h - k);
  x.lineTo(X + w - k, Y + h); x.lineTo(X + k, Y + h); x.lineTo(X, Y + h - k); x.lineTo(X, Y + k); x.closePath();
}
/** Pokal als Symbol (Mitte cx/cy, Größe s) */
function trophy(x, cx, cy, s, fill) {
  x.save(); x.fillStyle = fill; x.strokeStyle = fill; x.lineWidth = s * 0.09; x.lineCap = "round";
  x.beginPath(); // Schale
  x.moveTo(cx - s * 0.36, cy - s * 0.42); x.lineTo(cx + s * 0.36, cy - s * 0.42);
  x.quadraticCurveTo(cx + s * 0.36, cy + s * 0.12, cx, cy + s * 0.16);
  x.quadraticCurveTo(cx - s * 0.36, cy + s * 0.12, cx - s * 0.36, cy - s * 0.42); x.fill();
  x.beginPath(); x.arc(cx - s * 0.36, cy - s * 0.2, s * 0.15, Math.PI * 0.5, Math.PI * 1.5); x.stroke(); // Henkel
  x.beginPath(); x.arc(cx + s * 0.36, cy - s * 0.2, s * 0.15, Math.PI * 1.5, Math.PI * 0.5); x.stroke();
  x.fillRect(cx - s * 0.06, cy + s * 0.14, s * 0.12, s * 0.16); // Stiel
  x.fillRect(cx - s * 0.24, cy + s * 0.3, s * 0.48, s * 0.1);   // Sockel
  x.restore();
}
/** Lichtstrahlen + Glut hinter dem Siegerfeld (vor den Spielboxen zeichnen) */
function champGlow(x, cx, cy, on) {
  x.save();
  const g = x.createRadialGradient(cx, cy, 10, cx, cy, 330);
  g.addColorStop(0, on ? "rgba(242,201,76,.30)" : "rgba(242,201,76,.08)"); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 330, 0, 7); x.fill();
  if (on) {
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2, w = 0.06;
      const rg = x.createRadialGradient(cx, cy, 60, cx, cy, 320); rg.addColorStop(0, "rgba(255,214,120,.16)"); rg.addColorStop(1, "rgba(255,214,120,0)");
      x.fillStyle = rg; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 320, a - w, a + w); x.closePath(); x.fill();
    }
  }
  x.restore();
}
/** Siegerfeld: Plakette mit Gold-Rand, Logo im Medaillon oben auf dem Rand, Name genau mittig in Gold */
async function champPanel(x, t, champ, cx, top) {
  const X = cx - CW / 2, Y = top, on = !!champ;
  x.save();
  // Körper
  x.shadowColor = on ? "rgba(242,180,60,.55)" : "rgba(0,0,0,0)"; x.shadowBlur = 40;
  const body = x.createLinearGradient(0, Y, 0, Y + CH);
  body.addColorStop(0, on ? "#3a2a0c" : "#16171d"); body.addColorStop(0.55, on ? "#1a1306" : "#111217"); body.addColorStop(1, on ? "#0d0a04" : "#0c0d11");
  x.fillStyle = body; bevel(x, X, Y, CW, CH, 22); x.fill(); x.shadowBlur = 0;
  // Gold-Rand (metallisch) bzw. gestrichelt beim Platzhalter
  if (on) {
    const rim = x.createLinearGradient(X, Y, X + CW, Y + CH);
    rim.addColorStop(0, "#fff1b8"); rim.addColorStop(0.3, "#f2c94c"); rim.addColorStop(0.55, "#9a6b14"); rim.addColorStop(0.8, "#f7d872"); rim.addColorStop(1, "#b8851f");
    x.strokeStyle = rim; x.lineWidth = 4; bevel(x, X, Y, CW, CH, 22); x.stroke();
    x.strokeStyle = "rgba(242,201,76,.35)"; x.lineWidth = 1.2; bevel(x, X + 8, Y + 8, CW - 16, CH - 16, 16); x.stroke();
  } else {
    x.setLineDash([10, 7]); x.strokeStyle = "rgba(242,201,76,.4)"; x.lineWidth = 2; bevel(x, X, Y, CW, CH, 22); x.stroke(); x.setLineDash([]);
  }
  // Medaillon mit Logo oben in der Mitte (sitzt auf dem oberen Rand)
  const br = x.createLinearGradient(cx - 60, Y - 60, cx + 60, Y + 60); br.addColorStop(0, "#fff1b8"); br.addColorStop(0.5, "#f2c94c"); br.addColorStop(1, "#9a6b14");
  const mx = cx, my = Y, R = 50;
  const l = on ? await teamLogo(champ).catch(() => null) : null;
  x.beginPath(); x.arc(mx, my, R + 9, 0, 7); x.fillStyle = on ? "rgba(26,19,6,.95)" : "rgba(20,21,27,.95)"; x.fill();
  x.save(); x.shadowColor = on ? "rgba(242,201,76,.85)" : "rgba(0,0,0,0)"; x.shadowBlur = 28;
  x.beginPath(); x.arc(mx, my, R, 0, 7); x.fillStyle = "#08080b"; x.fill(); x.restore();
  if (l) { x.save(); x.beginPath(); x.arc(mx, my, R - 4, 0, 7); x.clip(); drawFit(x, l, mx - (R - 9), my - (R - 9), (R - 9) * 2); x.restore(); }
  else { x.textAlign = "center"; x.textBaseline = "middle"; x.font = '52px "Bebas Neue"'; x.fillStyle = on ? GOLD : "rgba(255,255,255,.25)"; x.fillText(on ? String(champ)[0].toUpperCase() : "?", mx, my + 3); }
  x.lineWidth = 4; x.strokeStyle = on ? br : "rgba(242,201,76,.4)"; x.beginPath(); x.arc(mx, my, R, 0, 7); x.stroke();
  // Texte genau mittig
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  const label = "T U R N I E R S I E G E R";
  x.font = "800 14px Montserrat"; x.fillStyle = on ? GOLD : "rgba(242,201,76,.7)";
  x.fillText(label, cx, Y + 84);
  const lw = x.measureText(label).width; // kleine Pokale links und rechts vom Wort
  trophy(x, cx - lw / 2 - 22, Y + 78, 20, on ? br : "rgba(242,201,76,.5)");
  trophy(x, cx + lw / 2 + 22, Y + 78, 20, on ? br : "rgba(242,201,76,.5)");
  const name = on ? champ.toUpperCase() : "STEHT NOCH AUS";
  fit(x, name, '{s}px "Bebas Neue"', 60, CW - 60, 26);
  if (on) {
    const ng = x.createLinearGradient(0, Y + 90, 0, Y + 140); ng.addColorStop(0, "#ffffff"); ng.addColorStop(0.5, "#ffe7a3"); ng.addColorStop(1, "#e0a934");
    x.shadowColor = "rgba(242,180,60,.7)"; x.shadowBlur = 20; x.fillStyle = ng;
  } else x.fillStyle = "rgba(255,255,255,.3)";
  x.fillText(name, cx, Y + 138); x.shadowBlur = 0;
  fit(x, String(t.name).toUpperCase(), "600 {s}px Montserrat", 13, CW - 60, 9); x.fillStyle = on ? "rgba(255,231,163,.75)" : "rgba(255,255,255,.25)";
  x.fillText(String(t.name).toUpperCase(), cx, Y + 160);
  x.restore();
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
  const real = (r, s) => ko.find((m) => m.round === r && m.slot === s && !m.p3) || null;
  const loserOf = (m) => { const w = winnerOf(m); return w ? (w === m.home ? m.away : m.home) : undefined; };
  // Gibt es das Spiel noch nicht (Runde läuft noch), trotzdem schon die Sieger eintragen, die feststehen – wie advanceKO paart: Slot 2s gegen 2s+1
  const at = (r, s) => real(r, s) || (r > 1 ? (() => { const a = at(r - 1, 2 * s), b = at(r - 1, 2 * s + 1); const h = winnerOf(a) || undefined, w = winnerOf(b) || undefined; return h || w ? { home: h, away: w, status: "offen" } : null; })() : null);
  const p3 = ko.find((m) => m.p3) || (rounds >= 2 ? (() => { const a = at(rounds - 1, 0), b = at(rounds - 1, 1); const h = loserOf(a), w = loserOf(b); return h || w ? { home: h, away: w, status: "offen" } : null; })() : null);
  const fin = at(rounds, 0), champ = winnerOf(fin);

  const rowH = 42, boxH = rowH * 2, gap = 24, boxW = 280, step = 330, finW = 320, M = 50;
  const W = 2 * M + 2 * side * step + finW + 40;
  const n1 = size / 4;                                   // Spiele der ersten Runde pro Seite
  const bracketH = n1 * (boxH + gap) - gap;
  const above = 40 + 26 + CH + 62;                       // über dem Finale: Rundenname + Siegerfeld + Pokal-Abzeichen
  const topY = Math.max(230, 196 + above + boxH / 2 - bracketH / 2);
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
  x.font = '78px "Bebas Neue"'; x.fillStyle = "#fff"; x.shadowColor = "rgba(255,90,31,.55)"; x.shadowBlur = 22; x.fillText(t.koPreview ? "K.-O.-VORSCHAU" : "TURNIERBAUM", W / 2, 104); x.shadowBlur = 0;
  x.font = "800 16px Montserrat"; x.fillStyle = ACC; x.fillText(t.koPreview ? `${String(t.name).toUpperCase()} · NACH AKTUELLEM TABELLENSTAND · ÄNDERT SICH NACH JEDEM ERGEBNIS` : `${String(t.name).toUpperCase()} · K.-O.-RUNDE`, W / 2, 138);
  x.fillRect(W / 2 - 50, 152, 100, 4);
  const champTop = finY - 40 - 26 - CH;
  champGlow(x, W / 2, champTop + CH / 2, !!champ); // Strahlen hinter dem Siegerfeld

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
  await champPanel(x, t, champ, W / 2, champTop);
  label("FINALE", finX, finW, finY);
  await matchBox(x, fin, finX, finY, finW, rowH, fin?.status === "fertig");
  label("SPIEL UM PLATZ 3", finX, finW, p3Y);
  await matchBox(x, p3, finX, p3Y, finW, rowH, false);

  x.textAlign = "right"; x.textBaseline = "alphabetic"; x.font = "600 13px Montserrat"; x.fillStyle = MUTED; x.fillText(t.koPreview ? "Platz in der Gruppe (z. B. A1 = Erster Gruppe A)" : "* nach Elfmeterschießen", W - 40, H - 26);
  return c.toBuffer("image/png");
}
