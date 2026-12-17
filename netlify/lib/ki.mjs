// =========================================================
// 🤖 KI-Helfer für die Turnierleitung (Google Gemini)
// - beantwortet Fragen, erklärt Abläufe Schritt für Schritt, sucht Fehler
// - schaut dafür live im Bot nach (nur lesen) und schlägt sichere Reparaturen vor
// - Reparaturen passieren NUR nach Klick auf „✅ Ja, machen“ (Turnierleitung)
// - Datenschutz: an Google gehen nur Cup-Daten (Teams, Ergebnisse, Zeiten, Fehlertexte),
//   keine Discord-IDs, keine Nutzernamen, keine privaten Nachrichten
// =========================================================
import { get, set, del, mutate, getConfig, getClubs } from "./store.mjs";

import { COLOR } from "./data.mjs";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3.5-flash"]; // Lite zuerst: schnell, kostenlos, große als Reserve
export const kiEnabled = () => !!process.env.GEMINI_API_KEY;

// ---------- Fehler-Merker (die letzten Fehlermeldungen des Bots, ohne IDs) ----------
const ERRORS = [];
export function installErrorBuffer() {
  if (console.__kiPatched) return;
  const orig = console.error.bind(console);
  console.error = (...a) => {
    try {
      const txt = a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
      ERRORS.push({ at: Date.now(), txt: scrub(txt).slice(0, 300) });
      if (ERRORS.length > 60) ERRORS.shift();
    } catch {}
    orig(...a);
  };
  console.__kiPatched = true;
}
/** Discord-IDs, Erwähnungen und lange Schlüssel entfernen */
const scrub = (s) => String(s ?? "").replace(/<[@#][&!]?\d{15,22}>/g, "").replace(/\b\d{15,22}\b/g, "").replace(/[A-Za-z0-9_\-]{40,}/g, "***");

// ---------- Anleitung (Wissen über den Bomber-Bot) ----------
const GUIDE = `
Du bist der KI-Helfer der Turnierleitung des „Bomber Cup“ (EA SPORTS FC Pro Clubs, Discord). Antworte IMMER auf Deutsch, locker aber klar, kurz und übersichtlich (Discord-Markdown, **fett**, Listen, Schritte nummeriert). Höchstens ca. 1200 Zeichen, außer eine Anleitung braucht mehr.
Regeln:
- Fragen zum aktuellen Stand (Cups, Teams, Check-in, Spiele, Rollen, EA, Fehler) beantwortest du NUR mit Daten aus deinen Werkzeugen – nie raten. Ruf die passenden Werkzeuge auf.
- Weißt du etwas nicht sicher, sag es ehrlich und nenn, wo man nachschauen kann.
- Du änderst selbst NICHTS. Gibt es eine sichere Reparatur (siehe propose_fix), schlag sie mit propose_fix vor – die Turnierleitung bestätigt per Knopf. Ergebnisse ändern, Teams rauswerfen/ersetzen, Gruppen ändern, Sperren: nur erklären, wie es im Admin-Panel geht.
- Nenne keine Discord-IDs. Zeiten sind Wiener Zeit. Keine Begrüßung, direkt zur Sache.
- Erwähne NIE interne Werkzeug-Namen (cups_overview, role_check, propose_fix …) – sag stattdessen z. B. „Ich habe dir unten einen Knopf zum Reparieren hingelegt“.
- Wenn du einen Knopf vorschlägst: erkläre in 1–2 Sätzen, was er macht, und was man tun kann, falls es danach immer noch nicht passt.
- Beendete Cups werden beim nächsten Cup im selben Kanal überschrieben – findet ein Werkzeug einen alten Cup nicht, sag genau das.

So funktioniert der Bomber Cup:
- Ablauf eines Cups: Anmeldung (Liste im Anmelde-Kanal, Knopf „Anmelden“) → Anmeldeschluss → Auslosung in 6er-Gruppen → Check-in (Knopf „✅ Wir sind da“ im eigenen Gruppenkanal, Erinnerung 10 Min. vor Ende) → Check-in-Ende: wer fehlt, ist „raus“; bis kurz vor Anpfiff kann er über „Zu spät? Jetzt noch einchecken“ nachträglich rein, danach ersetzt ihn automatisch ein Freilos → Gruppenphase (jeder gegen jeden, Spieltage nach Uhrzeit) → K.-o.-Phase nach festen Vorlagen (z. B. 30 Teams: 5 Gruppen, Platz 1–3 + bester Vierter, 1/8-Finale) → Finale + Spiel um Platz 3 → Hall of Fame, TOTT, Awards, Statistiken.
- Ergebnisse: Teams melden im Ergebnis-Kanal (Knopf oder /cup-ergebnis), der Gegner bestätigt; ohne Antwort nach 2 Minuten gilt das Ergebnis. Der Bot kann Ergebnisse auch direkt von EA holen („🔎 Ergebnis von EA holen“).
- Rollen: Gruppenrolle ab Auslosung, K.-o.-Phase-Rolle + Rundenrolle beim K.-o.-Start, Sieger bekommen sofort die Rolle der nächsten Runde. Am Cup-Ende werden alle Turnier-Rollen entfernt.
- EA/TOTT: Jedes Team verknüpft seinen EA-Club. Nach jedem Spiel sucht der Bot die EA-Spielerdaten (bis Cup-Ende alle 5 Min.). TOTT: pro Position zuerst die Bewertung (+0,1 pro überstandener Runde), bei Gleichstand: TW Paraden > Zu null; IV Tore > Vorlagen > Zweikämpfe > Zu null; Mittelfeld Tore > Vorlagen > Pässe > Zu null; ST Tore > Vorlagen > Schüsse.
- Statistik-Kanal: All-Time-Bestenlisten Angriff, Mittelfeld, Verteidigung, Torhüter (nach jedem Cup aktualisiert, Spieler zählen nach EA-Namen).

Admin-Panel „🧰 KOMMANDOZENTRALE“ (Kanal Admin-Panel, nur Turnierleitung, Antworten sieht nur der Klickende):
Reihe 1 Cup: 🆕 Neuer Cup (Name + Anpfiff TT.MM.JJJJ HH:MM) · ⏩ Anmeldeschluss (sofort schließen + auslosen) · ✅ Check-in beenden (in der Gruppenphase stattdessen ↩️ Team wieder reinnehmen: hebt kampflose 0:3 eines nicht eingecheckten/ersetzten Teams auf) · 🛑 Cup abbrechen · ⚔️ K.-o.-Modus (gilt ab dem nächsten Cup, wenn schon ausgelost).
Reihe 2 Teams: ➕ Team hinzufügen (im Check-in automatisch eingecheckt) · ➖ Team abmelden · 🎟️ Freilos + / Freilos − · 🗑️ Team auflösen (mit Grund, Manager bekommt Nachricht).
Reihe 3 Spiele: 📋 Offene Spiele (mit Spiel-Nr.) · ✏️ Ergebnis festlegen (Spiel-Nr., Tore Heim, Tore Gast, im K.-o. bei Unentschieden Elfmeter z. B. 4:3) · 📝 Ergebnis bearbeiten (Gruppe → Spiel → neues Ergebnis; Tabellen/Bilder passen sich an; im K.-o. auch möglich) · 🔗 EA verknüpfen (Teamname + EA-Club-ID oder leer = per Name suchen) · ⭐ TOTT posten.
Reihe 4: 🔁 Nachrücker setzen (geht im Check-in, in der Gruppenphase und im K.-o.) · 🚫 Sperren · 🔓 Sperre aufheben · 🧪 Test-Cup · ▶️ Test-Spiele ausspielen.
Reihe 5 Pflege: 🧹 Kanäle säubern · 📌 Panel posten (einzelnes Panel neu) · 🔄 Panels aktualisieren · 🔐 Rechte setzen · 📊 Status.

Nachrücker einsetzen (🔁 Nachrücker setzen):
1. Admin-Panel → 🔁 Nachrücker setzen. 2. Team wählen, das ersetzt wird (bei vielen Teams erst die Gruppe; Teams, die raus sind oder nicht eingecheckt haben, stehen oben). 3. Wer rückt nach: Warteliste zuerst (💎 Premium zuerst), sonst andere Vereine, „✏️ Anderen Verein eintippen“, oder 🎟️ Freilos (Gegner gewinnen offene Spiele 3:0). 4. Bestätigen „Ja, einsetzen“.
Gruppenphase: gespielte Ergebnisse bleiben und zählen für den Nachrücker, kampflos gewertete Spiele ab dem aktuellen Spieltag werden wieder geöffnet, Gruppenrolle wird getauscht, neues Team bekommt eine Nachricht. K.-o.: nur Teams mit offenem Spiel in der aktuellen Runde; das neue Team übernimmt das Spiel und bekommt die K.-o.-Rollen.
Falsches Team im K.-o. weitergekommen: 📝 Ergebnis bearbeiten im K.-o. korrigieren, solange die nächste Runde noch nicht gespielt ist; sonst Nachrücker in der aktuellen Runde.

Gruppen ändern (bis zum Anpfiff): Admin-Panel bietet „🔀 Gruppen ändern“ → Teams tauschen (2 Gruppen, dann je ein Team) oder Komplett selbst einteilen (Formular „A: 1, 5, 9 …“ mit festen Nummern). Spielpläne, Rollen, Live-Spielplan passen sich an.

Befehle: /cup-admin anmeldeschluss · checkin-ende · spiele · ergebnis · abmelden · freilos-hinzufügen · freilos-entfernen · abbrechen · ea-verknüpfen · ea-status (welche Teams mit EA verknüpft sind) · tott (TOTT neu posten) · testcup-start · testcup-weiter · rollen-check (prüft und korrigiert Gruppen-/K.-o.-Rollen) · verein-freigeben. /cup-turnier (neuer Cup) · /cup-einrichten (Kanäle/Rollen/Panels einrichten, status, rechte, panels) · /premium geben/entfernen/liste · /mod verwarnen/timeout/kick/bann/entbannen/automod · /profil · /cup-logo (Logo hochladen, Manager/Co-VM).
Teams/Spieler: Registrieren im Kanal „Team registrieren“, verwalten in „Meine Mannschaft“ (Teamzentrale: Co-VMs, Logo, EA-Club). Admins können über die Teamzentrale als Admin ein Team im Namen des VMs bearbeiten.
Typische Probleme: Rolle fehlt → rollen_korrigieren vorschlagen (oder /cup-admin rollen-check); bleibt sie aus, steht die Bot-Rolle unter dieser Rolle (Servereinstellungen → Rollen → Bot-Rolle nach oben). Post zeigt alten Stand → passendes „neu zeichnen“ vorschlagen. EA findet Club nicht → 🔗 EA verknüpfen mit EA-Club-ID. TOTT fehlt → ea_status prüfen, ggf. ⭐ TOTT posten.
`;

// ---------- Werkzeuge (nur lesen) ----------
const vie = (ms) => (ms ? new Date(ms).toLocaleString("de-AT", { timeZone: "Europe/Vienna", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null);
async function F() { return import("./flow.mjs"); }
async function T() { return import("./tournament.mjs"); }

async function pickCup(name) {
  const all = await (await F()).allTournaments();
  const live = ["checkin", "gruppen", "ko", "anmeldung"];
  if (name) { const q = String(name).toLowerCase(); const hit = all.filter((t) => t.name.toLowerCase().includes(q) && t.status !== "geloescht"); if (hit.length) return hit.sort((a, b) => live.indexOf(a.status) - live.indexOf(b.status))[0]; return null; }
  const order = ["ko", "gruppen", "checkin", "anmeldung"];
  for (const st of order) { const t = all.filter((x) => x.status === st).sort((a, b) => (a.times?.kickoff || 0) - (b.times?.kickoff || 0))[0]; if (t) return t; }
  return all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
}

const TOOLS = {
  async cups_overview() {
    const all = await (await F()).allTournaments();
    return all.filter((t) => t.status !== "geloescht").map((t) => ({ name: t.name, status: t.status, test: !!t.test, anpfiff: vie(t.times?.kickoff), anmeldeschluss: vie(t.times?.close), checkin_ende: vie(t.times?.checkinEnd), angemeldet: t.reg?.length || 0, warteliste: t.wait?.length || 0, eingecheckt: t.checked?.length || 0, im_feld: t.playing?.length || 0, spieltag: t.status === "gruppen" ? t.round : null, sieger: t.champion || null }));
  },
  async cup_details({ cup } = {}) {
    const t = await pickCup(cup); if (!t) return { fehler: `Cup „${cup}“ nicht (mehr) gespeichert – beendete Cups werden beim nächsten Cup im selben Kanal überschrieben.` };
    const TT = await T();
    const res = { name: t.name, status: t.status, anpfiff: vie(t.times?.kickoff), checkin_ende: vie(t.times?.checkinEnd), spieltag: t.round, max_spieltage: t.maxRounds, ko_runde: t.koSize ? TT.koRoundName(t) : null };
    if (t.status === "anmeldung") { res.angemeldet = t.reg; res.warteliste = t.wait; return res; }
    res.gruppen = (t.groups || []).map((g) => ({ gruppe: g.name, teams: g.teams.map((c) => `${c}${t.out?.includes(c) ? " ❌raus" : t.status === "checkin" ? (t.checked.includes(c) ? " ✅" : " ⏳") : ""}`) }));
    res.warteliste = t.wait; res.nachruecker = (t.subs || []).slice(-8).map((s) => `${s.old} → ${s.new}`);
    const cur = t.matches.filter((m) => (m.phase === "gruppe" ? m.round === t.round && t.status === "gruppen" : m.phase === "ko" && m.round === t.koRound));
    res.aktuelle_spiele = cur.map((m) => `#${m.id} ${m.phase === "gruppe" ? "Gr." + m.group : TT.koRoundName(t, m.round)}${m.p3 ? " (Platz 3)" : ""}: ${m.home} ${m.status === "fertig" ? `${m.h}:${m.a}${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""}` : "–:–"} ${m.away}${m.ff ? " (kampflos)" : ""}${m.status !== "fertig" && m.pendingBy ? " (Meldung wartet auf Bestätigung)" : ""}`);
    if (t.koSize) res.ko_spiele = t.matches.filter((m) => m.phase === "ko").map((m) => `${TT.koRoundName(t, m.round)}${m.p3 ? " Platz 3" : ""}: ${m.home} ${m.status === "fertig" ? `${m.h}:${m.a}${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""}` : "–:–"} ${m.away}`);
    if (t.champion) res.podium = t.podium;
    return res;
  },
  async team_info({ team } = {}) {
    const clubs = await getClubs(); const q = String(team || "").toLowerCase();
    const name = Object.keys(clubs).find((n) => n.toLowerCase() === q) || Object.keys(clubs).find((n) => n.toLowerCase().includes(q));
    if (!name) return { fehler: `Kein Team gefunden zu „${team}“.` };
    const c = clubs[name];
    const cups = (await (await F()).allTournaments()).filter((t) => t.status !== "geloescht" && (t.reg?.includes(name) || t.playing?.includes(name) || t.wait?.includes(name))).map((t) => ({ cup: t.name, status: t.status, angemeldet: t.reg?.includes(name), warteliste: t.wait?.includes(name), gruppe: (t.groups || []).find((g) => g.teams.includes(name))?.name || null, eingecheckt: t.checked?.includes(name), raus: t.out?.includes(name), spieler_im_cup: (t.members?.[name] || []).length }));
    return { team: name, ea_club: c.eaId ? `${c.eaName || c.ea} (verknüpft ✅)` : c.ea ? `${c.ea} (NICHT gefunden ❌)` : "kein EA-Club eingetragen", co_vms: (c.cos || []).length, cups_gespielt: c.cups || 0, titel: c.titles || 0, zuletzt_gespielt: c.lastPlayed || null, in_cups: cups };
  },
  async role_check() {
    const { listMembers } = await import("./discord.mjs"); const M = await import("./maintenance.mjs");
    const members = await listMembers(); if (!members) return { fehler: "Mitgliederliste nicht lesbar (Server Members Intent fehlt)." };
    const r = await M.cupRoleDiff(members, { includePending: true }); if (!r) return { info: "Gerade läuft kein Cup mit Gruppen- oder K.-o.-Phase." };
    const q = (await get("rolequeue")) || [];
    const byClub = {}; for (const x of r.missing) { const k = x.club || "?"; byClub[k] ||= { fehlend: 0, zu_viel: 0, nicht_mehr_auf_server: 0 }; if (x.gone) byClub[k].nicht_mehr_auf_server++; else { byClub[k].fehlend += x.add.length; byClub[k].zu_viel += x.rem.length; } }
    return { cup: r.t.name, abweichungen: r.missing.length, warteschlange: q.length, je_team: byClub };
  },
  async ea_status({ cup } = {}) {
    const t = await pickCup(cup); if (!t) return { fehler: `Cup „${cup}“ nicht (mehr) gespeichert – beendete Cups werden beim nächsten Cup im selben Kanal überschrieben.` };
    const s = await get(`tott:${t.channelId}`); const fresh = s && s.cup === t.createdAt;
    const clubs = await getClubs(); const field = t.playing?.length ? t.playing : t.reg || [];
    const fertig = t.matches.filter((m) => m.status === "fertig" && !m.ff).length;
    return { cup: t.name, status: t.status, fertige_spiele: fertig, spiele_mit_ea_daten: fresh ? Object.keys(s.links).length : 0, aufgegeben: fresh ? (s.gaveUp || []).map((id) => { const m = t.matches.find((z) => z.id === id); return m ? `#${id} ${m.home} – ${m.away}` : `#${id}`; }) : [], tott_gepostet: fresh ? !!s.posted : false, teams_ohne_ea: field.filter((c) => !/^freilos/i.test(c) && !clubs[c]?.eaId) };
  },
  async recent_errors() {
    const list = ERRORS.slice(-20).map((e) => `${vie(e.at)} · ${e.txt}`);
    return { fehler: list.length ? list : ["Keine Fehler seit dem letzten Neustart."] };
  },
};

// ---------- Sichere Reparaturen (erst nach Klick) ----------
export const FIXES = {
  live_neu: { label: "Live-Spielplan neu zeichnen", run: async (t) => { const f = await F(); await f.refreshLive(t); return "📺 Live-Spielplan wird neu gezeichnet."; } },
  gruppen_posts_neu: { label: "Gruppen-Posts neu zeichnen", run: async (t) => { const f = await F(); for (const g of t.groups || []) { await f.refreshGroupCheckin(t, g.name).catch(() => {}); await f.refreshGroupPlan(t, g.name).catch(() => {}); if (["checkin", "gruppen"].includes(t.status)) await f.refreshResultPanel(t, g.name).catch(() => {}); } return `⚽ ${t.groups?.length || 0} Gruppen neu gezeichnet (Check-in, Spielplan, Ergebnis-Zentrale).`; } },
  turnierbaum_neu: { label: "Turnierbaum neu zeichnen", run: async (t) => { if (!t.koSize) return "Noch keine K.-o.-Phase."; await (await F()).refreshBracket(t); return "🌳 Turnierbaum neu gezeichnet."; } },
  teamuebersicht_neu: { label: "Teamübersicht neu zeichnen", run: async () => { await (await F()).refreshOverview(); return "👥 Teamübersicht neu gezeichnet."; } },
  rollen_korrigieren: { label: "Fehlende Rollen korrigieren", run: async () => {
    const { listMembers } = await import("./discord.mjs"); const M = await import("./maintenance.mjs"); const { enqueue } = await import("./roles.mjs");
    const members = await listMembers(); if (!members) return "❌ Mitgliederliste nicht lesbar.";
    const r = await M.cupRoleDiff(members, { includePending: true }); if (!r) return "Gerade läuft kein Cup mit Gruppen- oder K.-o.-Phase.";
    if (!r.ops.length) return "✅ Alle Teilnehmer haben schon die richtigen Rollen.";
    await enqueue(r.ops.map((o) => ({ ...o, why: "KI-Helfer: Rollen-Check" }))); return `🎭 ${r.ops.length} Rollen-Änderungen werden jetzt abgearbeitet.`; } },
  ea_neu_suchen: { label: "EA-Daten neu suchen", run: async (t) => {
    const { mutate: mu } = await import("./store.mjs");
    await mu(`tott:${t.channelId}`, (s) => { if (s.cup !== t.createdAt) return; s.tries = {}; s.lastTry = {}; s.gaveUp = []; }, { initial: {} });
    (await import("./eaflow.mjs")).runEaCheck(20000).catch(() => {}); return "🔎 EA-Suche für alle Spiele ohne Daten neu gestartet."; } },
  panels_aktualisieren: { label: "Panels aktualisieren", run: async () => { const f = await F(); await f.refreshAdminPanel({ force: true }).catch(() => {}); await f.refreshOverview().catch(() => {}); await f.refreshEaLinks().catch(() => {}); return "🔄 Admin-Panel, Teamübersicht und EA-Status aktualisiert."; } },
};

const DECL = [
  { name: "cups_overview", description: "Alle Cups mit Status, Zeiten (Anpfiff, Anmeldeschluss, Check-in-Ende) und Teamzahlen.", parameters: { type: "OBJECT", properties: {} } },
  { name: "cup_details", description: "Details eines Cups: Gruppen mit Check-in-Status, aktuelle Spiele mit Spiel-Nr., K.-o.-Spiele, Warteliste, Nachrücker. Ohne cup = der aktuell laufende.", parameters: { type: "OBJECT", properties: { cup: { type: "STRING", description: "Name oder Teil davon, z. B. „704“" } } } },
  { name: "team_info", description: "Infos zu einem Team: EA-Verknüpfung, Co-VMs, Cups, in welchen Cups/Gruppen es steht, eingecheckt oder raus.", parameters: { type: "OBJECT", properties: { team: { type: "STRING" } }, required: ["team"] } },
  { name: "role_check", description: "Prüft für den laufenden Cup, ob alle Spieler die richtigen Gruppen-/K.-o.-Rollen haben (Anzahl je Team).", parameters: { type: "OBJECT", properties: {} } },
  { name: "ea_status", description: "EA-Daten eines Cups: wie viele Spiele EA-Daten haben, welche aufgegeben wurden, Teams ohne EA-Verknüpfung, ob das TOTT gepostet ist.", parameters: { type: "OBJECT", properties: { cup: { type: "STRING" } } } },
  { name: "recent_errors", description: "Die letzten Fehlermeldungen des Bots seit dem Neustart.", parameters: { type: "OBJECT", properties: {} } },
  { name: "propose_fix", description: "Eine sichere Reparatur vorschlagen. Die Turnierleitung bestätigt sie per Knopf. Nur vorschlagen, wenn sie zum Problem passt.", parameters: { type: "OBJECT", properties: { action: { type: "STRING", enum: Object.keys(FIXES) }, cup: { type: "STRING", description: "Cup-Name, leer = laufender Cup" } }, required: ["action"] } },
];

// ---------- Gemini ----------
async function gemini(body) {
  let last = null;
  for (const m of MODELS) {
    const r = await fetch(`${API}/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) return r.json();
    last = { status: r.status, text: scrub(await r.text()).slice(0, 200) };
    if (r.status === 400 || r.status === 403) break; // Anfrage/Schlüssel falsch → anderes Modell hilft nicht
  }
  const e = new Error(last?.status === 429 ? "Das Tageslimit der KI ist erreicht – morgen früh geht es wieder." : last?.status === 403 ? "Der KI-Schlüssel wird von Google abgelehnt." : `KI nicht erreichbar (${last?.status || "?"}).`);
  e.kiStatus = last?.status; throw e;
}

/** Frage stellen → { text, fixes: [{ id, label }] } */
export async function askKi(question, uid) {
  if (!kiEnabled()) return { text: "🤖 Die KI ist noch nicht eingerichtet (GEMINI_API_KEY fehlt).", fixes: [] };
  const histKey = `kichat:${uid}`;
  const hist = ((await get(histKey)) || { at: 0, turns: [] });
  const prev = Date.now() - hist.at < 30 * 60000 ? hist.turns.slice(-6) : [];
  const contents = [...prev, { role: "user", parts: [{ text: scrub(question).slice(0, 1500) }] }];
  const proposed = [];
  let text = "";
  for (let step = 0; step < 6; step++) {
    const j = await gemini({ system_instruction: { parts: [{ text: GUIDE }] }, contents, tools: [{ function_declarations: DECL }], generationConfig: { temperature: 0.3, maxOutputTokens: 2048 } });
    const cand = j.candidates?.[0]?.content; if (!cand?.parts?.length) { text = "Dazu habe ich gerade keine Antwort bekommen – bitte nochmal anders fragen."; break; }
    const calls = cand.parts.filter((p) => p.functionCall);
    if (!calls.length) { text = cand.parts.map((p) => p.text || "").join("").trim(); break; }
    contents.push(cand);
    const responses = [];
    for (const { functionCall: fc } of calls) {
      let result;
      try {
        if (fc.name === "propose_fix") {
          const fx = FIXES[fc.args?.action];
          if (!fx) result = { fehler: "Diese Reparatur gibt es nicht." };
          else { const id = Math.random().toString(36).slice(2, 10); await set(`kifix:${id}`, { action: fc.args.action, cup: fc.args.cup || null, by: uid, at: Date.now() }); proposed.push({ id, label: fx.label }); result = { ok: "Vorschlag wird als Knopf angezeigt." }; }
        } else if (TOOLS[fc.name]) result = await TOOLS[fc.name](fc.args || {});
        else result = { fehler: "Unbekanntes Werkzeug." };
      } catch (e) { result = { fehler: scrub(e.message) }; }
      responses.push({ functionResponse: { name: fc.name, response: { result: JSON.parse(scrub(JSON.stringify(result ?? null))) } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  if (!text) text = "Ich bin bei der Suche nicht fertig geworden – bitte die Frage genauer stellen.";
  text = scrub(text);
  await set(histKey, { at: Date.now(), turns: [...prev, { role: "user", parts: [{ text: scrub(question).slice(0, 1500) }] }, { role: "model", parts: [{ text: text.slice(0, 2000) }] }].slice(-8) });
  return { text, fixes: proposed.slice(0, 4) };
}

/** Antwort als Discord-Nachricht */
export function kiMessage(question, ans, askedBy, vanish = false) {
  const rows = ans.fixes.length ? [{ type: 1, components: ans.fixes.map((f) => ({ type: 2, style: 3, label: `✅ ${f.label}`.slice(0, 80), custom_id: `ki_fix:${f.id}` })) }] : [];
  rows.push({ type: 1, components: [{ type: 2, style: 2, label: "Weitere Frage", emoji: { name: "🤖" }, custom_id: "ki_ask" }] });
  return {
    content: askedBy ? `<@${askedBy}>` : "",
    embeds: [{ color: COLOR, author: { name: "🤖 KI-Helfer" }, description: `**❓ ${question.slice(0, 300)}**\n\n${ans.text}`.slice(0, 4000), footer: { text: `${ans.fixes.length ? "Reparatur nur nach Klick · " : ""}KI kann sich irren${vanish ? " · verschwindet nach 2 Minuten" : ""}` } }],
    components: rows, allowed_mentions: { parse: [] },
  };
}

/** Reparatur ausführen (Turnierleitung hat geklickt) */
export async function runFix(id) {
  const p = await get(`kifix:${id}`);
  if (!p) return "Dieser Vorschlag ist abgelaufen oder wurde schon ausgeführt.";
  if (Date.now() - p.at > 6 * 3600000) { await del(`kifix:${id}`); return "Dieser Vorschlag ist älter als 6 Stunden – bitte nochmal fragen."; }
  const fx = FIXES[p.action]; if (!fx) return "Unbekannte Reparatur.";
  const t = (await pickCup(p.cup)) || (await pickCup(null));
  await del(`kifix:${id}`);
  const out = await fx.run(t);
  return `✅ **${fx.label}** · ${out}`;
}

/** Panel im KI-Kanal */
export function kiPanel() {
  return {
    embeds: [{ color: COLOR, title: "🤖 KI-HELFER · TURNIERLEITUNG", description: [
      "Frag mich alles zum Bomber Cup:",
      "• **Stand prüfen** – *„Wer fehlt in Gruppe B noch beim Check-in?“*",
      "• **Fehler finden** – *„Warum hat Team X keine K.-o.-Rolle?“*",
      "• **Anleitungen** – *„Wie setze ich einen Nachrücker ein?“*",
      "",
      "Reparaturen mache ich **nur nach eurem Klick**. Ergebnisse, Teams und Gruppen ändert ihr weiter im Admin-Panel.",
      "-# Auch per Befehl: `/ki frage: …` · Fragen und Antworten verschwinden hier nach 2 Minuten · Die KI kann sich irren.",
    ].join("\n") }],
    components: [{ type: 1, components: [{ type: 2, style: 1, label: "KI fragen", emoji: { name: "🤖" }, custom_id: "ki_ask" }] }],
  };
}
export const kiModal = () => ({ type: 9, data: { custom_id: "ki_modal", title: "🤖 KI-Helfer fragen", components: [{ type: 1, components: [{ type: 4, custom_id: "frage", label: "Deine Frage", style: 2, min_length: 3, max_length: 1000, placeholder: "z. B. Wie setze ich einen Nachrücker ein?", required: true }] }] } });

/** Panel im KI-Kanal posten/erneuern */
export async function refreshKiPanel() {
  const cfg = await getConfig(); if (!cfg.channels?.ki) return false;
  const { upsertMessage } = await import("./discord.mjs");
  const panels = (await get("panels")) || {};
  const id = await upsertMessage(cfg.channels.ki, panels.ki, kiPanel());
  if (id && id !== panels.ki) await mutate("panels", (p) => { p.ki = id; }, { initial: { over: [] } });
  return !!id;
}

