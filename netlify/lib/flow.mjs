// Abläufe mit Discord-Auswirkungen: Posts, Rollen, Phasenwechsel.
import { coList, coIds, isCo, setCos, leadIds, isLead } from "./co.mjs";
import { get, set, del, mutate, keys, getConfig, getClubs, tKey } from "./store.mjs";
import { sendMessage, editMessage, upsertMessage, sendWithFile, deleteMessage, messageExists } from "./discord.mjs";
import { enqueue } from "./roles.mjs";
import * as T from "./tournament.mjs";
import * as V from "./views.mjs";
import { DAYS, ROUND_ROLES, RULES_VERSION, CLUBS, flagOf, isFreilos, COLOR } from "./data.mjs";
import { viennaParts, viennaAt, shortDate, todayKey } from "./time.mjs";
import { setNick, nickFor } from "./names.mjs";
import { scheduleCleanup, purgeExcept } from "./cleanup.mjs";
import { botLog } from "./botlog.mjs";

// ---------- Hilfen ----------
export function clubOfUser(clubs, uid) {
  for (const [name, c] of Object.entries(clubs)) {
    if (c.manager === uid) return { club: name, role: "manager", data: c };
    if (isCo(c, uid)) return { club: name, role: "co", data: c };
  }
  return null;
}
// Turnier-Mitglieder eines Teams (Rollen, Pings, Sperren): VM, Co-VM und Gruppenleiter
import { holdDraw } from "./manualdraw.mjs";
export const membersOf = (clubs, name) => [clubs[name]?.manager, ...coIds(clubs[name]), ...leadIds(clubs[name])].filter(Boolean);
/** Wie clubOfUser, aber auch Gruppenleiter (für Check-in und Ergebnisse) */
export function clubOfMember(clubs, uid) {
  const m = clubOfUser(clubs, uid);
  if (m) return m;
  for (const [name, c] of Object.entries(clubs)) if (isLead(c, uid)) return { club: name, role: "lead", data: c };
  return null;
}

async function panels() { return (await get("panels")) || { over: [] }; }
async function savePanel(key, val) { await mutate("panels", (p) => { p[key] = val; }, { initial: { over: [] } }); }

// ---------- Dauerhafte Panels ----------
export async function refreshRegPanel() {
  const cfg = await getConfig(); if (!cfg.channels.reg) return;
  const p = await panels(), clubs = await getClubs();
  const id = await upsertMessage(cfg.channels.reg, p.reg, V.regPanel(clubs));
  if (id && id !== p.reg) { await savePanel("reg", id); }
}
/** 💎 Premium-Kanal: Infos zu Premium-Teams (Banner + Text, DE/EN/TR) */
export async function refreshPremiumPanel() {
  const cfg = await getConfig(); if (!cfg.channels.premium) return;
  const p = await panels();
  const id = await upsertMessage(cfg.channels.premium, p.premium, V.premiumPanel());
  if (id && id !== p.premium) await savePanel("premium", id);
}
export async function refreshTeamPanel() {
  const cfg = await getConfig(); if (!cfg.channels.team) return;
  const p = await panels();
  const id = await upsertMessage(cfg.channels.team, p.team, V.teamPanel());
  if (id && id !== p.team) { await savePanel("team", id); }
}
const overviewNames = async (clubs) => (await import("./namecache.mjs")).memberNames([...new Set(Object.values(clubs).flatMap((c) => [c.manager, coIds(c)[0]]).filter(Boolean))]).catch(() => new Map());
let overJob = Promise.resolve();
/** Mannschaftsübersicht: [Verzeichnis, Seite 1, Seite 2 …]. Nur geänderte Seiten werden neu geschrieben (panels.overSig = letzter Inhalt je Nachricht). */
async function drawOverview(ch, force) {
  const { createHash } = await import("node:crypto"), sig = (m) => createHash("sha1").update(JSON.stringify(m)).digest("hex").slice(0, 12);
  const clubs = await getClubs(), { head, pages } = V.overviewPages(clubs, await overviewNames(clubs)), p = await panels();
  const old = p.over || [], olds = force ? [] : p.overSig || [], ids = [], sigs = [];
  const put = async (k, msg) => { const s = sig(msg); if (old[k] && olds[k] === s) { ids[k] = old[k]; sigs[k] = s; return; } ids[k] = await upsertMessage(ch, old[k], msg); sigs[k] = ids[k] ? s : null; };
  if (!old[0]) { ids[0] = await upsertMessage(ch, null, head()); old[0] = ids[0]; } // Verzeichnis muss oben stehen, Links kommen danach
  for (const [k, x] of pages.entries()) await put(k + 1, x.msg);
  const links = {}; for (const [k, x] of pages.entries()) if (!links[x.letter] && ids[k + 1]) links[x.letter] = `https://discord.com/channels/${process.env.DISCORD_GUILD_ID}/${ch}/${ids[k + 1]}`;
  await put(0, head(links));
  for (const x of old.slice(pages.length + 1)) if (x) await deleteMessage(ch, x).catch(() => {}); // überzählige alte Nachrichten weg
  if (JSON.stringify([ids, sigs]) !== JSON.stringify([p.over, p.overSig])) await mutate("panels", (x) => { x.over = ids; x.overSig = sigs; }, { initial: { over: [] } });
}
export async function refreshOverview({ force = false } = {}) {
  const cfg = await getConfig(); if (!cfg.channels.over) return;
  // Mehrere Änderungen gleichzeitig (z. B. zwei neue Teams): nacheinander, jeder Lauf liest den neuesten Stand
  await (overJob = overJob.catch(() => {}).then(() => drawOverview(cfg.channels.over, force)));
  await refreshTeamStats().catch((e) => console.error("Team-Statistik:", e?.message || e));
  await refreshEaLinks().catch((e) => console.error("EA-Verknüpfungen:", e?.message || e));
  await refreshStreams().catch((e) => console.error("Streams:", e?.message || e));
}

/** 🎥 Kanal „Streams“: alle Teams mit Stream-Link (aus der Teamzentrale), automatisch aktuell */
let streamJob = Promise.resolve();
export const refreshStreams = () => (streamJob = streamJob.catch(() => {}).then(drawStreams)); // nacheinander, sonst postet der Bot doppelt
async function drawStreams() {
  const cfg = await getConfig(); if (!cfg.channels.streams) return;
  const clubs = await getClubs(), { streamInfo } = await import("./stream.mjs");
  const lv = (await (await import("./live.mjs")).liveState()).live || {};
  const list = Object.keys(clubs).sort((a, b) => a.localeCompare(b, "de")).map((n) => ({ n, s: streamInfo(clubs[n].stream), vm: clubs[n].manager })).filter((x) => x.s)
    .map((x) => ({ ...x, on: !!lv[x.s.url]?.live, since: lv[x.s.url]?.since || 0 }));
  // 🟢 Wer gerade live ist, steht oben (am längsten live zuerst), danach alle anderen in 🔴
  const onl = list.filter((x) => x.on).sort((a, b) => a.since - b.since), off = list.filter((x) => !x.on);
  const line = (x) => `${x.on ? "🟢" : "🔴"} **${V.esc(x.n)}** · [${x.s.name}](${x.s.url}) · <@${x.vm}>${x.on ? ` · **LIVE** seit <t:${Math.floor(x.since / 1000)}:R>` : ""}`;
  const lines = [...(onl.length ? [`### 🟢 Jetzt live · ${onl.length}`, ...onl.map(line), ""] : []), ...(onl.length && off.length ? ["### Offline"] : []), ...off.map(line)];
  // Eine Nachricht fasst nur 4096 Zeichen → auf mehrere verteilen, getrennt wird nur zwischen zwei Teams
  const intro = list.length ? `**${list.length}** ${list.length === 1 ? "Team streamt" : "Teams streamen"} – reinschauen und anfeuern!\n` : "_Noch kein Team hat einen Stream-Link hinterlegt._";
  const parts = [[intro]];
  for (const l of lines) { if (parts.at(-1).join("\n").length + l.length > 3700) parts.push([]); parts.at(-1).push(l); }
  const color = onl.length ? 0x2ecc71 : COLOR, last = parts.length - 1;
  const msgs = parts.map((x, k) => ({ allowed_mentions: { parse: [] }, embeds: [{ color, ...(k ? {} : { title: "🎥 STREAMS · BOMBER CUP" }), description: x.join("\n").trim() + (k === last ? "\n\n-# Eigenen Stream eintragen: **Teamzentrale → 📺 Stream-Link** (Twitch, YouTube, Kick, TikTok)" : ""), footer: { text: `${last ? `Seite ${k + 1} von ${last + 1} · ` : ""}Aktualisiert sich automatisch` } }] }));
  const p = await panels(), ch = cfg.channels.streams, old = [p.streams, ...(p.streamsMore || [])], olds = p.streamsSig || [], ids = [], sigs = [];
  for (const [k, m] of msgs.entries()) { // nur geänderte Nachrichten neu schreiben
    const sig = JSON.stringify(m);
    if (old[k] && olds[k] === sig) { ids[k] = old[k]; sigs[k] = sig; continue; }
    const id = await upsertMessage(ch, old[k], m);
    ids[k] = id || old[k] || null; sigs[k] = id ? sig : null;
  }
  for (const x of old.slice(msgs.length)) if (x) await deleteMessage(ch, x).catch(() => {}); // Liste kürzer geworden
  if (JSON.stringify([ids, sigs]) !== JSON.stringify([old, olds])) await mutate("panels", (x) => { x.streams = ids[0]; x.streamsMore = ids.slice(1); x.streamsSig = sigs; }, { initial: { over: [] } });
}

/** ⚙️ Admin-Panel im Admin-Kanal posten bzw. aktualisieren (Status des aktuellen Cups).
 *  Nur EIN Panel: Schlägt das Bearbeiten fehl (z. B. kurz zu viele Anfragen), wird nur neu gepostet,
 *  wenn die alte Nachricht wirklich gelöscht ist. Ändert sich nichts, wird nichts geschickt. */
export async function refreshAdminPanel({ force = false } = {}) {
  const cfg = await getConfig(); const ch = cfg.channels.adminpanel || cfg.channels.admin; if (!ch) return;
  const payload = (await import("./adminpanel.mjs")).adminPanel(await currentCup(), await allTournaments(), cfg.koChoice || 0);
  const hash = JSON.stringify(payload).length + ":" + JSON.stringify(payload).slice(0, 400);
  const p = await panels();
  if (!force && p.adminpanel && p.adminpanelHash === hash) return;
  const { editMessage, discord } = await import("./discord.mjs");
  if (p.adminpanel) {
    if (await editMessage(ch, p.adminpanel, payload)) { await savePanel("adminpanelHash", hash); return; }
    const still = await discord(`/channels/${ch}/messages/${p.adminpanel}`).catch(() => null);
    if (still?.id) return; // existiert noch → beim nächsten Mal wieder versuchen, NICHT doppelt posten
  }
  // Sperre gegen gleichzeitiges Posten
  const { result: mine } = await mutate("panels", (x) => { if (x.adminpanelLock && Date.now() - x.adminpanelLock < 30000) return false; x.adminpanelLock = Date.now(); return true; }, { initial: { over: [] } });
  if (!mine) return;
  const m = await sendMessage(ch, payload);
  await mutate("panels", (x) => { if (m?.id) { x.adminpanel = m.id; x.adminpanelHash = hash; } x.adminpanelLock = 0; }, { initial: { over: [] } });
}

/** Nachricht, die nach ein paar Sekunden wieder verschwindet (Ergebnis-Bestätigungen) */
export async function sendTemp(ch, payload, ms = 5000) {
  const m = await sendMessage(ch, payload);
  if (!m?.id) return m;
  await mutate("tempdel", (l) => { l.push({ ch, id: m.id, at: Date.now() + ms }); }, { initial: [] });
  const { deleteMessage } = await import("./discord.mjs");
  setTimeout(() => deleteMessage(ch, m.id).catch(() => {}), ms); // klappt meistens sofort; sonst räumt der Minuten-Timer auf
  return m;
}
export async function runTempDeletes() {
  const { deleteMessage } = await import("./discord.mjs");
  const list = (await get("tempdel")) || [];
  const due = list.filter((x) => x.at <= Date.now()).slice(0, 20); // höchstens 20 pro Minute, damit der Takt (Freigabe, Freilos) nie wartet
  if (!due.length) return;
  const ids = new Set(due.map((x) => x.id));
  await mutate("tempdel", (l) => { for (let i = l.length - 1; i >= 0; i--) if (ids.has(l[i].id)) l.splice(i, 1); }, { initial: [] }); // Liste direkt ändern – ein neues Array würde nicht gespeichert
  for (const x of due) await deleteMessage(x.ch, x.id).catch(() => {});
}
/** Aktueller Cup: laufend, sonst die Anmeldung im Anmelde-Kanal, sonst der zuletzt beendete */
export async function currentCup() {
  const cfg = await getConfig();
  // ein laufender Test-Cup hat Vorrang (damit die Panel-Buttons ihn steuern)
  const tc = await get("testcup");
  if (tc) { const t = await get(tKey(tc)); if (t?.test && !["fertig", "abgesagt", "geloescht"].includes(t.status)) return t; }
  const act = await activeTournament();
  if (act) return act;
  // offene Anmeldungen (Freitag/Samstag): die mit dem frühesten Anpfiff zuerst
  const { signupChannels } = await import("./data.mjs");
  const list = (await Promise.all(signupChannels(cfg.channels).map((ch) => get(tKey(ch))))).filter((s) => s && !["abgesagt", "geloescht"].includes(s.status));
  list.sort((a, b) => (a.status === "anmeldung" ? 0 : 1) - (b.status === "anmeldung" ? 0 : 1) || (a.times?.kickoff || 0) - (b.times?.kickoff || 0));
  return list[0] || null;
}

/** 📊 Team-Statistiken (All-Time) als Bild – aktualisiert sich bei neuen Teams, Logos, EA-IDs und nach jedem Cup */
export async function refreshTeamStats() {
  return; // Kanal „Team-Statistiken“ ist entfernt (Wunsch Bomber Cup)
  const cfg = await getConfig(); if (!cfg.channels.teamstats) return;
  const img = await (await import("./teamstatsgfx.mjs")).teamStatsImage(await getClubs(), await get("stats"));
  const { editWithFile } = await import("./discord.mjs");
  const p = await panels(), payload = { content: "📊 **Team-Statistiken · All-Time** – aktualisiert sich automatisch" };
  const ok = p.teamstats ? await editWithFile(cfg.channels.teamstats, p.teamstats, payload, "team-statistiken.png", img) : null;
  if (!ok) { const m = await sendWithFile(cfg.channels.teamstats, payload, "team-statistiken.png", img); if (m?.id) await savePanel("teamstats", m.id); }
}

/** 🔗 EA-Verknüpfungen aller Teams (nur Staff, im Kanal EA-Status) */
export async function refreshEaLinks() {
  const cfg = await getConfig(); if (!cfg.channels.eastatus) return;
  const clubs = await getClubs(), names = Object.keys(clubs).sort((a, b) => a.localeCompare(b, "de"));
  const ok = names.filter((n) => clubs[n].eaId && clubs[n].eaVerified !== false), warn = names.filter((n) => clubs[n].eaId && clubs[n].eaVerified === false), no = names.filter((n) => !clubs[n].eaId);
  const line = (n) => `**${V.esc(n)}** · <@${clubs[n].manager}>${clubs[n].eaId ? ` · ${V.esc(clubs[n].eaName || "?")} (ID ${clubs[n].eaId})` : ""}`;
  const embeds = [
    { color: COLOR, title: "🔗 EA-VERKNÜPFUNGEN", description: `✅ **${ok.length}** verknüpft · ⚠️ **${warn.length}** nicht bestätigt · ❌ **${no.length}** ohne EA-Club-ID\n-# Ohne Verknüpfung müssen Ergebnisse gemeldet werden – ändern: Meine Mannschaft → EA-Club-ID ändern oder \`/cup-admin ea-verknüpfen\``, footer: { text: "Aktualisiert sich automatisch" } },
    ...(no.length ? [{ color: 0xff4d4d, title: `❌ Ohne EA-Club-ID (${no.length})`, description: no.map(line).join("\n").slice(0, 4000) }] : []),
    ...(warn.length ? [{ color: 0xf2c94c, title: `⚠️ Von EA nicht bestätigt (${warn.length})`, description: warn.map(line).join("\n").slice(0, 4000) }] : []),
    ...(ok.length ? [{ color: 0x2ecc71, title: `✅ Verknüpft (${ok.length})`, description: ok.map(line).join("\n").slice(0, 4000) }] : []),
  ];
  const p = await panels();
  const id = await upsertMessage(cfg.channels.eastatus, p.ealinks, { embeds, allowed_mentions: { parse: [] } });
  if (id && id !== p.ealinks) await savePanel("ealinks", id);
}

// ---------- Regelwerk (bearbeitbar über den Button „Bearbeiten“) ----------
/** Aktueller Text: gespeicherte Fassung, sonst der Standard aus data.mjs */
export async function rulesText() {
  const { RULES } = await import("./data.mjs");
  const s = await get("rulestext");
  return s ? { ...s } : { title: RULES.title, highlight: RULES.highlight || null, sections: RULES.sections.map((x) => [...x]), version: 0 };
}
export async function saveRulesText(fn) {
  const cur = await rulesText();
  fn(cur);
  await set("rulestext", cur);
  return cur;
}
/** Version, die akzeptiert sein muss (steigt, wenn alle neu bestätigen sollen) */
async function rulesVersion() { return RULES_VERSION + ((await get("rulestext"))?.version || 0); }
export async function rulesAccepted(uid) {
  const r = (await get("rules")) || {};
  return r[uid] === (await rulesVersion());
}
export async function acceptRules(uid) {
  const ver = await rulesVersion();
  const { value } = await mutate("rules", (r) => { r[uid] = ver; }, { initial: {} });
  return Object.values(value).filter((v) => v === ver).length;
}
export async function refreshRulesPanel() {
  const cfg = await getConfig(); if (!cfg.channels.rules) return;
  const p = await panels();
  const ver = await rulesVersion();
  const count = Object.values((await get("rules")) || {}).filter((v) => v === ver).length;
  const id = await upsertMessage(cfg.channels.rules, p.rules, V.rulesPanel(count, await rulesText()));
  if (id && id !== p.rules) { await savePanel("rules", id); }
}

export async function refreshRolesPanel() {
  const cfg = await getConfig(); if (!cfg.channels.roles) return;
  const p = await panels();
  const id = await upsertMessage(cfg.channels.roles, p.roles, V.rolesPanel());
  if (id && id !== p.roles) { await savePanel("roles", id); }
}

/** Verein freigeben (Verlassen, Löschen, Inaktivität, Manager-Rolle weg). Co-VM übernimmt beim Verlassen. */
export async function releaseClub(name, { transferToCo = false, reason = "" } = {}) {
  const cfg = await getConfig();
  const { result } = await mutateClubsSafe((clubs) => {
    const c = clubs[name]; if (!c) return null;
    const cos = coList(c);
    if (transferToCo && cos.length) {
      const old = { id: c.manager, orig: c.managerOrigNick ?? null };
      const next = cos[0]; // der am längsten eingetragene Co-VM wird Manager
      c.manager = next.id; c.managerBase = next.base; c.managerOrigNick = next.orig ?? null;
      setCos(c, cos.slice(1));
      return { transferred: true, old, now: c.manager, base: c.managerBase, badge: c.badge };
    }
    delete clubs[name];
    return { transferred: false, cos, manager: c.manager, managerOrig: c.managerOrigNick ?? null, colorRole: c.colorRole ?? null, data: c };
  });
  if (!result) return null;
  // Spitznamen anpassen bzw. zurücksetzen
  if (result.transferred) {
    await setNick(result.old.id, result.old.orig);
    if (result.base) await setNick(result.now, nickFor(result.base, "manager", name));
  } else {
    if (result.manager) await setNick(result.manager, result.managerOrig);
    for (const x of result.cos || []) await setNick(x.id, x.orig ?? null);
  }
  if (!result.transferred && result.cos?.length) await enqueue(result.cos.map((x) => ({ u: x.id, add: [cfg.roles.spieler], rem: [cfg.roles.manager, cfg.roles.vmarea].filter(Boolean), why: "Mannschaft aufgelöst – Co-VM entfernt" })));
  await Promise.all([refreshRegPanel(), refreshOverview()]);
  return result;
}
const mutateClubsSafe = (fn) => mutate("clubs", fn, { initial: {} });

// ---------- Turnier anlegen ----------
export async function activeTournament() {
  const ch = await get("active");
  return ch ? await get(tKey(ch)) : null;
}

export async function launchTournament({ channelId, name, times, day, date }, { replace = false } = {}) {
  const old = await get(tKey(channelId));
  // Schon eine Liste für genau diesen Cup-Tag offen? Dann nicht nochmal posten (verhindert doppelte Listen)
  if (old && old.status === "anmeldung" && old.times?.kickoff === times.kickoff && old.msgs?.panel) {
    await refreshSignup(old);
    return old;
  }
  if (old && !["fertig", "abgesagt", "geloescht"].includes(old.status)) {
    if (!replace) throw new Error("In diesem Kanal läuft bereits ein Turnier.");
    if (T.ACTIVE.includes(old.status)) throw new Error("In diesem Kanal läuft gerade noch ein Cup.");
    old.status = "geloescht";
    if (old.msgs.panel) await upsertMessage(channelId, old.msgs.panel, V.signupPanel(old, await getClubs(), await prioOf(await getClubs())));
    for (const id of old.msgs.list || []) await deleteMessage(channelId, id); // Teil 2 der alten Teamliste
  }
  // Sperre: zwei gleichzeitige Aufrufe für denselben Kanal posten nur einmal
  const lockKey = `launch:${channelId}:${times.kickoff}`;
  const { result: got } = await mutate("launchlocks", (l) => { const now = Date.now(); for (const [k, at] of Object.entries(l)) if (now - at > 10 * 60000) delete l[k]; if (l[lockKey]) return false; l[lockKey] = now; return true; }, { initial: {} });
  if (!got) { const cur = await get(tKey(channelId)); if (cur) return cur; throw new Error("Die Liste wird gerade schon gepostet."); }
  const t = T.createTournament({ channelId, name, times, day, date });
  t.koChoice = (await getConfig()).koChoice || 0;
  const msg = await sendMessage(channelId, V.signupPanel(t, await getClubs(), await prioOf(await getClubs())));
  if (!msg) {
    await mutate("launchlocks", (l) => { delete l[lockKey]; }, { initial: {} });
    throw new Error(`Ich konnte in <#${channelId}> nichts posten – fehlen dem Bot dort Rechte?`);
  }
  t.msgs.panel = msg.id;
  await set(tKey(channelId), t);
  botLog(`📝 **Neuer Cup** „${t.name}“ – Anmeldeliste in <#${channelId}> · Anpfiff <t:${Math.floor(t.times.kickoff / 1000)}:f>`);
  return t;
}

/** 💎 Vereine mit Premium-Vorrang */
async function prioOf(clubs) { try { return await (await import("./premium.mjs")).premiumClubNames(clubs); } catch { return new Set(); } }

/** Anmelde-Posts neu zeichnen. Nacheinander je Cup: melden sich zwei Teams gleichzeitig an, darf „Teil 2“ nicht doppelt gepostet werden. */
const signupJobs = new Map(); // Cup → { run: läuft gerade, next: wartet schon }
export function refreshSignup(t) {
  if (!t.msgs.panel) return Promise.resolve();
  const key = `${t.channelId}:${t.createdAt}`, job = signupJobs.get(key) || {};
  signupJobs.set(key, job);
  if (job.next) return job.next; // liest beim Start den neuesten Stand – ein wartender Lauf reicht
  const p = (job.run || Promise.resolve()).catch(() => {}).then(() => { job.run = p; job.next = null; return drawSignup(t); })
    .finally(() => { if (!job.next) signupJobs.delete(key); });
  return (job.next = p);
}
/** Spitznamen aller VMs der angemeldeten Teams */
export async function signupNames(t, clubs, opts) {
  const ids = [...new Set([...t.reg, ...(t.playing || []), ...(t.wait || [])].map((c) => clubs[c]?.manager).filter(Boolean))];
  return (await import("./namecache.mjs")).memberNames(ids, opts).catch(() => new Map());
}
async function drawSignup(t0) {
  const cur = await get(tKey(t0.channelId)), t = cur?.createdAt === t0.createdAt ? cur : t0;
  const clubs = await getClubs(), ch = t.channelId, had = t.msgs.list || [];
  const [main, ...more] = V.signupPanels(t, clubs, await prioOf(clubs), await signupNames(t, clubs));
  const id = await upsertMessage(ch, t.msgs.panel, main);
  let old = had;
  if (id && id !== t.msgs.panel) { for (const x of had) await deleteMessage(ch, x); old = []; } // Hauptpost neu → Teil 2 muss wieder darunter
  const list = [];
  for (let k = 0; k < more.length; k++) { const x = await upsertMessage(ch, old[k], more[k]); if (x) list.push(x); }
  for (const x of old.slice(more.length)) await deleteMessage(ch, x); // Teil 2 nicht mehr nötig
  if ((id && id !== t.msgs.panel) || list.join() !== had.join()) await mutate(tKey(ch), (x) => { if (x.createdAt !== t.createdAt) return; if (id) x.msgs.panel = id; x.msgs.list = list; });
}

/** Zeiten aus dem Anpfiff: Anmeldeschluss/Auslosung 60 Min. vorher, Check-in-Ende 5 Min. vorher */
// Bomber-Ablauf (bei Anpfiff 21:00): 18:30 Anmelde- und Abmeldeschluss · 19:00 Gruppenauslosung, Check-in startet · 20:00 Check-in-Ende · 21:00 Anpfiff
export const timesFromKickoff = (kickoff) => ({ close: kickoff - 150 * 60000, draw: kickoff - 120 * 60000, checkinEnd: kickoff - 60 * 60000, kickoff });
export const drawTime = (t) => t.times.draw ?? t.times.close;

/** Wochenplan: zur Posting-Zeit die Liste des Tages posten */
export async function runSchedule(now = Date.now()) {
  const v = viennaParts(now);
  const plan = (await get("zeitplan")) || {};
  const e = plan[v.weekday];
  if (!e || e.lastPosted === v.dateKey || v.hhmm < e.post) return;
  if (e.advance) return runAdvance(e, v, now);
  const { result: claimed } = await mutate("zeitplan", (p) => {
    const x = p[v.weekday]; if (!x || x.lastPosted === v.dateKey) return false;
    x.lastPosted = v.dateKey; return true;
  }, { initial: {} });
  if (!claimed) return;
  const kickoff = viennaAt(v.y, v.mo, v.d, e.kickoff);
  if (timesFromKickoff(kickoff).close < now + 2 * 60000) return; // Anmeldeschluss schon vorbei
  await launchTournament({ channelId: e.channelId, name: `${e.name} · ${DAYS[v.weekday - 1]}, ${shortDate(v.mo, v.d)}`, day: DAYS[v.weekday - 1], date: shortDate(v.mo, v.d), times: timesFromKickoff(kickoff) }, { replace: true });
}

// ---------- Auslosung ----------
export async function doDraw(channelId) {
  botLog(`🎲 **Anmeldeschluss** in <#${channelId}> – Auslosung & Check-in starten`);
  const cfg = await getConfig(), clubs = await getClubs();
  const prio = await prioOf(clubs);
  const busy = await activeTournament();
  const { value: t, result } = await mutate(tKey(channelId), (t) => {
    if (busy && busy.channelId !== channelId && T.ACTIVE.includes(busy.status)) { t.status = "abgesagt"; return { cancelled: true, busy: true }; }
    const r = T.closeAndDraw(t, prio, t.koChoice ?? cfg.koChoice ?? 0);
    if (!r.cancelled) for (const c of t.playing.concat(t.wait)) t.members[c] = membersOf(clubs, c);
    return r;
  }, { missing: "Turnier nicht gefunden." });
  await refreshSignup(t);
  // 🎯 Gruppen-Vorgabe: Ergebnis nur privat an den Admin, der sie gemacht hat
  if (t.presetBy && t.presetLog && !result.cancelled) {
    const L = t.presetLog;
    (await import("./notify.mjs")).notify(t.presetBy, { content: `🎯 **Gruppen-Vorgabe · ${t.name}**\n${L.placed.length ? L.placed.map((x) => `✅ ${x.c} → Gruppe ${x.g}`).join("\n") : "_Nichts gesetzt._"}${L.skipped.length ? "\n" + L.skipped.map((x) => `⚠️ ${x.c} (Gruppe ${x.g}): ${x.why} – normal zugelost`).join("\n") : ""}` }).catch(() => {});
  }
  if (result.cancelled) {
    await sendMessage(channelId, { content: result.busy ? "⚠️ **Der Cup fällt aus** – es läuft gerade noch ein anderer Cup." : `⚠️ **Der Cup fällt heute aus** – nur ${t.reg.length} ${t.reg.length === 1 ? "Mannschaft" : "Mannschaften"} angemeldet, mindestens 12 nötig (immer volle 6er-Gruppen).` });
    await scheduleCleanup(t);
    return t;
  }
  await set("active", channelId);
  await sendMessage(channelId, V.drawPost(t));
  // Rollen „Gruppe X“ an Manager und Co-VM
  const ops = [];
  for (const g of t.groups) for (const c of g.teams) for (const u of t.members[c] || []) ops.push({ u, add: [cfg.roles.groups?.[g.name]], why: `Auslosung: Gruppe ${g.name}` });
  await grantRoles(channelId, ops);
  // Check-in-Posts in den Gruppenkanälen
  const ids = {};
  for (const g of t.groups) {
    const ch = cfg.channels["g" + g.name];
    if (!ch) continue;
    const m = await sendMessage(ch, V.groupCheckin(t, g, cfg.roles.groups?.[g.name]));
    ids[g.name] = { checkin: m?.id ?? null, plan: null, res: null };
    if (m && t.manual?.early?.posts?.[g.name]) await deleteMessage(ch, t.manual.early.posts[g.name]).catch(() => {}); // vorläufiger Check-in-Post aus der manuellen Auslosung
    const rch = cfg.channels["r" + g.name];
    if (rch) { const rm = await sendMessage(rch, V.resultPanel(t, g)); if (rm) { ids[g.name].res = rm.id; } }
  }
  await mutate(tKey(channelId), (x) => { x.msgs.groups = ids; x.msgs.live = null; });
  // 📺 Live-Spielplan: gleich die Gruppenbilder posten (nur wenn das nicht klappt, kommt der Text)
  try { await refreshLive(await get(tKey(channelId))); } catch (e) { console.error("Live nach Auslosung:", e?.message || e); }
  return t;
}

// ---------- Check-in ----------
export async function refreshGroupCheckin(t, gName) {
  t = (await get(tKey(t.channelId))) || t; // neuester Stand – gleichzeitige Check-ins sollen sich nicht gegenseitig überschreiben
  const cfg = await getConfig();
  const g = t.groups.find((x) => x.name === gName), ch = cfg.channels["g" + gName], id = t.msgs.groups?.[gName]?.checkin;
  if (g && ch && id) await (await import("./discord.mjs")).discord(`/channels/${ch}/messages/${id}`, "PATCH", { allowed_mentions: { parse: [] }, ...V.groupCheckin(t, g, cfg.roles.groups?.[gName]) }, { maxWait: 20000 });
}

/** Nachrücker von der Warteliste einsetzen (Turnierleitung) – Rollen, Hinweise, Bilder */
export async function substituteTeam(channelId, oldC, newC, byUid) {
  const cfg = await getConfig(), clubs = await getClubs();
  const { value: t, result } = await mutate(tKey(channelId), (x) => {
    const r = T.substitute(x, oldC, newC);
    x.members[newC] = x.members[newC]?.length ? x.members[newC] : membersOf(clubs, newC);
    if (r.freilos) r.events = T.advance(x); // Freilos: Runde evtl. dadurch komplett → weiter
    return r;
  });
  if (result.freilos) return substituteFreilosEffects(t, oldC, newC, result, cfg, byUid);
  if (result.ko) return substituteKOEffects(t, oldC, newC, result, cfg, byUid);
  const g = result.group, role = cfg.roles.groups?.[g];
  if (role) {
    // Nur hinzufügen – entfernt wird erst am Turnierende (weniger Arbeit für den Bot während des Cups)
    const ops = [];
    for (const u of t.members[newC] || []) ops.push({ u, add: [role], why: `Nachrücker Gruppe ${g}` });
    await grantRoles(channelId, ops);
  }
  botLog(`🔁 **Nachrücker** Gruppe ${g}: ${newC} ersetzt ${oldC} (von <@${byUid}>)`);
  const text = `🔁 **Nachrücker in Gruppe ${g}:** ${flagOf(newC)} **${V.esc(newC)}** ersetzt ${flagOf(oldC)} ${V.esc(oldC)}.${result.reopened ? ` ${result.reopened} kampflos gewertete ${result.reopened === 1 ? "Spiel ist" : "Spiele sind"} wieder offen und ${result.reopened === 1 ? "wird" : "werden"} normal gespielt.` : ""}`;
  const gch = cfg.channels["g" + g];
  if (gch) await sendMessage(gch, { content: text, allowed_mentions: { parse: [] } });
  try {
    const { notify } = await import("./notify.mjs");
    await notify(t.members[newC] || [], { embeds: [{ color: COLOR, title: "🔁 Ihr rückt nach!", description: `**${newC}** spielt jetzt in **Gruppe ${g}** mit (${t.name}) und ersetzt ${oldC}. Schaut in euren Gruppenkanal – dort stehen eure Spiele.` }] });
  } catch (e) { console.error("Nachrücker-Hinweis:", e?.message || e); }
  await refreshSignup(t);
  if (t.status === "checkin") await refreshGroupCheckin(t, g);
  else { await refreshGroupPlan(t, g); await refreshResultPanel(t, g); }
  await refreshLive(t);
  return { ...result, text };
}

/** Nachträglich eingecheckt (nach Check-in-Ende, noch nicht ersetzt): Hinweis in der Gruppe + Plan/Ergebnisse/Live neu */
export async function refreshAfterLateCheckin(t, g, club, uid) {
  const cfg = await getConfig();
  const last = (t.lateCheckins || []).filter((x) => x.club === club).pop();
  botLog(`✅ **Nachträglich eingecheckt** Gruppe ${g}: ${club} (von <@${uid}>)${last?.reopened ? ` · ${last.reopened} Spiele wieder offen` : ""}`);
  const gch = cfg.channels["g" + g];
  if (gch) await sendMessage(gch, { content: `✅ **Nachträglich eingecheckt:** ${flagOf(club)} **${V.esc(club)}** ist doch da!${last?.reopened ? ` ${last.reopened} ${last.reopened === 1 ? "Spiel ist" : "Spiele sind"} wieder offen und werden normal gespielt.` : ""}`, allowed_mentions: { parse: [] } });
  const fresh = await get(tKey(t.channelId));
  await refreshSignup(fresh);
  await refreshGroupPlan(fresh, g); await refreshResultPanel(fresh, g);
  await refreshLive(fresh);
}

/** ↩️ Turnierleitung nimmt ein Team wieder rein (nicht eingecheckt oder durch Freilos ersetzt) */
export async function readmitTeam(channelId, club, byUid) {
  const clubs = await getClubs();
  const { value: t, result } = await mutate(tKey(channelId), (x) => {
    const r = T.readmit(x, club);
    x.members[club] = x.members[club]?.length ? x.members[club] : membersOf(clubs, club);
    return r;
  });
  const cfg = await getConfig(), g = result.group;
  await grantRoles(channelId, (t.members[club] || []).map((u) => ({ u, add: [cfg.roles.groups?.[g]], why: `Wieder dabei Gruppe ${g}` })));
  botLog(`↩️ **Wieder reingenommen** Gruppe ${g}: ${club}${result.via ? ` (statt ${result.via})` : ""} · ${result.reopened} Spiele wieder offen (von <@${byUid}>)`);
  const text = `↩️ **${V.esc(club)}** spielt wieder mit (Gruppe ${g}).${result.reopened ? ` ${result.reopened} kampflos gewertete ${result.reopened === 1 ? "Spiel ist" : "Spiele sind"} wieder offen und ${result.reopened === 1 ? "wird" : "werden"} normal gespielt.` : ""}`;
  const gch = cfg.channels["g" + g];
  if (gch) await sendMessage(gch, { content: text, allowed_mentions: { parse: [] } }).catch(() => {});
  await refreshSignup(t);
  await refreshGroupCheckin(t, g); await refreshGroupPlan(t, g); await refreshResultPanel(t, g);
  await refreshLive(t);
  return { ...result, text };
}

/** 🎟️ Durch Freilos ersetzt: Hinweis, Pläne/Ergebnisse/Live neu, ggf. nächste Runde */
async function substituteFreilosEffects(t, oldC, newC, result, cfg, byUid) {
  botLog(`🎟️ **Freilos** ${result.ko || "Gruppe " + result.group}: ${oldC} durch ${newC} ersetzt (${byUid ? `von <@${byUid}>` : "automatisch, nicht eingecheckt"})`);
  const text = `🎟️ **${V.esc(oldC)}** wurde ${byUid ? "" : "(nicht eingecheckt) "}durch ein **Freilos** ersetzt${result.ko ? ` – der Gegner kommt kampflos weiter.` : ` (Gruppe ${result.group}) – offene Spiele werden 3:0 für die Gegner gewertet.`}`;
  const ch = result.ko ? koRoundChannel(cfg, T.koSizeOfRound(t)) : cfg.channels["g" + result.group];
  if (ch) await sendMessage(ch, { content: text, allowed_mentions: { parse: [] } }).catch(() => {});
  await refreshSignup(t);
  if (result.group) { if (t.status === "checkin") await refreshGroupCheckin(t, result.group); else { await refreshGroupPlan(t, result.group); await refreshResultPanel(t, result.group); } }
  await refreshLive(t);
  if (result.events?.length) await handleEvents(t, result.events);
  return { ...result, text };
}

/** K.-o.-Nachrücker: Rollen, Hinweis im Runden-Kanal, Nachricht ans Team, Turnierbaum/Ergebnis-Panel/Live neu */
async function substituteKOEffects(t, oldC, newC, result, cfg, byUid) {
  const ops = [];
  for (const u of t.members[newC] || []) ops.push({ u, add: [cfg.roles.rounds?.[T.koRoleOf(t, newC)], cfg.roles.koPhase], why: `Nachrücker ${result.ko}` });
  await grantRoles(t.channelId, ops);
  botLog(`🔁 **Nachrücker** ${result.ko}: ${newC} ersetzt ${oldC} (von <@${byUid}>)`);
  const m = T.currentMatches(t).find((x) => x.home === newC || x.away === newC);
  const opp = m ? (m.home === newC ? m.away : m.home) : null;
  const text = `🔁 **Nachrücker im ${result.ko}:** ${flagOf(newC)} **${V.esc(newC)}** ersetzt ${flagOf(oldC)} ${V.esc(oldC)}${opp ? ` und spielt gegen **${V.esc(opp)}**` : ""}.`;
  const ch = koRoundChannel(cfg, T.koSizeOfRound(t));
  const pings = (t.members[newC] || []).map((u) => `<@${u}>`).join(" ");
  if (ch) await sendMessage(ch, { content: `${text}${pings ? "\n" + pings : ""}`, allowed_mentions: { users: t.members[newC] || [] } });
  try {
    const { notify } = await import("./notify.mjs");
    await notify(t.members[newC] || [], { embeds: [{ color: COLOR, title: "🔁 Ihr rückt nach!", description: `**${newC}** spielt jetzt im **${result.ko}** mit (${t.name}) und ersetzt ${oldC}${opp ? ` – Gegner: **${opp}**` : ""}. Schaut in den K.-o.-Kanal.` }] });
  } catch (e) { console.error("Nachrücker-Hinweis:", e?.message || e); }
  await refreshBracket(t);
  await refreshKOResultPanel(t);
  await refreshLive(t);
  return { ...result, text };
}

/**
 * 🔀 Gruppen manuell ändern (Turnierleitung): Tauschen (swap = [a, b]) oder komplett neu einteilen (lists).
 * Spiele werden neu erstellt, verschobene Teams bekommen die neue Gruppen-Rolle (die alte wird entfernt,
 * sonst sähen sie zwei Gruppenkanäle), Check-in-Posts, Spielpläne, Ergebnis-Panels und Live-Spielplan werden aktualisiert.
 */
export async function regroupTeams(channelId, { swap = null, lists = null }, byUid) {
  const cfg = await getConfig();
  const { value: t, result } = await mutate(tKey(channelId), (x) => (swap ? T.swapTeams(x, swap[0], swap[1]) : T.regroup(x, lists)));
  if (!result.moved.length) return { moved: [], text: "Nichts geändert – die Einteilung war schon so." };
  const add = [], rem = [];
  for (const mv of result.moved) for (const u of t.members[mv.club] || []) {
    add.push({ u, add: [cfg.roles.groups?.[mv.to]], why: `Gruppe geändert: ${mv.from} → ${mv.to}` });
    rem.push({ u, rem: [cfg.roles.groups?.[mv.from]], why: `Gruppe geändert: ${mv.from} → ${mv.to}` });
  }
  await enqueue(rem);
  await grantRoles(channelId, add);
  const lines = swap && result.moved.length === 2
    ? [`${flagOf(swap[0])} **${V.esc(swap[0])}** (jetzt Gruppe ${result.moved.find((m) => m.club === swap[0]).to}) ↔ ${flagOf(swap[1])} **${V.esc(swap[1])}** (jetzt Gruppe ${result.moved.find((m) => m.club === swap[1]).to})`]
    : result.moved.map((m) => `${flagOf(m.club)} **${V.esc(m.club)}**: Gruppe ${m.from} → **Gruppe ${m.to}**`);
  const text = `🔀 **Gruppen geändert** durch die Turnierleitung:\n${lines.join("\n")}`;
  botLog(`🔀 **Gruppen geändert** (von <@${byUid}>): ${result.moved.map((m) => `${m.club} ${m.from}→${m.to}`).join(", ")}`);
  await sendMessage(channelId, { content: text.slice(0, 1900), allowed_mentions: { parse: [] } });
  const changed = [...new Set(result.moved.flatMap((m) => [m.from, m.to]))];
  for (const g of changed) {
    const gch = cfg.channels["g" + g];
    if (gch) await sendMessage(gch, { content: `🔀 **Gruppe ${g} wurde geändert** – ${result.moved.filter((m) => m.to === g).map((m) => `${flagOf(m.club)} **${V.esc(m.club)}**`).join(", ")} neu dabei. Der Spielplan ist angepasst.`, allowed_mentions: { parse: [] } });
    if (t.status === "checkin") await refreshGroupCheckin(t, g);
    else await refreshGroupPlan(t, g).catch((e) => console.error("Gruppenbild:", e?.message || e));
    await refreshResultPanel(t, g).catch(() => {});
  }
  await refreshLive(t);
  return { moved: result.moved, text };
}

export async function doCheckinEnd(channelId) {
  botLog(`✅ **Check-in beendet** in <#${channelId}> – Gruppen werden gepostet`);
  const cfg = await getConfig(), clubs = await getClubs();
  let { value: t, result } = await mutate(tKey(channelId), (t) => {
    const r = T.finishCheckin(t);
    for (const x of r.replaced) t.members[x.new] = t.members[x.new]?.length ? t.members[x.new] : membersOf(clubs, x.new);
    r.events = T.advance(t);
    return r;
  });
  // Rollen: nur Nachrücker rein – entfernt wird erst am Turnierende
  const ops = [];
  for (const x of result.replaced) for (const u of t.members[x.new] || []) ops.push({ u, add: [cfg.roles.groups?.[x.group]], why: `Nachrücker Gruppe ${x.group}` });
  await grantRoles(channelId, ops);
  const lines = [
    ...result.replaced.map((x) => `🔁 **Gruppe ${x.group}:** ${flagOf(x.old)} ${V.esc(x.old)} nicht eingecheckt → ${flagOf(x.new)} **${V.esc(x.new)}** rückt nach.`),
    ...result.forfeited.map((x) => `❌ **Gruppe ${x.group}:** ${flagOf(x.club)} ${V.esc(x.club)} nicht eingecheckt – alle Spiele werden mit 0:3 gewertet.`),
  ];
  await refreshSignup(t);
  await sendMessage(channelId, { content: `🔒 **Check-in beendet.** ${t.playing.length - t.out.length} Mannschaften sind dabei. Anpfiff um <t:${Math.floor(t.times.kickoff / 1000)}:t> – die Spielpläne stehen in euren Gruppenkanälen.${lines.length ? "\n\n" + lines.join("\n") : ""}` });
  for (const g of t.groups) {
    const ch = cfg.channels["g" + g.name]; if (!ch) continue;
    await refreshGroupCheckin(t, g.name);
    const plan = await postGroupImage(t, g, ch, cfg);
    if (plan) { await mutate(tKey(channelId), (x) => { x.msgs.groups[g.name] = { ...(x.msgs.groups[g.name] || {}), plan: plan.id }; }); }
  }
  const fresh = await get(tKey(channelId));
  // Ergebnis-Panels von „Los geht's nach dem Check-in“ auf Spieltag 1 mit Knöpfen umstellen
  for (const g of fresh.groups) await refreshResultPanel(fresh, g.name);
  await refreshLive(fresh);
  await handleEvents(fresh, result.events);
  return fresh;
}

/** 👥 Ansprechpartner (VM + Co-VMs) als anklickbare Markierungen – ohne Ping (allowed_mentions nur für Rollen) */
async function contactLines(teams) {
  const clubs = await getClubs();
  return teams.filter((c) => !isFreilos(c) && clubs[c]).map((c) => { const k = clubs[c], ids = [k.manager, ...coIds(k)].filter(Boolean); return `• ${flagOf(c)} **${V.esc(c)}**: ${ids.map((u, i) => `${i ? "🤝" : "👔"} <@${u}>`).join(" ")}`; });
}
/** Lange Liste auf mehrere Nachrichten verteilen (Discord-Grenze 2000 Zeichen) */
function chunkLines(head, lines, max = 1900) {
  const out = []; let cur = head;
  for (const l of lines) { if (cur.length + l.length + 1 > max) { out.push(cur); cur = ""; } cur += (cur ? "\n" : "") + l; }
  if (cur) out.push(cur); return out;
}

/** Gruppenkanal leeren (Spielplan und ggf. Ergebnis-Panel bleiben) und Freigabe posten */
async function postGroupFreigabe(t, g, round, cfg) {
  const ch = cfg.channels["g" + g.name], role = cfg.roles.groups?.[g.name];
  if (!ch) return;
  const fresh = (await get(tKey(t.channelId))) || t;
  const keep = [fresh.msgs?.groups?.[g.name]?.plan, fresh.msgs?.groups?.[g.name]?.res];
  try { await purgeExcept(ch, keep); } catch (e) { console.error("Gruppenkanal leeren:", e?.message || e); }
  // Kurze Markierung statt langem Text – Paarungen & Tabelle stehen im Gruppenbild darüber
  const playing = new Set(t.matches.filter((m) => m.group === g.name && m.round === round).flatMap((m) => [m.home, m.away]));
  const bye = g.teams.filter((c) => !playing.has(c) && !isFreilos(c));
  const rch = cfg.channels["r" + g.name];
  const contacts = await contactLines(g.teams.filter((c) => !t.out?.includes(c))).catch(() => []);
  await sendMessage(ch, { content: `${role ? `<@&${role}> ` : ""}💥 **Anpfiff frei · Gruppe ${g.name} · Spieltag ${round}**${rch ? ` Nach dem Spiel in <#${rch}> auf **🔎 Ergebnis von EA holen** drücken.` : ""}\n${V.freigabeWindow(T.fixedSchedule(t) ? T.roundStart(t, round) : Date.now())}${bye.length ? `\n-# Spielfrei: ${bye.map((c) => V.esc(c)).join(", ")}` : ""}${contacts.length ? `\n\n👥 **Ansprechpartner**\n${contacts.join("\n")}` : ""}`.slice(0, 2000), allowed_mentions: { roles: role ? [role] : [] } });
}

/** KO-Kanal leeren (Turnierbaum und ggf. Ergebnis-Panel bleiben) und die neue Runde posten */
/** K.-o.-Kanäle: pro Runde ein eigener Freigabe- und Ergebnis-Kanal (sonst die alten gemeinsamen Kanäle) */
export const koRoundChannel = (cfg, size) => cfg.channels["ko" + size] || cfg.channels.ko;
export const koResultChannel = (cfg, size) => cfg.channels["kr" + size] || cfg.channels.kor || koRoundChannel(cfg, size);
async function postKoFreigabe(t, cfg) {
  const size = T.koSizeOfRound(t), ch = koRoundChannel(cfg, size);
  if (!ch) return;
  const fresh = (await get(tKey(t.channelId))) || t;
  const own = ch !== cfg.channels.ko; // eigener Runden-Kanal: komplett leeren (Reste vom letzten Cup)
  try { await purgeExcept(ch, own ? [] : [fresh.msgs?.bracket, fresh.msgs?.bracketImg, fresh.msgs?.koRes]); } catch (e) { console.error("KO-Kanal leeren:", e?.message || e); }
  const rch = koResultChannel(cfg, size);
  if (rch !== ch && cfg.channels["kr" + size]) { try { await purgeExcept(rch, fresh.msgs?.koResCh === rch ? [fresh.msgs?.koRes] : []); } catch { /* egal */ } }
  // Finalrunde mit eigenen Platz-3-Kanälen: Finale und Spiel um Platz 3 getrennt posten
  const split = size === 2 && cfg.channels.ko3 && T.currentMatches(t).some((m) => m.p3);
  await sendMessage(ch, V.koRoundPost(t, t.members, cfg.roles.rounds || {}, rch !== ch ? rch : null, split ? "final" : null));
  const koTeams = (ms) => [...new Set(ms.flatMap((m) => [m.home, m.away]).filter(Boolean))];
  const postContacts = async (c, ms) => { for (const txt of chunkLines("👥 **Ansprechpartner**", await contactLines(koTeams(ms)).catch(() => []))) if (txt.includes("•")) await sendMessage(c, { content: txt, allowed_mentions: { parse: [] } }); };
  await postContacts(ch, T.currentMatches(t).filter((m) => !split || !m.p3));
  if (split) {
    const ch3 = cfg.channels.ko3, rch3 = cfg.channels.kr3 || rch;
    try { await purgeExcept(ch3, []); if (cfg.channels.kr3) await purgeExcept(cfg.channels.kr3, []); } catch { /* egal */ }
    await sendMessage(ch3, V.koRoundPost(t, t.members, cfg.roles.rounds || {}, rch3, "p3"));
    await postContacts(ch3, T.currentMatches(t).filter((m) => m.p3));
  }
}

export async function doKickoff(channelId) {
  botLog(`🟢 **Anpfiff** in <#${channelId}> – Spieltag 1 freigegeben`);
  const cfg = await getConfig();
  const { value: t, result: first } = await mutate(tKey(channelId), (t) => { if (t.kickoffDone) return false; t.kickoffDone = true; return true; });
  if (!first) return;
  const live = refreshLive(t).catch((e) => console.error("Live bei Freigabe:", e?.message || e)); // Text-Spielplan → Grafiken, gleichzeitig mit den Freigaben
  for (const g of t.groups) await postGroupFreigabe(t, g, t.round, cfg);
  await live;
}

// ---------- Ergebniskanäle ----------
/** Wo landen Ergebnis-Nachrichten? Gruppe → eigener Ergebniskanal (sonst Gruppenkanal), K.-o. → KO-Kanal */
export const resultChannelOf = (cfg, m) => (m.phase === "gruppe" ? cfg.channels["r" + m.group] || cfg.channels["g" + m.group] : m.p3 && cfg.channels.kr3 ? cfg.channels.kr3 : (m.size ? koResultChannel(cfg, m.size) : cfg.channels.kor || cfg.channels.ko));

/** Ergebnis-Panel im KO-Ergebniskanal: pro Runde neu posten (damit es unten steht), sonst aktualisieren */
export async function refreshKOResultPanel(t, fresh = false) {
  const cfg = await getConfig();
  if (!t.koSize) return;
  const size = T.koSizeOfRound(t), ch = koResultChannel(cfg, size);
  if (!ch) return;
  const split = size === 2 && cfg.channels.kr3 && t.matches.some((m) => m.p3 && m.round === t.koRound);
  // ein Panel pro Kanal: slot "koRes" (Runde bzw. Finale) und "koRes3" (Spiel um Platz 3)
  const panel = async (slot, pch, only) => {
    const cur = (await get(tKey(t.channelId))) || t;
    const old = cur.msgs[slot], oldCh = cur.msgs[slot + "Ch"] || (slot === "koRes" ? cfg.channels.kor : null);
    const moved = !!old && oldCh !== pch; // neue Runde in eigenem Kanal → dort neu posten
    const payload = V.koResultPanel(t, only);
    const id = fresh || moved ? (await sendMessage(pch, payload))?.id : await upsertMessage(pch, old, payload);
    if ((fresh || moved) && old && oldCh) await editMessage(oldCh, old, { ...V.koResultPanel({ ...t, status: "vorbei" }, only), components: [] });
    if (id && (id !== old || pch !== oldCh)) await mutate(tKey(t.channelId), (x) => { x.msgs[slot] = id; x.msgs[slot + "Ch"] = pch; });
  };
  await panel("koRes", ch, split ? "final" : null);
  if (split) await panel("koRes3", cfg.channels.kr3, "p3");
}

export async function refreshResultPanel(t, gName) {
  const cfg = await getConfig();
  const ch = cfg.channels["r" + gName], g = t.groups.find((x) => x.name === gName);
  if (!ch || !g) return;
  const old = t.msgs.groups?.[gName]?.res;
  const id = await upsertMessage(ch, old, V.resultPanel(t, g));
  if (id && id !== old) { await mutate(tKey(t.channelId), (x) => { x.msgs.groups[gName] = { ...(x.msgs.groups[gName] || {}), res: id }; }); }
}

// ---------- Größenvideos ----------
export async function postVideoRequest(t, v, m) {
  const cfg = await getConfig();
  const ch = resultChannelOf(cfg, m);
  if (!ch) return;
  const msg = await sendMessage(ch, V.videoPost(v, t.members[v.to] || []));
  if (msg) await mutate(tKey(t.channelId), (x) => { const y = x.videos.find((z) => z.id === v.id); if (y) { y.msg = msg.id; y.ch = ch; } });
}
export async function videoSubmitted(t, v) {
  if (v.ch && v.msg) await editMessage(v.ch, v.msg, V.videoPost(v, []));
  const users = t.members[v.by] || [];
  if (v.ch) await sendMessage(v.ch, { content: `${users.map((u) => `<@${u}>`).join(" ")} ${v.status === "verspaetet" ? "🕓" : "✅"} **${V.esc(v.to)}** hat das Größenvideo${v.status === "verspaetet" ? " verspätet" : ""} eingereicht: ${v.link}`, allowed_mentions: { users } });
}
// ---------- Aktualisieren ----------
/**
 * Gruppenphase: im Live-Kanal ein eigenes Bild pro Gruppe (A–N).
 * Neu gezeichnet wird nur eine Gruppe, bei der sich etwas geändert hat (spart Zeit und Discord-Aufrufe).
 */
async function refreshLiveGroups(t, cfg) {
  const ch = cfg.channels.live;
  const { liveImage } = await import("./livegfx.mjs");
  const { editWithFile, deleteMessage } = await import("./discord.mjs");
  const r = t.status === "checkin" ? 1 : t.round;
  const ids = { ...(t.msgs.liveGroups || {}) }, sigs = { ...(t.msgs.liveSig || {}) };
  let changed = false;
  for (const g of t.groups) {
    const sig = JSON.stringify([t.status, r, g.teams, t.out || [], t.matches.filter((m) => m.group === g.name).map((m) => [m.id, m.status, m.h, m.a, m.ff ? 1 : 0, m.pendingBy || 0, m.home, m.away])]);
    if (ids[g.name] && sigs[g.name] === sig) continue;
    let img = null;
    try { img = await liveImage(t, { only: g.name }); } catch (e) { console.error(`Live-Bild Gruppe ${g.name}:`, e?.message || e); continue; }
    const file = `gruppe-${g.name.toLowerCase()}.png`;
    const payload = { content: `📺 **Gruppe ${g.name}** · ${t.status === "checkin" ? "Check-in läuft" : `Spieltag ${r}`} – aktualisiert sich automatisch`, components: t.status === "gruppen" ? roundButtons(t, g.name, r) : [] };
    let id = ids[g.name];
    const ok = id ? await editWithFile(ch, id, payload, file, img) : null;
    if (!ok) {
      // Bearbeiten ging nicht: nur neu posten, wenn die alte Nachricht wirklich weg ist (sonst z. B. Rate-Limit → nächstes Mal nochmal versuchen, NICHT doppelt posten)
      if (id && (await messageExists(ch, id)) !== false) continue;
      const m = await sendWithFile(ch, payload, file, img); if (!m?.id) continue; id = m.id;
    }
    ids[g.name] = id; sigs[g.name] = sig; changed = true;
  }
  const oldBig = t.msgs.liveImg, oldTxt = t.msgs.live;
  if (changed || oldBig || oldTxt) await mutate(tKey(t.channelId), (x) => { x.msgs.liveGroups = { ...(x.msgs.liveGroups || {}), ...ids }; x.msgs.liveSig = { ...(x.msgs.liveSig || {}), ...sigs }; x.msgs.liveImg = null; x.msgs.live = null; });
  // altes Gesamtbild / alte Text-Version weg
  if (oldBig) await deleteMessage(ch, oldBig).catch(() => {});
  if (oldTxt) await deleteMessage(ch, oldTxt).catch(() => {});
  return true;
}
/** 🔮 K.-o.-Vorschau im Live-Kanal (unter den Gruppenbildern) – neu gezeichnet, sobald sich eine Paarung oder ein Tabellenplatz ändert */
async function refreshLiveKoPreview(t, cfg) {
  t = (await get(tKey(t.channelId))) || t;
  const p = T.koPreview(t); if (!p) return;
  const ch = cfg.channels.live;
  if (t.msgs.liveKo && t.msgs.liveKoSig === p.sig) return;
  const img = await (await import("./bracketgfx.mjs")).bracketImage(p.t);
  const { editWithFile } = await import("./discord.mjs");
  const payload = { content: "🔮 **K.-o.-Vorschau** – so würde die K.-o.-Runde **jetzt** aussehen. Aktualisiert sich nach jedem Ergebnis, beim K.-o.-Start wird daraus der echte Turnierbaum." };
  let id = t.msgs.liveKo;
  const ok = id ? await editWithFile(ch, id, payload, "ko-vorschau.png", img) : null;
  if (!ok) {
    if (id && (await messageExists(ch, id)) !== false) return; // z. B. Rate-Limit → nächstes Mal, nicht doppelt
    const m = await sendWithFile(ch, payload, "ko-vorschau.png", img); if (!m?.id) return; id = m.id;
  }
  await mutate(tKey(t.channelId), (x) => { x.msgs.liveKo = id; x.msgs.liveKoSig = p.sig; });
}
/** Knöpfe „Spieltag 1 … n“ unter einem Gruppenbild: Klick zeigt (nur dem Klickenden) Ergebnisse + Tabelle dieses Spieltags */
export function roundButtons(t, gName, cur) {
  const btns = [];
  for (let k = 1; k <= t.maxRounds; k++) btns.push({ type: 2, style: k === cur ? 1 : 2, label: `Spieltag ${k}`, custom_id: `live_st:${t.channelId}:${gName}:${k}`, disabled: k > cur });
  const rows = [];
  for (let i = 0; i < btns.length && rows.length < 5; i += 5) rows.push({ type: 1, components: btns.slice(i, i + 5) });
  return rows;
}
/**
 * Ab der K.-o.-Runde: Gruppenbilder bleiben im Live-Kanal stehen – einmalig auf den Endstand
 * der Gruppenphase gesetzt (letzter Spieltag + Abschlusstabelle). Über die Knöpfe „Spieltag 1 … n“
 * kann jeder weiter alle Spieltage ansehen. Darunter kommt der Turnierbaum.
 */
async function finalizeLiveGroups(t, cfg) {
  const ids = t.msgs.liveGroups || {};
  if (!Object.keys(ids).length || t.msgs.liveGroupsFinal) return;
  const { liveImage } = await import("./livegfx.mjs");
  const { editWithFile } = await import("./discord.mjs");
  for (const g of t.groups) {
    const id = ids[g.name];
    if (!id) continue;
    try {
      const img = await liveImage(t, { only: g.name, round: t.maxRounds });
      await editWithFile(cfg.channels.live, id, { content: `📺 **Gruppe ${g.name}** · Endstand Gruppenphase – mit den Knöpfen siehst du jeden Spieltag`, components: roundButtons(t, g.name, t.maxRounds) }, `gruppe-${g.name.toLowerCase()}.png`, img);
    } catch (e) { console.error(`Live-Endstand Gruppe ${g.name}:`, e?.message || e); }
  }
  await mutate(tKey(t.channelId), (x) => { x.msgs.liveGroupsFinal = true; });
}

/** Live-Spielplan: immer nur EINE Aktualisierung gleichzeitig (sonst posten zwei gleichzeitig neue Bilder) – mit frischem Stand */
let liveChain = Promise.resolve(), livePending = null;
export function refreshLive(t) {
  if (livePending) return livePending; // schon eine Aktualisierung in der Warteschlange → die nimmt den neuesten Stand mit
  const run = liveChain.then(async () => { livePending = null; const fresh = (await get(tKey(t.channelId))) || t; return refreshLiveNow(fresh); });
  livePending = run;
  liveChain = run.catch(() => {});
  return run;
}
/** Vor der Freigabe: Text-Spielplan im Live-Kanal (nur geänderte Nachrichten werden neu geschrieben) */
async function refreshLiveText(t, ch) {
  const pages = V.liveTextPages(t), old = t.msgs.liveText || [], sigs = t.msgs.liveTextSig || [], ids = [], next = [];
  for (const [k, p] of pages.entries()) { const s = JSON.stringify(p); ids[k] = old[k] && sigs[k] === s ? old[k] : await upsertMessage(ch, old[k], p); next[k] = ids[k] ? s : null; }
  for (const x of old.slice(pages.length)) if (x) await deleteMessage(ch, x).catch(() => {});
  if (JSON.stringify([ids, next]) !== JSON.stringify([old, sigs])) await mutate(tKey(t.channelId), (x) => { x.msgs.liveText = ids; x.msgs.liveTextSig = next; });
}
async function refreshLiveNow(t) {
  const cfg = await getConfig();
  if (!cfg.channels.live) return;
  // Bis zur Freigabe nur Text, die Grafiken kommen direkt mit dem Anpfiff (doKickoff)
  if (t.groups?.length && !t.kickoffDone && !Object.keys(t.msgs.liveGroups || {}).length && (t.status === "checkin" || t.status === "gruppen")) return refreshLiveText(t, cfg.channels.live);
  await drawLive(t, cfg);
  const fresh = await get(tKey(t.channelId));
  if (fresh?.msgs?.liveText?.length && (Object.keys(fresh.msgs.liveGroups || {}).length >= fresh.groups.length || fresh.msgs.liveImg)) { // Grafiken stehen → Text weg
    for (const x of fresh.msgs.liveText) if (x) await deleteMessage(cfg.channels.live, x).catch(() => {});
    await mutate(tKey(t.channelId), (x) => { x.msgs.liveText = []; x.msgs.liveTextSig = []; });
  }
}
async function drawLive(t, cfg) {
  if (t.groups?.length && (t.status === "checkin" || t.status === "gruppen")) {
    try { if (await refreshLiveGroups(t, cfg)) { if (t.status === "gruppen") await refreshLiveKoPreview(t, cfg).catch((e) => console.error("K.-o.-Vorschau:", e?.message || e)); return; } } catch (e) { console.error("Live-Gruppen:", e?.message || e); }
  }
  if (t.status === "ko" || t.status === "fertig") await finalizeLiveGroups(t, cfg);
  // Live-Spielplan als Bild (Bomber-Cup-Look); falls das Bild nicht klappt: Text wie bisher
  let img = null;
  try {
    img = t.koSize && (t.status === "ko" || t.status === "fertig")
      ? await (await import("./bracketgfx.mjs")).bracketImage(t)   // ab K.-o.: Turnierbaum
      : await (await import("./livegfx.mjs")).liveImage(t);        // Gruppenphase: Spiele + Tabellen
  } catch (e) { console.error("Live-Bild:", e?.message || e); }
  if (img) {
    const { editWithFile, deleteMessage } = await import("./discord.mjs");
    const payload = { content: `📺 **Live-Spielplan · ${t.name}** – aktualisiert sich automatisch` };
    let id = t.msgs.liveImg || (t.koSize && t.msgs.liveKo) || null; // K.-o.-Vorschau wird zum echten Turnierbaum (gleiche Nachricht)
    const ok = id ? await editWithFile(cfg.channels.live, id, payload, "live-spielplan.png", img) : null;
    if (!ok && id && (await messageExists(cfg.channels.live, id)) !== false) return; // nicht doppelt posten (z. B. Rate-Limit)
    if (!ok) { const m = await sendWithFile(cfg.channels.live, payload, "live-spielplan.png", img); id = m?.id || null; }
    if (id && id !== t.msgs.liveImg) {
      if (t.msgs.live) await deleteMessage(cfg.channels.live, t.msgs.live).catch(() => {}); // alte Text-Version weg
      await mutate(tKey(t.channelId), (x) => { x.msgs.liveImg = id; x.msgs.live = null; if (x.msgs.liveKo === id) x.msgs.liveKo = null; });
    }
    return;
  }
  const id = await upsertMessage(cfg.channels.live, t.msgs.live, V.livePlan(t));
  if (id && id !== t.msgs.live) await mutate(tKey(t.channelId), (x) => { x.msgs.live = id; });
}
/** Gruppenbild (alle Spieltage + Tabelle) posten – Notlösung: Text-Spielplan wie früher */
async function groupImg(t, gName) {
  try { return await (await import("./livegfx.mjs")).groupImage(t, gName); } catch (e) { console.error("Gruppenbild:", e?.message || e); return null; }
}
async function postGroupImage(t, g, ch, cfg) {
  const img = await groupImg(t, g.name);
  if (img) return sendWithFile(ch, { content: "" }, `gruppe-${g.name}.png`, img);
  return sendMessage(ch, V.groupPlan(t, g, cfg.channels["r" + g.name]));
}
export async function refreshGroupPlan(t, gName) {
  const cfg = await getConfig();
  const g = t.groups.find((x) => x.name === gName), ch = cfg.channels["g" + gName], id = t.msgs.groups?.[gName]?.plan;
  if (g && ch && id) {
    const img = await groupImg(t, gName);
    const { editWithFile } = await import("./discord.mjs");
    const ok = img ? await editWithFile(ch, id, { content: "", embeds: [], components: [] }, `gruppe-${gName}.png`, img) : await editMessage(ch, id, V.groupPlan(t, g, cfg.channels["r" + gName]));
    if (!ok && img) { // alte Text-Nachricht lässt sich nicht in ein Bild umbauen → neu posten
      const m = await sendWithFile(ch, { content: "" }, `gruppe-${gName}.png`, img);
      if (m?.id) { await deleteMessage(ch, id).catch(() => {}); await mutate(tKey(t.channelId), (x) => { x.msgs.groups[gName] = { ...(x.msgs.groups[gName] || {}), plan: m.id }; }); }
    }
  }
  await refreshResultPanel(t, gName);
}
export async function refreshBracket(t) {
  const cfg = await getConfig();
  if (!cfg.channels.ko || !t.koSize) return;
  // Turnierbaum als Bild (Bomber-Cup-Look); falls das nicht klappt: Text wie bisher
  let img = null;
  try { img = await (await import("./bracketgfx.mjs")).bracketImage(t); } catch (e) { console.error("Baum-Bild:", e?.message || e); }
  if (img) {
    const { editWithFile, deleteMessage } = await import("./discord.mjs");
    const payload = { content: `🌳 **Turnierbaum · ${t.name}**` };
    let id = t.msgs.bracketImg;
    const ok = id ? await editWithFile(cfg.channels.ko, id, payload, "turnierbaum.png", img) : null;
    if (!ok) { const m = await sendWithFile(cfg.channels.ko, payload, "turnierbaum.png", img); id = m?.id || null; }
    if (id && id !== t.msgs.bracketImg) {
      if (t.msgs.bracket) await deleteMessage(cfg.channels.ko, t.msgs.bracket).catch(() => {});
      await mutate(tKey(t.channelId), (x) => { x.msgs.bracketImg = id; x.msgs.bracket = null; });
    }
    return;
  }
  const id = await upsertMessage(cfg.channels.ko, t.msgs.bracket, V.bracket(t));
  if (id && id !== t.msgs.bracket) await mutate(tKey(t.channelId), (x) => { x.msgs.bracket = id; });
}

// ---------- Ergebnisse ----------
export async function afterResult(t, m, events, byAdmin = false) {
  if (m) botLog(`⚽ **Ergebnis** ${t.test ? "(Test) " : ""}${m.phase === "gruppe" ? `Gruppe ${m.group}` : "K.-o."} · ${m.home} **${m.h}:${m.a}**${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""} ${m.away}${byAdmin ? " · festgelegt/EA" : " · bestätigt"}`);
  const cfg = await getConfig();
  const ch = resultChannelOf(cfg, m);
  if (ch) await sendMessage(ch, V.resultConfirmed(m, byAdmin)); // bleibt stehen
  await closeAsk(t, m, m.auto ? "auto" : "bestaetigt");
  if (m.phase === "gruppe") await refreshGroupPlan(t, m.group); else { await refreshBracket(t); if (!events?.length) await refreshKOResultPanel(t); }
  if (m?.phase === "ko") await grantNextRoundRole(t, cfg, m).catch((e) => console.error("Rolle nächste Runde:", e));
  await refreshLive(t);
  await handleEvents(t, events);
}

/** K.-o.: Sobald ein Spiel fertig ist, bekommt der Sieger gleich die Rolle der nächsten Runde (nach dem Halbfinale der Verlierer die Platz-3-Rolle) – nicht erst, wenn die ganze Runde durch ist */
async function grantNextRoundRole(t, cfg, m) {
  if (m.status !== "fertig" || m.final || m.p3) return;
  const w = T.winner(m);
  if (!w) return;
  const next = T.koRoundName(t, m.round + 1);
  const want = [[w, next]];
  if (next === "Finale") want.push([w === m.home ? m.away : m.home, "Spiel um Platz 3"]);
  const fresh = (await get(tKey(t.channelId))) || t;
  const had = new Set(Object.entries(fresh.given || {}).flatMap(([u, rs]) => rs.map((r) => `${u}:${r}`)));
  const ops = [];
  for (const [c, name] of want) { const rr = cfg.roles.rounds?.[name]; for (const u of fresh.members[c] || []) if (rr && !had.has(`${u}:${rr}`)) ops.push({ u, add: [rr], why: `K.-o.: ${name}` }); }
  await grantRoles(t.channelId, ops);
}

export async function askOpponent(t, m, reporterClub, h, a, pen) {
  const cfg = await getConfig();
  const opp = reporterClub === m.home ? m.away : m.home;
  const ch = resultChannelOf(cfg, m);
  if (!ch) return;
  const msg = await sendMessage(ch, V.confirmAsk(m, reporterClub, t.members[opp] || [], h, a, pen));
  if (msg) await mutate(tKey(t.channelId), (x) => { const y = x.matches.find((z) => z.id === m.id); if (y) y.ask = { ch, id: msg.id, by: reporterClub, h, a, pen }; });
  if (m.phase === "gruppe") await refreshGroupPlan(t, m.group); else await refreshKOResultPanel(t);
}

/** Bestätigungs-Nachricht abschließen (Buttons weg) */
async function closeAsk(t, m, state) {
  const fresh = (await get(tKey(t.channelId)))?.matches.find((z) => z.id === m.id);
  const ask = fresh?.ask;
  if (!ask) return;
  await editMessage(ask.ch, ask.id, V.confirmAsk(m, ask.by, [], ask.h, ask.a, ask.pen, state));
}

/** Vom Timer: Ergebnisse nach 2 Minuten ohne Reaktion automatisch bestätigen */
export async function runAutoConfirm() {
  const t0 = await activeTournament();
  if (!t0 || !["gruppen", "ko"].includes(t0.status)) return;
  if (!T.autoConfirm(structuredClone(t0)).length) return; // nichts fällig → nichts schreiben
  const { value: t, result } = await mutate(tKey(t0.channelId), (t) => {
    const ids = T.autoConfirm(t);
    return { ids, events: ids.length ? T.advance(t) : [] };
  });
  for (let k = 0; k < result.ids.length; k++) {
    const m = t.matches.find((x) => x.id === result.ids[k]);
    await afterResult(t, m, k === result.ids.length - 1 ? result.events : []);
  }
}

export async function notifyConflict(t, m) {
  const cfg = await getConfig();
  const ch = cfg.channels.log || resultChannelOf(cfg, m);
  const role = cfg.roles.turnierleitung;
  const line = (c) => { const r = m.reports[c]; return `• ${flagOf(c)} ${V.esc(c)} meldet **${r.h}:${r.a}${r.pen ? ` (${r.pen[0]}:${r.pen[1]} i.E.)` : ""}**`; };
  await closeAsk(t, m, "konflikt");
  if (ch) await sendMessage(ch, { content: `${role ? `<@&${role}> ` : ""}⚠️ **Ergebnis-Konflikt bei Spiel #${m.id}** (${V.esc(m.home)} – ${V.esc(m.away)})\n${line(m.home)}\n${line(m.away)}\nLösen: beide melden neu, oder \`/cup-admin ergebnis spiel:${m.id}\`.`, allowed_mentions: { roles: role ? [role] : [] } });
  if (m.phase === "gruppe") await refreshGroupPlan(t, m.group);
}

// ---------- Phasenwechsel ----------
async function handleEvents(t, events) {
  const cfg = await getConfig();
  for (const e of events || []) {
    if (e.type === "spieltag") {
      for (const g of t.groups) {
        await refreshGroupPlan(t, g.name);
        if (t.matches.some((m) => m.group === g.name && m.round === e.round)) await postGroupFreigabe(t, g, e.round, cfg);
        await refreshResultPanel((await get(tKey(t.channelId))) || t, g.name);
      }
    }
    if (e.type === "ko-start") await startKOSideEffects(t, cfg);
    if (e.type === "ko-runde") await koRoundSideEffects(t, cfg, e);
    if (e.type === "finish") await finishCup(t, cfg);
  }
  if (events?.length) await refreshLive(await get(tKey(t.channelId)));
}

async function startKOSideEffects(t, cfg) {
  // Nur die Weitergekommenen bekommen Rollen dazu – Gruppen-Rollen bleiben bis zum Turnierende
  const ops = [];
  for (const c of t.qualified) { const r = T.koRoleOf(t, c); for (const u of t.members[c] || []) ops.push({ u, add: [cfg.roles.rounds?.[r], cfg.roles.koPhase], why: `K.-o.-Phase: ${r}` }); }
  await grantRoles(t.channelId, ops);
  for (const g of t.groups) await refreshGroupPlan(t, g.name);
  await sendMessage(t.channelId, { content: `💣 **Gruppenphase vorbei!** ${t.koSize} Teams kämpfen jetzt im ${T.koRoundName(t, 1)} weiter.` });
  await postKoFreigabe(t, cfg);
  await refreshBracket(t);
  await refreshKOResultPanel(await get(tKey(t.channelId)), true);
}

/** Alle Rollen der K.-o.-Phase: Runden-Rollen + die gemeinsame Rolle „KO Phase“ */
const koAll = (cfg) => [...Object.values(cfg.roles.rounds || {}), cfg.roles.koPhase].filter(Boolean);

/** Turnier-Rollen vergeben UND merken, wer welche bekommen hat (t.given) – am Turnierende wird genau das wieder entfernt */
export async function grantRoles(channelId, ops) {
  ops = ops.map((o) => ({ ...o, add: (o.add || []).filter(Boolean) })).filter((o) => o.u && o.add.length);
  if (!ops.length) return;
  await mutate(tKey(channelId), (x) => {
    x.given ||= {};
    for (const o of ops) x.given[o.u] = [...new Set([...(x.given[o.u] || []), ...o.add])];
  });
  await enqueue(ops);
}

/** Turnierende/Abbruch: alle Turnier-Rollen wieder weg – nur die, die wirklich vergeben wurden (ältere Cups ohne Merkliste: alle Turnier-Rollen) */
async function removeCupRoles(t, cfg, why) {
  const cur = (await get(tKey(t.channelId))) || t;
  const ops = [];
  if (cur.given && Object.keys(cur.given).length) for (const [u, rem] of Object.entries(cur.given)) ops.push({ u, rem, why });
  else {
    const roles = [...Object.values(cfg.roles.groups || {}), ...koAll(cfg)];
    for (const c of Object.keys(cur.members || {})) for (const u of cur.members[c] || []) ops.push({ u, rem: roles, why });
  }
  await enqueue(ops);
}

async function koRoundSideEffects(t, cfg, e) {
  // Wer weiterkommt, bekommt die Rolle der neuen Runde dazu. Nichts wird entfernt (auch nicht bei Ausgeschiedenen) – das passiert erst am Turnierende.
  const ops = [];
  const now = new Set(T.currentMatches(t).flatMap((m) => [m.home, m.away]));
  const had = new Set(Object.entries(t.given || {}).flatMap(([u, rs]) => rs.map((r) => `${u}:${r}`)));
  for (const c of now) { const rr = cfg.roles.rounds?.[T.koRoleOf(t, c)]; for (const u of t.members[c] || []) if (rr && !had.has(`${u}:${rr}`)) ops.push({ u, add: [rr], why: `K.-o.: ${T.koRoleOf(t, c)}` }); }
  await grantRoles(t.channelId, ops);
  await postKoFreigabe(t, cfg);
  await refreshBracket(t);
  await refreshKOResultPanel(await get(tKey(t.channelId)), true);
}

async function finishCup(t, cfg) {
  botLog(`🏆 **Cup beendet** „${t.name}“ – Sieger: **${t.champion || "?"}** · Aufräumen in 12 Std.`);
  // Erst jetzt: alle Turnier-Rollen (Gruppe, K.-o.-Runden, KO Phase) bei allen Teilnehmern entfernen
  await removeCupRoles(t, cfg, "Turnier beendet");
  // Statistik: alle eingecheckten Mannschaften haben gespielt
  const today = todayKey();
  let titleNo = 1;
  if (!t.test) {
    await mutate("clubs", (clubs) => {
      for (const c of t.checked) if (clubs[c]) { clubs[c].cups = (clubs[c].cups || 0) + 1; clubs[c].lastPlayed = today; clubs[c].warned = null; }
      if (clubs[t.champion]) { clubs[t.champion].titles = (clubs[t.champion].titles || 0) + 1; titleNo = clubs[t.champion].titles; }
    }, { initial: {} });
  }
  await set("active", null);
  await scheduleCleanup(t);
  if (!t.test) {
    const TR = await import("./trophies.mjs");
    const BD = await import("./badges.mjs");
    const badgesBefore = await BD.snapshot().catch(() => ({}));
    await TR.recordCup(t);
    await BD.announceNew(badgesBefore).catch((e) => console.error("Abzeichen:", e));
    try { const AT = await import("./alltime.mjs"); await AT.addWin(t.champion, t.special ? t.name : null); /* Anzeige: am nächsten Morgen (1x pro Tag) */ } catch (e) { console.error("All-Time:", e); }
    await refreshTeamStats().catch(() => {});
    await TR.refreshTrophyPanel();
  }
  const f = t.matches.find((m) => m.final && m.round === t.koRound);
  const finalLine = `${f.home} ${f.h}:${f.a}${f.pen ? ` (${f.pen[0]}:${f.pen[1]} i.E.)` : ""} ${f.away}`;
  const hofCh = t.test ? t.channelId : cfg.channels.hof; // Test-Cup: Siegerbild nur im Turnierkanal, nicht in der Hall of Fame
  await sendMessage(t.channelId, { content: `🏆 **Das Turnier ist beendet!** Glückwunsch an ${flagOf(t.champion)} **${V.esc(t.champion)}**!${t.test ? "\n🧪 Test-Cup: keine Statistik, keine Trophäen, kein TOTT." : cfg.channels.hof ? ` Das Siegerbild steht in <#${cfg.channels.hof}>.` : ""}` });
  if (cfg.channels.ko) await sendMessage(cfg.channels.ko, { content: "🏆 **Das Turnier ist beendet!** Alle Runden-Rollen werden entfernt." });
  await refreshBracket(t);
  await refreshKOResultPanel(await get(tKey(t.channelId)));
  await refreshSignup(t);
  if (hofCh) {
    // Cup-Nummer: der Cup steht schon in der Chronik (addWin oben) → höchste Nummer; Test-Cup: die nächste
    const cupNr = t.special ? null : await (await import("./chronik.mjs")).chronik().then((cs) => Math.max(0, ...cs.map((y) => y.nr || 0)) + (t.test ? 1 : 0)).catch(() => null);
    const { hofPodiumImage } = await import("./hofpodium.mjs"); // erst hier laden, damit der Bot auch ohne Bild-Modul startet
    const img = await hofPodiumImage({
      podium: t.podium.map((c) => ({ club: c })), cupNr: cupNr || null,
      title: t.name, sub: `Finale: ${finalLine}`,
    }).catch((e) => { console.error("Siegerbild:", e); return null; });
    const text = V.hofText(t, t.members, titleNo, finalLine, cupNr);
    if (!t.test && !t.noPing) { text.content = `@everyone\n${text.content}`; text.allowed_mentions = { ...(text.allowed_mentions || {}), parse: ["everyone"] }; } // 📣 Hall of Fame: alle markieren (nur echte Cups)
    if (img) await sendWithFile(hofCh, text, "hall-of-fame.png", img); else await sendMessage(hofCh, text);
  }
}

async function displayNames(ids) {
  const { discord } = await import("./discord.mjs");
  const out = {};
  for (const id of ids) {
    const m = await discord(`/guilds/${process.env.DISCORD_GUILD_ID}/members/${id}`);
    out[id] = m?.nick || m?.user?.global_name || m?.user?.username || "";
  }
  return out;
}

/** Turnier abbrechen (Turnierleitung): Rollen weg, Status „abgebrochen“. */
export async function cancelTournament(channelId) {
  botLog(`🛑 **Cup abgebrochen** in <#${channelId}>`);
  const cfg = await getConfig();
  const { value: t } = await mutate(tKey(channelId), (t) => { t.status = "geloescht"; });
  await removeCupRoles(t, cfg, "Turnier abgebrochen");
  if ((await get("active")) === channelId) await set("active", null);
  await refreshSignup(t);
  await scheduleCleanup(t);
  return t;
}

/** Später hinzugefügte Co-VMs/Gruppenleiter: in die Turnier-Mitglieder aufnehmen und Gruppen-/K.-o.-Rollen nachgeben */
export async function syncCupMembers(t) {
  if (!["checkin", "gruppen", "ko"].includes(t.status)) return 0;
  const clubs = await getClubs(), cfg = await getConfig();
  const add = {};
  for (const c of t.playing.filter((x) => !isFreilos(x))) {
    const miss = membersOf(clubs, c).filter((u) => !(t.members[c] || []).includes(u));
    if (miss.length) add[c] = miss;
  }
  if (!Object.keys(add).length) return 0;
  await mutate(tKey(t.channelId), (x) => { for (const [c, us] of Object.entries(add)) x.members[c] = [...new Set([...(x.members[c] || []), ...us])]; });
  const alive = new Set(T.koAlive(t)), ops = [];
  for (const [c, us] of Object.entries(add)) {
    const g = T.groupOf(t, c), roles = [cfg.roles.groups?.[g]];
    if (t.status === "ko" && alive.has(c)) roles.push(cfg.roles.koPhase, cfg.roles.rounds?.[T.koRoleOf(t, c)]);
    for (const u of us) ops.push({ u, add: roles, why: `Neu im Team ${c}` });
  }
  await grantRoles(t.channelId, ops);
  return ops.length;
}

/** Nach Check-in-Ende + 45 Min. (spätestens Anpfiff): wer immer noch fehlt, wird automatisch durch ein Freilos ersetzt */
export const freilosAt = T.freilosAt;

/** Zeitgesteuerte Schritte eines Turniers (vom Timer jede Minute aufgerufen) */
/** ⏰ Check-in-Erinnerung: pro Gruppe ein Ping an Manager + Co-VMs der Teams, die noch fehlen */
export async function checkinReminder(t) {
  const cfg = await getConfig(), clubs = await getClubs();
  let n = 0;
  for (const g of t.groups || []) {
    const miss = g.teams.filter((c) => !isFreilos(c) && !t.checked.includes(c)), ch = cfg.channels["g" + g.name];
    if (!miss.length || !ch) continue;
    const ids = [...new Set(miss.flatMap((c) => [clubs[c]?.manager, ...coIds(clubs[c] || {})].filter(Boolean)))];
    await sendMessage(ch, { content: `${ids.map((u) => `<@${u}>`).join(" ")}\n⏰ **Erinnerung: Check-in endet um <t:${Math.floor(t.times.checkinEnd / 1000)}:t>!**\nNoch nicht eingecheckt: ${miss.map((c) => `${flagOf(c)} **${V.esc(c)}**`).join(", ")}\nBitte jetzt oben auf **✅ Wir sind da** drücken.`, allowed_mentions: { users: ids } });
    n += miss.length;
  }
  if (n) botLog(`⏰ **Check-in-Erinnerung** an ${n} ${n === 1 ? "Team" : "Teams"} geschickt`);
  return n;
}

export async function runTimers(t, now = Date.now()) {
  try { await syncCupMembers(t); } catch (e) { console.error("Mitglieder nachziehen:", e?.message || e); }
  if (t.status === "anmeldung" && now >= drawTime(t) && !holdDraw(t, now)) return doDraw(t.channelId); // 🎥 manuelle Auslosung an → warten
  // Anmeldeschluss erreicht, Auslosung kommt später → Anmelde-Post einmal auf „geschlossen“ umstellen
  if (t.status === "anmeldung" && now >= t.times.close && !t.closedShown) {
    const { value } = await mutate(tKey(t.channelId), (x) => { x.closedShown = true; });
    await refreshSignup(value);
    botLog(`🔒 **Anmeldeschluss** in <#${t.channelId}> – Auslosung um <t:${Math.floor(drawTime(t) / 1000)}:t>`);
    return;
  }
  if (t.status === "checkin" && t.autoCheckin) await mutate(tKey(t.channelId), (x) => { for (const n of x.reg) if (!x.checked.includes(n)) { try { T.checkIn(x, n); } catch { /* schon drin */ } } });
  if (t.status === "checkin" && now >= t.times.checkinEnd) return doCheckinEnd(t.channelId);
  // ⏰ 10 Min. vor Check-in-Ende: einmal alle erinnern, die noch nicht eingecheckt sind (im Gruppenkanal, Manager + Co-VMs gepingt)
  if (t.status === "checkin" && !t.test && !t.ciReminded && now >= t.times.checkinEnd - 10 * 60000) {
    const { result: first } = await mutate(tKey(t.channelId), (x) => { if (x.ciReminded) return false; x.ciReminded = Date.now(); return true; });
    if (first) await checkinReminder(await get(tKey(t.channelId))).catch((e) => console.error("Check-in-Erinnerung:", e?.message || e));
    return;
  }
  if (t.status === "gruppen" && !t.test && !t.freilosAuto && now >= freilosAt(t)) {
    await mutate(tKey(t.channelId), (x) => { x.freilosAuto = Date.now(); });
    const late = t.out.filter((c) => !isFreilos(c) && t.playing.includes(c));
    for (const c of late) {
      try { const fresh = await get(tKey(t.channelId)); if (fresh.out.includes(c) && fresh.playing.includes(c)) await substituteTeam(t.channelId, c, T.nextFreilos(fresh), null); }
      catch (e) { console.error("Auto-Freilos:", c, e?.message || e); }
    }
    if (late.length) botLog(`🎟️ **Automatisch durch Freilos ersetzt** (nicht eingecheckt): ${late.join(", ")}`);
    return;
  }
  if (t.status === "gruppen" && !t.kickoffDone && now >= t.times.kickoff) return doKickoff(t.channelId);
  if (T.roundDue(t, now)) return doClockRound(t.channelId, now);
}

/** Feste Zeit erreicht: nächsten Spieltag freigeben (offene Spiele bleiben nachtragbar) */
export async function doClockRound(channelId, now = Date.now()) {
  const { value: t, result: events } = await mutate(tKey(channelId), (x) => T.advanceByClock(x, now));
  if (!events.length) return;
  const open = t.matches.filter((m) => m.phase === "gruppe" && m.round < t.round && m.status !== "fertig").length;
  botLog(`⏰ **Spieltag ${t.round}** freigegeben (feste Zeit)${open ? ` – ${open} ${open === 1 ? "Spiel" : "Spiele"} von vorher noch offen` : ""}`);
  await handleEvents(t, events);
}

export async function allTournaments() {
  const ks = await keys("t:");
  return (await Promise.all(ks.map((k) => get(k)))).filter(Boolean);
}

export { ROUND_ROLES };

// ---------- Wochen-Vorlauf: Liste für nächste Woche direkt nach dem Cup ----------
/**
 * Vorlauf-Modus (/cup-turnier woche): Am Cup-Tag um die eingestellte Uhrzeit (z. B. 23:00) wird die Liste
 * für denselben Wochentag in 7 Tagen gepostet. Gewartet wird, bis der heutige Cup im Kanal fertig und
 * aufgeräumt ist (12 Std. nach Cup-Ende) – sonst würde das Aufräumen die neue Liste gleich wieder löschen.
 */
async function runAdvance(e, v, now) {
  const old = await get(tKey(e.channelId));
  if (old && T.ACTIVE.includes(old.status)) return; // Cup läuft noch → nächste Minute erneut prüfen
  if (old) {
    const pending = ((await get("cleanup")) || []).some((j) => j.tid === `${old.channelId}:${old.createdAt}`);
    if (pending) return; // Aufräumen steht noch aus → warten
  }
  const dt = new Date(Date.UTC(v.y, v.mo - 1, v.d + 7));
  const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, d = dt.getUTCDate();
  const { result: claimed } = await mutate("zeitplan", (p) => {
    const x = p[v.weekday]; if (!x || x.lastPosted === v.dateKey) return false;
    x.lastPosted = v.dateKey; return true;
  }, { initial: {} });
  if (!claimed) return;
  await launchTournament({ channelId: e.channelId, name: `${e.name} · ${DAYS[v.weekday - 1]}, ${shortDate(mo, d)}`, day: DAYS[v.weekday - 1], date: shortDate(mo, d), times: timesFromKickoff(viennaAt(y, mo, d, e.kickoff)) }, { replace: true });
}

/**
 * Ganze Woche ab einem Startdatum einrichten: für 7 Tage sofort die Listen posten
 * und alle Wochentage auf den Vorlauf-Modus stellen.
 */
export async function setupWeek({ startY, startMo, startD, kickoff, post, name }) {
  const plan = (await get("zeitplan")) || {};
  const days = [];
  for (let k = 0; k < 7; k++) {
    const dt = new Date(Date.UTC(startY, startMo - 1, startD + k));
    const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    const wd = ((dt.getUTCDay() + 6) % 7) + 1;
    days.push({ y, mo, d, wd, ch: plan[wd]?.channelId });
  }
  const missing = days.filter((x) => !x.ch).map((x) => DAYS[x.wd - 1]);
  if (missing.length) throw new Error(`Für ${missing.join(", ")} ist noch kein Tageskanal verknüpft. Führ dort einmal \`/cup-turnier setzen\` aus oder nutze \`/cup-einrichten alles\`.`);
  // Zuerst alle Tage auf Vorlauf stellen (lastPosted = heute, damit heute nichts doppelt kommt)
  const today = viennaParts().dateKey;
  await mutate("zeitplan", (p) => { for (const x of days) p[x.wd] = { ...p[x.wd], channelId: x.ch, kickoff, post, name, advance: true, lastPosted: x.wd === viennaParts().weekday ? today : p[x.wd]?.lastPosted ?? null }; }, { initial: {} });
  const out = [];
  for (const x of days) {
    const ko = viennaAt(x.y, x.mo, x.d, kickoff);
    const label = `${DAYS[x.wd - 1]}, ${shortDate(x.mo, x.d)}`;
    try {
      if (ko - 60 * 60000 < Date.now() + 2 * 60000) throw new Error("Anmeldeschluss schon vorbei");
      await launchTournament({ channelId: x.ch, name: `${name} · ${label}`, day: DAYS[x.wd - 1], date: shortDate(x.mo, x.d), times: timesFromKickoff(ko) }, { replace: true });
      out.push(`✅ **${label}** – Liste in <#${x.ch}> gepostet`);
    } catch (e) { out.push(`⚠️ **${label}** – ${e.message}`); }
  }
  return out;
}

// ---------- Test-Cup (allein testen) ----------
/**
 * Startet einen Test-Cup im Kanal: deine eigene Mannschaft (falls du Manager/Co-VM bist) + virtuelle Test-Teams
 * aus freien Vereinen. Test-Teams sind automatisch eingecheckt, ihre Spiele gegeneinander spielt der Bot selbst.
 * Keine Statistik, keine Trophäen, kein TOTT, Siegerbild nur im Turnierkanal.
 */
export async function startTestCup(channelId, uid, size = 12) {
  const busy = await activeTournament();
  if (busy && T.ACTIVE.includes(busy.status)) throw new Error("Es läuft gerade ein anderer Cup – erst abbrechen oder fertig spielen.");
  const here = await get(tKey(channelId));
  if (here && !here.test && T.ACTIVE.concat("anmeldung").includes(here.status)) throw new Error("In diesem Kanal läuft eine echte Anmeldung – bitte einen eigenen Test-Kanal nehmen.");
  const clubs = await getClubs();
  const mine = clubOfUser(clubs, uid);
  const free = Array.from({ length: 90 }, (_, k) => `Test-Team ${k + 1}`).filter((n) => !clubs[n]);
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
  const virtual = free.slice(0, size - (mine ? 1 : 0));
  if (virtual.length < size - (mine ? 1 : 0)) throw new Error("Nicht genug freie Vereine für einen Test-Cup.");
  await launchTournament({ channelId, name: "🧪 Test-Cup", times: timesFromKickoff(Date.now() + 3 * 3600000) }, { replace: true });
  const { value: t } = await mutate(tKey(channelId), (x) => { x.test = true; x.virtual = virtual; x.reg = [...(mine ? [mine.club] : []), ...virtual]; });
  await set("testcup", channelId);
  await refreshSignup(t);
  return { mine, virtual };
}

/** Test-Cup in einem Rutsch bis zum Anpfiff bringen: Auslosung → alle einchecken → Spieltag 1 freigeben */
export async function fastForwardTestCup(channelId) {
  // Die großen Schritte (Auslosung, Gruppen posten, Anpfiff) erledigt der Minuten-Timer –
  // so werden sie nie vom Netlify-Zeitlimit abgeschnitten (sonst fehlen z. B. Posts in Gruppe A).
  const now = Date.now() - 1000;
  const { value } = await mutate(tKey(channelId), (x) => {
    if (!x.test) throw new Error("Hier läuft kein Test-Cup.");
    x.autoCheckin = true;
    x.times = { ...x.times, close: Math.min(x.times.close, now), draw: Math.min(x.times.draw ?? now, now), checkinEnd: Math.min(x.times.checkinEnd, now), kickoff: Math.min(x.times.kickoff, now) };
  });
  return value;
}

/** Spiele zwischen zwei Test-Teams sofort mit Zufallsergebnis abschließen (auch über mehrere Runden). */
export async function playVirtualMatches(channelId, maxRounds = 12) {
  let played = 0;
  for (let loop = 0; loop < maxRounds; loop++) {
    const t0 = await get(tKey(channelId));
    if (!t0?.test || !["gruppen", "ko"].includes(t0.status)) break;
    const v = new Set(t0.virtual || []);
    const todo = T.currentMatches(t0).filter((m) => m.status !== "fertig" && v.has(m.home) && v.has(m.away) && T.isEditable(t0, m));
    if (!todo.length) break;
    for (const m0 of todo) {
      const h = Math.floor(Math.random() * 5), a = Math.floor(Math.random() * 5);
      const { value: t, result } = await mutate(tKey(channelId), (t) => {
        const m = t.matches.find((x) => x.id === m0.id);
        if (!m || m.status === "fertig") return null;
        Object.assign(m, { h, a, pen: m.phase === "ko" && h === a ? (Math.random() < 0.5 ? [5, 4] : [4, 5]) : null, status: "fertig", auto: true });
        return { events: T.advance(t) };
      });
      if (!result) continue;
      played++;
      await afterResult(t, t.matches.find((x) => x.id === m0.id), result.events);
    }
  }
  return played;
}
