// Sperren: Spieler (einzelne Personen) und Teams (ganze Mannschaften), laufen automatisch ab.
// Zwei Listen in zwei Kanälen: „Spieler-Sperren“ (cfg.channels.ban) und „Team-Sperren“ (cfg.channels.banteam).
// Eintrag Spieler: { user, club, … } · Eintrag Team: { kind: "team", club, … }
import { isCo, coIds, leadIds } from "./co.mjs";
import { get, mutate, getConfig, getClubs } from "./store.mjs";
import { sendMessage, upsertMessage } from "./discord.mjs";
import { notify } from "./notify.mjs";
import { BAN_REASONS, BAN_PERM_UNTIL, COLOR, flagOf, banDur, banUntilText } from "./data.mjs";
import * as V from "./views.mjs";
import { actor } from "./undercover.mjs";

export const isTeamBan = (b) => b?.kind === "team";
export const activeBans = (bans, now = Date.now()) => (bans || []).filter((b) => b.until > now);
export async function getActiveBans() { return activeBans(await get("bans")); }
export async function getPlayerBans() { return (await getActiveBans()).filter((b) => !isTeamBan(b)); }
export async function getTeamBans() { return (await getActiveBans()).filter(isTeamBan); }
export const banOf = (bans, uid) => activeBans(bans).find((b) => !isTeamBan(b) && b.user === uid) || null;

/** Ist eine der Personen gesperrt? Gibt die Sperre zurück. */
export async function findBan(userIds) {
  return (await getPlayerBans()).find((b) => userIds.includes(b.user)) || null;
}
/** Ist die Mannschaft als Team gesperrt? */
export async function teamBanOf(club) {
  const k = String(club).toLowerCase();
  return (await getTeamBans()).find((b) => String(b.club).toLowerCase() === k) || null;
}

const people = (c) => (c ? [c.manager, ...coIds(c), ...leadIds(c)].filter(Boolean) : []);

export async function refreshBanPanel() {
  const cfg = await getConfig();
  const panels = (await get("panels")) || {};
  if (cfg.channels.ban) {
    const id = await upsertMessage(cfg.channels.ban, panels.ban, V.banPanel(await getPlayerBans(), await getClubs()));
    if (id && id !== panels.ban) await mutate("panels", (p) => { p.ban = id; }, { initial: { over: [] } });
  }
  if (cfg.channels.banteam) {
    const id = await upsertMessage(cfg.channels.banteam, panels.banteam, V.banTeamPanel(await getTeamBans()));
    if (id && id !== panels.banteam) await mutate("panels", (p) => { p.banteam = id; }, { initial: { over: [] } });
  }
}

/** Personen sperren */
export async function ban(users, reason, days, byId, note = "") {
  const cfg = await getConfig(), clubs = await getClubs();
  const now = Date.now(), perm = days === 0, until = perm ? BAN_PERM_UNTIL : now + days * 86400000;
  const clubOf = (u) => Object.entries(clubs).find(([, c]) => c.manager === u || isCo(c, u) || leadIds(c).includes(u))?.[0] || null;
  await mutate("bans", (list) => {
    for (const u of users) {
      const old = list.find((b) => !isTeamBan(b) && b.user === u && b.until > now);
      if (old) Object.assign(old, { reason, days, perm, start: now, until, by: byId, note, club: clubOf(u) });
      else list.push({ id: `${now}-${u}`, user: u, club: clubOf(u), reason, days, perm, start: now, until, by: byId, note });
    }
  }, { initial: [] });
  for (const u of users) {
    await notify(u, { embeds: [{ color: COLOR, title: "🚫 Du wurdest gesperrt", description: `${perm ? "Du bist **unbefristet** gesperrt – bis die Turnierleitung die Sperre aufhebt." : `Du bist für **${banDur(days)}** gesperrt – ${banUntilText({ until }, "F")}.`}\n**Grund:** ${BAN_REASONS[reason]}\n\nIn dieser Zeit kann deine Mannschaft an keinem Cup teilnehmen. Fragen bitte an die Turnierleitung.` }] });
  }
  if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `🚫 ${users.map((u) => `<@${u}>`).join(" ")} gesperrt ${perm ? "**unbefristet**" : `für **${banDur(days)}**`} von ${await actor(byId)} – ${BAN_REASONS[reason]}${note ? `\n> Notiz: ${note}` : ""}` });
  await refreshBanPanel();
}

/** Ganze Mannschaft sperren */
export async function banTeam(club, reason, days, byId, note = "") {
  const cfg = await getConfig(), clubs = await getClubs();
  const now = Date.now(), perm = days === 0, until = perm ? BAN_PERM_UNTIL : now + days * 86400000;
  await mutate("bans", (list) => {
    const old = list.find((b) => isTeamBan(b) && b.club === club && b.until > now);
    if (old) Object.assign(old, { reason, days, perm, start: now, until, by: byId, note });
    else list.push({ id: `${now}-team`, kind: "team", club, reason, days, perm, start: now, until, by: byId, note });
  }, { initial: [] });
  for (const u of people(clubs[club])) {
    await notify(u, { embeds: [{ color: COLOR, title: "⛔ Dein Team wurde gesperrt", description: `${flagOf(club)} **${V.esc(club)}** ist ${perm ? "**unbefristet** gesperrt – bis die Turnierleitung die Sperre aufhebt." : `für **${banDur(days)}** gesperrt – ${banUntilText({ until }, "F")}.`}\n**Grund:** ${BAN_REASONS[reason]}\n\nIn dieser Zeit kann sich euer Team zu keinem Cup anmelden. Fragen bitte an die Turnierleitung.` }] });
  }
  if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `⛔ Team **${club}** gesperrt ${perm ? "**unbefristet**" : `für **${banDur(days)}**`} von ${await actor(byId)} – ${BAN_REASONS[reason]}${note ? `\n> Notiz: ${note}` : ""}`, allowed_mentions: { parse: [] } });
  await refreshBanPanel();
}

export async function lift(user, byId) {
  const cfg = await getConfig();
  const { result } = await mutate("bans", (list) => { const b = list.find((x) => !isTeamBan(x) && x.user === user && x.until > Date.now()); if (!b) return false; b.until = Date.now() - 1; b.perm = false; b.liftedBy = byId; return true; }, { initial: [] });
  if (!result) return false;
  if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `✅ Sperre von <@${user}> aufgehoben von ${await actor(byId)}.` });
  await notify(user, { embeds: [{ color: COLOR, title: "✅ Sperre aufgehoben", description: "Deine Sperre wurde von der Turnierleitung aufgehoben. Ihr könnt euch wieder zu Cups anmelden." }] });
  await refreshBanPanel();
  return true;
}

export async function liftTeam(club, byId) {
  const cfg = await getConfig();
  const { result } = await mutate("bans", (list) => { const b = list.find((x) => isTeamBan(x) && x.club === club && x.until > Date.now()); if (!b) return false; b.until = Date.now() - 1; b.perm = false; b.liftedBy = byId; return true; }, { initial: [] });
  if (!result) return false;
  if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `✅ Team-Sperre von **${club}** aufgehoben von ${await actor(byId)}.`, allowed_mentions: { parse: [] } });
  for (const u of people((await getClubs())[club])) await notify(u, { embeds: [{ color: COLOR, title: "✅ Team-Sperre aufgehoben", description: `Die Sperre von **${V.esc(club)}** wurde aufgehoben. Ihr könnt euch wieder zu Cups anmelden.` }] });
  await refreshBanPanel();
  return true;
}

/** Vom Timer: abgelaufene Sperren entfernen */
export async function expireBans(now = Date.now()) {
  const list = (await get("bans")) || [];
  const expired = list.filter((b) => b.until <= now && !b.done);
  if (!expired.length) return;
  const cfg = await getConfig(), clubs = await getClubs();
  await mutate("bans", (l) => {
    for (const b of l) if (b.until <= now) b.done = true;
    // Alte Einträge nach 60 Tagen löschen
    for (let i = l.length - 1; i >= 0; i--) if (l[i].until < now - 60 * 86400000) l.splice(i, 1);
  }, { initial: [] });
  for (const b of expired) {
    if (b.liftedBy) continue;
    if (isTeamBan(b)) {
      if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `⏱️ Team-Sperre von **${b.club}** ist abgelaufen und wurde automatisch entfernt.`, allowed_mentions: { parse: [] } });
      for (const u of people(clubs[b.club])) await notify(u, { embeds: [{ color: COLOR, title: "⏱️ Team-Sperre abgelaufen", description: `Die Sperre von **${V.esc(b.club)}** ist abgelaufen. Ihr könnt euch wieder zu Cups anmelden.` }] });
      continue;
    }
    if (cfg.channels.log) await sendMessage(cfg.channels.log, { content: `⏱️ Sperre von <@${b.user}> ist abgelaufen und wurde automatisch entfernt.` });
    await notify(b.user, { embeds: [{ color: COLOR, title: "⏱️ Sperre abgelaufen", description: "Deine Sperre ist abgelaufen. Ihr könnt euch wieder zu Cups anmelden." }] });
  }
  await refreshBanPanel();
}
