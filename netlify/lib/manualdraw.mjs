// =========================================================
// 🎥 Manuelle Auslosung (Kanal im Staff-Bereich), z. B. wenn ein Streamer die Gruppen live zieht
// - AN: der Bot lost nicht selbst aus. Bei Anmeldeschluss schickt er Teamliste + leere Gruppen in den Kanal,
//   ein Admin weist die gezogenen Teams zu, „Fertig“ postet die Gruppen und startet den Check-in
// - Staff trägt gezogene Teams per Nummer oder Name ein oder lässt den Bot ein Team ziehen
// - Nichts automatisch: ohne „Fertig“ oder „Alles auslosen“ wird nie ausgelost. 35 Min. vor Check-in-Ende nur eine Erinnerung.
// - Eingetragene Teams bekommen sofort ihre Gruppenrolle und können im Gruppenkanal schon einchecken (applyEarly)
// Stand liegt am Cup: t.manual = { on, order: [{ c, g }], nums: [Teams mit fester Nummer], warned }
// =========================================================
import { get, mutate, getConfig, getClubs, tKey } from "./store.mjs";
import { COLOR, isFreilos } from "./data.mjs";
import * as T from "./tournament.mjs";
import { key } from "./chronik.mjs";

export const remindAt = (t) => t.times.checkinEnd - 35 * 60000;
/** Soll die automatische Auslosung warten? */
export const holdDraw = (t) => !!t.manual?.on;
const hhmm = (ms) => `<t:${Math.floor(ms / 1000)}:t>`;
const esc = (s) => String(s).replace(/([*_~`|\\])/g, "\\$1");

/** Cup, um den es geht: offene Anmeldung mit dem frühesten Anpfiff, sonst der gerade ausgeloste */
async function pick() {
  const all = (await (await import("./flow.mjs")).allTournaments()).filter((t) => !t.test);
  const by = (st) => all.filter((t) => st.includes(t.status)).sort((a, b) => (a.times?.kickoff || 0) - (b.times?.kickoff || 0))[0];
  return by(["anmeldung"]) || by(["checkin"]) || null;
}
const prio = async () => { try { return await (await import("./premium.mjs")).premiumClubNames(await getClubs()); } catch { return new Set(); } };
const closed = (t, now = Date.now()) => now >= t.times.close;

/** Wer spielt mit, welche Gruppen gibt es? (rechnet auf einer Kopie, ändert nichts) */
export function fieldOf(t, prioSet) {
  const x = structuredClone(t); delete x.preset; delete x.manual;
  if (T.closeAndDraw(x, prioSet, x.koChoice || 0).cancelled) return null;
  return { playing: x.playing, groups: x.groups.map((g) => ({ name: g.name, size: g.size })), wait: x.wait };
}
/** Abgleich mit dem aktuellen Feld: wer nicht mehr mitspielt, fliegt raus; Nummern bleiben fest */
function sync(t, f) {
  const m = (t.manual ||= { on: false, order: [], nums: [] });
  m.nums = (m.nums || []).map((c) => (f.playing.includes(c) ? c : null));
  for (const c of [...f.playing].sort((a, b) => a.localeCompare(b, "de"))) if (!m.nums.includes(c)) m.nums.push(c);
  const n = {}, seen = new Set();
  m.order = (m.order || []).filter((o) => { const g = f.groups.find((x) => x.name === o.g); if (!g || !f.playing.includes(o.c) || seen.has(o.c) || (n[o.g] || 0) >= g.size) return false; n[o.g] = (n[o.g] || 0) + 1; seen.add(o.c); return true; });
  return m;
}
const inGroup = (m, g) => m.order.filter((o) => o.g === g).map((o) => o.c);
const openTeams = (m) => m.nums.filter((c) => c && !m.order.some((o) => o.c === c));
/** Nächster Platz: reihum A, B, C … (immer die Gruppe mit den wenigsten Teams) */
const nextGroup = (m, f) => f.groups.map((g) => ({ g, n: inGroup(m, g.name).length })).filter((x) => x.n < x.g.size).sort((a, b) => a.n - b.n)[0]?.g.name || null;

/** Eingabe „12“ oder „Ulm“ → Team */
export function findTeam(m, text) {
  const q = key(String(text).replace(/^#/, "")), teams = m.nums.filter(Boolean);
  const hit = teams.find((c) => key(c) === q); if (hit) return hit;
  if (/^\d{1,3}$/.test(q)) { const c = m.nums[Number(q) - 1]; if (c) return c; throw new Error(`Nummer ${q} gibt es nicht`); }
  for (const part of [teams.filter((c) => key(c).startsWith(q)), teams.filter((c) => key(c).includes(q))]) { if (part.length === 1) return part[0]; if (part.length > 1) throw new Error(`„${text}“ passt auf mehrere: ${part.slice(0, 4).join(", ")}`); }
  throw new Error(`„${text}“ nicht gefunden`);
}

/** Änderung am Stand (nur solange die Anmeldung geschlossen und noch nicht ausgelost ist) */
async function change(fn) {
  const cup = await pick(); if (!cup || cup.status !== "anmeldung") throw new Error("Gerade wartet kein Cup auf die Auslosung.");
  if (!closed(cup)) throw new Error(`Eintragen geht erst nach dem Anmeldeschluss um ${hhmm(cup.times.close)} – vorher kann sich die Teamliste noch ändern.`);
  if (!cup.manual?.on) throw new Error("Schalte zuerst die **manuelle Auslosung an**.");
  const p = await prio();
  const { result } = await mutate(tKey(cup.channelId), (t) => { if (t.status !== "anmeldung") throw new Error("Die Gruppen sind schon ausgelost."); const f = fieldOf(t, p); if (!f) throw new Error("Zu wenige Teams für eine Auslosung."); return fn(sync(t, f), f); });
  return result;
}

export async function toggle() {
  const cup = await pick(); if (!cup || cup.status !== "anmeldung") throw new Error("Gerade wartet kein Cup auf die Auslosung.");
  if (cup.manual?.on && closed(cup)) throw new Error("Die Auslosung läuft schon. Soll der Bot alles auslosen? Dann drück auf **Fertig – Check-in starten**, er lost alle offenen Teams zu.");
  const { value } = await mutate(tKey(cup.channelId), (t) => { if (t.status !== "anmeldung") throw new Error("Die Gruppen sind schon ausgelost."); t.manual ||= { on: false, order: [], nums: [] }; t.manual.on = !t.manual.on; });
  return value.manual.on;
}
export const drawOne = () => change((m, f) => {
  const g = nextGroup(m, f), pool = openTeams(m); if (!g || !pool.length) throw new Error("Alle Teams sind schon eingetragen.");
  const c = pool[Math.floor(Math.random() * pool.length)]; m.order.push({ c, g }); return { c, g };
});
export const undo = () => change((m) => { const x = m.order.pop(); if (!x) throw new Error("Es ist noch nichts eingetragen."); return x; });
export const enter = (group, text) => change((m, f) => {
  const want = String(group || "").replace(/gruppe/i, "").trim().toUpperCase();
  if (want && !f.groups.some((g) => g.name === want)) throw new Error(`Gruppe „${want}“ gibt es nicht (A bis ${f.groups.at(-1).name}).`);
  const parts = String(text || "").split(/\n/).flatMap((l) => { const s = l.trim(); if (!s) return []; try { return [findTeam(m, s)]; } catch { return s.split(/[,;]/).map((x) => x.trim()).filter(Boolean); } });
  const done = [], bad = [];
  for (const x of parts) try {
    const c = findTeam(m, x), old = m.order.find((o) => o.c === c), g = want || nextGroup(m, f);
    if (!g) throw new Error("alle Gruppen sind voll");
    if (old?.g === g || (old && !want)) throw new Error(`${c} steht schon in Gruppe ${old.g}`);
    if (inGroup(m, g).length >= f.groups.find((z) => z.name === g).size) throw new Error(`Gruppe ${g} ist voll – ${c} nicht eingetragen`);
    if (old) m.order.splice(m.order.indexOf(old), 1); // steht woanders → umziehen
    m.order.push({ c, g }); done.push({ c, g, from: old?.g });
  } catch (e) { bad.push(e.message); }
  return { done, bad };
});
export const remove = (text) => change((m) => { const c = findTeam(m, String(text).trim()), k = m.order.findIndex((o) => o.c === c); if (k < 0) throw new Error(`${c} ist noch in keiner Gruppe.`); return m.order.splice(k, 1)[0]; });

export async function status() {
  const t = await pick(); if (!t) return null;
  if (t.status !== "anmeldung") return { t };
  const f = fieldOf(t, await prio()); if (!f) return { t, f: null };
  const x = structuredClone(t), m = sync(x, f);
  return { t, f, m, open: openTeams(m) };
}
/** Offene Teams, ein Name pro Zeile (z. B. für ein Glücksrad im Stream) */
export async function wheelList() {
  const s = await status(); if (!s?.f) return { content: "Gerade wartet kein Cup auf die Auslosung." };
  return { content: `📋 **${s.open.length} Teams** noch nicht gezogen – kopieren und ins Glücksrad einfügen:${closed(s.t) ? "" : `\n⚠️ Kann sich bis zum Anmeldeschluss um ${hhmm(s.t.times.close)} noch ändern.`}`, embeds: [{ color: COLOR, description: "```\n" + s.open.map((c) => c.replace(/`/g, "'")).join("\n").slice(0, 4000) + "\n```" }] };
}
export async function confirmView() {
  const s = await status(); if (!s?.f) throw new Error("Gerade wartet kein Cup auf die Auslosung.");
  if (!s.m.on) throw new Error("Schalte zuerst die **manuelle Auslosung an**."); if (!closed(s.t)) throw new Error(`Das geht erst nach dem Anmeldeschluss um ${hhmm(s.t.times.close)}.`);
  const n = s.open.length;
  return { content: `**${esc(s.t.name)} – Auslosung fertig?**\n${n ? `⚠️ **${n} ${n === 1 ? "Team ist" : "Teams sind"} noch nicht eingetragen** und ${n === 1 ? "wird" : "werden"} vom Bot zugelost.` : "✅ Alle Teams sind eingetragen."}\nDanach sehen alle die Gruppen, die Rollen werden vergeben und der Check-in startet (bis ${hhmm(s.t.times.checkinEnd)}).${Date.now() > s.t.times.checkinEnd - 10 * 60000 ? "\n🚨 **Der Check-in wäre fast sofort vorbei – bitte zuerst die Zeiten verschieben!**" : ""}`,
    components: [{ type: 1, components: [{ type: 2, style: 3, label: n ? "Ja, Rest zulosen + Check-in" : "Ja, Check-in starten", custom_id: "md:ok" }, { type: 2, style: 2, label: "Abbrechen", custom_id: "md:no" }] }] };
}
export async function finish() {
  const s = await status(); if (!s?.f || !s.m.on) throw new Error("Die Gruppen sind schon ausgelost oder die manuelle Auslosung ist aus."); if (!closed(s.t)) throw new Error("Die Anmeldung ist noch offen.");
  stopping = true; let t;
  try { await earlyJob.catch(() => {}); t = await (await import("./flow.mjs")).doDraw(s.t.channelId); } finally { stopping = false; }
  return `✅ **Gruppen sind gepostet** – ${t.groups.length} Gruppen, der Check-in läuft bis ${hhmm(t.times.checkinEnd)}.`;
}

// ---------- Sofort zuweisen: Rolle, Gruppenkanal und Check-in schon während der Auslosung ----------
let earlyJob = Promise.resolve(), stopping = false;
const earlyPost = (t, g, teams, checked) => ({ content: "", embeds: [{ color: COLOR, title: `🧨 Gruppe ${g} · Anwesenheit`, description: `🎥 Die Gruppen werden gerade live ausgelost. Seid ihr da? Dann checkt gleich ein – bis **${hhmm(t.times.checkinEnd)}**.\n\n${teams.map((c) => `${checked.includes(c) ? "✅" : "⏳"} ${esc(c)}`).join("\n") || "Noch kein Team in dieser Gruppe."}` }], components: [{ type: 1, components: [{ type: 2, style: 3, label: "Wir sind da", custom_id: "grp_ci", emoji: { name: "✅" }, disabled: !teams.length }] }], allowed_mentions: { parse: [] } });
async function drawEarlyPost(ch, g) {
  const t = await get(tKey(ch)), e = t?.manual?.early, cfg = await getConfig(), gch = cfg.channels["g" + g]; if (!e || !gch || t.status !== "anmeldung") return;
  const { upsertMessage } = await import("./discord.mjs"), teams = t.manual.order.filter((o) => o.g === g).map((o) => o.c), old = e.posts?.[g];
  if (!teams.length && !old) return;
  const id = await upsertMessage(gch, old, earlyPost(t, g, teams, e.checked || []));
  if (id && id !== old) await mutate(tKey(ch), (x) => { (x.manual.early.posts ||= {})[g] = id; });
}
/** Eingetragene Teams mit dem abgleichen, was schon zugewiesen ist: Rollen geben/nehmen, Posts zeichnen, Team kurz markieren */
export function applyEarly() { return (earlyJob = earlyJob.catch(() => {}).then(runEarly)); }
async function runEarly() {
  const s = await status(); if (stopping || !s?.f || !s.m.on || !closed(s.t)) return 0;
  const want = Object.fromEntries(s.m.order.filter((o) => !isFreilos(o.c)).map((o) => [o.c, o.g])), live = s.t.manual.early?.live || {}, pings = s.t.manual.early?.pings || {};
  const gone = Object.keys(live).filter((c) => want[c] !== live[c]), neu = Object.keys(want).filter((c) => live[c] !== want[c]); if (!gone.length && !neu.length) return 0;
  const F = await import("./flow.mjs"), D = await import("./discord.mjs"), { enqueue } = await import("./roles.mjs"), cfg = await getConfig(), clubs = await getClubs(), ch = s.t.channelId, who = (c) => F.membersOf(clubs, c), role = (g) => cfg.roles.groups?.[g];
  await mutate(tKey(ch), (x) => { const e = (x.manual.early ||= {}); e.live ||= {}; e.checked ||= []; e.posts ||= {}; e.pings ||= {}; for (const c of gone) { delete e.live[c]; delete e.pings[c]; if (!want[c]) e.checked = e.checked.filter((z) => z !== c); } for (const c of neu) e.live[c] = want[c]; });
  await enqueue(gone.flatMap((c) => who(c).map((u) => ({ u, rem: [role(live[c])], why: "Auslosung geändert" }))));
  await F.grantRoles(ch, neu.flatMap((c) => who(c).map((u) => ({ u, add: [role(want[c])], why: `Auslosung: Gruppe ${want[c]}` }))));
  for (const c of gone) if (pings[c]) await D.deleteMessage(pings[c].ch, pings[c].id).catch(() => {});
  for (const g of new Set([...gone.map((c) => live[c]), ...neu.map((c) => want[c])])) await drawEarlyPost(ch, g);
  const ids = new Set(neu.flatMap(who)); // erst markieren, wenn die Rolle da ist – sonst sieht das Team den Kanal noch nicht
  for (let k = 0; k < 30 && !stopping; k++) { if (!((await get("rolequeue")) || []).some((o) => ids.has(o.u))) break; await new Promise((r) => setTimeout(r, 500)); }
  for (const c of neu) {
    const gch = cfg.channels["g" + want[c]]; if (stopping || !gch || !who(c).length) continue;
    const msg = await D.sendMessage(gch, { content: `${who(c).map((u) => `<@${u}>`).join(" ")} **${esc(c)}** ist in Gruppe **${want[c]}** – bitte oben einchecken ✅`, allowed_mentions: { users: who(c).slice(0, 50) } });
    if (msg?.id) await mutate(tKey(ch), (x) => { if (x.manual.early.live[c] === want[c]) x.manual.early.pings[c] = { ch: gch, id: msg.id }; });
  }
  return gone.length + neu.length;
}
/** Klick auf „Wir sind da“ während der Auslosung. null = kein Fall für die manuelle Auslosung */
export async function earlyCheckIn(club, channelId) {
  const cup = await pick(), g = cup?.status === "anmeldung" && cup.manual?.on ? cup.manual.order?.find((o) => o.c === club)?.g : null;
  if ((await getConfig()).channels["g" + g] !== channelId || !g) return null;
  const { value, result } = await mutate(tKey(cup.channelId), (x) => { const e = (x.manual.early ||= { live: {}, checked: [], posts: {}, pings: {} }); e.checked ||= []; if (x.status === "checkin") { T.checkIn(x, club); return "normal"; } if (e.checked.includes(club)) throw new Error("Deine Mannschaft ist bereits eingecheckt."); e.checked.push(club); return "frueh"; });
  return { g, redraw: async () => { if (result === "normal") return (await import("./flow.mjs")).refreshGroupCheckin(value, g); earlyJob = earlyJob.catch(() => {}).then(() => (stopping ? null : drawEarlyPost(cup.channelId, g))); await Promise.all([earlyJob, refreshManualPanel()]); } };
}

// ---------- Panel ----------
const b = (label, id, emoji, style = 2, disabled = false) => ({ type: 2, style, label, custom_id: `md:${id}`, emoji: { name: emoji }, disabled });
export function panel(s) {
  const title = "🎥 MANUELLE AUSLOSUNG";
  if (!s) return { content: "", embeds: [{ color: COLOR, title, description: "Gerade wartet kein Cup auf die Auslosung." }], components: [] };
  const { t, f, m, open } = s;
  if (t.status !== "anmeldung") return { content: "", embeds: [{ color: COLOR, title, description: `✅ **${esc(t.name)}** ist ausgelost, die Gruppen stehen.\nEtwas falsch? Admin-Panel → **Gruppen ändern** (bis zum Anpfiff).` }], components: [] };
  if (!f) return { content: "", embeds: [{ color: COLOR, title, description: `**${esc(t.name)}** hat noch zu wenige Teams.` }], components: [] };
  const on = !!m.on, shut = closed(t), work = on && shut, last = m.order.at(-1);
  const text = [`**${esc(t.name)}** · ${f.playing.length} Teams in ${f.groups.length} Gruppen${f.wait.length ? ` · ${f.wait.length} Nachrücker` : ""}`,
    on ? shut ? `🟢 **Die Auslosung läuft** – der Check-in startet, wenn ihr auf **Fertig** drückt. Von selbst passiert nichts.` : `🟢 **Ihr lost selbst aus.** Um ${hhmm(t.times.close)} kommen hier die Teamliste und die leeren Gruppen.` : `⚪ **Manuell ist AUS** – der Bot lost um ${hhmm(t.times.draw ?? t.times.close)} automatisch aus.`,
    !on ? "Lost ein Streamer aus? Dann vorher auf **Manuell anschalten** drücken." : !shut ? "Kommt der Streamer doch nicht? Dann ausschalten, und der Bot lost automatisch aus." : "**Team eintragen:** Nummer oder Name. Das Team bekommt sofort seine Gruppe und kann einchecken (✅). Ohne Gruppe geht es reihum A, B, C …\n**Team ziehen:** Der Bot zieht zufällig.\n**Alles auslosen:** Der Bot lost alle offenen Teams auf einmal zu.",
    ...(work ? [`\n**${m.order.length} von ${f.playing.length}** eingetragen${last ? ` · zuletzt **${esc(last.c)}** → Gruppe **${last.g}**` : ""}`] : [])].join("\n");
  const num = (c) => m.nums.indexOf(c) + 1;
  const embeds = [{ color: COLOR, title, description: text, ...(work ? { fields: f.groups.map((g) => ({ name: `Gruppe ${g.name} (${inGroup(m, g.name).length}/${g.size})`, value: inGroup(m, g.name).map((c) => `${m.early?.checked?.includes(c) ? "✅ " : ""}${esc(c)}`).join("\n") || "–", inline: true })) } : {}) }];
  if (work) embeds.push({ color: COLOR, title: `Noch nicht gezogen (${open.length})`, description: open.map((c) => `\`${num(c)}\` ${esc(c)}`).join(" · ").slice(0, 4000) || "Alle Teams sind verteilt ✅" });
  return { content: "", embeds, components: [
    { type: 1, components: [...(work ? [] : [b(on ? "Manuell ausschalten" : "Manuell anschalten", "on", on ? "⏹️" : "▶️", on ? 2 : 3)]), b("Teamliste fürs Glücksrad", "list", "📋"), ...(work ? [b("Alles auslosen", "all", "🎰", 2, !open.length)] : [])] },
    { type: 1, components: [b("Team eintragen", "add", "✍️", 1, !work), b("Team ziehen", "draw", "🎲", 1, !work), b("Letztes zurück", "undo", "↩️", 2, !work || !m.order.length), b("Team entfernen", "rem", "➖", 2, !work || !m.order.length), b("Fertig – Check-in starten", "fin", "✅", 3, !work)] },
  ] };
}
export const panelNow = async () => panel(await status());

let shown = "", job = Promise.resolve();
export function refreshManualPanel({ force = false } = {}) {
  return (job = job.catch(() => {}).then(async () => {
    const cfg = await getConfig(); if (!cfg.channels?.mdraw) return false;
    const p = await panelNow(), sig = JSON.stringify(p); if (!force && sig === shown) return false;
    const { upsertMessage } = await import("./discord.mjs"), panels = (await get("panels")) || {};
    const id = await upsertMessage(cfg.channels.mdraw, panels.mdraw, p); if (!id) return false;
    shown = sig; if (id !== panels.mdraw) await mutate("panels", (x) => { x.mdraw = id; }, { initial: { over: [] } });
    return true;
  }));
}
/** Jede Minute: Panel aktuell halten + einmal erinnern, wenn noch nicht ausgelost ist (ohne Ping) */
export async function manualTick(now = Date.now()) {
  const cfg = await getConfig(); if (!cfg.channels?.mdraw) return;
  const t = await pick();
  // Anmeldeschluss: Teamliste + leere Gruppen einmal als neue Nachricht schicken (altes Panel weg)
  if (t?.status === "anmeldung" && t.manual?.on && closed(t, now) && !t.manual.posted) {
    const { result: first } = await mutate(tKey(t.channelId), (x) => { if (!x.manual?.on || x.manual.posted) return false; x.manual.posted = now; return true; });
    const old = first && ((await get("panels")) || {}).mdraw;
    if (old) { await mutate("panels", (x) => { x.mdraw = null; }, { initial: { over: [] } }); await (await import("./discord.mjs")).deleteMessage(cfg.channels.mdraw, old).catch(() => {}); shown = ""; }
  }
  applyEarly().catch((e) => console.error("Sofort zuweisen:", e?.message || e)); // nicht warten, der Minuten-Takt soll weiterlaufen
  await refreshManualPanel();
  if (!t || t.status !== "anmeldung" || !t.manual?.on || t.manual.warned || now < remindAt(t)) return;
  const { result } = await mutate(tKey(t.channelId), (x) => { if (!x.manual?.on || x.manual.warned) return false; x.manual.warned = now; return true; });
  if (result) await (await import("./discord.mjs")).sendMessage(cfg.channels.mdraw, { content: `⏰ **Die Auslosung ist noch nicht fertig.** Drückt auf **Fertig – Check-in starten**, sonst startet der Check-in nicht. Er endet um ${hhmm(t.times.checkinEnd)}.`, allowed_mentions: { parse: [] } });
}

// ---------- Knöpfe und Formulare (Rechte prüft interactions.mjs) ----------
const input = (id, label, o = {}) => ({ type: 1, components: [{ type: 4, custom_id: id, label, style: o.long ? 2 : 1, required: o.required !== false, max_length: o.max || 100, ...(o.ph ? { placeholder: o.ph } : {}) }] });
export const addModal = () => ({ type: 9, data: { custom_id: "md_add", title: "Team eintragen", components: [input("teams", "Teams (Nummer oder Name)", { long: true, max: 1500, ph: "z. B. 12 – mehrere mit Komma oder neuer Zeile" }), input("gruppe", "Gruppe (leer = reihum)", { required: false, max: 10, ph: "z. B. A" })] } });
export const remModal = () => ({ type: 9, data: { custom_id: "md_rem", title: "Team entfernen", components: [input("team", "Team (Nummer oder Name)")] } });
