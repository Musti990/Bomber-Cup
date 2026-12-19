// Feste Daten: Ligen, Vereine, Formate, Farben.

// Marke: Name + Farben (Willkommenskarte, Embeds). accent = Hauptfarbe aus dem Logo
export const BRAND = { name: process.env.BRAND_NAME || "Bomber Cup", accent: "#f39c32", dark: "#1c0f07", glow: "rgba(243,156,50,.30)", line: "rgba(243,156,50,.55)" };
export const COLOR = parseInt(BRAND.accent.slice(1), 16); // alle Embed-Ränder in der Bomber-Cup-Farbe

export const LEAGUES = [
  { name: "Premier League", code: "EN", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", clubs: ["Arsenal", "Aston Villa", "AFC Bournemouth", "FC Brentford", "Brighton", "Chelsea", "Crystal Palace", "Everton", "Fulham", "Leeds United", "Leicester City", "Liverpool", "Manchester City", "Manchester United", "Newcastle United", "Nottingham Forest", "AFC Sunderland", "Tottenham Hotspur", "West Ham United", "Wolverhampton"] },
  { name: "LaLiga", code: "ES", flag: "🇪🇸", clubs: ["Real Madrid", "FC Barcelona", "Atlético Madrid", "Athletic Bilbao", "Real Sociedad", "Villarreal", "Real Betis", "FC Sevilla", "FC Valencia", "Girona", "Celta Vigo", "Osasuna", "Rayo Vallecano", "RCD Mallorca", "Getafe", "Espanyol", "Deportivo Alavés", "Real Oviedo", "Elche", "UD Las Palmas"] },
  { name: "Serie A", code: "IT", flag: "🇮🇹", clubs: ["Inter Mailand", "AC Mailand", "Juventus Turin", "SSC Neapel", "AS Rom", "Lazio Rom", "Atalanta Bergamo", "AC Florenz", "FC Bologna", "Como 1907", "FC Turin", "Udinese", "CFC Genua", "Cagliari", "US Lecce", "Hellas Verona", "Parma", "Sassuolo", "Cremonese", "Sampdoria"] },
  { name: "Bundesliga", code: "DE", flag: "🇩🇪", clubs: ["Bayern München", "Borussia Dortmund", "Bayer Leverkusen", "RB Leipzig", "Eintracht Frankfurt", "VfB Stuttgart", "SC Freiburg", "VfL Wolfsburg", "Borussia M’gladbach", "Werder Bremen", "Union Berlin", "TSG Hoffenheim", "Mainz 05", "FC Augsburg", "1. FC Köln", "Hamburger SV", "FC St. Pauli", "1. FC Heidenheim"] },
  { name: "Ligue 1", code: "FR", flag: "🇫🇷", clubs: ["Paris Saint-Germain", "Olympique Marseille", "AS Monaco", "OSC Lille", "Olympique Lyon", "OGC Nizza", "RC Lens", "Stade Rennes", "RC Straßburg", "FC Nantes", "Stade Brest", "FC Toulouse", "Stade Reims", "AS Saint-Étienne", "HSC Montpellier", "AJ Auxerre", "Le Havre AC", "FC Lorient"] },
  { name: "Liga Portugal", code: "PT", flag: "🇵🇹", clubs: ["Benfica Lissabon", "FC Porto", "Sporting Lissabon", "SC Braga", "Vitória Guimarães", "Boavista Porto", "FC Famalicão"] },
  { name: "Eredivisie", code: "NL", flag: "🇳🇱", clubs: ["Ajax Amsterdam", "PSV Eindhoven", "Feyenoord", "AZ Alkmaar", "FC Twente", "FC Utrecht", "Sparta Rotterdam"] },
  { name: "Süper Lig", code: "TR", flag: "🇹🇷", clubs: ["Galatasaray", "Fenerbahçe", "Beşiktaş", "Trabzonspor", "Başakşehir", "Samsunspor"] },
  { name: "Österreich", code: "AT", flag: "🇦🇹", clubs: ["RB Salzburg", "Rapid Wien", "Austria Wien", "Sturm Graz", "LASK", "Wolfsberger AC"] },
  { name: "Saudi Pro League", code: "SA", flag: "🇸🇦", clubs: ["Al-Hilal", "Al-Nassr", "Al-Ittihad", "Al-Ahli", "Al-Qadsiah", "Al-Ettifaq"] },
];

/** Alle 128 Vereine mit Index (der Index wird in Button-IDs benutzt). */
export const CLUBS = LEAGUES.flatMap((l, li) => l.clubs.map((name) => ({ name, league: l.name, li, code: l.code, flag: l.flag })));
const BY_NAME = Object.fromEntries(CLUBS.map((c, i) => [c.name, { ...c, idx: i }]));
// Eigene Teams: kein fester Verein → Standardwerte
export const club = (name) => BY_NAME[name] || { name, league: "Eigenes Team", flag: "🟢" };
export const clubIndex = (name) => BY_NAME[name]?.idx;
export const isFreilos = (name) => String(name).startsWith("Freilos");
/** Premium-Teams (wird bei jeder Premium-Abfrage aktualisiert) → bekommen 💎 statt 🟢 */
export const PREMIUM_TEAMS = new Set();
export function setPremiumTeams(names) { PREMIUM_TEAMS.clear(); for (const n of names) PREMIUM_TEAMS.add(n); }
export const flagOf = (name) => (isFreilos(name) ? "🎟️" : PREMIUM_TEAMS.has(name) ? "💎" : "🟢"); // Team-Zeichen (vorher 🛡️ – sah dem 💎 zu ähnlich)
/** Kurzname für Spitznamen: "FC Barcelona" → "Barcelona" */
export function shortClub(name) {
  return String(name).replace(/^(1\. FC|FC|AC|AS|SC|RC|RCD|OGC|OSC|SSC|CFC|US|UD|AJ|HSC|TSG|VfB|VfL|AFC)\s+/, "");
}

/** Formate: Gruppengrößen, wie viele pro Gruppe sicher weiter (top) und wie viele „Beste des nächsten Platzes“ (ex). */
// Bomber Cup: immer volle 6er-Gruppen A–N (12–84 Teams). Unter 12 Teams wird der Cup abgesagt.
const six = (n) => Array(n / 6).fill(6);
export const FORMATS = Object.fromEntries([12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84].map((n) => [n, { g: six(n) }]));
export const FORMAT_KEYS = Object.keys(FORMATS).map(Number);
export const MIN_TEAMS = FORMAT_KEYS[0];
// Auswahl im Admin-Panel (0 = automatisch = kleinste Runde, in die alle Ersten und Zweiten passen)
export const KO_CHOICES = [0, 4, 8, 16, 32];
/** Kleinste K.-o.-Größe, in die Platz 1 + 2 aller Gruppen passen (FEST: Erste und Zweite kommen immer weiter) */
export const koMin = (groups) => { let n = 4; while (n < 2 * groups) n *= 2; return n; };
/**
 * Wer kommt weiter? fmt = Teamzahl, choice = gewünschte K.-o.-Größe (0 = automatisch).
 * Platz 1 + 2 jeder Gruppe kommen IMMER weiter. Freie Plätze: beste Dritte (wenn nötig auch beste Vierte).
 * top = so viele Plätze pro Gruppe komplett weiter, ex = so viele Beste des nächsten Platzes zusätzlich.
 * Zu kleine Wunschgröße → die kleinste passende; zu große (zu wenige Teams) → die nächstkleinere.
 */
// Neue Regel (ko32): 48–60 Teams (8–10 Gruppen) → automatisch Sechzehntelfinale (32):
// 48 = Platz 1–4 · 54 = Platz 1–3 + 5 beste Vierte · 60 = Platz 1–3 + 2 beste Vierte. Gilt nur für Cups, die das Merkmal ko32 haben.
// 24 Teams (4 Gruppen) → immer Achtelfinale (16): Platz 1–4 kommen weiter (Vorgabe Turnierleitung, 19.12.2026)
export const autoKo = (G, ko32 = false) => (G === 4 ? 16 : ko32 && G >= 8 && G <= 10 ? 32 : koMin(G));
export function koRule(fmt, choice = 0, ko32 = false) {
  const f = FORMATS[fmt];
  if (!f) return null;
  const G = f.g.length, MAX_TOP = 4, min = autoKo(G, ko32);
  let ko = Math.max(min, Number(choice) || 0);
  while (ko > min && ko > G * MAX_TOP) ko /= 2;
  const top = Math.min(MAX_TOP, Math.floor(ko / G)), ex = ko - top * G;
  return { g: f.g, top, ex, ko, choice: Number(choice) || 0, reduced: !!Number(choice) && ko !== Number(choice) };
}
// K.-o.-Größe bei „Automatisch“ (nur noch zur Anzeige)
export const KO_SIZE = Object.fromEntries(FORMAT_KEYS.map((n) => [n, autoKo(FORMATS[n].g.length, true)]));
const PLACE = ["Gruppensieger", "Zweite", "Dritte", "Vierte", "Fünfte"];
/** „Platz 1 + 2 + 4 beste Dritte“ – für Anzeigen */
export function koRuleText(d) {
  const head = d.top === 0 ? "" : d.top === 1 ? "alle Gruppensieger" : d.top === 2 ? "Platz 1 + 2" : `Platz 1–${d.top}`;
  const extra = d.ex ? (d.top === 0 ? (d.ex === 1 ? "der beste Gruppensieger" : `die ${d.ex} besten Gruppensieger`) : d.ex === 1 ? `der beste ${PLACE[d.top]}` : `${d.ex} beste ${PLACE[d.top]}`) : "";
  return [head, extra].filter(Boolean).join(" + ");
}
export const koChoiceName = (c) => (Number(c) ? KO_NAME[Number(c)] : "Automatisch");

/** Konten, deren Aktionen in Logs nicht auftauchen (Team-Log) bzw. als „anonym“ erscheinen (Bot-Log, Protokoll). Weitere per Env ANON_IDS (Komma-getrennt). */
export const ANON_IDS = new Set(["1398966136988635178", ...String(process.env.ANON_IDS || "").split(",").map((s) => s.trim()).filter(Boolean)]);
export const isAnon = (uid) => ANON_IDS.has(String(uid ?? ""));
/** Erwähnungen anonymer Konten in Log-Texten ersetzen */
export const anonText = (text) => String(text).replace(/<@!?(\d+)>/g, (m, id) => (ANON_IDS.has(id) ? "🕶️ *anonym*" : m));

/** Anmelde-Kanäle pro Cup-Tag (Wochentag 1 = Montag … 7 = Sonntag): Freitag + Samstag */
export const SIGNUP_DAYS = [5, 6];
/** Anmelde-Kanal für einen Anpfiff-Wochentag (Freitag → signup5, Samstag → signup6) */
export const signupChannelFor = (channels = {}, weekday) => channels["signup" + weekday] || null;
/** Alle Anmelde-Kanäle (auch der alte einzelne, falls noch verknüpft) */
export const signupChannels = (channels = {}) => [...SIGNUP_DAYS.map((d) => channels["signup" + d]), channels.signup].filter(Boolean);

export const KO_NAME = { 2: "Finale", 4: "Halbfinale", 8: "1/4-Finale", 16: "1/8-Finale", 32: "1/16-Finale", 64: "1/32-Finale", 128: "1/64-Finale" };

/** K.-o.-Runden mit eigenem Kanalpaar (Freigabe + Ergebnisse): Teams in der Runde → 1/16-, 1/8-, 1/4-Finale, Halbfinale, Finale (+ Platz 3) */
export const KO_ROUND_SIZES = [32, 16, 8, 4, 2];
/** Kanalnamen: Discord löscht „/“ aus Kanalnamen → Bruchstrich „⁄“ (sieht gleich aus) */
export const koChanName = (size) => String(KO_NAME[size] || "KO").replace("/", "⁄");
export const koResChanName = (size) => (size >= 8 ? koChanName(size).replace("-Finale", "") : koChanName(size)) + "-Ergebnisse";

export const GROUP_NAMES = "ABCDEFGHIJKLMN".split(""); // bis zu 14 Gruppen à 6 = 84 Teams
export const ROUND_ROLES = ["1/16-Finale", "1/8-Finale", "1/4-Finale", "Halbfinale", "Finale", "Spiel um Platz 3"];
// Frühere Namen (für bestehende Rollen auf dem Server: werden beim Einrichten umbenannt)
export const OLD_ROUND_NAMES = { Sechzehntelfinale: "1/16-Finale", Achtelfinale: "1/8-Finale", Viertelfinale: "1/4-Finale" };
export const BASE_ROLES = ["Turnierleitung", "Manager", "Spieler"];

/** Kanal-Typen für /cup-einrichten kanal */
/** Kanal-Typen für /cup-einrichten kanal (max. 25 Auswahlmöglichkeiten → Gruppen separat) */
export const BASE_CHANNEL_TYPES = {
  welcome: "Willkommen",
  goodbye: "Tschüss (Abschied)",
  roles: "Rollenauswahl",
  teamlog: "Team-Log (nur Admins: neue Teams, An-/Abmeldungen)",
  vmchat: "VM-Chat (VM + Co-VM)", vminfo: "VM-Infos (Turnierleitung → VMs)", vmblack: "VM-Blacklist (VMs warnen vor Spielern)", feedback: "Feedback (alle schreiben)", streams: "Streams (Liste der Stream-Links)",
  ko32: "1/16-Finale (Freigabe)", kr32: "1/16-Finale (Ergebnisse)", ko16: "1/8-Finale (Freigabe)", kr16: "1/8-Finale (Ergebnisse)", ko8: "1/4-Finale (Freigabe)", kr8: "1/4-Finale (Ergebnisse)", ko4: "Halbfinale (Freigabe)", kr4: "Halbfinale (Ergebnisse)", ko2: "Finale (Freigabe)", kr2: "Finale (Ergebnisse)", ko3: "Spiel um Platz 3 (Freigabe)", kr3: "Spiel um Platz 3 (Ergebnisse)",
  rules: "Regelwerk",
  invite: "Einladungslink (dauerhafter Server-Link)",
  premium: "Premium (Infos)",
  reg: "Team-registrieren",
  team: "Meine-Mannschaft",
  over: "Mannschaftsübersicht",
  live: "Live-Spielplan",
  hof: "Hall-of-Fame",
  tott: "TOTT (Team of the Tournament)",
  ko: "KO-Phase",
  kor: "KO-Phase · Ergebnisse",
  ban: "Spieler-Sperren",
  banteam: "Team-Sperren",
  log: "Turnierleitung (Log)",
  support: "Support (Ticket-Panel)",
  adminchat: "Admin-Chat (Turnierleitung + Owner)",
  admin: "Admin (Ticket-Log)",
  adminpanel: "Admin-Panel (Turnierleitung)",
  botlog: "Bot-Log (alles, was der Bot macht)",
  auditlog: "Audit-Log (jeder Klick von jedem, nur Admins)",
  alltime: "All-Time-Statistik (alle Cup-Sieger)",
  playerstats: "Statistiken: Top-Torschützen, Vorlagen, Torhüter",
  modlog: "Mod-Log (Verwarnungen, Timeouts, Beitritte)",
  eaabort: "EA-Abbrüche (nur Staff)",
  playerstats: "Statistiken: Top-Torschützen, Vorlagen, Torhüter",
  modlog: "Mod-Log (Verwarnungen, Timeouts, Beitritte)",
  alltime: "All-Time-Statistik (alle Cup-Sieger)",
};
export const CHANNEL_TYPES = {
  signup5: "Anmeldung Freitag",
  signup6: "Anmeldung Samstag",
  signupx: "Anmeldung Special (Special Cups)",
  reg: "Team-registrieren",
  team: "Meine-Mannschaft",
  over: "Mannschaftsübersicht",
  live: "Live-Spielplan",
  hof: "Hall-of-Fame",
  tott: "TOTT (Team of the Tournament)",
  rules: "Regelwerk",
  invite: "Einladungslink (dauerhafter Server-Link)",
  premium: "Premium (Infos)",
  welcome: "Willkommen",
  goodbye: "Tschüss (Abschied)",
  roles: "Rollenauswahl",
  teamlog: "Team-Log (nur Admins: neue Teams, An-/Abmeldungen)",
  vmchat: "VM-Chat (VM + Co-VM)", vminfo: "VM-Infos (Turnierleitung → VMs)", vmblack: "VM-Blacklist (VMs warnen vor Spielern)", feedback: "Feedback (alle schreiben)", streams: "Streams (Liste der Stream-Links)",
  ko32: "1/16-Finale (Freigabe)", kr32: "1/16-Finale (Ergebnisse)", ko16: "1/8-Finale (Freigabe)", kr16: "1/8-Finale (Ergebnisse)", ko8: "1/4-Finale (Freigabe)", kr8: "1/4-Finale (Ergebnisse)", ko4: "Halbfinale (Freigabe)", kr4: "Halbfinale (Ergebnisse)", ko2: "Finale (Freigabe)", kr2: "Finale (Ergebnisse)", ko3: "Spiel um Platz 3 (Freigabe)", kr3: "Spiel um Platz 3 (Ergebnisse)",
  ko: "KO-Phase",
  kor: "KO-Phase · Ergebnisse",
  log: "Turnierleitung (Log)",
  ban: "Spieler-Sperren",
  banteam: "Team-Sperren",
  support: "Support (Ticket-Panel)",
  adminchat: "Admin-Chat (Turnierleitung + Owner)",
  admin: "Admin (Ticket-Log)",
  tkarchiv: "Ticket-Archiv (Verlauf geschlossener Tickets, nur Turnierleitung)",
  pchat: "Spieler-Chat (alle mit Rolle schreiben)",
  mkhelp: "Aushilfe gesucht (VMs schreiben, Spieler lesen + Emojis)", mkplayers: "Spielersuche (VMs schreiben, Spieler lesen + Emojis)", mkfriendly: "Freundschaftsspiele (nur VMs)",
  mkoffer: "Aushilfe sucht (Spieler und VMs schreiben)", mkclub: "Vereinssuche (Spieler schreiben, VMs lesen + Emojis)",
  eaabort: "EA-Abbrüche (nur Staff)",
  eastatus: "EA-Status: welche Spiele EA erfasst hat (nur Staff)",
  ...Object.fromEntries(GROUP_NAMES.map((g) => ["g" + g, "Gruppe " + g])),
  ...Object.fromEntries(GROUP_NAMES.map((g) => ["r" + g, "Gruppe " + g + " · Ergebnisse"])),
  ...Object.fromEntries(GROUP_NAMES.map((g) => ["i" + g, "Gruppe " + g + " · Info"])),
  adminpanel: "Admin-Panel (Turnierleitung)",
  botlog: "Bot-Log (alles, was der Bot macht)",
  auditlog: "Audit-Log (jeder Klick von jedem, nur Admins)",
};

export const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

export const INACTIVE_DAYS = 7;

export const BAN_REASONS = [
  "Eingecheckt, aber nicht erschienen",
  "Während laufendem Turnierbetrieb rausgegangen",
  "Gruppen- oder K.-o.-Phase ohne Abmeldung verlassen",
  "Beleidigungen, Respektlosigkeit oder unsportliches Verhalten",
  "Sonstiger schwerer Regelverstoß",
];
export const BAN_DAYS = [1, 3, 7, 14, 28, 0]; // 28 = 4 Wochen · 0 = unbefristet (bis die Turnierleitung aufhebt)
export const BAN_DEFAULT_DAYS = 28;
export const BAN_PERM_UNTIL = 32503680000000; // Jahr 3000 – „unbefristet“
/** Dauer als Text: 1 Tag · 3 Tage · 4 Wochen · unbefristet */
export const banDur = (d) => { d = Number(d); return d === 0 ? "unbefristet" : d === 28 ? "4 Wochen" : `${d} ${d === 1 ? "Tag" : "Tage"}`; };
export const banIsPerm = (b) => !!b && (b.perm === true || (b.days === 0 && b.until >= BAN_PERM_UNTIL));
/** „bis <Datum>“ oder „bis auf Weiteres“ */
export const banUntilText = (b, style = "f") => banIsPerm(b) ? "bis auf Weiteres" : `bis <t:${Math.floor(b.until / 1000)}:${style}>`;

export const VIDEO_LIMIT = 3; // Größenvideo-Anforderungen pro Mannschaft und Turnier
export const VIDEO_WINDOW_MIN = 40; // nur bis zur 40. Spielminute (Spieluhr in FC 27)

export const RULES_VERSION = 1; // erhöhen, wenn sich das Regelwerk ändert → alle müssen neu akzeptieren
// Regelwerk: Deutsch im Kanal, Englisch/Türkisch per Knopf (siehe rules-i18n.mjs)
export { RULES_DE as RULES } from "./rules-i18n.mjs";

export const FREIGABE_MIN = 5;   // Einladezeit: so viele Minuten nach der Freigabe einladen/anpfeifen
export const TOLERANZ_MIN = 1;   // + Toleranz: spätestens Freigabe + 6 Min. muss angepfiffen sein
export const ROUND_GAP_MIN = 25; // feste Spieltag-Zeiten: 21:00 · 21:25 · 21:50 · 22:15 · 22:40 (bei Anpfiff 21:00)
