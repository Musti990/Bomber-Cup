// Reine Turnierlogik – keine Discord-Aufrufe. Mannschaften werden über den Vereinsnamen identifiziert.
import { FORMATS, FORMAT_KEYS, KO_SIZE, KO_NAME, GROUP_NAMES, isFreilos, koRule, ROUND_GAP_MIN } from "./data.mjs";

export const fmtOf = (n) => FORMAT_KEYS.filter((k) => k <= n).pop() ?? null;
export const nextFmt = (n) => FORMAT_KEYS.find((k) => k > n) ?? null;
export const ACTIVE = ["checkin", "gruppen", "ko"];
/** Teams in K.-o.-Runde r (32, 16, 8, 4, 2 – das Spiel um Platz 3 gehört zur Finalrunde) */
export const koSizeOfRound = (t, r = t.koRound) => Math.max(2, Math.round((t.koSize || 2) / 2 ** ((r || 1) - 1)));
/** Weiterkommen-Regel eines Turniers (fest ab der Auslosung, vorher nach aktuellem K.-o.-Modus) */
export function ruleOf(t) {
  if (t.rule) return t.rule;
  const f = t.fmt ?? fmtOf(t.reg?.length || 0);
  return koRule(f, t.koChoice || 0, !!t.ko32) || { g: (t.groups || []).map((g) => g.size), top: 2, ex: 0, ko: t.koSize || 4, choice: 0 };
}

export function createTournament({ channelId, name, day, date, times }) {
  return {
    channelId, name, day, date, times, // times: { close, checkinEnd, kickoff } als Zeitstempel
    ko32: true, // neue K.-o.-Regel (48–60 Teams → 32er-K.-o.); ältere Cups haben das Merkmal nicht
    status: "anmeldung", // anmeldung → checkin → gruppen → ko → fertig | abgesagt | geloescht
    reg: [], fmt: null, playing: [], wait: [], waitChecked: [],
    groups: [], matches: [], checked: [], out: [],
    round: 0, maxRounds: 0, koSize: 0, koRound: 0, champion: null, podium: null,
    members: {}, // Verein → [Discord-IDs] (Manager + Co-VM) zum Zeitpunkt der Auslosung
    msgs: { panel: null, live: null, groups: {}, bracket: null },
    nextId: 1, kickoffDone: false, createdAt: Date.now(),
    videos: [], // Größenvideo-Anforderungen

  };
}

// ---------- Anmeldung ----------
/** Anmelde-/Abmeldeschluss erreicht? (Auslosung kann später sein) */
export const regClosed = (t, now = Date.now()) => t.status !== "anmeldung" || (!!t.times?.close && now >= t.times.close);

export function register(t, clubName, { force = false } = {}) {
  if (t.status !== "anmeldung" || (!force && regClosed(t))) throw new Error("Die Anmeldung ist geschlossen.");
  if (t.reg.includes(clubName)) throw new Error("Deine Mannschaft ist bereits angemeldet.");
  t.reg.push(clubName);
  return t.reg.length;
}
export function unregister(t, clubName, { force = false } = {}) {
  if (t.status !== "anmeldung" || (!force && regClosed(t))) throw new Error("Abmelden geht nur, solange die Anmeldung offen ist.");
  if (!t.reg.includes(clubName)) throw new Error("Deine Mannschaft ist nicht angemeldet.");
  t.reg = t.reg.filter((c) => c !== clubName);
}

// ---------- Freilose ----------
export function addFreilos(t) {
  if (t.status !== "anmeldung") throw new Error("Freilose gehen nur, solange die Anmeldung offen ist.");
  let k = 1; while (t.reg.includes(`Freilos ${k}`)) k++;
  t.reg.push(`Freilos ${k}`);
  return t.reg.filter(isFreilos).length;
}
export function removeFreilos(t) {
  if (t.status !== "anmeldung") throw new Error("Freilose gehen nur, solange die Anmeldung offen ist.");
  const last = [...t.reg].reverse().find(isFreilos);
  if (!last) throw new Error("Es gibt kein Freilos zum Entfernen.");
  t.reg = t.reg.filter((c) => c !== last);
  return t.reg.filter(isFreilos).length;
}

// ---------- Auslosung ----------
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function roundRobin(ids) {
  const a = [...ids];
  if (a.length % 2) a.push(null);
  const n = a.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let k = 0; k < n / 2; k++) {
      const x = a[k], y = a[n - 1 - k];
      if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]);
    }
    out.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return out;
}

/** Schließt die Anmeldung, wählt das Format und lost die Gruppen aus. */
export function closeAndDraw(t, prio = new Set(), koChoice = t.koChoice || 0) {
  if (t.status !== "anmeldung") throw new Error("Die Anmeldung ist schon geschlossen.");
  const f = fmtOf(t.reg.length);
  if (!f) { t.status = "abgesagt"; return { cancelled: true }; }
  t.fmt = f;
  t.koChoice = Number(koChoice) || 0;
  t.rule = koRule(f, t.koChoice, !!t.ko32);
  // Echte Mannschaften zuerst, Freilose füllen nur auf
  // 💎 Premium-Vereine haben Vorrang (kommen vor allen anderen ins Feld)
  t.premium = t.reg.filter((c) => prio.has(c));
  const real0 = t.reg.filter((c) => !isFreilos(c)), free = t.reg.filter(isFreilos);
  const real = [...real0.filter((c) => prio.has(c)), ...real0.filter((c) => !prio.has(c))];
  const ordered = [...real.slice(0, f), ...free, ...real.slice(f)];
  t.playing = ordered.slice(0, f);
  t.wait = ordered.slice(f).filter((c) => !isFreilos(c));
  const sizes = FORMATS[f].g;
  t.groups = sizes.map((size, i) => ({ name: GROUP_NAMES[i], size, teams: [] }));
  let gi = 0;
  // 🎯 Gruppen-Vorgabe der Turnierleitung zuerst setzen (nur Vereine, die im Feld sind; volle/fehlende Gruppen → normal zulosen)
  const placed = new Set(), presetLog = { placed: [], skipped: [] };
  // 🎥 Manuelle Auslosung an → es zählt nur, was gezogen wurde; der Rest wird frei zugelost
  const manual = t.manual?.on ? t.manual.order || [] : null;
  for (const { c, g: gName } of manual || []) {
    const g = t.groups.find((x) => x.name === gName);
    if (g && g.teams.length < g.size && t.playing.includes(c) && !placed.has(c)) { g.teams.push(c); placed.add(c); }
  }
  for (const [gName, list] of Object.entries((!manual && t.preset) || {})) {
    const g = t.groups.find((x) => x.name === gName);
    for (const c of list || []) {
      if (placed.has(c)) continue;
      if (!t.playing.includes(c)) { presetLog.skipped.push({ c, g: gName, why: "nicht im Feld" }); continue; }
      if (!g || g.teams.length >= g.size) { presetLog.skipped.push({ c, g: gName, why: g ? "Gruppe voll" : "Gruppe gibt es nicht" }); continue; }
      g.teams.push(c); placed.add(c); presetLog.placed.push({ c, g: gName });
    }
  }
  if (t.preset && !manual) t.presetLog = presetLog;
  // Freilose zuerst verteilen → jedes in eine andere Gruppe
  const pool = [...shuffle(t.playing.filter((c) => isFreilos(c) && !placed.has(c))), ...shuffle(t.playing.filter((c) => !isFreilos(c) && !placed.has(c)))];
  for (const c of pool) {
    while (t.groups[gi % t.groups.length].teams.length >= t.groups[gi % t.groups.length].size) gi++;
    t.groups[gi % t.groups.length].teams.push(c);
    gi++;
  }
  t.matches = [];
  t.maxRounds = 0;
  for (const g of t.groups) {
    const rounds = roundRobin(g.teams);
    t.maxRounds = Math.max(t.maxRounds, rounds.length);
    rounds.forEach((pairs, ri) => pairs.forEach(([home, away]) => t.matches.push(newMatch(t, { phase: "gruppe", group: g.name, round: ri + 1, home, away }))));
  }
  t.status = "checkin";
  t.checked = t.playing.filter((c) => isFreilos(c) || t.virtual?.includes(c)); // Freilose und Test-Teams sind automatisch „da“
  if (manual) for (const c of t.manual.early?.checked || []) if (t.playing.includes(c) && !t.checked.includes(c)) t.checked.push(c); // schon während der Auslosung eingecheckt
  t.waitChecked = [];
  t.out = t.playing.filter(isFreilos);     // … verlieren aber jedes Spiel 0:3 und kommen nie weiter
  return { cancelled: false };
}

function newMatch(t, data) {
  return { id: t.nextId++, reports: {}, h: null, a: null, pen: null, status: "offen", ff: false, ...data };
}

// ---------- Gruppen manuell ändern (Turnierleitung) ----------
/** Darf man die Gruppen noch ändern? Ab Auslosung bis zum Anpfiff, solange kein echtes Ergebnis feststeht. */
export function canRegroup(t) {
  if (!t?.groups?.length) return false;
  if (t.status === "checkin") return true;
  return t.status === "gruppen" && !t.kickoffDone && !t.matches.some((m) => (m.status === "fertig" && !m.ff) || m.pendingBy);
}

/**
 * Neue Gruppen-Einteilung übernehmen: lists[i] = Teams für t.groups[i] (gleiche Größe, jedes Team genau einmal).
 * Die Gruppenspiele werden neu erstellt; nach dem Check-in werden Nicht-Eingecheckte wieder mit 0:3 gewertet.
 */
export function regroup(t, lists) {
  if (!canRegroup(t)) throw new Error("Gruppen ändern geht nur zwischen Auslosung und Anpfiff.");
  if (!Array.isArray(lists) || lists.length !== t.groups.length) throw new Error(`Es müssen genau ${t.groups.length} Gruppen sein.`);
  const all = t.groups.flatMap((g) => g.teams), seen = new Set();
  lists.forEach((l, i) => {
    const g = t.groups[i];
    if (l.length !== g.size) throw new Error(`Gruppe ${g.name} braucht genau ${g.size} Teams (eingetragen: ${l.length}).`);
    for (const c of l) {
      if (!all.includes(c)) throw new Error(`${c} spielt in diesem Cup nicht mit.`);
      if (seen.has(c)) throw new Error(`${c} steht doppelt drin.`);
      seen.add(c);
    }
  });
  const missing = all.filter((c) => !seen.has(c));
  if (missing.length) throw new Error(`Es fehlt: ${missing.join(", ")}`);
  const moved = [];
  for (const [i, l] of lists.entries()) for (const c of l) { const from = groupOf(t, c); if (from !== t.groups[i].name) moved.push({ club: c, from, to: t.groups[i].name }); }
  if (!moved.length) return { moved };
  t.groups.forEach((g, i) => { g.teams = [...lists[i]]; });
  t.matches = t.matches.filter((m) => m.phase !== "gruppe");
  t.maxRounds = 0;
  for (const g of t.groups) {
    const rounds = roundRobin(g.teams);
    t.maxRounds = Math.max(t.maxRounds, rounds.length);
    rounds.forEach((pairs, ri) => pairs.forEach(([home, away]) => t.matches.push(newMatch(t, { phase: "gruppe", group: g.name, round: ri + 1, home, away }))));
  }
  if (t.status === "gruppen") {
    for (const m of t.matches) {
      const ho = t.out.includes(m.home), ao = t.out.includes(m.away);
      if (ho || ao) { m.h = ho && !ao ? 0 : ao && !ho ? 3 : 0; m.a = ao && !ho ? 0 : ho && !ao ? 3 : 0; m.status = "fertig"; m.ff = true; }
    }
  }
  (t.regroups ||= []).push({ at: Date.now(), moved });
  return { moved };
}

/** Zwei Teams aus verschiedenen Gruppen tauschen */
export function swapTeams(t, a, b) {
  const ga = groupOf(t, a), gb = groupOf(t, b);
  if (!ga || !gb) throw new Error("Eines der Teams spielt nicht mit.");
  if (ga === gb) throw new Error("Beide Teams sind schon in derselben Gruppe.");
  return regroup(t, t.groups.map((g) => g.teams.map((c) => (c === a ? b : c === b ? a : c))));
}

export const groupOf = (t, clubName) => t.groups.find((g) => g.teams.includes(clubName))?.name ?? null;

// ---------- Check-in ----------
/** 0:3-Spiele eines Teams ab Runde `from` wieder öffnen (Gegner noch dabei) */
function reopenForfeits(t, club, from) {
  let n = 0;
  for (const m of t.matches) {
    if (m.phase !== "gruppe" || !m.ff || m.round < from || (m.home !== club && m.away !== club)) continue;
    const opp = m.home === club ? m.away : m.home;
    if (t.out.includes(opp) || isFreilos(opp)) { m.h = m.home === club ? 3 : 0; m.a = m.away === club ? 3 : 0; continue; } // Gegner fehlt auch → kampflos 3:0 für das Team
    Object.assign(m, { h: null, a: null, pen: null, status: "offen", ff: false, reports: {} });
    delete m.pendingBy; delete m.pendingSince;
    n++;
  }
  return n;
}

/** Ab wann werden fehlende Teams automatisch durch Freilose ersetzt? Eigene Zeit am Cup (times.freilos), sonst spätestens zum Anpfiff */
export const freilosAt = (t) => t.times.freilos ?? Math.min(t.times.checkinEnd + 45 * 60000, t.times.kickoff);

/** Zu spät, aber noch nicht ersetzt? Nach Check-in-Ende in der Gruppenphase nachträglich einchecken → Spiele (ab aktuellem Spieltag) wieder offen */
export const canLateCheckin = (t, clubName) => t.status === "gruppen" && t.out.includes(clubName) && t.playing.includes(clubName) && !isFreilos(clubName);

export function checkIn(t, clubName) {
  if (canLateCheckin(t, clubName)) {
    t.out = t.out.filter((x) => x !== clubName);
    if (!t.checked.includes(clubName)) t.checked.push(clubName);
    const reopened = reopenForfeits(t, clubName, t.times?.freilos ? 1 : t.round || 1); // eigene Freilos-Zeit → auch verpasste Spieltage sind nachholbar
    (t.lateCheckins ||= []).push({ club: clubName, at: Date.now(), reopened });
    return "spaet";
  }
  if (t.status !== "checkin") throw new Error(t.status === "gruppen" && t.playing.includes(clubName) ? "Deine Mannschaft ist schon eingecheckt." : t.status === "gruppen" && (t.subs || []).some((x) => x.old === clubName) ? "Deine Mannschaft wurde von der Turnierleitung ersetzt. Wende dich an die Turnierleitung." : t.status === "gruppen" ? "Deine Mannschaft ist heute nicht dabei." : "Der Check-in ist gerade nicht offen.");
  if (t.playing.includes(clubName)) {
    if (t.checked.includes(clubName)) throw new Error("Deine Mannschaft ist bereits eingecheckt.");
    t.checked.push(clubName);
    return "gruppe";
  }
  if (t.wait.includes(clubName)) {
    if (t.waitChecked.includes(clubName)) throw new Error("Du bist auf der Warteliste bereits eingecheckt.");
    t.waitChecked.push(clubName);
    return "warteliste";
  }
  throw new Error("Deine Mannschaft ist heute nicht dabei.");
}

function replaceTeam(t, oldC, newC) {
  t.groups.forEach((g) => (g.teams = g.teams.map((x) => (x === oldC ? newC : x))));
  t.matches.forEach((m) => { if (m.home === oldC) m.home = newC; if (m.away === oldC) m.away = newC; });
  t.playing = t.playing.map((x) => (x === oldC ? newC : x));
}

/** Check-in-Ende: wer nicht eingecheckt hat, ist raus (Spiele 0:3). Nachrücker setzt NUR die Turnierleitung (Admin-Panel → Nachrücker), nicht der Bot. */
export function finishCheckin(t) {
  if (t.status !== "checkin") throw new Error("Es läuft gerade kein Check-in.");
  const replaced = [], forfeited = [];
  const prem = new Set(t.premium || []);
  const queue0 = t.wait.filter((c) => t.waitChecked.includes(c));
  const queue = t.autoSub ? [...queue0.filter((c) => prem.has(c)), ...queue0.filter((c) => !prem.has(c))] : []; // automatisch nur, wenn ausdrücklich eingeschaltet (autoSub)
  for (const c of t.playing.filter((c) => !t.checked.includes(c) && !isFreilos(c))) {
    const g = groupOf(t, c);
    const rep = queue.shift();
    if (rep) {
      replaceTeam(t, c, rep);
      t.checked.push(rep);
      t.wait = t.wait.filter((x) => x !== rep);
      replaced.push({ old: c, new: rep, group: g });
    } else {
      t.out.push(c);
      forfeited.push({ club: c, group: g });
    }
  }
  for (const m of t.matches) {
    const ho = t.out.includes(m.home), ao = t.out.includes(m.away);
    if (ho || ao) { m.h = ho && !ao ? 0 : ao && !ho ? 3 : 0; m.a = ao && !ho ? 0 : ho && !ao ? 3 : 0; m.status = "fertig"; m.ff = true; }
  }
  t.noShow = [...replaced.map((x) => x.old), ...forfeited.map((x) => x.club)]; // für „Wer hat nicht eingecheckt?“ (KI-Helfer)
  t.status = "gruppen";
  t.round = 1;
  return { replaced, forfeited };
}

// ---------- Tabellen ----------
export function standings(t, groupName) {
  const g = t.groups.find((x) => x.name === groupName);
  const rows = g.teams.map((id) => ({ id, sp: 0, s: 0, u: 0, n: 0, t: 0, gt: 0, p: 0 }));
  const f = (id) => rows.find((r) => r.id === id);
  for (const m of t.matches) {
    if (m.phase !== "gruppe" || m.group !== groupName || m.status !== "fertig") continue;
    const A = f(m.home), B = f(m.away);
    if (!A || !B) continue;
    A.sp++; B.sp++; A.t += m.h; A.gt += m.a; B.t += m.a; B.gt += m.h;
    if (m.h > m.a) { A.s++; B.n++; A.p += 3; } else if (m.h < m.a) { B.s++; A.n++; B.p += 3; } else { A.u++; B.u++; A.p++; B.p++; }
  }
  // Gleichstand: Punkte → Tordifferenz → Tore → direkter Vergleich → Los (fest pro Turnier, damit es sich nicht ändert)
  const h2h = (a, b) => {
    let pa = 0, pb = 0;
    for (const m of t.matches) {
      if (m.phase !== "gruppe" || m.group !== groupName || m.status !== "fertig") continue;
      if (!((m.home === a && m.away === b) || (m.home === b && m.away === a))) continue;
      const ga = m.home === a ? m.h : m.a, gb = m.home === a ? m.a : m.h;
      if (ga > gb) pa += 3; else if (ga < gb) pb += 3; else { pa++; pb++; }
    }
    return pb - pa;
  };
  const lot = (id) => { let h = Number(t.createdAt || 0) % 2147483647; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 2147483647; return h; };
  return rows.sort((x, y) => y.p - x.p || (y.t - y.gt) - (x.t - x.gt) || y.t - x.t || h2h(x.id, y.id) || lot(x.id) - lot(y.id));
}

// ---------- Feste Spieltag-Zeiten ----------
/** Gruppenphase mit festen Zeiten (Test-Cups laufen weiter sofort durch) */
export const fixedSchedule = (t) => !t.test;
/** Freigabezeit von Spieltag r: Anpfiff + (r-1) × 25 Min. */
export const roundStart = (t, r) => (t.times?.kickoff || 0) + (r - 1) * ROUND_GAP_MIN * 60000;
/** Ist der nächste Spieltag laut Uhr dran? */
export const roundDue = (t, now = Date.now()) => t.status === "gruppen" && t.kickoffDone && fixedSchedule(t) && t.round < t.maxRounds && now >= roundStart(t, t.round + 1);
/** Uhr-Freigabe: nächsten Spieltag freigeben – auch wenn noch Spiele offen sind (die können nachgetragen werden) */
export function advanceByClock(t, now = Date.now()) {
  const events = [];
  while (roundDue(t, now)) { t.round++; events.push({ type: "spieltag", round: t.round }); }
  return events.concat(advance(t));
}

// ---------- Spiele ----------
// Gruppenphase: aktueller Spieltag + noch offene Spiele früherer Spieltage (nachtragen)
export const currentMatches = (t) =>
  t.status === "gruppen" ? t.matches.filter((m) => m.phase === "gruppe" && (m.round === t.round || (m.round < t.round && m.status !== "fertig")))
  : t.status === "ko" ? t.matches.filter((m) => m.phase === "ko" && m.round === t.koRound)
  : [];

export const isEditable = (t, m) =>
  (m.phase === "gruppe" && t.status === "gruppen" && m.round <= t.round) || (m.phase === "ko" && t.status === "ko" && m.round === t.koRound);

export const openMatchesOf = (t, clubName) => currentMatches(t).filter((m) => m.status !== "fertig" && (m.home === clubName || m.away === clubName));

export const winner = (m) => (m.h !== m.a ? (m.h > m.a ? m.home : m.away) : m.pen ? (m.pen[0] > m.pen[1] ? m.home : m.away) : null);
export const loser = (m) => (winner(m) === m.home ? m.away : m.home);

export function parseScore(s) {
  const m = String(s ?? "").match(/^\s*(\d{1,2})\s*[:\-]\s*(\d{1,2})\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function normalize(m, h, a, pen) {
  if (![h, a].every((x) => Number.isInteger(x) && x >= 0 && x <= 99)) throw new Error("Ungültiges Ergebnis.");
  if (m.phase === "gruppe" || h !== a) return null;
  if (!pen) throw new Error("K.-o.-Spiele brauchen einen Sieger: bei Unentschieden bitte das Elfmeterergebnis angeben (z. B. 4:3).");
  if (pen[0] === pen[1]) throw new Error("Das Elfmeterschießen kann nicht unentschieden enden.");
  return pen;
}

/** Meldung einer Mannschaft. Rückgabe: "wartet" | "konflikt" | "bestaetigt" */
export function report(t, matchId, clubName, h, a, pen) {
  const m = t.matches.find((x) => x.id === matchId);
  if (!m || !isEditable(t, m) || m.status === "fertig") throw new Error("Dieses Spiel ist bereits abgeschlossen.");
  if (clubName !== m.home && clubName !== m.away) throw new Error("Deine Mannschaft spielt nicht in diesem Spiel.");
  pen = normalize(m, h, a, pen);
  m.reports[clubName] = { h, a, pen };
  const other = m.reports[clubName === m.home ? m.away : m.home];
  if (!other) { m.status = "offen"; m.pendingBy = clubName; m.pendingSince = Date.now(); return { state: "wartet", m }; }
  if (JSON.stringify(other) === JSON.stringify(m.reports[clubName])) {
    Object.assign(m, { h, a, pen, status: "fertig" });
    return { state: "bestaetigt", m };
  }
  m.status = "konflikt";
  return { state: "konflikt", m };
}

/** Ergebnis durch die Turnierleitung */
export function adminSet(t, matchId, h, a, pen) {
  const m = t.matches.find((x) => x.id === matchId);
  if (!m) throw new Error(`Spiel #${matchId} gibt es nicht.`);
  // Turnierleitung: in der Gruppenphase jedes Gruppenspiel bis zum aktuellen Spieltag (auch schon beendete)
  const groupFix = m.phase === "gruppe" && t.status === "gruppen" && m.round <= t.round;
  if (!isEditable(t, m) && !groupFix) throw new Error("Dieses Spiel kann nicht mehr geändert werden (die Runde ist schon vorbei).");
  pen = normalize(m, h, a, pen);
  if (m.status === "fertig") m.prev = { h: m.h, a: m.a, pen: m.pen || null };
  Object.assign(m, { h, a, pen, status: "fertig", ff: false });
  return m;
}

/** Spiele, die die Turnierleitung gerade bearbeiten darf (für die Auswahl im Admin-Panel) */
export function editableMatches(t, group = null) {
  if (t.status === "gruppen") return t.matches.filter((m) => m.phase === "gruppe" && m.round <= t.round && (!group || m.group === group));
  if (t.status === "ko") return t.matches.filter((m) => m.phase === "ko" && m.round === t.koRound);
  return [];
}

/**
 * Nachrücker: Team von der Warteliste ersetzt ein Team im Feld (Check-in oder Gruppenphase).
 * Bereits gespielte Ergebnisse bleiben stehen und zählen für den Nachrücker. War das alte Team schon „raus“
 * (nicht eingecheckt, alles 0:3), werden dessen kampflos gewertete Spiele ab dem aktuellen Spieltag wieder geöffnet.
 */
/** K.-o.: Teams, die in der aktuellen Runde noch ein offenes Spiel haben (nur die kann man ersetzen) */
export const koAlive = (t) => t.status !== "ko" ? [] : [...new Set(currentMatches(t).filter((m) => m.status !== "fertig").flatMap((m) => [m.home, m.away]))].filter((c) => c && !isFreilos(c));
/**
 * K.-o.-Phase: Team in der laufenden Runde ersetzen. Nur offene Spiele der aktuellen Runde bekommen den neuen Namen,
 * Gruppenphase und frühere Runden bleiben unverändert (Geschichte). Nachrücker: Warteliste oder jeder andere Verein,
 * der in der K.-o.-Phase nicht mehr dabei ist (auch in der Gruppe Ausgeschiedene).
 */
/** ↩️ Wer kann von der Turnierleitung wieder reingenommen werden? (nicht eingecheckt ❌ oder durch Freilos ersetzt) */
export function readmitCandidates(t) {
  if (t.status !== "gruppen") return [];
  const out = t.out.filter((c) => !isFreilos(c) && t.playing.includes(c)).map((c) => ({ club: c, via: null, group: groupOf(t, c) }));
  const fl = (t.subs || []).filter((s) => s.freilos && s.group && !s.undone && t.playing.includes(s.new) && !t.playing.includes(s.old)).map((s) => ({ club: s.old, via: s.new, group: s.group }));
  return [...out, ...fl];
}
/** ↩️ Team wieder reinnehmen: kampflose Wertungen (alle Spieltage) werden wieder offen und normal gespielt */
export function readmit(t, club) {
  const c = readmitCandidates(t).find((x) => x.club === club);
  if (!c) throw new Error(`${club} kann gerade nicht wieder reingenommen werden.`);
  if (c.via) {
    replaceTeam(t, c.via, club);
    t.out = t.out.filter((x) => x !== c.via);
    t.checked = t.checked.filter((x) => x !== c.via);
    const s = (t.subs || []).find((x) => x.freilos && x.new === c.via && x.old === club && !x.undone); if (s) s.undone = Date.now();
  } else t.out = t.out.filter((x) => x !== club);
  if (!t.checked.includes(club)) t.checked.push(club);
  const reopened = reopenForfeits(t, club, 1);
  (t.readmits ||= []).push({ club, via: c.via, at: Date.now(), reopened });
  return { group: c.group, reopened, via: c.via };
}

/** Nächster freier Freilos-Name (für „durch Freilos ersetzen“) */
export function nextFreilos(t) {
  const used = new Set([...(t.reg || []), ...(t.playing || []), ...t.matches.flatMap((m) => [m.home, m.away])]);
  let k = 1; while (used.has(`Freilos ${k}`)) k++;
  return `Freilos ${k}`;
}

function substituteKO(t, oldC, newC) {
  if (!koAlive(t).includes(oldC)) throw new Error(`${oldC} hat in der aktuellen K.-o.-Runde kein offenes Spiel.`);
  if (isFreilos(newC)) { // 🎟️ Freilos: der Gegner kommt kampflos weiter (3:0)
    let n = 0;
    for (const m of currentMatches(t)) {
      if (m.status === "fertig" || (m.home !== oldC && m.away !== oldC)) continue;
      if (m.home === oldC) { m.home = newC; m.h = 0; m.a = 3; } else { m.away = newC; m.h = 3; m.a = 0; }
      Object.assign(m, { pen: null, status: "fertig", ff: true, reports: {} }); delete m.pendingBy; delete m.pendingSince; n++;
    }
    t.qualified = (t.qualified || []).map((x) => (x === oldC ? newC : x));
    (t.subs ||= []).push({ old: oldC, new: newC, ko: koRoundName(t), at: Date.now(), freilos: true });
    return { group: null, ko: koRoundName(t), reopened: 0, wasOut: false, freilos: true };
  }
  if (koAlive(t).includes(newC) || currentMatches(t).some((m) => m.home === newC || m.away === newC)) throw new Error(`${newC} spielt in dieser Runde schon mit.`);
  if (newC === oldC || isFreilos(newC)) throw new Error("Bitte einen anderen Verein wählen.");
  let n = 0;
  for (const m of currentMatches(t)) {
    if (m.status === "fertig") continue;
    if (m.home === oldC) { m.home = newC; n++; } else if (m.away === oldC) { m.away = newC; n++; } else continue;
    Object.assign(m, { h: null, a: null, pen: null, status: "offen", reports: {} }); delete m.pendingBy; delete m.pendingSince;
  }
  t.qualified = (t.qualified || []).map((x) => (x === oldC ? newC : x));
  t.wait = t.wait.filter((x) => x !== newC);
  (t.subs ||= []).push({ old: oldC, new: newC, ko: koRoundName(t), at: Date.now() });
  return { group: null, ko: koRoundName(t), reopened: 0, wasOut: false };
}

export function substitute(t, oldC, newC) {
  if (t.status === "ko") return substituteKO(t, oldC, newC);
  if (!["checkin", "gruppen"].includes(t.status)) throw new Error("Nachrücker gehen nur im Check-in, in der Gruppenphase oder in der K.-o.-Phase.");
  if (!t.playing.includes(oldC)) throw new Error(`${oldC} spielt in diesem Cup nicht mit.`);
  if (isFreilos(oldC) && isFreilos(newC)) throw new Error("Das ist schon ein Freilos.");
  if (t.playing.includes(newC)) throw new Error(`${newC} spielt in diesem Cup schon mit.`);
  const group = groupOf(t, oldC), wasOut = t.out.includes(oldC);
  if (isFreilos(newC)) { // 🎟️ durch Freilos ersetzen: offene Spiele ab jetzt kampflos 3:0 für den Gegner, gespielte Ergebnisse bleiben
    replaceTeam(t, oldC, newC);
    t.checked = t.checked.filter((x) => x !== oldC); if (!t.checked.includes(newC)) t.checked.push(newC);
    t.out = t.out.filter((x) => x !== oldC); if (!t.out.includes(newC)) t.out.push(newC);
    for (const m of t.matches) {
      if (m.phase !== "gruppe" || (m.home !== newC && m.away !== newC) || (m.status === "fertig" && !m.ff)) continue;
      const opp = m.home === newC ? m.away : m.home, oppOut = t.out.includes(opp) || isFreilos(opp);
      m.h = m.home === newC ? 0 : oppOut ? 0 : 3; m.a = m.away === newC ? 0 : oppOut ? 0 : 3;
      Object.assign(m, { pen: null, status: "fertig", ff: true, reports: {} }); delete m.pendingBy; delete m.pendingSince;
    }
    (t.subs ||= []).push({ old: oldC, new: newC, group, at: Date.now(), freilos: true });
    return { group, reopened: 0, wasOut, freilos: true };
  }
  replaceTeam(t, oldC, newC);
  t.wait = t.wait.filter((x) => x !== newC);
  t.waitChecked = (t.waitChecked || []).filter((x) => x !== newC);
  t.checked = t.checked.filter((x) => x !== oldC);
  if (!t.checked.includes(newC)) t.checked.push(newC);
  let reopened = 0;
  if (wasOut) {
    t.out = t.out.filter((x) => x !== oldC);
    const from = t.status === "gruppen" ? t.round : 1;
    for (const m of t.matches) {
      if (m.phase !== "gruppe" || !m.ff || m.round < from || (m.home !== newC && m.away !== newC)) continue;
      const opp = m.home === newC ? m.away : m.home;
      if (t.out.includes(opp) || isFreilos(opp)) continue;
      Object.assign(m, { h: null, a: null, pen: null, status: "offen", ff: false, reports: {} });
      delete m.pendingBy; delete m.pendingSince;
      reopened++;
    }
  }
  (t.subs ||= []).push({ old: oldC, new: newC, group, at: Date.now() });
  return { group, reopened, wasOut };
}

// ---------- Fortschritt ----------
/** Prüft, ob die aktuelle Runde fertig ist, und geht weiter. Gibt Ereignisse zurück. */
export function advance(t) {
  const events = [];
  for (let guard = 0; guard < 20; guard++) {
    const cur = currentMatches(t);
    if (!["gruppen", "ko"].includes(t.status) || cur.some((m) => m.status !== "fertig")) break;
    if (t.status === "gruppen") {
      if (t.round < t.maxRounds) {
        if (fixedSchedule(t)) break; // feste Zeiten: der nächste Spieltag kommt per Uhr (advanceByClock)
        t.round++; events.push({ type: "spieltag", round: t.round }); continue;
      }
      // letzter Spieltag: K.-o. erst, wenn wirklich ALLE Gruppenspiele eingetragen sind
      if (t.matches.some((m) => m.phase === "gruppe" && m.status !== "fertig")) break;
      startKO(t);
      events.push({ type: "ko-start" });
      continue;
    }
    const r = advanceKO(t);
    events.push(r);
    if (r.type === "finish") break;
  }
  return events;
}

export function qualification(t) {
  const d = ruleOf(t);
  const mixed = new Set(d.g).size > 1;
  const tabs = t.groups.map((g) => standings(t, g.name).filter((r) => !t.out.includes(r.id)));
  const ppg = (r) => (r.sp ? r.p / r.sp : 0), dpg = (r) => (r.sp ? (r.t - r.gt) / r.sp : 0);
  const cmp = (a, b) => (mixed ? ppg(b) - ppg(a) || dpg(b) - dpg(a) || b.t - a.t : b.p - a.p || (b.t - b.gt) - (a.t - a.gt) || b.t - a.t);
  const q = [];
  for (let p = 0; p < d.top; p++) q.push(...tabs.map((x) => x[p]).filter(Boolean).sort(cmp));
  if (d.ex) q.push(...tabs.map((x) => x[d.top]).filter(Boolean).sort(cmp).slice(0, d.ex));
  let size = 1;
  while (size * 2 <= q.length) size *= 2;
  return q.slice(0, size).map((r) => r.id);
}

function seedOrder(n) { let o = [1]; while (o.length < n) { const m = o.length * 2; o = o.flatMap((x) => [x, m + 1 - x]); } return o; }

/**
 * Erste K.-o.-Runde nach Setzliste (1 gegen letzten usw.).
 * Treffen zwei Teams aus derselben Gruppe aufeinander, wird der Gegner mit einem
 * möglichst ähnlich gesetzten Gegner aus einem anderen Spiel getauscht.
 */
// Feste K.-o.-Paarungen (Vorlagen der Bomber-Turnierleitung) je nach Gruppenzahl / Weiterkommenden.
// Schlüssel "Gruppen,top,ex". "A1" = Erster Gruppe A, "W2" = zweitbester der Zusatzplätze (beste Dritte bzw. Vierte).
// Spiel 1+2 → nächste Runde Spiel 1, 3+4 → Spiel 2 usw. Zusatzplätze werden so getauscht, dass keiner auf ein Team der eigenen Gruppe trifft.
const KO_TEMPLATES = {
  "3,2,2": [["A1","W1"],["B1","C2"],["C1","W2"],["B2","A2"]],                                                    // 18 Teams → Viertelfinale
  "4,4,0": [["A1","B4"],["C2","D3"],["A2","B3"],["C1","D4"],["B2","A3"],["D1","C4"],["B1","A4"],["D2","C3"]],   // 24 Teams (K.-o. 16)
  "5,3,1": [["A1","E3"],["B2","C2"],["D1","C3"],["A2","D2"],["B1","W1"],["E1","A3"],["C1","B3"],["E2","D3"]],   // 30 Teams
  "6,2,4": [["A1","W4"],["B2","C2"],["D1","W1"],["E2","F2"],["C1","A2"],["B1","W3"],["E1","D2"],["F1","W2"]],   // 36 Teams
  "7,2,2": [["A1","W2"],["B1","C2"],["D2","E2"],["F1","G2"],["C1","W1"],["A2","E1"],["F2","G1"],["D1","B2"]],   // 42 Teams
  "8,4,0": [["A1","B4"],["C2","D3"],["E1","F4"],["G2","H3"],["A2","B3"],["C1","D4"],["E2","F3"],["G1","H4"],
            ["A3","B2"],["C4","D1"],["E3","F2"],["G4","H1"],["A4","B1"],["C3","D2"],["E4","F1"],["G3","H2"]],  // 48 Teams
  "9,3,5": [["A1","W1"],["I1","D3"],["B1","W2"],["E3","C2"],["C1","W5"],["F3","D2"],["D1","W4"],["G3","E2"],
            ["E1","W3"],["H3","F2"],["F1","A3"],["I3","G2"],["G1","B3"],["A2","H2"],["H1","C3"],["B2","I2"]],  // 54 Teams
  "10,3,2": [["A1","C3"],["F1","W2"],["I1","H3"],["C1","F3"],["E1","A3"],["C2","G2"],["B1","E3"],["D2","H2"],
             ["D1","G3"],["F2","J2"],["W1","G1"],["J3","B2"],["H1","B3"],["I3","A2"],["J1","D3"],["I2","E2"]], // 60 Teams
};
function perms(a) { if (a.length <= 1) return [a]; return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])); }
function templatePairs(t, q) {
  const d = ruleOf(t), groups = [...(t.groups || [])].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const tpl = KO_TEMPLATES[`${groups.length},${d.top},${d.ex || 0}`];
  if (!tpl || tpl.length * 2 !== q.length) return null;
  const G = groups.length, tabs = groups.map((g) => standings(t, g.name).filter((r) => !t.out.includes(r.id)).map((r) => r.id));
  const grp = (c) => groups.find((g) => (g.teams || []).includes(c))?.name ?? null;
  const same = (a, b) => a && b && grp(a) !== null && grp(a) === grp(b);
  const wild = q.slice(d.top * G); // Zusatzplätze in Rangfolge (wie qualification sortiert)
  const fill = (wOrder) => tpl.map((pr) => pr.map((code) => code[0] === "W" ? wOrder[Number(code.slice(1)) - 1] : tabs[code.charCodeAt(0) - 65]?.[Number(code.slice(1)) - 1]));
  let pairs = null;
  // Zusatzplätze tauschen, bis keiner gegen die eigene Gruppe spielt (erste gültige Reihenfolge nach Rang)
  for (const w of (wild.length <= 6 ? perms(wild) : [wild])) { const pp = fill(w); if (!pp.some(([a, b]) => same(a, b))) { pairs = pp; break; } }
  if (!pairs) {
    // z. B. nur ein Zusatzplatz (30 Teams): mit einem Gegner aus einem anderen Spiel tauschen
    pairs = fill(wild);
    const W = new Set(wild);
    for (let i = 0; i < pairs.length; i++) {
      if (!same(pairs[i][0], pairs[i][1])) continue;
      const wi = W.has(pairs[i][1]) ? 1 : 0;
      for (let j = 0; j < pairs.length; j++) {
        if (j === i) continue;
        for (const k of [1, 0]) { const a = [...pairs[i]], b = [...pairs[j]]; [a[wi], b[k]] = [b[k], a[wi]]; if (!same(a[0], a[1]) && !same(b[0], b[1])) { pairs[i] = a; pairs[j] = b; j = pairs.length; break; } }
      }
    }
  }
  const all = pairs.flat(), inQ = new Set(q);
  // Nur wenn genau die Weitergekommenen drinstehen – sonst normale Setzliste
  return all.every((c) => c && inQ.has(c)) && new Set(all).size === q.length ? pairs : null;
}

export function koPairs(t, q) {
  const fixed = templatePairs(t, q);
  if (fixed) return fixed;
  const o = seedOrder(q.length);
  const pairs = [];
  for (let i = 0; i < q.length / 2; i++) pairs.push([q[o[2 * i] - 1], q[o[2 * i + 1] - 1]]);
  const grp = (c) => (t.groups || []).find((g) => (g.teams || []).includes(c))?.name ?? null;
  const same = (a, b) => { const x = grp(a); return x !== null && x === grp(b); };
  const seed = (c) => q.indexOf(c);
  for (let i = 0; i < pairs.length; i++) {
    if (!same(pairs[i][0], pairs[i][1])) continue;
    let best = -1, bestDiff = Infinity;
    for (let j = 0; j < pairs.length; j++) {
      if (j === i) continue;
      const [hi, ai] = pairs[i], [hj, aj] = pairs[j];
      if (same(hi, aj) || same(hj, ai)) continue;
      const diff = Math.abs(seed(ai) - seed(aj));
      if (diff < bestDiff) { best = j; bestDiff = diff; }
    }
    if (best >= 0) [pairs[i][1], pairs[best][1]] = [pairs[best][1], pairs[i][1]];
  }
  return pairs;
}

/** 🔮 K.-o.-Vorschau während der Gruppenphase: so sähe die erste K.-o.-Runde nach dem JETZIGEN Tabellenstand aus (nur Anzeige, ändert nichts am Cup) */
export function koPreview(t) {
  if (!t.groups?.length) return null;
  const c = structuredClone(t);
  const q = qualification(c); if (q.length < 2) return null;
  const pos = {};
  for (const g of c.groups) standings(c, g.name).filter((r) => !c.out.includes(r.id)).forEach((r, i) => { pos[r.id] = `${g.name}${i + 1}`; });
  const pairs = koPairs(c, q);
  c.koSize = q.length; c.koRound = 1; c.koPreview = true;
  c.matches = [...c.matches.filter((m) => m.phase !== "ko"), ...pairs.map(([home, away], slot) => ({ phase: "ko", round: 1, slot, home, away, status: "offen", codes: [pos[home], pos[away]] }))];
  return { t: c, sig: JSON.stringify(pairs.map(([h, a]) => [h, pos[h], a, pos[a]])) };
}

function startKO(t) {
  const q = qualification(t);
  t.koSize = q.length;
  t.koRound = 1;
  t.qualified = q;
  t.status = "ko";
  for (const [i, [home, away]] of koPairs(t, q).entries()) {
    t.matches.push(newMatch(t, { phase: "ko", round: 1, size: q.length, slot: i, home, away, final: q.length === 2 }));
  }
}

function advanceKO(t) {
  const cur = currentMatches(t).sort((a, b) => a.slot - b.slot);
  if (cur.some((m) => m.final)) {
    const f = cur.find((m) => m.final), p = cur.find((m) => m.p3);
    t.champion = winner(f);
    t.podium = [winner(f), loser(f), p ? winner(p) : null].filter(Boolean);
    t.status = "fertig";
    return { type: "finish" };
  }
  const w = cur.map(winner), l = cur.map(loser);
  t.koRound++;
  if (w.length === 2) {
    t.matches.push(newMatch(t, { phase: "ko", round: t.koRound, size: 2, slot: 0, home: w[0], away: w[1], final: true }));
    t.matches.push(newMatch(t, { phase: "ko", round: t.koRound, size: 2, slot: 1, home: l[0], away: l[1], p3: true }));
  } else {
    for (let i = 0; i < w.length; i += 2) t.matches.push(newMatch(t, { phase: "ko", round: t.koRound, size: w.length, slot: i / 2, home: w[i], away: w[i + 1] }));
  }
  return { type: "ko-runde", winners: w, losers: l };
}

/** Name der K.-o.-Runde */
export function koRoundName(t, round = t.koRound) {
  const n = t.koSize / Math.pow(2, round - 1);
  return n === 2 ? "Finale" : KO_NAME[n];
}

/** Welche Runden-Rolle hat ein Verein gerade? */
export function koRoleOf(t, clubName) {
  if (t.status !== "ko") return null;
  const m = currentMatches(t).find((x) => x.home === clubName || x.away === clubName);
  if (!m) return null;
  if (m.p3) return "Spiel um Platz 3";
  if (m.final) return "Finale";
  return koRoundName(t);
}

export const koSizeOf = (fmt) => KO_SIZE[fmt];

// ---------- Größenvideos ----------
export function requestVideo(t, clubName, limit, windowMin = 40, minute = null) {
  if (minute != null && (minute < 1 || minute > windowMin)) throw new Error(`Größenvideos können nur in den ersten ${windowMin} Spielminuten angefordert werden.`);
  const m = openMatchesOf(t, clubName)[0];
  if (!m) throw new Error("Deine Mannschaft hat gerade kein laufendes Spiel.");
  t.videos = t.videos || [];
  const used = t.videos.filter((v) => v.by === clubName).length;
  if (used >= limit) throw new Error(`Ihr habt eure ${limit} Größenvideo-Anforderungen für dieses Turnier schon aufgebraucht.`);
  if (t.videos.some((v) => v.by === clubName && v.matchId === m.id)) throw new Error("Ihr habt in diesem Spiel schon ein Größenvideo angefordert.");
  const to = m.home === clubName ? m.away : m.home;
  const v = { id: t.videos.length + 1, matchId: m.id, by: clubName, to, status: "offen", link: null, at: Date.now(), minute };
  t.videos.push(v);
  return { v, m, left: limit - used - 1 };
}
export function submitVideo(t, videoId, clubName, link) {
  const v = (t.videos || []).find((x) => x.id === videoId);
  if (!v) throw new Error("Diese Anforderung gibt es nicht mehr.");
  if (v.to !== clubName) throw new Error("Das Video muss die angefragte Mannschaft einreichen.");
  if (v.status === "eingereicht" || v.status === "verspaetet") throw new Error("Das Video wurde schon eingereicht.");
  v.status = v.status === "verpasst" ? "verspaetet" : "eingereicht";
  v.link = link;
  return v;
}
/** Nach Spielende: offene Anforderungen zu diesem Spiel als verpasst markieren */
export function closeVideos(t, matchId) {
  const missed = [];
  for (const v of t.videos || []) if (v.matchId === matchId && v.status === "offen") { v.status = "verpasst"; missed.push(v); }
  return missed;
}

// ---------- Bestätigen & 2-Minuten-Regel ----------
export const CONFIRM_MS = 2 * 60 * 1000;

/** Gegner bestätigt das gemeldete Ergebnis per Button */
export function confirmPending(t, matchId, clubName) {
  const m = t.matches.find((x) => x.id === matchId);
  if (!m || !isEditable(t, m) || m.status === "fertig") throw new Error("Dieses Spiel ist bereits abgeschlossen.");
  if (m.status === "konflikt") throw new Error("Für dieses Spiel gibt es einen Konflikt – die Turnierleitung entscheidet.");
  if (!m.pendingBy) throw new Error("Für dieses Spiel wurde noch kein Ergebnis gemeldet.");
  if (clubName === m.pendingBy) throw new Error("Bestätigen muss der Gegner.");
  if (clubName !== m.home && clubName !== m.away) throw new Error("Deine Mannschaft spielt nicht in diesem Spiel.");
  const r = m.reports[m.pendingBy];
  Object.assign(m, { h: r.h, a: r.a, pen: r.pen, status: "fertig" });
  return m;
}

/** Nach 2 Minuten ohne Reaktion gilt das gemeldete Ergebnis */
export function autoConfirm(t, now = Date.now()) {
  const done = [];
  for (const m of currentMatches(t)) {
    if (m.status === "offen" && m.pendingBy && m.pendingSince && now - m.pendingSince >= CONFIRM_MS && Object.keys(m.reports).length === 1) {
      const r = m.reports[m.pendingBy];
      Object.assign(m, { h: r.h, a: r.a, pen: r.pen, status: "fertig", auto: true });
      done.push(m.id);
    }
  }
  return done;
}
