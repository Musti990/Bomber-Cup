// 🔔 KI-Kanal meldet sich von selbst (läuft jede Minute, ohne Ping, ohne Google):
// - 10 Min. vor Check-in-Ende: welche Teams fehlen noch (Liste schrumpft mit, verschwindet danach)
// - Spiele, die zu lange offen sind. Messung 704/705: alle 127 Gruppen-Meldungen kamen spätestens 30 Min. nach Start.
import { get, set, del, keys, getConfig, getClubs } from "./store.mjs";
import { sendMessage, editMessage, deleteMessage } from "./discord.mjs";
import * as T from "./tournament.mjs";
import { allTournaments, membersOf } from "./flow.mjs";
import { esc } from "./views.mjs";
import { isFreilos } from "./data.mjs";

export const CHECKIN_WARN = 10 * 60000, GROUP_OPEN = 30 * 60000, KO_OPEN = 35 * 60000;
const YELLOW = 0xffb020;
export const missingTeams = (t) => (t.playing || []).filter((c) => !isFreilos(c) && !t.checked?.includes(c));

/** Überfällige Spiele: [{ m, since }] · koSeen = wann der Bot die K.-o.-Runde zuerst gesehen hat */
export function overdue(t, now, koSeen = {}) {
  const real = (m) => m.status !== "fertig" && m.home && m.away && !isFreilos(m.home) && !isFreilos(m.away);
  if (t.status === "gruppen" && t.kickoffDone) return t.matches.filter((m) => m.phase === "gruppe" && m.round <= t.round && real(m)).map((m) => ({ m, since: T.roundStart(t, m.round) })).filter((x) => now - x.since >= GROUP_OPEN);
  if (t.status === "ko" && koSeen[t.koRound]) return t.matches.filter((m) => m.phase === "ko" && m.round === t.koRound && real(m)).map((m) => ({ m, since: koSeen[t.koRound] })).filter((x) => now - x.since >= KO_OPEN);
  return [];
}

const lines = (arr, max = 3800) => { let s = "", k = 0; for (const l of arr) { if (s.length + l.length > max) break; s += (s ? "\n" : "") + l; k++; } return s + (k < arr.length ? `\n… und ${arr.length - k} weitere` : ""); };
const people = (clubs, c) => membersOf(clubs, c).slice(0, 3).map((u) => `<@${u}>`).join(" ") || "–";
const state = (m) => (m.status === "konflikt" ? " · ⚠️ Konflikt" : m.pendingBy ? " · wartet auf Bestätigung" : "");
const box = (title, text, button) => ({ content: "", embeds: [{ color: YELLOW, title, description: text, footer: { text: "Automatische Meldung · verschwindet, wenn es erledigt ist" } }], components: [{ type: 1, components: [button, { type: 2, style: 2, label: "KI fragen", emoji: { name: "🤖" }, custom_id: "ki_ask" }] }], allowed_mentions: { parse: [] } });

async function step(ch, t, now, clubs) {
  const key = `kiwarn:${t.channelId}`;
  let s = await get(key);
  if (s && s.cup !== t.createdAt) { for (const x of [s.ci, s.open]) if (x?.id) await deleteMessage(ch, x.id); s = null; }
  s ||= { cup: t.createdAt, ko: {} };
  const before = JSON.stringify(s);
  if (t.status === "ko" && !s.ko[t.koRound]) s.ko[t.koRound] = now;

  const end = t.times?.checkinEnd || 0;
  const miss = t.status === "checkin" && now >= end - CHECKIN_WARN && now < end ? missingTeams(t) : [];
  const sig = miss.join("|");
  if (!miss.length) { if (s.ci?.id) await deleteMessage(ch, s.ci.id); delete s.ci; }
  else if (s.ci?.sig !== sig) {
    const g = (c) => t.groups.find((x) => x.teams.includes(c))?.name || "?";
    const p = box(`⏳ ${miss.length} ${miss.length === 1 ? "Team fehlt" : "Teams fehlen"} noch beim Check-in`, `**${esc(t.name)}** · Check-in endet <t:${Math.floor(end / 1000)}:R>\n\n${lines(miss.map((c) => `• Gruppe ${g(c)} · **${esc(c)}** · ${people(clubs, c)}`))}`, { type: 2, style: 1, label: "Wer fehlt?", emoji: { name: "⏳" }, custom_id: "ki_q:fehlt" });
    if (s.ci?.id) { await editMessage(ch, s.ci.id, p); s.ci.sig = sig; }
    else { const m = await sendMessage(ch, p); if (m?.id) s.ci = { id: m.id, sig }; }
  }

  const od = overdue(t, now, s.ko), ids = od.map((x) => x.m.id);
  if (!od.length) { if (s.open?.id) await deleteMessage(ch, s.open.id); delete s.open; }
  else {
    const osig = od.map((x) => x.m.id + state(x.m)).join("|");
    if (s.open?.sig !== osig) {
      const p = box(`⏰ ${od.length} ${od.length === 1 ? "Spiel ist" : "Spiele sind"} schon lange offen`, `**${esc(t.name)}**\n\n${lines(od.map(({ m, since }) => `• **#${m.id}** ${m.phase === "gruppe" ? `Gr. ${m.group}` : m.p3 ? "Platz 3" : T.koRoundName(t, m.round)} · ${esc(m.home)} – ${esc(m.away)} · gestartet <t:${Math.floor(since / 1000)}:R>${state(m)}`))}`, { type: 2, style: 1, label: "Offene Spiele", emoji: { name: "📋" }, custom_id: "ki_q:offen" });
      const fresh = ids.some((i) => !s.open?.ids.includes(i)); // neues Spiel → neue Nachricht, damit man es bemerkt
      if (s.open?.id && !fresh) { await editMessage(ch, s.open.id, p); s.open = { ...s.open, ids, sig: osig }; }
      else { const m = await sendMessage(ch, p); if (m?.id) { if (s.open?.id) await deleteMessage(ch, s.open.id); s.open = { id: m.id, ids, sig: osig }; } }
    }
  }
  if (JSON.stringify(s) !== before) await set(key, s);
}

export async function runKiWarnings(now = Date.now()) {
  const ch = (await getConfig()).channels?.ki; if (!ch) return;
  const live = (await allTournaments()).filter((t) => !t.test && ["checkin", "gruppen", "ko"].includes(t.status));
  if (live.length) { const clubs = await getClubs(); for (const t of live) await step(ch, t, now, clubs).catch((e) => console.error("KI-Warnung:", e?.message || e)); }
  const ok = new Set(live.map((t) => `kiwarn:${t.channelId}`));
  for (const k of await keys("kiwarn:")) if (!ok.has(k)) { const s = await get(k); for (const x of [s?.ci, s?.open]) if (x?.id) await deleteMessage(ch, x.id); await del(k); } // Cup vorbei → aufräumen
}
