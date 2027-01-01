import * as T from "./tournament.mjs";
// ⚙️ Admin-Panel (nur Turnierleitung): alle wichtigen Werkzeuge als Buttons
import { COLOR, FORMAT_KEYS, KO_CHOICES, KO_NAME, koRule, koRuleText, koChoiceName } from "./data.mjs";
const b = (label, id, emoji, style = 2, disabled = false) => ({ type: 2, style, label, custom_id: id, emoji: { name: emoji }, disabled });
const row = (...c) => ({ type: 1, components: c });

const ST = { anmeldung: ["📝", "Anmeldung offen"], checkin: ["🕗", "Check-in läuft"], gruppen: ["⚽", "Gruppenphase"], ko: ["⚔️", "K.-o.-Phase"], fertig: ["🏁", "beendet"], abgesagt: ["❌", "abgesagt"], geloescht: ["🗑️", "ersetzt"] };
/** Übersicht aller Cups: offene zuerst, dann die letzten beendeten */
function cupList(cups = []) {
  const open = cups.filter((c) => ["anmeldung", "checkin", "gruppen", "ko"].includes(c.status)).sort((a, b) => (a.times?.kickoff || 0) - (b.times?.kickoff || 0));
  const done = cups.filter((c) => !open.includes(c) && c.status !== "geloescht").sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 3);
  const line = (c) => {
    const [e, txt] = ST[c.status] || ["•", c.status];
    const extra = c.status === "anmeldung" ? ` · ${c.reg.length} Teams · Anpfiff <t:${Math.floor(c.times.kickoff / 1000)}:f>` : c.status === "checkin" ? ` · ${c.checked.length}/${c.reg.length} eingecheckt` : c.status === "gruppen" ? ` · Spieltag ${c.round}` : c.status === "fertig" && c.champion ? ` · 🏆 ${c.champion}` : "";
    return `${e} **${c.name}**${c.test ? " 🧪" : ""} · ${txt}${extra} · <#${c.channelId}>`;
  };
  return [
    `**🟢 Offene Cups (${open.length})**`, ...(open.length ? open.map(line) : ["-# keiner – mit *Neuer Cup* starten"]),
    ...(done.length ? ["", "**⚪ Zuletzt beendet**", ...done.map(line)] : []),
  ].join("\n").slice(0, 1800);
}

export function adminPanel(t, cups = [], koChoice = 0) {
  const st = t?.status;
  const statusLine = !t ? "💤 **Kein Cup aktiv** – mit *Neuer Cup* starten"
    : st === "anmeldung" ? `📝 **${t.name}** · Anmeldung offen · ${t.reg.length} Teams angemeldet`
    : st === "checkin" ? `🕗 **${t.name}** · Check-in läuft · ${t.checked.length}/${t.reg.length} eingecheckt`
    : st === "gruppen" ? `⚽ **${t.name}** · Gruppenphase · Spieltag ${t.round}`
    : st === "ko" ? `⚔️ **${t.name}** · K.-o.-Phase`
    : `🏁 **${t.name}** · beendet`;
  return {
    embeds: [{
      color: COLOR,
      title: "🧰 KOMMANDOZENTRALE · BOMBER CUP",
      description: [
        statusLine,
        `⚔️ **K.-o.-Modus:** ${koChoiceName(koChoice)}${koChoice ? "" : " (je nach Teamzahl)"} · Gruppen immer 6er`,
        "",
        cupList(cups),
        "",
        "**🏆 Cup** – Neuer Cup · Anmeldeschluss · Check-in beenden · Abbrechen · K.-o.-Modus",
        "**👥 Teams** – Team hinzufügen · abmelden · Freilos + / − · Team auflösen",
        "**⚽ Spiele** – offene Spiele · Ergebnis festlegen · Ergebnis bearbeiten · EA verknüpfen · TOTT posten",
        "**🔁 Nachrücker** – Team ersetzen (Warteliste oder anderer Verein) · auch in der K.-o.-Phase",
        "**🚫 Sperren** – sperren · Sperre aufheben",
        "**🧪 Test & Pflege** – Test-Cup · Test-Spiele · Kanäle säubern · Panel einzeln posten · alle Panels · Rechte · Status",
      ].join("\n"),
      footer: { text: "Nur Turnierleitung · Antworten siehst nur du" },
    }],
    components: [
      row((cups.some(c => !c.test && !c.special && c.status === "anmeldung") ? b("Cup-Nummer ändern", "adm:number", "✏️", 2) : b("Neuer Cup", "adm:new", "🆕", 3, !!t && ["anmeldung", "checkin", "gruppen", "ko"].includes(st))), b("Anmeldeschluss", "adm:close", "⏩", 1, st !== "anmeldung"), (st === "gruppen" ? b("Team wieder reinnehmen", "adm:back", "↩️", 3) : b("Check-in beenden", "adm:ciend", "✅", 1, st !== "checkin")), b("Cup abbrechen", "adm:cancel", "🛑", 4, !t || st === "fertig"), b("K.-o.-Modus", "adm:ko", "⚔️", 2)),
      row(b("Team hinzufügen", "adm:add", "➕", 2), b("Team abmelden", "adm:rem", "➖", 2), b("Freilos +", "adm:fl+", "🎟️", 2), b("Freilos −", "adm:fl-", "🎟️", 2), b("Team auflösen", "adm:del", "🗑️", 4)),
      row(b("Offene Spiele", "adm:games", "📋", 2), b("Ergebnis festlegen", "adm:result", "✏️", 1), b("Ergebnis bearbeiten", "adm:edit", "📝", 1, !["gruppen", "ko"].includes(st)), b("EA verknüpfen", "adm:ea", "🔗", 2), b("TOTT posten", "adm:tott", "⭐", 2)),
      row(b("Nachrücker setzen", "adm:sub", "🔁", 3, !["checkin", "gruppen", "ko"].includes(st)), b("Sperren", "ban_start", "🚫", 4), b("Sperre aufheben", "ban_lift", "🔓", 2), b("Test-Cup", "adm:test", "🧪", 2), b("Test-Spiele ausspielen", "adm:testgo", "▶️", 2)),
      row(b("Kanäle säubern", "adm:clean", "🧹", 2), b("Panel posten", "adm:post", "📌", 2), b("Panels aktualisieren", "adm:panels", "🔄", 2), b("Rechte setzen", "adm:perms", "🔐", 2), b("Status", "adm:status", "📊", 2)),
    ],
  };
}

/** ↩️ Nicht eingecheckt / Freilos → Team wieder reinnehmen */
export function readmitPick(t) {
  const list = T.readmitCandidates(t);
  if (!list.length) return { content: "↩️ Gerade gibt es kein Team, das nicht eingecheckt hat oder durch ein Freilos ersetzt wurde.", components: [] };
  return { content: "**↩️ Welches Team soll wieder mitspielen?**\n-# Die kampflosen 0:3-Wertungen werden aufgehoben – die Spiele sind wieder offen und werden normal gespielt.", components: [
    row({ type: 3, custom_id: "adm:backpick", placeholder: "Team wählen…", options: list.slice(0, 25).map((x) => ({ label: x.club.slice(0, 100), value: x.club.slice(0, 100), description: `Gruppe ${x.group} · ${x.via ? "ersetzt durch " + x.via : "nicht eingecheckt ❌"}`.slice(0, 100) })) }),
  ] };
}

/** ⚔️ K.-o.-Modus wählen: Übersicht, was bei welcher Teamzahl passiert */
export function koTable(choice = 0) {
  return FORMAT_KEYS.map((n) => { const d = koRule(n, choice, true); return `• **${n} Teams** (${d.g.length} Gruppen) → **${KO_NAME[d.ko]}** · ${koRuleText(d)}${d.reduced ? (d.ko > d.choice ? " ⚠️ größer, damit Platz 1 + 2 weiterkommen" : " ⚠️ kleiner, weil zu wenige Teams") : ""}`; }).join("\n");
}
export function koPick(cur = 0, t = null) {
  const desc = { 0: "Empfohlen: kleinste Runde, Platz 1 + 2 immer weiter", 4: "Halbfinale – nur bei 12 Teams möglich", 8: "1/4-Finale – bis 24 Teams", 16: "1/8-Finale – bis 48 Teams", 32: "1/16-Finale – ab 30 Teams" };
  return {
    content: `⚔️ **K.-o.-Modus** – Platz 1 + 2 jeder Gruppe kommen **immer** weiter, freie Plätze bekommen die besten Dritten (wenn nötig Vierten).\nAktuell: **${koChoiceName(cur)}**\n\n${koTable(cur)}${t && ["checkin", "gruppen", "ko"].includes(t.status) ? "\n\n-# Der laufende Cup ist schon ausgelost – eine Änderung gilt ab dem nächsten Cup." : ""}`,
    components: [row({ type: 3, custom_id: "adm:kopick", placeholder: "K.-o.-Modus wählen…", options: KO_CHOICES.map((c) => ({ label: c ? `${KO_NAME[c]} (${c} Teams)` : "Automatisch", value: String(c), description: desc[c], emoji: { name: c ? "⚔️" : "✨" }, default: c === (Number(cur) || 0) })) })],
  };
}

// ---------- 📝 Ergebnis bearbeiten ----------
const score = (m) => (m.status === "fertig" ? `${m.h}:${m.a}${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""}` : "–:–");
/** Schritt 1: Gruppe wählen (bei K.-o. direkt die Spiele) */
export function editGroupPick(t) {
  const opts = t.groups.map((g) => { const ms = t.matches.filter((m) => m.phase === "gruppe" && m.group === g.name && m.round <= t.round); return { label: `Gruppe ${g.name}`, value: g.name, description: `${ms.filter((m) => m.status === "fertig").length}/${ms.length} Spiele mit Ergebnis`, emoji: { name: "⚽" } }; });
  return { content: "📝 **Ergebnis bearbeiten** – welche Gruppe?\n-# In der Gruppenphase kann jedes Spiel bis zum aktuellen Spieltag geändert werden. Tabellen und Bilder passen sich sofort an.", components: [row({ type: 3, custom_id: "adm:editg", placeholder: "Gruppe wählen…", options: opts.slice(0, 25) })] };
}
/** Schritt 2: Spiel wählen */
export function editMatchPick(list, title) {
  if (!list.length) return { content: "Hier gibt es gerade kein Spiel zum Bearbeiten.", components: [] };
  return { content: `📝 **Ergebnis bearbeiten** – ${title}: welches Spiel?`, components: [row({ type: 3, custom_id: "adm:editm", placeholder: "Spiel wählen…", options: list.slice(0, 25).map((m) => ({ label: `#${m.id} · ${m.home} ${score(m)} ${m.away}`.slice(0, 100), value: String(m.id), description: (m.phase === "gruppe" ? `Spieltag ${m.round}${m.ff ? " · kampflos gewertet" : ""}` : m.final ? "Finale" : m.p3 ? "Spiel um Platz 3" : "K.-o.").slice(0, 100), emoji: { name: m.status === "fertig" ? "✅" : "⏳" } })) })] };
}
/** Schritt 3: Formular mit dem aktuellen Ergebnis */
export function editModal(m) {
  const f = [
    { custom_id: "heim", label: `Tore ${m.home}`.slice(0, 45), max_length: 2, placeholder: "2", ...(m.status === "fertig" ? { value: String(m.h) } : {}) },
    { custom_id: "gast", label: `Tore ${m.away}`.slice(0, 45), max_length: 2, placeholder: "1", ...(m.status === "fertig" ? { value: String(m.a) } : {}) },
  ];
  if (m.phase === "ko") f.push({ custom_id: "elfmeter", label: "Elfmeter (nur bei Unentschieden)", max_length: 5, placeholder: "4:3", req: false, ...(m.pen ? { value: `${m.pen[0]}:${m.pen[1]}` } : {}) });
  return modal(`admm:edit:${m.id}`, `Ergebnis Spiel #${m.id}`, f);
}

// ---------- 🔁 Nachrücker ----------
const mark = (t, c) => (/^freilos/i.test(c) ? "🎟️ Freilos – durch Verein ersetzen" : t.out?.includes(c) ? "❌ raus (nicht eingecheckt)" : t.status === "checkin" && !t.checked?.includes(c) ? "⏳ noch nicht eingecheckt" : "✅ dabei");
/** Schritt 1: wer wird ersetzt? (bei mehr als 25 Teams erst die Gruppe) */
export function subOldPick(t, group = null) {
  if (t.status === "ko") {
    const alive = T.koAlive(t);
    if (!alive.length) return { content: "In der aktuellen K.-o.-Runde sind alle Spiele schon fertig.", components: [] };
    return { content: `🔁 **Nachrücker setzen · ${T.koRoundName(t)}** – welches Team wird ersetzt?\n-# Nur Teams mit offenem Spiel in dieser Runde. Gruppenphase und frühere Runden bleiben unverändert.`, components: [row({ type: 3, custom_id: "adm:subo", placeholder: "Team wählen…", options: alive.slice(0, 25).map((c) => ({ label: c.slice(0, 100), value: c.slice(0, 100), description: T.koRoundName(t) })) })] };
  }
  const teams = t.groups.filter((g) => !group || g.name === group).flatMap((g) => g.teams.map((c) => ({ c, g: g.name }))); // auch 🎟️ Freilose lassen sich durch einen Verein ersetzen
  if (!group && teams.length > 25) {
    return { content: "🔁 **Nachrücker setzen** – in welcher Gruppe soll ein Team ersetzt werden?", components: [row({ type: 3, custom_id: "adm:subg", placeholder: "Gruppe wählen…", options: t.groups.slice(0, 25).map((g) => ({ label: `Gruppe ${g.name}`, value: g.name, description: `${g.teams.filter((c) => t.out?.includes(c)).length} raus · ${g.teams.length} Teams`, emoji: { name: "⚽" } })) })] };
  }
  // Teams, die raus sind oder nicht eingecheckt haben, zuerst
  const prio = (x) => (/^freilos/i.test(x.c) ? 0 : t.out?.includes(x.c) ? 0 : t.status === "checkin" && !t.checked?.includes(x.c) ? 1 : 2);
  teams.sort((a, b) => prio(a) - prio(b));
  return { content: "🔁 **Nachrücker setzen** – welches Team wird ersetzt?\n-# Gespielte Ergebnisse bleiben stehen und zählen für den Nachrücker.", components: [row({ type: 3, custom_id: "adm:subo", placeholder: "Team im Feld wählen…", options: teams.slice(0, 25).map((x) => ({ label: `${x.c} · Gruppe ${x.g}`.slice(0, 100), value: x.c.slice(0, 100), description: mark(t, x.c) })) })] };
}
/** Wer darf nachrücken? Warteliste (💎 zuerst), dann alle anderen registrierten Vereine, die nicht (mehr) mitspielen */
export function subCandidates(t, clubNames = []) {
  const prem = new Set(t.premium || []);
  const wait = [...t.wait.filter((c) => prem.has(c)), ...t.wait.filter((c) => !prem.has(c))];
  const busy = new Set(t.status === "ko" ? T.koAlive(t) : t.playing);
  const others = clubNames.filter((c) => !busy.has(c) && !wait.includes(c) && !/^freilos/i.test(c)).sort((a, b) => a.localeCompare(b, "de"));
  return { wait: wait.filter((c) => !busy.has(c)), others };
}
/** Schritt 2: wer rückt nach? Warteliste zuerst; mehr als 25 → Rest per Namen eintippen */
export function subNewPick(t, oldC, clubNames = []) {
  const { wait, others } = subCandidates(t, clubNames);
  const prem = new Set(t.premium || []);
  const opts = [
    { label: "🎟️ Freilos (Gegner gewinnen kampflos)", value: "__freilos__", description: t.status === "ko" ? "Der Gegner kommt kampflos weiter (3:0)" : "Offene Spiele werden 3:0 für die Gegner gewertet" },
    ...wait.map((c) => ({ label: `${prem.has(c) ? "💎 " : ""}${c}`.slice(0, 100), value: c.slice(0, 100), description: `Warteliste Platz ${t.wait.indexOf(c) + 1}${t.waitChecked?.includes(c) ? " · eingecheckt" : ""}` })),
    ...others.map((c) => ({ label: c.slice(0, 100), value: c.slice(0, 100), description: t.playing.includes(c) ? "ausgeschieden" : "nicht angemeldet" })),
  ];
  const many = opts.length > 25;
  return { content: `🔁 **Wer rückt für ${oldC} nach?**${many ? "\n-# Nicht dabei? Über ✏️ den Vereinsnamen eintippen." : ""}`, components: [
    row({ type: 3, custom_id: "adm:subn", placeholder: "Verein wählen…", options: opts.slice(0, 25) }),
    ...(many ? [row(b("Anderen Verein eintippen", "adm:subtype", "✏️", 2))] : []),
  ] };
}
export const subTypeModal = () => modal("admm:subtype", "Nachrücker eintippen", [{ custom_id: "club", label: "Vereinsname (wie in der Mannschaftsübersicht)", max_length: 100 }]);
/** Schritt 3: bestätigen */
export function subConfirm(t, oldC, newC) {
  if (newC.startsWith("Freilos")) return { content: `🎟️ **${oldC}** durch ein **Freilos** ersetzen?\n-# ${t.status === "ko" ? "Der Gegner kommt kampflos weiter (3:0)." : "Alle offenen Spiele von " + oldC + " werden 3:0 für die Gegner gewertet. Gespielte Ergebnisse bleiben stehen."}`, components: [row({ type: 2, style: 2, label: "Abbrechen", custom_id: "adm:nop" }, { type: 2, style: 4, label: "Ja, Freilos einsetzen", custom_id: "adm:subok" })] };
  if (t.status === "ko") return { content: `🔁 **${newC}** ersetzt **${oldC}** im **${T.koRoundName(t)}**?\n-# Das offene Spiel bekommt den neuen Gegner, Gruppenphase und frühere Runden bleiben unverändert. Das neue Team bekommt die K.-o.-Rollen und eine Nachricht.`, components: [row({ type: 2, style: 2, label: "Abbrechen", custom_id: "adm:nop" }, { type: 2, style: 3, label: "Ja, einsetzen", emoji: { name: "🔁" }, custom_id: "adm:subok" })] };
  const g = t.groups.find((x) => x.teams.includes(oldC))?.name;
  const out = t.out?.includes(oldC);
  return { content: `🔁 **${newC}** ersetzt **${oldC}** in **Gruppe ${g}**?\n-# ${out ? "Kampflos gewertete Spiele ab dem aktuellen Spieltag werden wieder geöffnet und normal gespielt. " : ""}Gespielte Ergebnisse bleiben stehen. Gruppen-Rolle wird getauscht, das neue Team bekommt eine Nachricht.`, components: [row({ type: 2, style: 2, label: "Abbrechen", custom_id: "adm:nop" }, { type: 2, style: 3, label: "Ja, einsetzen", emoji: { name: "🔁" }, custom_id: "adm:subok" })] };
}

const modal = (id, title, fields) => ({ type: 9, data: { custom_id: id, title, components: fields.map((f) => row({ type: 4, style: f.long ? 2 : 1, required: f.req !== false, ...f, long: undefined, req: undefined })) } });
export const newCupModal = () => modal("admm:new", "Neuer Cup", [
  { custom_id: "name", label: "Name des Cups", min_length: 3, max_length: 60, placeholder: "z. B. Bomber Cup #1" },
  { custom_id: "anpfiff", label: "Anpfiff (TT.MM.JJJJ HH:MM)", min_length: 10, max_length: 16, placeholder: "28.11.2026 21:00" },
]);
export const resultModal = () => modal("admm:result", "Ergebnis festlegen", [
  { custom_id: "spiel", label: "Spiel-Nr. (siehe Offene Spiele)", max_length: 4, placeholder: "z. B. 7" },
  { custom_id: "heim", label: "Tore Heim", max_length: 2, placeholder: "2" },
  { custom_id: "gast", label: "Tore Gast", max_length: 2, placeholder: "1" },
  { custom_id: "elfmeter", label: "Elfmeter (nur K.-o. bei Unentschieden)", max_length: 5, placeholder: "4:3", req: false },
]);
export const eaModal = () => modal("admm:ea", "EA-Club verknüpfen", [
  { custom_id: "team", label: "Teamname (genau wie in der Übersicht)", max_length: 30 },
  { custom_id: "ea_id", label: "EA-Club-ID (leer = per Name suchen)", max_length: 12, req: false },
]);
export const delTeamModal = () => modal("admm:del", "Team auflösen", [
  { custom_id: "team", label: "Teamname (genau wie in der Übersicht)", max_length: 30 },
  { custom_id: "grund", label: "Grund (wird dem Manager geschickt)", max_length: 200, req: false, placeholder: "z. B. inaktiv, Regelverstoß …" },
]);

/** 📌 Auswahl: welches Panel einzeln (neu) gepostet wird */
export function panelPick() {
  const o = (label, value, emoji) => ({ label, value, emoji: { name: emoji } });
  return { content: "📌 **Welches Panel soll neu gepostet werden?**\n-# Es erscheint unten in seinem Kanal, das alte wird gelöscht. Anderer Kanal: dort `/cup-einrichten kanal typ: …` ausführen.", components: [row({ type: 3, custom_id: "adm:postpick", placeholder: "Panel wählen…", options: [
    o("Regelwerk", "rules", "📜"), o("Rollenauswahl", "roles", "🎭"), o("Team registrieren", "reg", "✍️"), o("Meine Mannschaft", "team", "🛡️"),
    o("Mannschaftsübersicht", "over", "👥"), o("Spieler-Sperren", "ban", "🚫"), o("Team-Sperren", "banteam", "⛔"), o("Support (Tickets)", "support", "🎫"),
    o("Live-Spielplan", "live", "📺"), o("EA-Verknüpfungen (EA-Status)", "eastatus", "📡"), o("Admin-Panel", "adminpanel", "🛠️"), o("Turnierleitung: Nachricht an Gruppen", "log", "📣"),
  ] })] };
}

/** 🧹 Auswahl: welche Kanäle gesäubert werden */
export function cleanPick() {
  const o = (label, value, emoji, description) => ({ label, value, emoji: { name: emoji }, description });
  return { content: "🧹 **Welche Kanäle sollen gesäubert werden?** (Mehrfachauswahl)\n-# Panels und die Posts des laufenden Cups bleiben immer stehen. Nur Nachrichten der letzten 13 Tage lassen sich löschen.", components: [row({ type: 3, custom_id: "adm:cleanpick", placeholder: "Kanäle wählen…", min_values: 1, max_values: 6, options: [
    o("Gruppenkanäle", "groups", "⚽", "Gruppe A–N"),
    o("Ergebnis-Kanäle", "results", "📥", "A–N-Ergebnisse + KO-Ergebnisse"),
    o("Turnierbaum", "ko", "🌳", "K.-o.-Turnierbaum"),
    o("Live-Spielplan", "live", "📺"),
    o("Admin-Panel-Kanal", "admin", "🛠️", "z. B. Reste vom Test-Cup"),
    o("Alles oben", "all", "🧹", "alle Turnier-Kanäle + Admin-Panel"),
  ] })] };
}

/** Auswahl eines Teams (für hinzufügen/abmelden) */
export function addClubPick(cup, clubs, query = "") {
  const normalize = name => name.trim().normalize("NFKC").toLocaleLowerCase("de");
  const needle = normalize(query);
  const names = Object.keys(clubs).filter(name => !cup.reg.includes(name) && normalize(name).includes(needle));
  names.sort((a, b) => Number(normalize(b) === needle) - Number(normalize(a) === needle) || a.localeCompare(b, "de"));
  const key = cup.channelId + ":" + cup.createdAt;
  const panel = teamPick("adm:addpick:" + key, names, "**➕ Welches Team soll auf die Liste?**" + (cup.status === "checkin" ? "\n-# Im Check-in wird es gleich eingecheckt." : ""));
  if (names.length > 25) panel.content += "\n" + names.length + " Treffer. Mit der Clubsuche kannst du die Auswahl eingrenzen.";
  panel.components.push(row(b("Club suchen", "adm:addsearch:" + key, "🔎")));
  return panel;
}

export function teamPick(id, names, placeholder) {
  if (!names.length) return { content: "Keine passenden Teams.", components: [] };
  return { content: placeholder, components: [row({ type: 3, custom_id: id, placeholder: "Team wählen…", options: names.slice(0, 25).map((n) => ({ label: n.slice(0, 100), value: n.slice(0, 100) })) })] };
}

// ---------- 🔀 Gruppen ändern (Tauschen / selbst einteilen) ----------
/** Feste Nummern für alle Teams im Feld (alphabetisch, ändern sich beim Umsortieren nicht) */
export const regroupNumbers = (t) => [...t.groups.flatMap((g) => g.teams)].sort((a, b) => a.localeCompare(b, "de"));
const gOf = (t, c) => t.groups.find((g) => g.teams.includes(c))?.name;

export function groupsMenu(t) {
  return {
    content: `🔀 **Gruppen ändern** · ${t.groups.length} Gruppen\n${t.groups.map((g) => `**${g.name}:** ${g.teams.join(", ")}`).join("\n").slice(0, 1500)}\n\n-# Geht bis zum Anpfiff. Spielpläne, Rollen und Live-Spielplan passen sich automatisch an.`,
    components: [row(b("Teams tauschen", "adm:gsw", "🔀", 1), b("Komplett selbst einteilen", "adm:ged", "✏️", 2))],
  };
}
export function swapGroupPick(t) {
  return {
    content: "🔀 **Teams tauschen** – wähle die **2 Gruppen**, aus denen getauscht wird:",
    components: [row({ type: 3, custom_id: "adm:gswg", placeholder: "2 Gruppen wählen…", min_values: 2, max_values: 2, options: t.groups.slice(0, 25).map((g) => ({ label: `Gruppe ${g.name}`, value: g.name, description: g.teams.join(", ").slice(0, 100), emoji: { name: "⚽" } })) })],
  };
}
/** step 1: Team aus Gruppe gA · step 2: Team aus Gruppe gB (das erste ist schon gewählt) */
export function swapTeamPick(t, gA, gB, firstIdx = null) {
  const ga = t.groups.find((g) => g.name === gA), gb = t.groups.find((g) => g.name === gB);
  if (!ga || !gb) return { content: "Diese Gruppen gibt es nicht mehr.", components: [] };
  if (firstIdx === null) return { content: `🔀 **Teams tauschen** · Gruppe ${gA} ↔ Gruppe ${gB}\nWelches Team aus **Gruppe ${gA}**?`, components: [row({ type: 3, custom_id: `adm:gswa:${gA}:${gB}`, placeholder: `Team aus Gruppe ${gA}…`, options: ga.teams.map((c, k) => ({ label: c.slice(0, 100), value: String(k) })) })] };
  const first = ga.teams[firstIdx];
  return { content: `🔀 **${first}** (Gruppe ${gA}) tauscht mit welchem Team aus **Gruppe ${gB}**?`, components: [row({ type: 3, custom_id: `adm:gswb:${gA}:${firstIdx}:${gB}`, placeholder: `Team aus Gruppe ${gB}…`, options: gb.teams.map((c, k) => ({ label: c.slice(0, 100), value: String(k) })) })] };
}
/** Liste mit Nummern + Knopf zum Formular */
export function regroupList(t) {
  const nums = regroupNumbers(t);
  return {
    content: `✏️ **Gruppen selbst einteilen** – jedes Team hat eine feste Nummer:\n${nums.map((c, k) => `\`${String(k + 1).padStart(2, " ")}\` ${c} (${gOf(t, c)})`).join("\n").slice(0, 1700)}\n\nIm Formular steht pro Gruppe eine Zeile wie \`A: 1, 5, 9, 13, 17, 21\` – einfach die Nummern ändern. Jede Gruppe braucht ${t.groups[0]?.size || 6} Teams, jedes Team genau einmal.`,
    components: [row(b("Formular öffnen", "adm:gedm", "✏️", 1))],
  };
}
export function regroupModal(t) {
  const nums = regroupNumbers(t);
  const value = t.groups.map((g) => `${g.name}: ${g.teams.map((c) => nums.indexOf(c) + 1).join(", ")}`).join("\n");
  return modal("admm:ged", "Gruppen selbst einteilen", [{ custom_id: "plan", label: "Eine Zeile pro Gruppe: A: 1, 2, 3, 4, 5, 6", long: true, value, max_length: 2000 }]);
}
/** Formular lesen → lists für T.regroup (Fehler als Text) */
export function parseRegroup(t, text) {
  const nums = regroupNumbers(t), lists = t.groups.map(() => null);
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/^(?:gruppe\s*)?([a-n])\s*[:=\-]\s*(.*)$/i);
    if (!m) throw new Error(`Diese Zeile verstehe ich nicht: „${line.slice(0, 60)}“ – so muss sie aussehen: A: 1, 2, 3, 4, 5, 6`);
    const gi = t.groups.findIndex((g) => g.name === m[1].toUpperCase());
    if (gi < 0) throw new Error(`Gruppe ${m[1].toUpperCase()} gibt es in diesem Cup nicht.`);
    if (lists[gi]) throw new Error(`Gruppe ${m[1].toUpperCase()} steht zweimal drin.`);
    lists[gi] = m[2].split(/[\s,;]+/).filter(Boolean).map((x) => {
      const n = Number(x);
      if (!Number.isInteger(n) || n < 1 || n > nums.length) throw new Error(`„${x}“ in Gruppe ${m[1].toUpperCase()} ist keine gültige Nummer (1–${nums.length}).`);
      return nums[n - 1];
    });
  }
  const miss = t.groups.filter((g, i) => !lists[i]).map((g) => g.name);
  if (miss.length) throw new Error(`Es fehlt die Zeile für Gruppe ${miss.join(", ")}.`);
  return lists;
}

// ---------- 🛠️ Teamzentrale als Admin ----------
export const adminTeamModal = () => modal("admm:tz", "Teamzentrale als Admin", [
  { custom_id: "team", label: "Teamname (oder ein Teil davon)", min_length: 2, max_length: 40, placeholder: "z. B. Street Style" },
]);
