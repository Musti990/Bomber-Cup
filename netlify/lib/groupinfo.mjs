// Info-Kanal pro Gruppe (ℹ️ Gruppe-X-Info): Info-Post mit Kanälen, Rollen, Rechten und Ablauf.
// Dazu das Panel im Kanal „Turnierleitung“: Nachricht an eine oder mehrere Gruppen schicken (landet im Info-Kanal, pingt die Gruppenrolle).
import { get, mutate, getConfig } from "./store.mjs";
import { sendMessage, upsertMessage, deleteMessage } from "./discord.mjs";
import { COLOR, GROUP_NAMES, FREIGABE_MIN, TOLERANZ_MIN, ROUND_GAP_MIN } from "./data.mjs";

const btn = (label, custom_id, style = 2, extra = {}) => ({ type: 2, style, label, custom_id, ...extra });
const row = (...components) => ({ type: 1, components });
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Info-Post für eine Gruppe */
export function groupInfoPost(g, ch = {}) {
  const link = (k, name) => (ch[k] ? `<#${ch[k]}>` : `**${name}**`);
  const kick = 21 * 60, days = [0, 1, 2, 3, 4].map((k) => hhmm(kick + k * ROUND_GAP_MIN)).join(" · ");
  return {
    embeds: [{
      color: COLOR,
      title: `ℹ️ GRUPPE ${g} · INFO`,
      description:
        `Hier kommen alle wichtigen Ansagen der **Turnierleitung** für Gruppe ${g} rein.\n-# Schreiben kann hier nur die Turnierleitung – Fragen bitte per Support-Ticket.\n\n` +
        `**📍 Eure Kanäle**\n` +
        `⚽ ${link("g" + g, "Gruppe " + g)} – Auslosung, Check-in, Freigaben & Spielplan\n` +
        `📥 ${link("r" + g, g + "-Ergebnisse")} – Ergebnisse eintragen oder von EA holen\n` +
        `ℹ️ Dieser Kanal – Ansagen der Turnierleitung`,
      fields: [
        { name: "👥 Rollen & Rechte", value:
          "👔 **VM** – Team an-/abmelden, einchecken, Ergebnisse eintragen, Größenvideo anfordern\n" +
          "🤝 **Co-VM** – darf alles wie der VM\n" +
          "🧭 **Gruppenleiter** – einchecken und Ergebnisse eintragen / von EA holen\n" +
          "⚽ **Spieler** – mitlesen und mitfiebern\n" +
          "🛡️ **Turnierleitung** – entscheidet bei Streit und schreibt hier" },
        { name: "🔐 Wer sieht was", value:
          `Die Gruppenkanäle sieht nur, wer die Rolle **Gruppe ${g}** hat – die bekommen alle Teams der Gruppe nach der Auslosung automatisch.\n` +
          `In ⚽ Gruppe ${g} dürfen alle der Gruppe schreiben, in 📥 Ergebnisse auch Bilder hochladen. Hier nur lesen.` },
        { name: "⏰ Ablauf am Cup-Abend", value:
          `**19:00** Auslosung · Check-in startet\n**20:00** Check-in-Ende\n**21:00** Anpfiff – Spieltage ${days}\n` +
          `Nach jeder Freigabe: **${FREIGABE_MIN} Min.** einladen, **${TOLERANZ_MIN} Min.** Toleranz` },
      ],
      footer: { text: `Bomber Cup · Gruppe ${g}` },
    }],
  };
}

/** Info-Posts in allen verknüpften Info-Kanälen aktuell halten */
export async function refreshGroupInfo() {
  const cfg = await getConfig(), p = (await get("panels")) || {}, ids = { ...(p.ginfo || {}) };
  let changed = false;
  for (const g of GROUP_NAMES) {
    const ch = cfg.channels["i" + g]; if (!ch) continue;
    const id = await upsertMessage(ch, ids[g], groupInfoPost(g, cfg.channels));
    if (id && id !== ids[g]) { ids[g] = id; changed = true; }
  }
  if (changed) await mutate("panels", (x) => { x.ginfo = ids; }, { initial: { over: [] } });
}

// ---------- Turnierleitung: Nachricht an Gruppen ----------
export function tlPanel() {
  return {
    embeds: [{
      color: COLOR,
      title: "📣 NACHRICHT AN GRUPPEN",
      description:
        "Schick eine Ansage an **eine, mehrere oder alle Gruppen** – z. B. Check-in-Erinnerung, Verspätung oder Regel-Hinweis.\n\n" +
        "**So geht’s:** Knopf drücken → Gruppen ankreuzen → Text schreiben.\n" +
        "Die Nachricht landet im **ℹ️ Info-Kanal** jeder Gruppe, die Rolle **Gruppe X** wird markiert.",
      footer: { text: "Nur Turnierleitung & Owner" },
    }],
    components: [row(btn("Nachricht an Gruppen", "gmsg_start", 1, { emoji: { name: "📣" } }))],
  };
}

/** Panel im Kanal „Turnierleitung“; repost = alte Nachricht löschen und unten neu posten (damit es nicht im Log verschwindet) */
export async function refreshTLPanel({ repost = false } = {}) {
  const cfg = await getConfig(); if (!cfg.channels.log) return;
  const p = (await get("panels")) || {};
  let id;
  if (repost && p.tlmsg) { await deleteMessage(cfg.channels.log, p.tlmsg).catch(() => {}); id = (await sendMessage(cfg.channels.log, tlPanel()))?.id; }
  else id = await upsertMessage(cfg.channels.log, p.tlmsg, tlPanel());
  if (id && id !== p.tlmsg) await mutate("panels", (x) => { x.tlmsg = id; }, { initial: { over: [] } });
}

/** Welche Gruppen stehen zur Auswahl: die des laufenden Cups, sonst alle mit Kanal */
export async function pickerGroups() {
  const cfg = await getConfig();
  const F = await import("./flow.mjs");
  const t = await F.currentCup().catch(() => null);
  const inCup = (t?.groups || []).map((g) => g.name).filter(Boolean);
  const list = inCup.length ? inCup : GROUP_NAMES.filter((g) => cfg.channels["i" + g] || cfg.channels["g" + g]);
  return list.length ? list : GROUP_NAMES.slice(0, 2);
}

export function groupPicker(groups) {
  return {
    content: "**📣 An welche Gruppen?** Mehrere ankreuzen geht.",
    embeds: [],
    components: [row({ type: 3, custom_id: "gmsg_pick", placeholder: "Gruppen auswählen", min_values: 1, max_values: groups.length + 1,
      options: [{ label: "Alle Gruppen", value: "ALL", emoji: { name: "📣" }, description: groups.map((g) => g).join(", ").slice(0, 100) }, ...groups.map((g) => ({ label: `Gruppe ${g}`, value: g, emoji: { name: "⚽" } }))] })],
  };
}

export function msgModal(groups, all) {
  const to = all ? "alle Gruppen" : groups.length === 1 ? `Gruppe ${groups[0]}` : `Gruppen ${groups.join(", ")}`;
  return { type: 9, data: { custom_id: "gmsg_m", title: `Nachricht an ${to}`.slice(0, 45), components: [
    row({ type: 4, custom_id: "title", label: "Überschrift (optional)", style: 1, required: false, max_length: 100, placeholder: "z. B. Check-in nicht vergessen!" }),
    row({ type: 4, custom_id: "text", label: "Nachricht", style: 2, required: true, max_length: 2000 }),
  ] } };
}

/** Nachricht in die Info-Kanäle (Fallback: Gruppenkanal), Gruppenrolle wird gepingt. Gibt die erreichten Gruppen zurück. */
export async function sendGroupMessage(groups, title, text) {
  const cfg = await getConfig(), sent = [], missing = [];
  for (const g of groups) {
    const ch = cfg.channels["i" + g] || cfg.channels["g" + g];
    if (!ch) { missing.push(g); continue; }
    const role = cfg.roles?.groups?.[g];
    const r = await sendMessage(ch, {
      content: role ? `<@&${role}>` : "",
      allowed_mentions: { roles: role ? [role] : [] },
      embeds: [{ color: COLOR, title: `📣 ${title || "Ansage der Turnierleitung"}`, description: text, footer: { text: `Turnierleitung · Gruppe ${g}` }, timestamp: new Date().toISOString() }],
    });
    (r ? sent : missing).push(g);
  }
  await refreshTLPanel({ repost: true }).catch(() => {});
  return { sent, missing };
}
