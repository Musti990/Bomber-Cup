// =========================================================
// 💎 Premium – wird vom Team vergeben (/premium geben), nicht gekauft.
// Rolle „1 💎 Premium“ (im Sicher-Modus mit Vorsilbe) + Abzeichen im Profil.
// Läuft automatisch ab (Prüfung jede Minute im Timer).
// =========================================================
import { get, mutate, getConfig } from "./store.mjs";
import { getRoles, createRole, addRole, removeRole, sendMessage } from "./discord.mjs";
import { notify } from "./notify.mjs";
import { role as roleName } from "./safe.mjs";
import { COLOR } from "./data.mjs";

const ROLE = () => roleName("💎 Premium");

/** Premium-Rolle finden oder anlegen (ID wird in der Einrichtung gemerkt) */
export async function premiumRole() {
  const cfg = await getConfig();
  if (cfg.roles?.premium) return cfg.roles.premium;
  const existing = ((await getRoles()) || []).find((r) => r.name === ROLE());
  const id = existing?.id ?? (await createRole(ROLE(), 0x5ec8ff))?.id ?? null;
  if (id) await mutate("config", (c) => { c.roles = c.roles || {}; c.roles.premium = id; }, { initial: { channels: {}, roles: {} } });
  return id;
}

export const premiumOf = async (uid) => ((await get("premium")) || {})[uid] ?? null;

/** Premium geben. days: Anzahl Tage oder 0/leer = unbegrenzt. Verlängert, wenn schon Premium. */
export async function grantPremium(uid, days, byUid, note = "") {
  const id = await premiumRole();
  if (!id) throw new Error("Premium-Rolle konnte nicht angelegt werden (Bot braucht „Rollen verwalten“).");
  const now = Date.now();
  const { result: entry } = await mutate("premium", (p) => {
    const old = p[uid];
    const base = old?.until && old.until > now ? old.until : now;
    p[uid] = { since: old?.since ?? now, until: days > 0 ? base + days * 86400000 : null, by: byUid, note: note || old?.note || "" };
    return p[uid];
  }, { initial: {} });
  await addRole(uid, id, `Premium vergeben von ${byUid}`);
  await mutate("premiumwait", (w) => { delete w[uid]; }, { initial: {} }); // von der Warteliste runter
  await refreshPremiumAdmin().catch(() => {});
  await notify([uid], { embeds: [{ color: COLOR, title: "💎 Du hast Premium!", description: `Glückwunsch <@${uid}>! Du bist jetzt **Premium-Mitglied**${entry.until ? ` bis <t:${Math.floor(entry.until / 1000)}:D>` : ""}.\nDein Abzeichen 💎 siehst du mit **/profil**.` }] }).catch(() => {});
  return entry;
}

export async function revokePremium(uid, reason = "entfernt") {
  const cfg = await getConfig();
  const { result: had } = await mutate("premium", (p) => { const h = Boolean(p[uid]); delete p[uid]; return h; }, { initial: {} });
  if (cfg.roles?.premium) await removeRole(uid, cfg.roles.premium, `Premium ${reason}`);
  await refreshPremiumAdmin().catch(() => {});
  return had;
}

/** Jede Minute: abgelaufenes Premium entfernen (+ Erinnerung 3 Tage vorher) */
export async function expirePremium() {
  const all = (await get("premium")) || {};
  const now = Date.now();
  for (const [uid, e] of Object.entries(all)) {
    if (!e.until) continue;
    if (e.until <= now) {
      await revokePremium(uid, "abgelaufen");
      await notify([uid], { embeds: [{ color: COLOR, title: "💎 Premium abgelaufen", description: `<@${uid}>, dein Premium ist abgelaufen. Danke, dass du dabei warst!` }] }).catch(() => {});
    } else if (!e.reminded && e.until - now < 3 * 86400000) {
      await mutate("premium", (p) => { if (p[uid]) p[uid].reminded = true; });
      await notify([uid], { embeds: [{ color: COLOR, title: "💎 Premium läuft bald ab", description: `<@${uid}>, dein Premium endet <t:${Math.floor(e.until / 1000)}:R>.` }] }).catch(() => {});
    }
  }
}

export async function premiumList() {
  const all = Object.entries((await get("premium")) || {});
  if (!all.length) return "Noch niemand hat Premium.";
  return all
    .sort((a, b) => (a[1].until ?? Infinity) - (b[1].until ?? Infinity))
    .map(([u, e]) => `💎 <@${u}> – ${e.until ? `bis <t:${Math.floor(e.until / 1000)}:D>` : "unbegrenzt"}${e.note ? ` · ${e.note}` : ""}`)
    .join("\n")
    .slice(0, 3800);
}

/** Im Mod-Log festhalten (falls vorhanden) */
export async function logPremium(text) {
  const cfg = await getConfig();
  const ch = cfg.channels?.modlog || cfg.channels?.log;
  if (ch) await sendMessage(ch, { embeds: [{ color: 0x5ec8ff, description: text }] });
}

/** Vereine mit Vorrang: Manager oder ein Co-VM hat gerade Premium → Set der Vereinsnamen */
export async function premiumClubNames(clubs) {
  const all = (await get("premium")) || {};
  const now = Date.now();
  const active = new Set(Object.entries(all).filter(([, e]) => !e.until || e.until > now).map(([u]) => u));
  const { coIds } = await import("./co.mjs");
  const out = new Set();
  for (const [name, c] of Object.entries(clubs || {})) {
    if ([c.manager, ...coIds(c)].some((u) => u && active.has(u))) out.add(name);
  }
  try { (await import("./data.mjs")).setPremiumTeams(out); } catch { /* egal */ }
  return out;
}

/** Premium-Vereine nach vorne (Reihenfolge innerhalb der Gruppen bleibt wie angemeldet) */
export const premiumFirst = (list, prio) => [...list.filter((c) => prio.has(c)), ...list.filter((c) => !prio.has(c))];

// ---------- 💎 Premium-Verwaltung (nur Staff, im Admin-Panel-Kanal) ----------
export const PREMIUM_DAYS = 30;

/** Liste der aktiven Premium-Mitglieder mit Verein: [{ uid, club, until, note }] */
export async function premiumEntries() {
  const all = (await get("premium")) || {};
  const now = Date.now();
  const { getClubs } = await import("./store.mjs");
  const { coIds } = await import("./co.mjs");
  const clubs = (await getClubs()) || {};
  const clubOf = (u) => Object.entries(clubs).find(([, c]) => c.manager === u || coIds(c).includes(u))?.[0] || null;
  return Object.entries(all)
    .filter(([, e]) => !e.until || e.until > now)
    .map(([uid, e]) => ({ uid, club: clubOf(uid), until: e.until ?? null, note: e.note || "" }))
    .sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity));
}

// ---------- ⏳ Warteliste: wer auf „Premium kaufen“ gedrückt hat ----------
/** Auf die Warteliste setzen (bleibt, bis Premium eingetragen oder gestrichen wird) */
export async function addToWaitlist(uid, { name = "", club = null, note = "", ticket = null } = {}) {
  await mutate("premiumwait", (w) => { w[uid] = { name, club, note, ticket, at: w[uid]?.at ?? Date.now() }; }, { initial: {} });
  await refreshPremiumAdmin().catch(() => {});
}
export async function removeFromWaitlist(uid) {
  const { result: had } = await mutate("premiumwait", (w) => { const h = Boolean(w[uid]); delete w[uid]; return h; }, { initial: {} });
  await refreshPremiumAdmin().catch(() => {});
  return had;
}
/** Warteliste, älteste zuerst: [{ uid, name, club, note, ticket, at }] */
export async function waitlist() {
  return Object.entries((await get("premiumwait")) || {}).map(([uid, e]) => ({ uid, ...e })).sort((a, b) => a.at - b.at);
}

/** Staff-Panel: wer hat Premium, wer wartet + Knöpfe/Auswahl zum Eintragen */
export function premiumAdminPanel(list, wait = []) {
  const esc = (s) => String(s ?? "").replace(/([*_`~|\\>])/g, "\\$1");
  const ts = (ms, f) => `<t:${Math.floor(ms / 1000)}:${f}>`;
  const lines = list.map((e, k) => `**${k + 1}.** 💎 **${e.club ? esc(e.club) : "ohne Verein"}** · <@${e.uid}>\n-# ${e.until ? `läuft bis ${ts(e.until, "D")} (${ts(e.until, "R")})` : "unbegrenzt"}${e.note ? ` · ${esc(e.note)}` : ""}`);
  const wlines = wait.map((e, k) => `**${k + 1}.** ⏳ **${e.club ? esc(e.club) : "ohne Verein"}** · <@${e.uid}> · ${ts(e.at, "R")}${e.ticket ? ` · <#${e.ticket}>` : ""}${e.note ? `\n-# 💬 ${esc(e.note).slice(0, 120)}` : ""}`);
  const label = (e) => `${e.club || "ohne Verein"} · ${e.name || e.uid}`.slice(0, 100);
  const rows = [{ type: 1, components: [
    { type: 2, style: 3, label: `Premium eintragen (${PREMIUM_DAYS} Tage)`, custom_id: "pm:add", emoji: { name: "➕" } },
    { type: 2, style: 4, label: "Premium entfernen", custom_id: "pm:rem", emoji: { name: "➖" }, disabled: !list.length },
  ] }];
  if (wait.length) {
    const opts = wait.slice(0, 25).map((e) => ({ label: label(e), value: e.uid, description: `wartet seit ${new Date(e.at).toLocaleDateString("de-DE", { timeZone: "Europe/Vienna" })}${e.note ? ` · ${e.note}` : ""}`.slice(0, 100), emoji: { name: "⏳" } }));
    rows.push({ type: 1, components: [{ type: 3, custom_id: "pm:wl", placeholder: `✅ Aus Warteliste eintragen (${PREMIUM_DAYS} Tage)…`, options: opts }] });
    rows.push({ type: 1, components: [{ type: 3, custom_id: "pm:wldel", placeholder: "🗑️ Von der Warteliste streichen…", options: opts.map((o) => ({ ...o, emoji: { name: "🗑️" } })) }] });
  }
  return {
    embeds: [{
      color: 0x5ec8ff,
      title: `💎 PREMIUM-VEREINE · ${list.length} aktiv`,
      description: ((lines.length ? lines.join("\n") : "-# Gerade hat niemand Premium.") +
        `\n\n**⏳ WARTELISTE · ${wait.length}** – haben auf „Premium kaufen“ gedrückt\n` +
        (wlines.length ? wlines.join("\n") : "-# Niemand wartet.") +
        `\n\n**So geht's:** Hat jemand bezahlt, wähl ihn unten bei **„Aus Warteliste eintragen“** – dann gilt Premium **${PREMIUM_DAYS} Tage** und er ist von der Warteliste runter. Andere Mitglieder trägst du mit **➕** ein.\n-# Premium läuft automatisch ab, 3 Tage vorher kommt eine Erinnerung.`).slice(0, 4000),
      footer: { text: "Nur Turnierleitung · aktualisiert sich automatisch" },
    }],
    components: rows,
    allowed_mentions: { parse: [] },
  };
}

/** Staff-Panel im Admin-Panel-Kanal posten bzw. aktualisieren */
export async function refreshPremiumAdmin() {
  const cfg = await getConfig();
  const ch = cfg.channels?.adminpanel || cfg.channels?.admin; if (!ch) return;
  const { upsertMessage } = await import("./discord.mjs");
  const p = (await get("panels")) || {};
  const id = await upsertMessage(ch, p.premiumadmin, premiumAdminPanel(await premiumEntries(), await waitlist()));
  if (id && id !== p.premiumadmin) await mutate("panels", (x) => { x.premiumadmin = id; }, { initial: { over: [] } });
}
