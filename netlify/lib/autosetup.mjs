// /cup-einrichten alles: Rollen, Kanäle erkennen/anlegen, Rechte, Wochenplan, Panels – in einem Rutsch.
import { coList } from "./co.mjs";
import { get, set, del, keys, mutate, getConfig } from "./store.mjs";
import { discord, getRoles, createRole, deleteMessage } from "./discord.mjs";
import { GROUP_NAMES, ROUND_ROLES, DAYS, CHANNEL_TYPES, OLD_ROUND_NAMES, KO_ROUND_SIZES, KO_NAME, koChanName, koResChanName } from "./data.mjs";
import { parseTime, toMinutes } from "./time.mjs";
import { SAFE, chan, cat as catName, role as roleName, isOwnName, stripPrefix, isOwnChannel } from "./safe.mjs";

const G = () => process.env.DISCORD_GUILD_ID;
const P = { REACT: 1n << 6n, VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, FILES: 1n << 15n, HISTORY: 1n << 16n, PUB_THREADS: 1n << 35n, PRIV_THREADS: 1n << 36n, SEND_THREADS: 1n << 38n };
const bits = (...xs) => xs.reduce((a, b) => a | b, 0n).toString();

/**
 * Text in die fette Server-Schrift umwandeln (𝐁𝐞𝐢𝐬𝐩𝐢𝐞𝐥). Funktioniert auch mit Namen, die schon in einer
 * anderen Zier-Schrift stehen (z. B. 𝓢𝓬𝓱𝓻𝓮𝓲𝓫𝓼𝓬𝓱𝓻𝓲𝓯𝓽). Umlaute gibt es in dieser Schrift nicht → ae, oe, ue, ss.
 */
/** Kanalschrift: fette Großbuchstaben ohne Serifen (𝗜𝗡𝗙𝗢𝗥𝗠𝗔𝗧𝗜𝗢𝗡) – Umlaute werden zu AE/OE/UE */
export function toBold(s) {
  const UML = { "ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss" };
  return [...String(s)].map((ch) => {
    const plain = UML[ch] ?? (ch.codePointAt(0) > 0x1d000 ? ch.normalize("NFKC") : ch);
    return [...plain.toUpperCase()].map((x) => {
      const c = x.charCodeAt(0);
      if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d5d4 + c - 65); // 𝗔–𝗭
      if (c >= 48 && c <= 57) return String.fromCodePoint(0x1d7ec + c - 48); // 𝟬–𝟵
      return x;
    }).join("");
  }).join("");
}

const fancy = toBold;

/** Kanal-Plan: Schlüssel, Name beim Anlegen, Kategorie, Rechte-Profil */
const PLAN = [
  { key: "welcome", name: "👋・" + fancy("Willkommen"), cat: "info", prof: "entry" },
  { key: "goodbye", name: "🚪・" + fancy("Tschuess"), cat: "info", prof: "entry" },
  { key: "rules", name: "📜・" + fancy("Regelwerk"), cat: "info", prof: "entry" },
  { key: "roles", name: "🎭・" + fancy("Rollenauswahl"), cat: "info", prof: "entry" },
  { key: "invite", name: "🔗・" + fancy("Einladungslink"), cat: "info", prof: "entry" }, // dauerhafter Server-Link
  { key: "reg", name: "✍️・" + fancy("Team-registrieren"), cat: "teams", prof: "managers" },
  { key: "team", name: "🛡️・" + fancy("Meine-Mannschaft"), cat: "teams", prof: "managers" },
  { key: "over", name: "👥・" + fancy("Mannschaftsuebersicht"), cat: "teams", prof: "members" },
  { key: "signup5", name: "📝・" + fancy("Anmeldung-Freitag"), cat: "cl", prof: "members" },
  { key: "signup6", name: "📝・" + fancy("Anmeldung-Samstag"), cat: "cl", prof: "members" },
  { key: "signupx", name: "🎄・" + fancy("Anmeldung-Special"), cat: "cl", prof: "members" }, // Special Cups (jeder Wochentag, ohne Cup-Nummer)
  { key: "premium", name: "💎・" + fancy("Premium"), cat: "cl", prof: "vmonly" }, // Infos zu Premium-Teams (Bot-Post) – nur VMs (Rolle Manager) + Turnierleitung
  { key: "pchat", name: "💬・" + fancy("Spieler-Chat"), cat: "cl", prof: "memberschat" }, // Chat für alle mit Rolle (Spieler, VMs, Gruppenleiter)
  { key: "live", name: "📺・" + fancy("Live-Spielplan"), cat: "live", prof: "members" }, // eigene Kategorie „Live“
  { key: "streams", name: "🎥・" + fancy("Streams"), cat: "live", prof: "members" }, // Liste aller Stream-Links (Bot)
  { key: "hof", name: "🏆・" + fancy("Hall-of-Fame"), cat: "cl", prof: "members" },
  { key: "alltime", name: "📊・" + fancy("All-Time"), cat: "cl", prof: "members" },
  { key: "playerstats", name: "📈・" + fancy("Statistiken"), cat: "cl", prof: "members" },
  { key: "tott", name: "⭐・" + fancy("TOTT"), cat: "cl", prof: "members" },
  { key: "ban", name: "🚫・" + fancy("Spieler-Sperren"), cat: "cl", prof: "members" },
  { key: "banteam", name: "⛔・" + fancy("Team-Sperren"), cat: "cl", prof: "members" },
  { key: "log", name: "📢・" + fancy("Turnierleitung"), cat: "cl", prof: "staff" },
  ...GROUP_NAMES.flatMap((g) => [
    { key: "g" + g, name: "⚽・" + fancy("Gruppe-" + g), cat: "groups", prof: "group:" + g }, // Reihenfolge: Gruppe → Ergebnisse → Info
    { key: "r" + g, name: "📥・" + fancy(g + "-Ergebnisse"), cat: "groups", prof: "groupres:" + g },
    { key: "i" + g, name: "ℹ️・" + fancy("Gruppe-" + g + "-Info"), cat: "groups", prof: "groupinfo:" + g }, // Ansagen der Turnierleitung, nur lesen
  ]),
  { key: "vmchat", name: "💬・" + fancy("VM-Chat"), cat: "vm", prof: "vmchat" },
  { key: "vminfo", name: "📢・" + fancy("VM-Infos"), cat: "vm", prof: "vminfo" },
  { key: "vmblack", name: "🚷・" + fancy("VM-Blacklist"), cat: "vm", prof: "vmchat" }, // VMs warnen sich vor Spielern
  // 🔄 Transfermarkt: VMs suchen (Spieler lesen + Emojis), Spieler suchen (VMs lesen + Emojis)
  { key: "mkhelp", name: "🆘・" + fancy("Aushilfe-gesucht"), cat: "market", prof: "vmpost" },
  { key: "mkplayers", name: "🔍・" + fancy("Spielersuche"), cat: "market", prof: "vmpost" },
  { key: "mkfriendly", name: "🤝・" + fancy("Freundschaftsspiele"), cat: "market", prof: "vmtalk" },
  { key: "mkoffer", name: "🙋・" + fancy("Aushilfe-sucht"), cat: "market", prof: "allpost" }, // auch VMs können sich als Aushilfe melden
  { key: "mkclub", name: "🏠・" + fancy("Vereinssuche"), cat: "market", prof: "playerpost" },
  { key: "feedback", name: "💬・" + fancy("Feedback"), cat: "support", prof: "memberschat" }, // alle mit Rolle schreiben
  { key: "support", name: "🎫・" + fancy("Support"), cat: "support", prof: "members" },
  { key: "tkarchiv", name: "🗄️・" + fancy("Ticket-Archiv"), cat: "staff", prof: "archive" }, // Verlauf geschlossener Tickets – nur Turnierleitung (lesen)
  { key: "adminchat", name: "💬・" + fancy("Admin-Chat"), cat: "staff", prof: "adminchat" }, // Turnierleitung + Owner chatten
  { key: "adminpanel", name: "🛠️・" + fancy("Admin-Panel"), cat: "staff", prof: "admins" },
  { key: "admin", name: "⚙️・" + fancy("Admin"), cat: "staff", prof: "admins" },
  { key: "eaabort", name: "🚨・" + fancy("EA-Abbrueche"), cat: "staff", prof: "staff" },
  { key: "eastatus", name: "📡・" + fancy("EA-Status"), cat: "staff", prof: "staff" },
  { key: "teamlog", name: "🗒️・" + fancy("Team-Log"), cat: "staff", prof: "admins" },
  { key: "botlog", name: "🧾・" + fancy("Bot-Log"), cat: "staff", prof: "admins" },
  { key: "auditlog", name: "📋・" + fancy("Audit-Log"), cat: "staff", prof: "admins" }, // jeder Klick von jedem
  { key: "modlog", name: "🛡️・" + fancy("Mod-Log"), cat: "staff", prof: "staff" },
  { key: "ko", name: "🌳・" + fancy("Turnierbaum"), cat: "ko", prof: "members" }, // sehen alle mit Rolle
  // pro K.-o.-Runde: Freigabe-Kanal + Ergebnis-Kanal, sichtbar nur für die Teams der Runde (+ Turnierleitung)
  ...KO_ROUND_SIZES.flatMap((s) => [
    { key: "ko" + s, name: (s === 2 ? "🏆・" : "⚔️・") + fancy(koChanName(s)), cat: "ko", prof: "koround:" + s },
    { key: "kr" + s, name: "📥・" + fancy(koResChanName(s)), cat: "ko", prof: "koroundres:" + s },
  ]),
  // Spiel um Platz 3: eigene Kanäle (läuft gleichzeitig mit dem Finale)
  { key: "ko3", name: "🥉・" + fancy("Spiel-um-Platz-3"), cat: "ko", prof: "koround:3" },
  { key: "kr3", name: "📥・" + fancy("Platz-3-Ergebnisse"), cat: "ko", prof: "koroundres:3" },
];
const CATS0 = { info: "ℹ️ " + fancy("Information"), teams: "👕 " + fancy("Teams"), market: "🔄 " + fancy("Transfermarkt"), cl: "🏟️ " + fancy("Bomber Cup"), live: "📺 " + fancy("Live"), vm: "👔 " + fancy("VM-Bereich"), groups: "⚽ " + fancy("Gruppenphase"), ko: "⚔️ " + fancy("K.-O.-Phase"), support: "🛟 " + fancy("Support"), staff: "🛡️ " + fancy("Staff") };

const CATS = Object.fromEntries(Object.entries(CATS0).map(([k, v]) => [k, catName(v)]));
for (const p of PLAN) p.name = chan(p.name);

/** Kanalname → Schlüssel (funktioniert auch mit Schreibschrift, Emojis und Trennzeichen) */
export function detectKey(rawName) {
  if (!isOwnName(rawName)) return null; // Sicher-Modus: nur Kanäle mit Vorsilbe „1“
  rawName = stripPrefix(String(rawName).replace(/ℹ/g, "")); // ℹ️ würde beim Normalisieren sonst zu „i“
  const n = rawName.normalize("NFKC").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
  let m;
  if ((m = n.match(/^gruppe([a-n])ergebnisse$/)) || (m = n.match(/^([a-n])ergebnisse$/))) return "r" + m[1].toUpperCase();
  if ((m = n.match(/^gruppe([a-n])info$/))) return "i" + m[1].toUpperCase();
  if ((m = n.match(/^gruppe([a-n])$/))) return "g" + m[1].toUpperCase();
  // K.-o.-Runden: „1⁄32-Finale“ → 132finale usw. (alte „1/16“-Kanäle bleiben stehen, werden aber nicht mehr benutzt)
  const KOK = { turnierbaum: "ko", "132finale": "ko32", "132ergebnisse": "kr32", "18finale": "ko16", "18ergebnisse": "kr16", "14finale": "ko8", "14ergebnisse": "kr8", halbfinale: "ko4", halbfinaleergebnisse: "kr4", finale: "ko2", finaleergebnisse: "kr2", spielumplatz3: "ko3", platz3ergebnisse: "kr3" };
  if (KOK[n]) return KOK[n];
  if (n.includes("koergebnisse")) return "kor";
  if (n.includes("kophase")) return "ko";
  // „Anmeldung-Freitag“ / „Anmeldung-Samstag“ → eigener Anmelde-Kanal pro Cup-Tag
  const sd = DAYS.findIndex((d) => n === "anmeldung" + d.toLowerCase());
  if (sd >= 0) return "signup" + (sd + 1);
  const day = DAYS.findIndex((d) => n === d.toLowerCase());
  if (day >= 0) return "day" + (day + 1);
  const map = [["einladungslink", "invite"], ["anmeldungspecial", "signupx"], ["spielerchat", "pchat"], ["aushilfegesucht", "mkhelp"], ["spielersuche", "mkplayers"], ["freundschaftsspiele", "mkfriendly"], ["aushilfesucht", "mkoffer"], ["vereinssuche", "mkclub"], ["ticketarchiv", "tkarchiv"], ["alltime", "alltime"], ["modlog", "modlog"], ["botlog", "botlog"], ["auditlog", "auditlog"], ["teamlog", "teamlog"], ["vmchat", "vmchat"], ["vminfos", "vminfo"], ["vmblacklist", "vmblack"], ["feedback", "feedback"], ["streams", "streams"], ["adminpanel", "adminpanel"], ["eastatus", "eastatus"], ["eaabbrueche", "eaabort"], ["anmeldung", "signup"], ["adminchat", "adminchat"], ["support", "support"], ["teamofthetournament", "tott"], ["tott", "tott"], ["willkommen", "welcome"], ["tschuess", "goodbye"], ["abschied", "goodbye"], ["rollenauswahl", "roles"], ["benachrichtigung", "notify"], ["regelwerk", "rules"], ["premium", "premium"], ["registrieren", "reg"], ["meinemannschaft", "team"], ["mannschaftsuebersicht", "over"], ["livespielplan", "live"], ["halloffame", "hof"], ["sperrliste", "ban"], ["teamsperren", "banteam"], ["spielersperren", "ban"], ["turnierleitung", "log"]];
  for (const [kw, key] of map) if (n.includes(kw)) return key;
  if (n.includes("statistiken") && !n.includes("team")) return "playerstats";
  if (n === "regeln") return "rules";
  if (n === "admin") return "admin";
  return null;
}

/** Rechte je Profil (Bot ist Admin und sieht ohnehin alles) */
export function overwrites(prof, roles) {
  const base = overwrites0(prof, roles);
  if (prof === "entry" || !roles.owner) return base;
  return [...base.filter((o) => o.id !== roles.owner), { id: roles.owner, type: 0, allow: bits(P.VIEW, P.HISTORY, P.SEND, P.FILES), deny: "0" }];
}
function overwrites0(prof, roles) {
  const everyone = G();
  const ro = { id: everyone, type: 0, allow: bits(P.VIEW, P.HISTORY), deny: bits(P.SEND) };
  const hide = { id: everyone, type: 0, allow: "0", deny: bits(P.VIEW) };
  const see = (id, ...extra) => (id ? { id, type: 0, allow: bits(P.VIEW, P.HISTORY, ...extra), deny: "0" } : null);
  const seeRO = (id) => (id ? { id, type: 0, allow: bits(P.VIEW, P.HISTORY), deny: bits(P.SEND) } : null);
  const lead = see(roles.turnierleitung, P.SEND, P.FILES);
  // Eingang: Willkommen, Regelwerk, Rollenauswahl – sieht jeder, auch ohne Rolle
  if (prof === "entry") return [ro];
  if (prof === "public") prof = "members"; // Team-Statistiken usw. erst mit Rolle
  // Alles andere: erst mit Rolle Spieler oder Manager (Staff sieht immer mit)
  if (prof === "members") return [hide, seeRO(roles.spieler), seeRO(roles.manager), seeRO(roles.gruppenleiter), lead].filter(Boolean);
  if (prof === "managers") return [hide, seeRO(roles.manager), seeRO(roles.gruppenleiter), lead].filter(Boolean);
  // Transfermarkt: nur lesen + mit Emojis reagieren (kein Schreiben, keine Threads)
  const seeReact = (id) => (id ? { id, type: 0, allow: bits(P.VIEW, P.HISTORY, P.REACT), deny: bits(P.SEND, P.PUB_THREADS, P.PRIV_THREADS, P.SEND_THREADS) } : null);
  if (prof === "vmpost") return [hide, see(roles.manager, P.SEND, P.FILES, P.REACT), seeReact(roles.spieler), seeReact(roles.gruppenleiter), lead].filter(Boolean);
  if (prof === "vmtalk") return [hide, see(roles.manager, P.SEND, P.FILES, P.REACT), lead].filter(Boolean);
  if (prof === "allpost") return [hide, see(roles.spieler, P.SEND, P.FILES, P.REACT), see(roles.gruppenleiter, P.SEND, P.FILES, P.REACT), see(roles.manager, P.SEND, P.FILES, P.REACT), lead].filter(Boolean);
  if (prof === "playerpost") return [hide, see(roles.spieler, P.SEND, P.FILES, P.REACT), see(roles.gruppenleiter, P.SEND, P.FILES, P.REACT), seeReact(roles.manager), lead].filter(Boolean);
  if (prof === "vmonly") return [hide, seeRO(roles.manager), lead].filter(Boolean); // z. B. Premium: nur VMs
  // VM-Abteilung: VM + Co-VM (Rolle Manager)
  if (prof === "memberschat") return [hide, see(roles.spieler, P.SEND, P.FILES), see(roles.manager, P.SEND, P.FILES), see(roles.gruppenleiter, P.SEND, P.FILES), lead].filter(Boolean);
  // VM-Bereich: nur wer von der Turnierleitung freigegeben wurde (Rolle „VM-Bereich“, sonst wie früher Manager)
  if (prof === "vmchat") return [hide, see(roles.vmarea || roles.manager, P.SEND, P.FILES), lead].filter(Boolean);
  if (prof === "vminfo") return [hide, seeRO(roles.vmarea || roles.manager), lead].filter(Boolean);
  if (prof === "staff") return [hide, lead].filter(Boolean);
  if (prof === "adminchat") return [hide, lead].filter(Boolean); // Turnierleitung (+ Owner, Server-Admins)
  if (prof === "admins") return [hide]; // nur Server-Admins (sehen ohnehin alles) und der Bot
  if (prof === "archive") return [hide, seeRO(roles.turnierleitung)].filter(Boolean); // Ticket-Archiv: nur Turnierleitung, nur lesen
  if (prof.startsWith("groupinfo:")) return [hide, seeRO(roles.groups?.[prof.slice(10)]), lead].filter(Boolean);
  if (prof.startsWith("group:")) return [hide, see(roles.groups?.[prof.slice(6)], P.SEND), lead].filter(Boolean);
  if (prof.startsWith("groupres:")) return [hide, see(roles.groups?.[prof.slice(9)], P.SEND, P.FILES), lead].filter(Boolean);
  if (prof === "ko") return [hide, see(roles.koPhase, P.SEND), ...ROUND_ROLES.map((r) => see(roles.rounds?.[r], P.SEND)), lead].filter(Boolean);
  if (prof.startsWith("koround:") || prof.startsWith("koroundres:")) {
    const size = Number(prof.split(":")[1]), res = prof.startsWith("koroundres:");
    const names = size === 3 ? ["Spiel um Platz 3"] : [KO_NAME[size]];
    return [hide, ...names.map((r) => (res ? see(roles.rounds?.[r], P.SEND, P.FILES) : see(roles.rounds?.[r], P.SEND))), lead].filter(Boolean);
  }
  if (prof === "kores") return [hide, see(roles.koPhase, P.SEND, P.FILES), ...ROUND_ROLES.map((r) => see(roles.rounds?.[r], P.SEND, P.FILES)), lead].filter(Boolean);
  return [];
}

/**
 * Server abschließen: Ohne Rolle sieht man NUR Willkommen, Regelwerk und Rollenauswahl.
 * @everyone verliert „Kanäle ansehen“ serverweit; Spieler, Manager und Staff bekommen es über ihre Rolle.
 * So sind auch alle anderen Kanäle des Servers (nicht nur die vom Bot) erst mit Rolle sichtbar.
 */
export async function lockServer(roles) {
  if (SAFE) return { everyone: false, roles: [], skipped: true }; // Sicher-Modus: Server-Rechte nie ändern
  const all = (await discord(`/guilds/${G()}/roles`)) || [];
  const byId = Object.fromEntries(all.map((r) => [r.id, r]));
  const VIEW = 1n << 10n, HIST = 1n << 16n;
  const res = { everyone: false, roles: [] };
  const ev = byId[G()];
  if (ev && (BigInt(ev.permissions) & VIEW)) { await discord(`/guilds/${G()}/roles/${G()}`, "PATCH", { permissions: String(BigInt(ev.permissions) & ~VIEW) }); res.everyone = true; }
  for (const id of [roles.spieler, roles.manager, roles.turnierleitung].filter(Boolean)) {
    const r = byId[id]; if (!r) continue;
    const want = BigInt(r.permissions) | VIEW | HIST;
    if (want !== BigInt(r.permissions)) { await discord(`/guilds/${G()}/roles/${id}`, "PATCH", { permissions: String(want) }); res.roles.push(r.name); }
  }
  return res;
}

/** Rolle so weit nach oben schieben, wie der Bot darf (direkt unter die oberste Bot-Rolle) */
async function moveRoleToTop(roleId) {
  const all = (await getRoles()) || [];
  const me = await discord(`/guilds/${G()}/members/${process.env.DISCORD_APP_ID}`);
  const botTop = Math.max(0, ...all.filter((r) => me?.roles?.includes(r.id)).map((r) => r.position));
  if (!botTop) return;
  // alle Rollen unter dem Bot neu durchnummerieren: die Rolle zuerst, der Rest in alter Reihenfolge darunter
  const below = all.filter((r) => r.position < botTop && r.position > 0 && r.id !== roleId && !r.managed).sort((x, y) => y.position - x.position);
  const order = [roleId, ...below.map((r) => r.id)];
  await discord(`/guilds/${G()}/roles`, "PATCH", order.map((id, k) => ({ id, position: botTop - 1 - k })));
}

/** Rollen verknüpfen bzw. anlegen */
export async function setupRoles() {
  const existing = (await getRoles()) || [];
  const find = async (n0, color) => { const n = roleName(n0); const r = existing.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (r) return r.id; const c = await createRole(n, color); return c?.id ?? null; };
  // 👑 Owner: wird nur angelegt (vergeben wird von Hand), steht ganz oben in der Mitgliederliste
  const ownerExisted = existing.some((x) => x.name.toLowerCase() === roleName("Owner").toLowerCase());
  const owner = await find("Owner", 0xf1c40f);
  if (owner && !ownerExisted) await moveRoleToTop(owner).catch(() => {});
  const roles = { owner, turnierleitung: await find("Turnierleitung", 0xc9a227), manager: await find("Manager", 0x2f6fdc), spieler: await find("Spieler", 0x4a8a5c), groups: {}, rounds: {} };
  roles.gruppenleiter = await find("Gruppenleiter", 0x8e44ad);
  for (const g of GROUP_NAMES) roles.groups[g] = await find(`Gruppe ${g}`, 0x3ba55c);
  const rc = { "1/32-Finale": 0x1abc9c, "1/8-Finale": 0x3c9ad6, "1/4-Finale": 0x5865f2, Halbfinale: 0x9b59b6, Finale: 0xc9a227, "Spiel um Platz 3": 0xb5763a };
  // Alte Rundennamen (z. B. „1 Achtelfinale“) in die neuen umbenennen statt doppelt anzulegen – nur eigene Rollen
  for (const [oldN, newN] of Object.entries(OLD_ROUND_NAMES)) {
    const o = existing.find((x) => x.name.toLowerCase() === roleName(oldN).toLowerCase());
    if (!o || existing.some((x) => x.name.toLowerCase() === roleName(newN).toLowerCase())) continue;
    const ok = await discord(`/guilds/${G()}/roles/${o.id}`, "PATCH", { name: roleName(newN) });
    if (ok) o.name = roleName(newN);
  }
  for (const r of ROUND_ROLES) roles.rounds[r] = await find(r, rc[r]);
  // Gemeinsame Rolle für alle Teams in der K.-o.-Phase („KO Phase“, „KO-Phase“ … werden erkannt)
  const norm = (n) => n.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
  roles.koPhase = existing.find((x) => isOwnName(x.name) && norm(stripPrefix(x.name)) === "kophase")?.id ?? (await createRole(roleName("KO Phase"), 0x3c9ad6))?.id ?? null;
  await mutate("config", (c) => { c.roles = roles; }, { initial: { channels: {}, roles: {} } });
  return roles;
}

/** Hauptfunktion: plant alles und stellt die Aufträge in die Warteschlange */
export async function setupAll({ create = true, perms = true, kickoff = "21:00" } = {}) {
  const roles = await setupRoles();
  const all = (await discord(`/guilds/${G()}/channels`)) || [];
  const text = all.filter((c) => c.type === 0 || c.type === 5);
  const found = {};
  for (const c of text) { const k = detectKey(c.name); if (k && !found[k]) found[k] = c.id; }

  // Gefundene Kanäle sofort verknüpfen
  await mutate("config", (cfg) => {
    cfg.channels = cfg.channels || {};
    for (const [k, id] of Object.entries(found)) if (!k.startsWith("day")) cfg.channels[k] = id;
  }, { initial: { channels: {}, roles: {} } });

  const jobs = [];
  const missing = PLAN.filter((p) => !found[p.key]);
  if (create && missing.length) {
    const cats = all.filter((c) => c.type === 4);
    for (const catKey of [...new Set(missing.map((m) => m.cat))]) {
      const existing = cats.find((c) => c.name.normalize("NFKC").toLowerCase() === CATS[catKey].normalize("NFKC").toLowerCase());
      jobs.push(existing ? { k: "catknown", cat: catKey, id: existing.id } : { k: "cat", cat: catKey, name: CATS[catKey] });
    }
    for (const m of missing) jobs.push({ k: "chan", key: m.key, name: m.name, cat: m.cat, prof: m.prof, day: m.day });
  }
  if (perms) for (const p of PLAN) if (found[p.key]) jobs.push({ k: "perm", ch: found[p.key], prof: p.prof });
  // Wochenplan für gefundene Tageskanäle
  const ko = parseTime(kickoff) || "21:00";
  jobs.push({ k: "panels" });
  await mutate("setupjobs", (q) => { q.list = jobs; q.kickoff = ko; q.cats = {}; q.done = 0; q.total = jobs.length; }, { initial: {} });
  let lock = null;
  if (perms) lock = await lockServer(roles).catch((e) => ({ err: e.message }));
  return { roles, found, missing: create ? missing : [], perms, total: jobs.length, lock };
}

/** Alle Kanalnamen des Servers in die fette Schrift umstellen (Kategorien und Ticket-Kanäle bleiben) */
export async function setupRename() {
  const all = (await discord(`/guilds/${G()}/channels`)) || [];
  const jobs = all
    .filter((c) => [0, 2, 5, 13, 15].includes(c.type) && !/^ticket-/i.test(c.name) && isOwnName(c.name))
    .map((c) => ({ k: "rename", ch: c.id, name: SAFE ? chan(toBold(stripPrefix(c.name).replace(/^・/, ""))) : toBold(c.name), old: c.name }))
    .filter((j) => j.name !== j.old);
  await mutate("setupjobs", (q) => { q.list = [...(q.list || []), ...jobs]; q.cats ||= {}; q.done = q.done || 0; q.total = (q.total || 0) + jobs.length; }, { initial: {} });
  return jobs.length;
}

/** Nur die Rechte aller verknüpften Kanäle neu setzen (ohne Kanäle anzulegen oder den Wochenplan zu ändern) */
export async function setupPerms() {
  const cfg = await getConfig();
  const plan = await get("zeitplan") || {};
  const jobs = [];
  for (const p of PLAN) {
    const ch = p.day ? plan[p.day]?.channelId : cfg.channels?.[p.key];
    if (ch) jobs.push({ k: "perm", ch, prof: p.prof });
  }
  await mutate("setupjobs", (q) => { q.list = [...(q.list || []), ...jobs]; q.cats ||= {}; q.done = q.done || 0; q.total = (q.total || 0) + jobs.length; }, { initial: {} });
  return jobs.length;
}

/** Aufträge abarbeiten (vom Befehl und danach jede Minute vom Timer) */
export async function processSetupJobs(budgetMs = 8000) {
  const deadline = Date.now() + budgetMs;
  const { refreshRulesPanel, refreshRolesPanel, refreshRegPanel, refreshTeamPanel, refreshOverview, refreshPremiumPanel } = await import("./flow.mjs");
  const { refreshBanPanel } = await import("./bans.mjs");
  while (Date.now() < deadline - 1500) {
    const q = await get("setupjobs");
    const job = q?.list?.[0];
    if (!job) return;
    const cfg = await getConfig();
    let ok = true;
    if (job.k === "catknown") await mutate("setupjobs", (x) => { x.cats[job.cat] = job.id; });
    if (job.k === "cat") {
      const c = await discord(`/guilds/${G()}/channels`, "POST", { name: job.name, type: 4 });
      ok = !!c; if (c) await mutate("setupjobs", (x) => { x.cats[job.cat] = c.id; });
    }
    if (job.k === "chan") {
      const c = await discord(`/guilds/${G()}/channels`, "POST", { name: job.name, type: 0, parent_id: q.cats?.[job.cat] || undefined, permission_overwrites: overwrites(job.prof, cfg.roles || {}) });
      ok = !!c;
      if (c && !job.day) await mutate("config", (x) => { x.channels[job.key] = c.id; });
      if (c && job.day) await setDay(job.day, c.id, q.kickoff || "21:00");
    }
    if ((job.k === "perm" || job.k === "rename") && !(await isOwnChannel(job.ch))) { await mutate("setupjobs", (x) => { x.list.shift(); x.done = (x.done || 0) + 1; }); continue; } // Sicher-Modus
    if (job.k === "perm") {
      for (const o of overwrites(job.prof, cfg.roles || {})) {
        const r = await discord(`/channels/${job.ch}/permissions/${o.id}`, "PUT", { type: o.type, allow: o.allow, deny: o.deny });
        if (!r) ok = false;
      }
    }
    if (job.k === "zeit") await setDay(job.day, job.ch, job.kickoff);
    if (job.k === "rename") ok = !!(await discord(`/channels/${job.ch}`, "PATCH", { name: job.name }, { reason: "Schrift vereinheitlicht" }));
    if (job.k === "panels") {
      await refreshRulesPanel(); await refreshRolesPanel(); await refreshRegPanel(); await refreshTeamPanel(); await refreshOverview(); await refreshBanPanel(); await refreshPremiumPanel();
      { const S = await import("./support.mjs"); await S.refreshTicketPanel(); }
      await (await import("./flow.mjs")).refreshAdminPanel();
      await (await import("./alltime.mjs")).ensureAllTime().catch((e) => console.error("All-Time:", e)); // sonst nur 1x pro Tag
      await (await import("./flow.mjs")).refreshStreams().catch((e) => console.error("Streams:", e));
      { const GI = await import("./groupinfo.mjs"); await GI.refreshTLPanel().catch((e) => console.error("Turnierleitung-Panel:", e)); }
      await (await import("./playerstats.mjs")).refreshPlayerBoards().catch((e) => console.error("Statistiken:", e));
    }
    await mutate("setupjobs", (x) => {
      const j = x.list[0];
      if (!j) return;
      j.tries = (j.tries || 0) + 1;
      if (ok || j.tries >= 3) { x.list.shift(); x.done = (x.done || 0) + 1; }
      else x.list.push(x.list.shift());
    });
  }
}

async function setDay(day, ch, kickoff) {
  const k = parseTime(kickoff) || "21:00";
  const post = toMinutes(k) - 60 > toMinutes("12:00") ? "12:00" : "08:00";
  await mutate("zeitplan", (p) => { const old = p[day]; if (old?.channelId === ch) return; /* schon eingestellt → Anpfiff, Uhrzeit und Name bleiben */ p[day] = { channelId: ch, kickoff: k, post, name: "Bomber Cup", lastPosted: old?.channelId === ch ? old.lastPosted ?? null : null }; }, { initial: {} });
}

export async function setupProgress() {
  const q = await get("setupjobs");
  return q ? { done: q.done || 0, total: q.total || 0, left: q.list?.length || 0 } : null;
}

export { PLAN, CHANNEL_TYPES };

/**
 * Zurücksetzen.
 * scope "setup": Kanal-Verknüpfungen, Rollen-Verknüpfungen, Wochenplan, Panels (Posts werden gelöscht)
 * scope "all":   zusätzlich Vereine, Sperren, Regel-Bestätigungen, Turniere, Statistiken
 * Discord-Kanäle und -Rollen selbst bleiben bestehen.
 */
export async function resetBot(scope = "setup") {
  if (scope === "stats") {
    await del("stats");
    await mutate("clubs", (cl) => { for (const c of Object.values(cl)) { c.cups = 0; c.titles = 0; } }, { initial: {} });
    const TR = await import("./trophies.mjs");
    await TR.refreshTrophyPanel();
    const F = await import("./flow.mjs");
    await F.refreshOverview();
    return { deleted: 0, scope, nicks: 0 };
  }
  const cfg = await getConfig();
  const panels = (await get("panels")) || {};
  const ch = cfg.channels || {};
  const msgs = [[ch.reg, panels.reg], [ch.team, panels.team], [ch.rules, panels.rules], [ch.roles, panels.roles], [ch.ban, panels.ban], [ch.banteam, panels.banteam], [ch.log, panels.tlmsg], [ch.trophy, panels.trophy], [ch.support, panels.ticket], ...(panels.over || []).map((id) => [ch.over, id])];
  let deleted = 0;
  for (const [c, id] of msgs) if (c && id && (await deleteMessage(c, id))) deleted++;
  for (const k of ["config", "panels", "zeitplan", "setupjobs"]) await del(k);
  const res = { deleted, scope, nicks: 0 };
  if (scope === "all") {
    const clubs = (await get("clubs")) || {};
    const { setNick } = await import("./names.mjs");
    const started = Date.now();
    for (const c of Object.values(clubs)) {
      if (Date.now() - started > 12000) break; // Zeitlimit – restliche Spitznamen bleiben
      if (c.manager && (await setNick(c.manager, c.managerOrigNick ?? null))) res.nicks++;
      for (const x of coList(c)) if (await setNick(x.id, x.orig ?? null)) res.nicks++;
    }
    for (const k of ["clubs", "stats", "bans", "rules", "mreq", "managers", "knownMembers", "rolequeue", "autodelete", "daily", "active"]) await del(k);
    for (const k of await keys("t:")) await del(k);
  }
  return res;
}
