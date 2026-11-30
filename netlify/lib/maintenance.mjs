// Hintergrund-Aufgaben: Manager-Rolle ↔ Spieler-Rolle abgleichen, 7-Tage-Inaktivität.
import { coIds, isCo, removeCo } from "./co.mjs";
import { get, set, mutate, getConfig, getClubs } from "./store.mjs";
import { listMembers, sendMessage } from "./discord.mjs";
import { notify } from "./notify.mjs";
import { welcomePost } from "./views.mjs";
import { enqueue } from "./roles.mjs";
import { releaseClub, refreshOverview, activeTournament } from "./flow.mjs";
import * as T from "./tournament.mjs";
import { viennaParts, todayKey, daysBetween } from "./time.mjs";
import { INACTIVE_DAYS, COLOR, flagOf } from "./data.mjs";

/**
 * Wer die Manager-Rolle bekommt, verliert die Spieler-Rolle.
 * Wem die Manager-Rolle weggenommen wird, bekommt die Spieler-Rolle zurück –
 * sein Verein geht an den Co-VM (oder wird frei), als Co-VM wird er ausgetragen.
 */
export async function syncManagerRoles(members) {
  const cfg = await getConfig();
  const M = cfg.roles.manager, P = cfg.roles.spieler;
  if (!M || !P) return;
  members = members ?? (await listMembers());
  if (!members) return; // „Server Members Intent“ nicht aktiv
  const byId = new Map(members.map((m) => [m.user.id, m]));
  const now = new Set(members.filter((m) => m.roles.includes(M)).map((m) => m.user.id));
  const prev = await get("managers");
  const ops = [];
  for (const id of now) if (byId.get(id).roles.includes(P)) ops.push({ u: id, rem: [P], why: "Manager-Rolle erhalten" });
  const removed = prev ? prev.filter((id) => !now.has(id)) : [];
  for (const id of removed) {
    const m = byId.get(id);
    if (m && !m.roles.includes(P) && !m.user.bot) ops.push({ u: id, add: [P], why: "Manager-Rolle entfernt" });
  }
  await enqueue(ops);
  await set("managers", [...now]);
  if (!removed.length) return;
  const clubs = await getClubs();
  for (const id of removed) {
    for (const [name, c] of Object.entries(clubs)) {
      if (c.manager === id) await releaseClub(name, { transferToCo: true, reason: "Manager-Rolle wurde entfernt" });
      else if (isCo(c, id)) { await mutate("clubs", (cl) => { if (cl[name]) removeCo(cl[name], id); }, { initial: {} }); await refreshOverview(); }
    }
  }
}

/** Einmal täglich: Warnung an Tag 5 und 6, Reset nach 7 Tagen ohne Cup. */
export async function dailyInactivity(now = Date.now()) {
  const v = viennaParts(now);
  if (v.hhmm < "00:05") return;
  const today = todayKey(now);
  const { result: run } = await mutate("daily", (d) => { if (d.last === today) return false; d.last = today; return true; }, { initial: {} });
  if (!run) return;
  const clubs = await getClubs();
  for (const [name, c] of Object.entries(clubs)) {
    const { lastActiveKey } = await import("./shop.mjs");
    const days = daysBetween(lastActiveKey(c, todayKey), today); // Urlaubsschutz verschiebt den Start nach hinten
    const users = [c.manager, ...coIds(c)].filter(Boolean);
    if (days >= INACTIVE_DAYS) {
      await releaseClub(name, { reason: `${INACTIVE_DAYS} Tage keinen Cup gespielt` });
      await notify(users, { embeds: [{ color: COLOR, title: `${flagOf(name)} Mannschaft zurückgesetzt`, description: `Ihr habt ${INACTIVE_DAYS} Tage keinen Cup gespielt. **${name}** ist jetzt wieder frei. Du kannst dir jederzeit eine neue Mannschaft nehmen.` }] });
    } else if (days === INACTIVE_DAYS - 2 || days === INACTIVE_DAYS - 1) {
      await notify(users, { embeds: [{ color: COLOR, title: `⚠️ ${days === INACTIVE_DAYS - 2 ? "Erinnerung" : "Letzte Warnung"}: ${name}`, description: `Ihr habt seit **${days} Tagen** keinen Cup gespielt. ${days === INACTIVE_DAYS - 2 ? "In 2 Tagen" : "Morgen"} wird eure Mannschaft zurückgesetzt und ist dann für andere frei. Spielt einen Cup mit, dann startet der Zähler neu.` }] });
    }
  }
}

const WELCOME_WINDOW = 15 * 60000; // wer in den letzten 15 Min. beigetreten ist und noch nicht begrüßt wurde

/**
 * Neue Mitglieder begrüßen. Maßgeblich ist der Beitrittszeitpunkt (joined_at) – so geht niemand verloren,
 * wenn ein Durchlauf mal ausfällt, und es gibt keine Massen-Begrüßung, wenn die Liste einmal unvollständig ist.
 */
export async function welcomeNewMembers(members) {
  const cfg = await getConfig();
  if (!members || !cfg.channels.welcome) return;
  const now = Date.now();
  const fresh = members.filter((m) => !m.user.bot && now - Date.parse(m.joined_at) < WELCOME_WINDOW);
  if (!fresh.length) return;
  const { result: todo } = await mutate("welcomed", (w) => {
    for (const [id, at] of Object.entries(w)) if (now - at > 86400000) delete w[id]; // nach einem Tag vergessen
    const list = fresh.filter((m) => !w[m.user.id]).slice(0, 10);
    for (const m of list) w[m.user.id] = now; // vorher eintragen → nie doppelt
    return list.map((m) => m.user.id);
  }, { initial: {} });
  const { welcomeCard } = await import("./welcomegfx.mjs");
  const { sendWithFile } = await import("./discord.mjs");
  const byId = new Map(members.map((m) => [m.user.id, m]));
  for (const id of todo) {
    const post = welcomePost(id, cfg.channels);
    const card = await welcomeCard(byId.get(id)?.user, members.filter((m) => !m.user.bot).length).catch((e) => { console.error("Willkommenskarte:", e); return null; });
    if (card) { post.embeds[0].image = { url: "attachment://willkommen.png" }; await sendWithFile(cfg.channels.welcome, post, "willkommen.png", card); }
    else await sendMessage(cfg.channels.welcome, post);
  }
}

/**
 * Sicherheitsnetz für Turnier-Rollen: vergleicht jede Minute, welche Gruppen- bzw. K.-o.-Rolle jeder Teilnehmer
 * haben sollte, mit dem, was er wirklich hat – und korrigiert Abweichungen (z. B. wenn Discord eine Vergabe abgelehnt hat).
 */
export async function reconcileCupRoles(members) {
  const r = await cupRoleDiff(members);
  if (r?.ops?.length) await enqueue(r.ops);
}

/** Soll/Ist-Vergleich der Turnier-Rollen. Rückgabe: { t, ops, missing: [{ u, club, add, rem }] } oder null */
export async function cupRoleDiff(members, { includePending = false } = {}) {
  if (!members) return null;
  const t = await activeTournament();
  if (!t || !T.ACTIVE.includes(t.status)) return null;
  const cfg = await getConfig();
  const groupRoles = cfg.roles.groups || {}, roundRoles = cfg.roles.rounds || {};
  const managed = new Set([...Object.values(groupRoles), ...Object.values(roundRoles), cfg.roles.koPhase].filter(Boolean));
  const pending = new Set(((await get("rolequeue")) || []).map((o) => o.u)); // nicht dazwischenfunken
  const want = new Map();
  for (const u of Object.values(t.members || {}).flat()) want.set(u, new Set());
  const wish = (club, role) => { if (role) for (const u of t.members?.[club] || []) want.get(u)?.add(role); };
  if (t.status === "checkin" || t.status === "gruppen") {
    for (const g of t.groups) for (const c of g.teams) if (!t.out.includes(c)) wish(c, groupRoles[g.name]);
  } else {
    for (const m of T.currentMatches(t)) for (const c of [m.home, m.away]) { wish(c, roundRoles[T.koRoleOf(t, c)]); wish(c, cfg.roles.koPhase); }
  }
  const byId = new Map(members.map((m) => [m.user.id, m]));
  const clubOf = new Map(Object.entries(t.members || {}).flatMap(([c, us]) => us.map((u) => [u, c])));
  const ops = [], missing = [];
  for (const [u, roles] of want) {
    const m = byId.get(u);
    if (!m) { missing.push({ u, club: clubOf.get(u), gone: true, add: [], rem: [] }); continue; }
    const add = [...roles].filter((r) => !m.roles.includes(r));
    const rem = m.roles.filter((r) => managed.has(r) && !roles.has(r));
    if (!add.length && !rem.length) continue;
    missing.push({ u, club: clubOf.get(u), add, rem, pending: pending.has(u) });
    if (includePending || !pending.has(u)) ops.push({ u, add, rem, why: "Turnier-Rollen abgeglichen" });
  }
  return { t, ops, missing, queue: pending.size };
}

/**
 * 👋 Abschied: wer den Server verlassen hat, bekommt eine „Tschüss“-Karte im Abschieds-Kanal
 * (falls nicht verknüpft: im Willkommens-Kanal). Namen/Profilbilder werden dafür jede Minute gemerkt.
 */
/** Tschüss-Nachricht: kurz, im gleichen Stil wie das Willkommen */
export function goodbyePost(name, withCard = true) {
  return { embeds: [{ color: COLOR, title: "👋 Tschüss!", description: `**${name}** hat den Bomber Cup verlassen – mach's gut!`, image: withCard ? { url: "attachment://tschuess.png" } : undefined }] };
}

/**
 * Bereits gepostete Willkommens- und Tschüss-Nachrichten des Bots auf den aktuellen Text umstellen
 * (das Bild bleibt erhalten). Rückgabe: { welcome, goodbye } = Anzahl geänderter Nachrichten.
 */
export async function updatePostedGreetings(max = 200) {
  const cfg = await getConfig();
  const { discord } = await import("./discord.mjs");
  const me = process.env.DISCORD_APP_ID;
  const fetchAll = async (ch) => {
    const out = []; let before = null;
    while (out.length < max) {
      const batch = await discord(`/channels/${ch}/messages?limit=100${before ? `&before=${before}` : ""}`);
      if (!Array.isArray(batch) || !batch.length) break;
      out.push(...batch); before = batch[batch.length - 1].id;
      if (batch.length < 100) break;
    }
    return out.filter((m) => m.author?.id === me && m.embeds?.length);
  };
  const keep = (m) => (m.attachments || []).map((a) => ({ id: a.id }));
  const res = { welcome: 0, goodbye: 0 };
  if (cfg.channels.welcome) {
    for (const m of await fetchAll(cfg.channels.welcome)) {
      const uid = (m.content || "").match(/<@!?(\d+)>/)?.[1];
      const e = m.embeds[0];
      if (!uid || !/willkommen/i.test(e?.title || "") || e.title === "👋 Willkommen beim Bomber Cup!") continue;
      const post = welcomePost(uid, cfg.channels);
      const file = m.attachments?.[0]?.filename;
      if (file) post.embeds[0].image = { url: `attachment://${file}` };
      const ok = await discord(`/channels/${cfg.channels.welcome}/messages/${m.id}`, "PATCH", { content: post.content, embeds: post.embeds, attachments: keep(m), allowed_mentions: { parse: [] } });
      if (ok) res.welcome++;
    }
  }
  const bye = cfg.channels.goodbye;
  if (bye) {
    for (const m of await fetchAll(bye)) {
      const e = m.embeds[0];
      const name = (e?.description || "").match(/^👋 \*\*(.+?)\*\* hat uns verlassen/)?.[1];
      if (!name) continue;
      const file = m.attachments?.[0]?.filename;
      const post = goodbyePost(name, !!file);
      if (file) post.embeds[0].image = { url: `attachment://${file}` };
      const ok = await discord(`/channels/${bye}/messages/${m.id}`, "PATCH", { embeds: post.embeds, attachments: keep(m) });
      if (ok) res.goodbye++;
    }
  }
  return res;
}

export async function goodbyeLeftMembers(members) {
  const cfg = await getConfig();
  const ch = cfg.channels.goodbye || cfg.channels.welcome;
  if (!members || !ch) return;
  const now = Object.fromEntries(members.filter((m) => !m.user.bot).map((m) => [m.user.id, { username: m.user.username, global_name: m.nick || m.user.global_name || null, avatar: m.user.avatar || null }]));
  const prev = await get("byeMembers");
  await set("byeMembers", now);
  if (!prev) return; // erster Lauf: nur merken
  const left = Object.keys(prev).filter((id) => !now[id]);
  if (!left.length || left.length > 15) return; // sehr viele auf einmal = Liste unvollständig → nichts posten
  const { goodbyeCard } = await import("./welcomegfx.mjs");
  const { sendWithFile } = await import("./discord.mjs");
  const count = Object.keys(now).length;
  for (const id of left) {
    const u = { id, ...prev[id] };
    const card = await goodbyeCard(u, count).catch((e) => { console.error("Abschiedskarte:", e); return null; });
    const post = goodbyePost(u.global_name || u.username, !!card);
    if (card) await sendWithFile(ch, post, "tschuess.png", card);
    else await sendMessage(ch, post);
  }
}
