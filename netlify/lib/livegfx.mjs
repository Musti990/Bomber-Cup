// Live-Spielplan als Bild (Bomber-Cup-Look): Fortschritt, Spiele der aktuellen Runde, Tabellen bzw. K.-o.-Paarungen
import { BRAND as __B } from "./data.mjs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import path from "node:path";
import { assetDir, fonts } from "./image.mjs";
import { FORMATS, KO_SIZE, KO_NAME, isFreilos } from "./data.mjs";
import { standings, currentMatches, koRoundName, ruleOf } from "./tournament.mjs";
import { teamLogo, drawFit } from "./teamlogo.mjs";

const ACC = __B.accent, GOLD = "#f2c94c", TEXT = "#f2f2f5", MUTED = "#a9abb8", GREEN = "#2ecc71", RED = "#ff4d4d";
const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
function fit(x, t, font, size, maxW, min = 12) { let s = size; do { x.font = font.replace("{s}", s); s--; } while (x.measureText(t).width > maxW && s > min); }

function bg(x, W, H) {
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#07080c"); g.addColorStop(0.5, "#121520"); g.addColorStop(1, "#050507"); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const gl = x.createRadialGradient(W / 2, H * 1.05, 10, W / 2, H * 1.05, W * 0.8); gl.addColorStop(0, "rgba(255,90,31,.35)"); gl.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = gl; x.fillRect(0, 0, W, H);
  x.save(); x.globalAlpha = 0.05; x.strokeStyle = "#fff"; x.lineWidth = 2; for (let k = -H; k < W; k += 46) { x.beginPath(); x.moveTo(k, H); x.lineTo(k + H * 0.8, 0); x.stroke(); } x.restore();
}
async function logoAt(x, name, X, Y, s) {
  const l = await teamLogo(name).catch(() => null);
  if (l) { drawFit(x, l, X, Y, s); return true; }
  x.fillStyle = "#2a2d38"; rr(x, X, Y, s, s, s * 0.25); x.fill();
  x.fillStyle = MUTED; x.font = `${Math.round(s * 0.5)}px "Bebas Neue"`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(name).slice(0, 1).toUpperCase(), X + s / 2, Y + s / 2 + 1); x.textAlign = "left";
  return false;
}

/** Ein Spiel als Zeile */
async function matchRow(x, m, X, Y, W, t) {
  const h = 54, done = m.status === "fertig";
  x.fillStyle = "rgba(22,24,32,.92)"; rr(x, X, Y, W, h, 10); x.fill();
  x.strokeStyle = done ? "rgba(46,204,113,.55)" : m.status === "konflikt" ? "rgba(255,77,77,.7)" : "rgba(255,90,31,.45)"; x.lineWidth = 1.5; rr(x, X, Y, W, h, 10); x.stroke();
  const mid = X + W / 2, cy = Y + h / 2;
  x.textBaseline = "middle";
  // Status-Punkt
  x.fillStyle = done ? GREEN : m.status === "konflikt" ? RED : m.pendingBy ? GOLD : ACC; x.beginPath(); x.arc(X + 16, cy, 5, 0, 7); x.fill();
  await logoAt(x, m.home, mid - 110, cy - 15, 30);
  x.textAlign = "right"; fit(x, String(m.home).toUpperCase(), '{s}px "Bebas Neue"', 26, W / 2 - 150); x.fillStyle = done && m.h < m.a ? MUTED : TEXT; x.fillText(String(m.home).toUpperCase(), mid - 120, cy + 1);
  await logoAt(x, m.away, mid + 80, cy - 15, 30);
  x.textAlign = "left"; fit(x, String(m.away).toUpperCase(), '{s}px "Bebas Neue"', 26, W / 2 - 150); x.fillStyle = done && m.a < m.h ? MUTED : TEXT; x.fillText(String(m.away).toUpperCase(), mid + 120, cy + 1);
  // Ergebnis-Kasten
  x.fillStyle = done ? "#0b0c10" : "#16181f"; rr(x, mid - 52, Y + 9, 104, h - 18, 8); x.fill();
  x.strokeStyle = done ? ACC : "rgba(255,255,255,.15)"; x.lineWidth = 1.5; rr(x, mid - 52, Y + 9, 104, h - 18, 8); x.stroke();
  x.textAlign = "center"; x.font = '30px "Bebas Neue"'; x.fillStyle = done ? "#fff" : MUTED;
  x.fillText(done ? `${m.h} : ${m.a}` : m._future ? "– : –" : m.pendingBy ? "WARTET" : "LIVE", mid, cy + 1);
  if (done && m.pen) { x.font = "700 11px Montserrat"; x.fillStyle = "#ffd9c7"; x.fillText(`${m.pen[0]}:${m.pen[1]} i.E.`, mid, Y + h - 5); }
  x.textAlign = "left";
  return h;
}

/** Turnier so, wie es nach Spieltag k aussah: spätere Gruppenspiele gelten als noch offen (für die Tabelle) */
function afterRound(t, k) {
  return { ...t, matches: t.matches.map((m) => (m.phase === "gruppe" && m.round > k && !m.ff ? { ...m, status: "offen", h: null, a: null, pen: null } : m)) };
}

/**
 * opts.only = Gruppenname → Bild nur für diese eine Gruppe (Live-Kanal: ein Bild pro Gruppe)
 * opts.round = Spieltag → Ergebnisse dieses Spieltags + Tabelle nach diesem Spieltag (Knöpfe „ST 1 …“ im Live-Kanal)
 */
export async function liveImage(t, opts = {}) {
  fonts();
  const groupsMode = !!opts.round || t.status === "checkin" || t.status === "gruppen";
  const past = !!opts.round && !(t.status === "gruppen" && opts.round === t.round); // älterer Spieltag (Rückblick)
  const view = opts.round ? afterRound(t, opts.round) : t;
  const groups = opts.only ? t.groups.filter((g) => g.name === opts.only) : t.groups;
  // Ab 5 Gruppen zweispaltig, sonst wird das Bild bei bis zu 14 Gruppen viel zu lang
  const COLS = groupsMode && groups.length >= 5 ? 2 : 1;
  const W = COLS === 2 ? 2200 : 1200, cur = currentMatches(t), d = ruleOf(t);
  const r = opts.round || (t.status === "checkin" ? 1 : t.round);
  // Höhe vorab berechnen
  const blockH = (g) => { const n = t.matches.filter((m) => m.group === g.name && m.round === r).length; return 56 + n * 62 + 34 + g.teams.length * 40 + 30; };
  let body = 0;
  if (groupsMode) for (let i = 0; i < groups.length; i += COLS) body += Math.max(...groups.slice(i, i + COLS).map(blockH));
  else body = 56 + cur.length * 62 + 30;
  const H = 300 + body + 70;
  const c = createCanvas(W, H), x = c.getContext("2d");
  bg(x, W, H);
  // Kopf
  try { const lg = await loadImage(path.join(assetDir(), "logo.png")); x.shadowColor = ACC; x.shadowBlur = 16; x.drawImage(lg, 40, 26, 160, 160 * lg.height / lg.width); x.shadowBlur = 0; } catch {}
  x.textAlign = "center"; x.textBaseline = "middle";
  x.font = '76px "Bebas Neue"'; const tg = x.createLinearGradient(0, 40, 0, 110); tg.addColorStop(0, "#fff"); tg.addColorStop(1, "#ffb08a"); x.fillStyle = tg; x.shadowColor = "rgba(255,90,31,.5)"; x.shadowBlur = 20; x.fillText(past ? (opts.only ? `GRUPPE ${opts.only} · SPIELTAG ${r}` : `SPIELTAG ${r}`) : opts.only ? `LIVE · GRUPPE ${opts.only}` : "LIVE-SPIELPLAN", W / 2 + 60, 78); x.shadowBlur = 0;
  fit(x, t.name, "600 {s}px Montserrat", 22, 700); x.fillStyle = TEXT; x.fillText(t.name, W / 2 + 60, 128);
  const curG = opts.only ? cur.filter((m) => m.group === opts.only) : cur;
  const status = past ? `RÜCKBLICK · ERGEBNISSE VON SPIELTAG ${r} · TABELLE NACH SPIELTAG ${r}` : t.status === "checkin" ? "CHECK-IN LÄUFT" : t.status === "fertig" ? "TURNIER BEENDET" : `${t.status === "gruppen" ? `SPIELTAG ${t.round}` : koRoundName(t).toUpperCase()} LÄUFT · ${curG.filter((m) => m.status === "fertig").length}/${curG.length} BEENDET`;
  x.font = "800 15px Montserrat"; x.fillStyle = ACC; x.fillText(status, W / 2 + 60, 158);
  // Fortschritt
  const steps = []; for (let k = 1; k <= t.maxRounds; k++) steps.push({ g: true, r: k, n: `ST ${k}` });
  if (!groupsMode) { let n = t.koSize || ruleOf(t).ko, kr = 1; while (n > 2) { steps.push({ g: false, r: kr, n: (KO_NAME[n] || "K.-O.").replace("finale", "F.").toUpperCase() }); n /= 2; kr++; } steps.push({ g: false, r: kr, n: "FINALE" }); } // Gruppenbilder: nur die Spieltage (ST 1 … ST n)
  const on = (s) => opts.round ? s.g && s.r === r : (t.status === "gruppen" && s.g && s.r === t.round) || (t.status === "ko" && !s.g && s.r === t.koRound);
  const done = (s) => t.status === "fertig" || (s.g && (t.status === "ko" || (t.status === "gruppen" && s.r < t.round))) || (!s.g && t.status === "ko" && s.r < t.koRound);
  const sw = Math.min(150, (W - 120) / steps.length), sx = W / 2 - (sw * steps.length) / 2;
  steps.forEach((s, k) => {
    const X = sx + k * sw + 4, Y = 196;
    x.fillStyle = on(s) ? ACC : done(s) ? "rgba(46,204,113,.18)" : "rgba(255,255,255,.06)"; rr(x, X, Y, sw - 8, 40, 8); x.fill();
    x.strokeStyle = on(s) ? ACC : done(s) ? GREEN : "rgba(255,255,255,.12)"; x.lineWidth = 1.5; rr(x, X, Y, sw - 8, 40, 8); x.stroke();
    fit(x, s.n, '{s}px "Bebas Neue"', 22, sw - 16); x.fillStyle = on(s) ? "#fff" : done(s) ? GREEN : MUTED; x.fillText(s.n, X + (sw - 8) / 2, Y + 21);
    if (done(s)) { x.strokeStyle = GREEN; x.lineWidth = 3; x.beginPath(); x.moveTo(X + 10, Y + 21); x.lineTo(X + 15, Y + 27); x.lineTo(X + 24, Y + 14); x.stroke(); }
  });
  let y = 262;
  let PX = 60, PW = W - 120;
  const GAP = 60, colW = (W - 120 - GAP * (COLS - 1)) / COLS;
  const head = (txt) => { x.textAlign = "left"; x.font = '34px "Bebas Neue"'; x.fillStyle = "#fff"; x.fillText(txt, PX, y + 18); x.fillStyle = ACC; x.fillRect(PX, y + 38, 70, 3); y += 56; };
  if (groupsMode) {
    const rowTop = y; let rowMax = 0, top0 = rowTop;
    for (const [gi, g] of groups.entries()) {
      const col = gi % COLS;
      if (col === 0) { top0 = gi === 0 ? rowTop : top0 + rowMax; rowMax = 0; }
      PX = 60 + col * (colW + GAP); PW = colW; y = top0;
      const sx = (v) => PX + (v - 60) * (PW / 1080); // Spalten der Tabelle an die Breite anpassen
      head(`GRUPPE ${g.name} · SPIELTAG ${r}`);
      for (const m of t.matches.filter((z) => z.group === g.name && z.round === r)) y += (await matchRow(x, m, PX, y, PW, t)) + 8;
      // Tabelle
      y += 6; x.font = "700 13px Montserrat"; x.fillStyle = MUTED; x.textAlign = "left";
      x.fillText("#", PX + 14, y + 10); x.fillText("TEAM", PX + 90, y + 10); x.textAlign = "center";
      [["SP", 640], ["S", 700], ["U", 755], ["N", 810], ["TORE", 890], ["TD", 970], ["PKT", 1040]].forEach(([l, cx]) => x.fillText(l, sx(cx), y + 10)); y += 24;
      for (const [k, row] of standings(view, g.name).entries()) {
        const out = isFreilos(row.id) || t.out?.includes(row.id), q = !out && k < d.top, maybe = !out && !!d.ex && k === d.top;
        x.fillStyle = k % 2 ? "rgba(255,255,255,.03)" : "rgba(255,255,255,.06)"; rr(x, PX, y, PW, 36, 6); x.fill();
        if (q || maybe) { x.fillStyle = q ? GREEN : GOLD; x.fillRect(PX, y + 4, 4, 28); }
        x.textAlign = "left"; x.font = '24px "Bebas Neue"'; x.fillStyle = out ? MUTED : "#fff"; x.fillText(String(k + 1), PX + 14, y + 19);
        await logoAt(x, row.id, PX + 46, y + 5, 26);
        fit(x, String(row.id).toUpperCase(), '{s}px "Bebas Neue"', 24, sx(600) - PX - 110); x.fillStyle = out ? MUTED : "#fff"; x.fillText(String(row.id).toUpperCase(), PX + 90, y + 19);
        x.textAlign = "center"; x.font = '24px "Bebas Neue"';
        const td = row.t - row.gt;
        [[row.sp, 640], [row.s, 700], [row.u, 755], [row.n, 810], [`${row.t}:${row.gt}`, 890], [(td > 0 ? "+" : "") + td, 970]].forEach(([v, cx]) => { x.fillStyle = out ? MUTED : TEXT; x.fillText(String(v), sx(cx), y + 19); });
        x.fillStyle = q ? GOLD : out ? MUTED : "#fff"; x.font = '28px "Bebas Neue"'; x.fillText(String(row.p), sx(1040), y + 19);
        y += 40;
      }
      y += 30;
      rowMax = Math.max(rowMax, y - top0);
    }
    y = top0 + rowMax; PX = 60; PW = W - 120;
  } else {
    head(t.status === "fertig" ? "ENDERGEBNISSE" : koRoundName(t).toUpperCase() + (cur.some((m) => m.p3) ? " + SPIEL UM PLATZ 3" : ""));
    const list = t.status === "fertig" ? t.matches.filter((m) => m.phase === "ko" && (m.final || m.p3)) : [...cur].sort((a, b) => a.slot - b.slot);
    for (const m of list) {
      const lbl = m.p3 ? "PLATZ 3" : m.final ? "FINALE" : `SPIEL ${m.slot + 1}`;
      x.textAlign = "left"; x.font = "800 12px Montserrat"; x.fillStyle = m.final ? GOLD : MUTED; x.fillText(lbl, PX + 30, y + 27);
      y += (await matchRow(x, m, PX + 110, y, PW - 110, t)) + 8;
    }
  }
  x.textAlign = "center"; x.font = "600 14px Montserrat"; x.fillStyle = MUTED;
  x.fillText(`${past ? `Rückblick Spieltag ${r}` : "● LIVE"}${groupsMode ? ` · Grün = weiter${d.ex ? ` · Gelb = ${d.ex === 1 ? `der beste ${["Gruppensieger","Zweite","Dritte","Vierte","Fünfte"][d.top]} kommt` : `${d.ex} beste ${["Gruppensieger","Zweite","Dritte","Vierte","Fünfte"][d.top]} kommen`} weiter` : ""}` : ""} · aktualisiert ${new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" }).format(new Date())} Uhr`, W / 2, H - 30);
  return c.toBuffer("image/png");
}


/** Bild für einen Gruppenkanal: Kopf, alle Spieltage (aktueller hervorgehoben) und Tabelle */
export async function groupImage(t, groupName) {
  fonts();
  const g = t.groups.find((x) => x.name === groupName); if (!g) return null;
  const d = ruleOf(t);
  const ms = t.matches.filter((m) => m.group === groupName);
  const rounds = [...new Set(ms.map((m) => m.round))].sort((a, b) => a - b);
  const cur = t.status === "gruppen" ? t.round : t.status === "checkin" ? 0 : 99;
  const W = 1200, perRound = (r) => ms.filter((m) => m.round === r).length;
  const body = rounds.reduce((h, r) => h + 50 + perRound(r) * 62, 0);
  const H = 250 + body + 70 + g.teams.length * 40 + 110;
  const c = createCanvas(W, H), x = c.getContext("2d");
  bg(x, W, H);
  try { const lg = await loadImage(path.join(assetDir(), "logo.png")); x.shadowColor = ACC; x.shadowBlur = 16; x.drawImage(lg, 40, 26, 160, 160 * lg.height / lg.width); x.shadowBlur = 0; } catch {}
  x.textAlign = "center"; x.textBaseline = "middle";
  x.font = '86px "Bebas Neue"'; const tg = x.createLinearGradient(0, 40, 0, 120); tg.addColorStop(0, "#fff"); tg.addColorStop(1, "#ffb08a"); x.fillStyle = tg; x.shadowColor = "rgba(255,90,31,.5)"; x.shadowBlur = 20; x.fillText(`GRUPPE ${groupName}`, W / 2, 82); x.shadowBlur = 0;
  fit(x, t.name, "600 {s}px Montserrat", 22, 700); x.fillStyle = TEXT; x.fillText(t.name, W / 2, 138);
  const st = t.status === "checkin" ? "CHECK-IN LÄUFT" : t.status === "gruppen" ? `SPIELTAG ${t.round} LÄUFT` : "GRUPPENPHASE BEENDET";
  x.font = "800 15px Montserrat"; x.fillStyle = ACC; x.fillText(st, W / 2, 170);
  let y = 210; const PX = 60, PW = W - 120;
  for (const r of rounds) {
    const live = r === cur, done = r < cur;
    x.textAlign = "left"; x.font = '30px "Bebas Neue"'; x.fillStyle = live ? "#fff" : done ? "#cfd1da" : MUTED;
    x.fillText(`SPIELTAG ${r}`, PX, y + 16);
    const lw = x.measureText(`SPIELTAG ${r}`).width;
    if (live) { x.fillStyle = ACC; rr(x, PX + lw + 14, y + 4, 64, 24, 12); x.fill(); x.font = "800 12px Montserrat"; x.fillStyle = "#fff"; x.textAlign = "center"; x.fillText("LIVE", PX + lw + 46, y + 17); }
    else if (done) { x.font = "700 13px Montserrat"; x.fillStyle = GREEN; x.textAlign = "left"; x.fillText("BEENDET", PX + lw + 14, y + 17); }
    else { x.font = "700 13px Montserrat"; x.fillStyle = MUTED; x.textAlign = "left"; x.fillText("FOLGT", PX + lw + 14, y + 17); }
    y += 42;
    for (const m of ms.filter((z) => z.round === r)) {
      x.save(); if (!live && !done) x.globalAlpha = 0.55;
      y += (await matchRow(x, m.status === "fertig" || live ? m : { ...m, status: "offen", pendingBy: null, _future: true }, PX, y, PW, t)) + 8;
      x.restore();
    }
    y += 8;
  }
  // Tabelle
  y += 10; x.textAlign = "left"; x.font = '30px "Bebas Neue"'; x.fillStyle = "#fff"; x.fillText("TABELLE", PX, y + 14); x.fillStyle = ACC; x.fillRect(PX, y + 32, 70, 3); y += 48;
  x.font = "700 13px Montserrat"; x.fillStyle = MUTED; x.fillText("#", PX + 14, y + 10); x.fillText("TEAM", PX + 90, y + 10); x.textAlign = "center";
  [["SP", 700], ["S", 770], ["U", 830], ["N", 890], ["TORE", 975], ["TD", 1050], ["PKT", 1110]].forEach(([l, cx]) => x.fillText(l, cx, y + 10)); y += 24;
  for (const [k, row] of standings(t, groupName).entries()) {
    const out = isFreilos(row.id) || t.out?.includes(row.id), q = !out && k < d.top, maybe = !out && !!d.ex && k === d.top;
    x.fillStyle = k % 2 ? "rgba(255,255,255,.03)" : "rgba(255,255,255,.06)"; rr(x, PX, y, PW, 36, 6); x.fill();
    if (q || maybe) { x.fillStyle = q ? GREEN : GOLD; x.fillRect(PX, y + 4, 4, 28); }
    x.textAlign = "left"; x.font = '24px "Bebas Neue"'; x.fillStyle = out ? MUTED : "#fff"; x.fillText(String(k + 1), PX + 14, y + 19);
    await logoAt(x, row.id, PX + 46, y + 5, 26);
    fit(x, String(row.id).toUpperCase(), '{s}px "Bebas Neue"', 24, 520); x.fillStyle = out ? MUTED : "#fff"; x.fillText(String(row.id).toUpperCase(), PX + 90, y + 19);
    x.textAlign = "center"; x.font = '24px "Bebas Neue"'; const td = row.t - row.gt;
    [[row.sp, 700], [row.s, 770], [row.u, 830], [row.n, 890], [`${row.t}:${row.gt}`, 975], [(td > 0 ? "+" : "") + td, 1050]].forEach(([v, cx]) => { x.fillStyle = out ? MUTED : TEXT; x.fillText(String(v), cx, y + 19); });
    x.fillStyle = q ? GOLD : out ? MUTED : "#fff"; x.font = '28px "Bebas Neue"'; x.fillText(String(row.p), 1110, y + 19);
    y += 40;
  }
  x.textAlign = "center"; x.font = "600 14px Montserrat"; x.fillStyle = MUTED;
  x.fillText(`Grün = weiter${d.ex ? ` · Gelb = ${d.ex === 1 ? `der beste ${["Gruppensieger","Zweite","Dritte","Vierte","Fünfte"][d.top]} kommt` : `${d.ex} beste ${["Gruppensieger","Zweite","Dritte","Vierte","Fünfte"][d.top]} kommen`} weiter` : ""} · aktualisiert ${new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" }).format(new Date())} Uhr`, W / 2, H - 30);
  return c.toBuffer("image/png");
}
