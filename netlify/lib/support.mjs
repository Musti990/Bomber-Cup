// Support-Tickets.
// Tickets: privater Kanal pro Anliegen (Person + Staff), beim Schließen wird der Kanal gelöscht – kein Verlauf.
import { get, mutate, getConfig } from "./store.mjs";
import { discord, sendMessage, editMessage, upsertMessage, sendWithFile } from "./discord.mjs";
import { notify } from "./notify.mjs";
import { enqueue } from "./roles.mjs";
import { COLOR, ANON_IDS } from "./data.mjs";
import { langButtons, getLang, localize } from "./i18n.mjs";
import { actor, isHidden, STAFF_NAME } from "./undercover.mjs";

const G = () => process.env.DISCORD_GUILD_ID;
const P = { VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, FILES: 1n << 15n, HISTORY: 1n << 16n, MANAGE: 1n << 4n };
const bits = (...xs) => xs.reduce((a, b) => a | b, 0n).toString();
const MEMBER = bits(P.VIEW, P.SEND, P.HISTORY, P.FILES, P.EMBED);
const btn = (label, custom_id, style = 2, extra = {}) => ({ type: 2, style, label, custom_id, ...extra });
const row = (...components) => ({ type: 1, components });
const site = () => process.env.SITE_URL || process.env.URL || process.env.PUBLIC_URL || "";
const esc = (s) => String(s ?? "").replace(/([*_`~|\\>])/g, "\\$1");

// ---------- Einstellungen ----------
export const TICKET_CATS = {
  frage: { label: "Frage", emoji: "❓" },
  spiel: { label: "Problem mit Spiel/Ergebnis", emoji: "⚽" },
  melden: { label: "Spieler melden", emoji: "🚩" },
  sperre: { label: "Einspruch gegen Sperre", emoji: "⚖️" },
  sonst: { label: "Sonstiges", emoji: "📝" },
  vm: { label: "VM-Anfrage", emoji: "👔", internal: true }, // nur über „VM werden“, nicht im Ticket-Menü
  premium: { label: "Premium", emoji: "💎", ph: "z. B. Ich möchte Premium für meinen Verein / ich habe per PayPal bezahlt (Name + Verein)." },
};
/** Staff für Tickets: Turnierleitung, Server-Admins */
export function isTicketStaff(member, cfg) {
  const r = member?.roles || [];
  if ((BigInt(member?.permissions ?? "0") & 8n) === 8n) return true;
  return [cfg.roles?.turnierleitung, process.env.ADMIN_ROLE_ID].some((id) => id && r.includes(id));
}
export const isServerAdmin = (member) => (BigInt(member?.permissions ?? "0") & 8n) === 8n;
const staffRoles = (cfg) => [cfg.roles?.turnierleitung].filter(Boolean);

// =====================================================================
// Tickets
// =====================================================================
export function ticketPanel() {
  return {
    embeds: [{
      color: COLOR, title: "🛟 SUPPORT",
      thumbnail: { url: `${site()}/logo.jpg` },
      description: "Du hast eine Frage, ein Problem mit einem Spiel oder willst etwas melden?\nÖffne ein Ticket – nur du und das Staff-Team sehen es.",
      fields: Object.values(TICKET_CATS).filter((c) => !c.internal).map((c) => ({ name: `${c.emoji} ${c.label}`, value: "\u200b", inline: true })),
      footer: { text: "Pro Person ist ein offenes Ticket möglich." },
    }],
    components: [row(btn("Ticket öffnen", "tk_open", 1, { emoji: { name: "🎫" } })), langButtons("ticket")],
  };
}

export function ticketCatSelect() {
  return {
    content: "**Worum geht es?**",
    components: [row({
      type: 3, custom_id: "tk_cat", placeholder: "Kategorie wählen",
      options: Object.entries(TICKET_CATS).filter(([, c]) => !c.internal).map(([value, c]) => ({ label: c.label, value, emoji: { name: c.emoji } })),
    })],
  };
}

export function ticketModal(cat) {
  return {
    type: 9,
    data: {
      custom_id: `tk_m:${cat}`, title: `${TICKET_CATS[cat]?.label || "Ticket"}`.slice(0, 45),
      components: [row({ type: 4, custom_id: "text", label: "Beschreib dein Anliegen", style: 2, required: true, min_length: 10, max_length: 1000, placeholder: TICKET_CATS[cat]?.ph || "Was ist passiert? Wer ist beteiligt? Spiel-Nr., falls es um ein Spiel geht." })],
    },
  };
}

function ticketControls(claimedBy) {
  return [row(
    btn(claimedBy ? "Übernommen" : "Übernehmen", "tk_claim", 3, { emoji: { name: "🙋" }, disabled: !!claimedBy }),
    btn("Person hinzufügen", "tk_add", 2, { emoji: { name: "➕" } }),
    btn("Ticket schließen", "tk_close", 4, { emoji: { name: "🔒" } }),
  )];
}

/** Text im Ticket in der Sprache des Erstellers (Standard Deutsch); Knöpfe bleiben für das Staff auf Deutsch */
async function forOwner(tk, msg) {
  const lang = await getLang(tk?.uid);
  if (lang === "de") return msg;
  const { components, ...rest } = msg;
  return { ...localize(rest, lang), ...(components ? { components } : {}) };
}

/** Wer bei neuen Tickets markiert wird: Turnierleitung, Owner und alle Admin-Rollen (keine Bot-Rollen) */
async function pingRoles(cfg) {
  const ids = new Set([cfg.roles?.turnierleitung, cfg.roles?.owner].filter(Boolean));
  try {
    const all = (await discord(`/guilds/${process.env.DISCORD_GUILD_ID}/roles`)) || [];
    for (const r of all) if (!r.managed && r.id !== process.env.DISCORD_GUILD_ID && (BigInt(r.permissions) & 8n) === 8n) ids.add(r.id);
  } catch {}
  return [...ids];
}

function ticketWelcome(tk, cfg, roles = staffRoles(cfg)) {
  const c = TICKET_CATS[tk.cat] || TICKET_CATS.sonst;
  return {
    content: `<@${tk.uid}> ${roles.map((r) => `<@&${r}>`).join(" ")}`,
    allowed_mentions: { users: [tk.uid], roles },
    embeds: [{
      color: COLOR, title: `${c.emoji} Ticket #${String(tk.n).padStart(4, "0")} · ${c.label}`,
      description: `${tk.text ? esc(tk.text) : "–"}\n\n-# Das Staff-Team meldet sich hier. Schließen kann das Ticket die Person selbst oder der Staff – der Kanal wird dann gelöscht.`,
      footer: { text: "Bomber Cup · Support" },
    }],
    components: ticketControls(tk.claimedBy),
  };
}

/** 💎 Kategorie „Support Premium“: hier landen Premium-Tickets. Fehlt sie, wird sie angelegt (nur Staff sieht sie). */
export async function premiumTicketCategory(cfg) {
  cfg = cfg || (await getConfig());
  const cur = cfg.channels?.supportPremium;
  if (cur && (await discord(`/channels/${cur}`))?.type === 4) return cur;
  const supCat = cfg.channels?.support ? (await discord(`/channels/${cfg.channels.support}`))?.parent_id : null;
  const pos = supCat ? (await discord(`/channels/${supCat}`))?.position : undefined;
  const ch = await discord(`/guilds/${G()}/channels`, "POST", {
    name: "💎 Support Premium", type: 4, ...(pos != null ? { position: pos + 1 } : {}),
    permission_overwrites: [
      { id: G(), type: 0, allow: "0", deny: bits(P.VIEW) },
      { id: process.env.DISCORD_APP_ID, type: 1, allow: bits(P.VIEW, P.SEND, P.HISTORY, P.EMBED, P.FILES, P.MANAGE), deny: "0" },
      ...staffRoles(cfg).map((r) => ({ id: r, type: 0, allow: MEMBER, deny: "0" })),
    ].filter((o) => o.id),
  }, { reason: "Kategorie für Premium-Tickets" });
  if (!ch?.id) return supCat || null; // notfalls in die normale Support-Kategorie
  await mutate("config", (c) => { c.channels = c.channels || {}; c.channels.supportPremium = ch.id; }, { initial: { channels: {}, roles: {} } });
  return ch.id;
}

/** Kanal-Prüfung: gibt es den Ticket-Kanal noch? */
async function channelExists(id) { return !!(id && (await discord(`/channels/${id}`))); }

/**
 * Ticket öffnen. Rückgabe: { channelId, existing? }
 * extra: weitere Nutzer, die das Ticket sehen sollen.
 */
export async function createTicket({ uid, name, cat, text, extra = [] }) {
  const cfg = await getConfig();
  const old = (await get("tickets"))?.open?.[uid];
  const pending = (v) => String(v).startsWith("p:") && Date.now() - Number(String(v).slice(2)) < 120000;
  if (old && pending(old)) throw new Error("Dein Ticket wird gerade erstellt – einen Moment.");
  if (old && !String(old).startsWith("p:") && (await channelExists(old))) {
    for (const u of extra) await addToTicket(old, u);
    return { channelId: old, existing: true };
  }
  const { result: n } = await mutate("tickets", (t) => {
    t.open ||= {}; t.byCh ||= {};
    if (t.open[uid] && t.open[uid] !== old) return null; // gerade parallel geöffnet
    t.n = (t.n || 0) + 1; t.open[uid] = `p:${Date.now()}`;
    return t.n;
  }, { initial: { n: 0, open: {}, byCh: {} } });
  if (!n) throw new Error("Dein Ticket wird gerade erstellt – einen Moment.");

  const parent = cat === "premium" ? await premiumTicketCategory(cfg) : cfg.channels.support ? (await discord(`/channels/${cfg.channels.support}`))?.parent_id : null;
  const slug = String(name || "user").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "user";
  const overwrites = [
    { id: G(), type: 0, allow: "0", deny: bits(P.VIEW) },
    { id: process.env.DISCORD_APP_ID, type: 1, allow: bits(P.VIEW, P.SEND, P.HISTORY, P.EMBED, P.FILES, P.MANAGE), deny: "0" },
    { id: uid, type: 1, allow: MEMBER, deny: "0" },
    ...staffRoles(cfg).map((r) => ({ id: r, type: 0, allow: MEMBER, deny: "0" })),
    ...extra.filter((u) => u !== uid).map((u) => ({ id: u, type: 1, allow: MEMBER, deny: "0" })),
  ].filter((o) => o.id);
  const ch = await discord(`/guilds/${G()}/channels`, "POST", {
    name: `ticket-${String(n).padStart(4, "0")}-${slug}`, type: 0, parent_id: parent || undefined,
    topic: `${TICKET_CATS[cat]?.label || "Ticket"} · von <@${uid}>`, permission_overwrites: overwrites,
  }, { reason: `Ticket #${n}` });
  if (!ch) {
    await mutate("tickets", (t) => { if (String(t.open[uid]).startsWith("p:")) delete t.open[uid]; });
    throw new Error("Ich konnte keinen Ticket-Kanal anlegen – fehlt dem Bot das Recht „Kanäle verwalten“?");
  }
  const tk = { uid, n, cat, text, at: Date.now(), claimedBy: null, msg: null };
  const msg = await sendMessage(ch.id, await forOwner(tk, ticketWelcome(tk, cfg, await pingRoles(cfg))));
  tk.msg = msg?.id ?? null;
  await mutate("tickets", (t) => { t.open[uid] = ch.id; t.byCh[ch.id] = tk; });
  return { channelId: ch.id, existing: false };
}

export async function ticketOf(channelId) { return (await get("tickets"))?.byCh?.[channelId] ?? null; }

export async function claimTicket(channelId, byUid) {
  const cfg = await getConfig();
  const { result: tk } = await mutate("tickets", (t) => { const x = t.byCh?.[channelId]; if (!x || x.claimedBy) return null; x.claimedBy = byUid; return x; }, { initial: {} });
  if (!tk) throw new Error("Dieses Ticket wurde schon übernommen.");
  if (tk.msg) await editMessage(channelId, tk.msg, await forOwner(tk, { ...ticketWelcome(tk, cfg), content: undefined, allowed_mentions: { parse: [] } }));
  await sendMessage(channelId, await forOwner(tk, { content: `🙋 ${await actor(byUid)} kümmert sich um dieses Ticket.`, allowed_mentions: { parse: [] } }));
}

export async function addToTicket(channelId, userId) {
  const ok = await discord(`/channels/${channelId}/permissions/${userId}`, "PUT", { type: 1, allow: MEMBER, deny: "0" });
  if (!ok) throw new Error("Ich konnte die Person nicht hinzufügen.");
  await sendMessage(channelId, await forOwner(await ticketOf(channelId), { content: `➕ <@${userId}> wurde zum Ticket hinzugefügt.`, allowed_mentions: { users: [userId] } }));
}

// ---------- Ticket-Archiv ----------
const fmtTime = (ms) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
const snowTime = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);

/** Alle Nachrichten eines Ticket-Kanals holen (älteste zuerst, max. 3000) */
async function ticketMessages(channelId) {
  const out = []; let before = null;
  for (let k = 0; k < 30; k++) {
    const list = await discord(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`);
    if (!Array.isArray(list) || !list.length) break;
    out.push(...list); before = list[list.length - 1].id;
    if (list.length < 100) break;
  }
  return out.reverse();
}

/** Verlauf als Text: [07.12.2026, 18:30] Name: Nachricht (versteckte Staff-Konten erscheinen als „Turnierleitung“) */
export async function ticketTranscript(tk, msgs, closedBy) {
  const hidden = async (id) => ANON_IDS.has(String(id)) || (await isHidden(id));
  const names = new Map();
  const nameOf = async (u) => { if (!u) return "?"; if (await hidden(u.id)) return STAFF_NAME; if (!names.has(u.id)) names.set(u.id, `${u.global_name || u.username}${u.bot ? " [Bot]" : ""} (${u.id})`); return names.get(u.id); };
  const clean = async (t) => { let x = String(t || ""); for (const id of [...x.matchAll(/<@!?(\d+)>/g)].map((m) => m[1])) if (await hidden(id)) x = x.split(`<@${id}>`).join(STAFF_NAME).split(`<@!${id}>`).join(STAFF_NAME); return x; };
  const head = [
    `Ticket #${String(tk.n).padStart(4, "0")} · ${TICKET_CATS[tk.cat]?.label || "Ticket"}`,
    `Eröffnet: ${fmtTime(tk.at || Date.now())} von ${await hidden(tk.uid) ? STAFF_NAME : `Discord-ID ${tk.uid}`}`,
    `Übernommen: ${tk.claimedBy ? (await hidden(tk.claimedBy) ? STAFF_NAME : tk.claimedBy) : "–"}`,
    `Geschlossen: ${fmtTime(Date.now())} von ${await hidden(closedBy) ? STAFF_NAME : closedBy}`,
    `Nachrichten: ${msgs.length}`,
    "".padEnd(60, "="), "",
  ];
  const lines = [];
  for (const m of msgs) {
    const parts = [];
    if (m.content) parts.push(await clean(m.content));
    for (const e of m.embeds || []) { const t = [e.title, e.description].filter(Boolean).join(" – "); if (t) parts.push(`[Embed] ${await clean(t)}`); }
    for (const a of m.attachments || []) parts.push(`[Anhang] ${a.filename} ${a.url}`);
    if (!parts.length) continue;
    lines.push(`[${fmtTime(snowTime(m.id))}] ${await nameOf(m.author)}: ${parts.join("\n    ")}`);
  }
  return head.concat(lines).join("\n") + "\n";
}

/** Verlauf ins Ticket-Archiv posten (Kanal „Ticket-Archiv“, nur Turnierleitung). Fehler stoppen das Schließen nicht. */
async function archiveTicket(cfg, tk, channelId, closedBy) {
  const arch = cfg.channels?.tkarchiv; if (!arch || !tk) return false;
  const msgs = await ticketMessages(channelId);
  const text = await ticketTranscript(tk, msgs, closedBy);
  const c = TICKET_CATS[tk.cat] || TICKET_CATS.sonst;
  const who = async (id) => (id ? ((await isHidden(id)) || ANON_IDS.has(String(id)) ? STAFF_NAME : `<@${id}>`) : "–");
  const payload = { allowed_mentions: { parse: [] }, embeds: [{ color: COLOR, title: `🗄️ Ticket #${String(tk.n).padStart(4, "0")} · ${c.emoji} ${c.label}`, fields: [
    { name: "Eröffnet von", value: await who(tk.uid), inline: true },
    { name: "Übernommen von", value: await who(tk.claimedBy), inline: true },
    { name: "Geschlossen von", value: await who(closedBy), inline: true },
    { name: "Eröffnet", value: tk.at ? `<t:${Math.floor(tk.at / 1000)}:f>` : "–", inline: true },
    { name: "Geschlossen", value: `<t:${Math.floor(Date.now() / 1000)}:f>`, inline: true },
    { name: "Nachrichten", value: String(msgs.length), inline: true },
    ...(tk.text ? [{ name: "Anliegen", value: String(tk.text).slice(0, 1000) }] : []),
  ], footer: { text: "Kompletter Verlauf in der Datei · Anhänge-Links von Discord laufen nach einiger Zeit ab" } }] };
  const r = await sendWithFile(arch, payload, `ticket-${String(tk.n).padStart(4, "0")}.txt`, Buffer.from(text, "utf8"), "text/plain; charset=utf-8");
  return !!r?.id;
}

export async function closeTicket(channelId, byUid) {
  const cfg = await getConfig();
  const tk0 = (await get("tickets"))?.byCh?.[channelId] ?? null;
  const archived = tk0 ? await archiveTicket(cfg, tk0, channelId, byUid).catch((e) => { console.error("Ticket-Archiv:", e?.message || e); return false; }) : false;
  const { result: tk } = await mutate("tickets", (t) => {
    const x = t.byCh?.[channelId]; if (!x) return null;
    delete t.byCh[channelId];
    if (t.open?.[x.uid] === channelId) delete t.open[x.uid];
    return x;
  }, { initial: {} });
  await discord(`/channels/${channelId}`, "DELETE", undefined, { reason: `Ticket geschlossen von ${byUid}` });
  const log = cfg.channels.admin || cfg.channels.log;
  if (tk && log) await sendMessage(log, { content: `🔒 Ticket #${String(tk.n).padStart(4, "0")} (${TICKET_CATS[tk.cat]?.label || "Ticket"}) von <@${tk.uid}> wurde von ${await actor(byUid)} geschlossen.${archived ? ` · 🗄️ Verlauf im <#${cfg.channels.tkarchiv}>` : ""}`, allowed_mentions: { parse: [] } });
}

export async function refreshTicketPanel() {
  const cfg = await getConfig(); if (!cfg.channels.support) return;
  const p = (await get("panels")) || {};
  const id = await upsertMessage(cfg.channels.support, p.ticket, ticketPanel());
  if (id && id !== p.ticket) await mutate("panels", (x) => { x.ticket = id; }, { initial: { over: [] } });
}
