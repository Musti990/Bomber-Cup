// Info-Kanal pro Gruppe (ℹ️ Gruppe-X-Info): bleibt leer – nur Ansagen der Turnierleitung landen dort.
// Panel im Kanal „Turnierleitung“: Nachricht an eine oder mehrere Gruppen schicken (landet im Info-Kanal, pingt die Gruppenrolle).
import { get, mutate, getConfig } from "./store.mjs";
import { sendMessage, upsertMessage, deleteMessage } from "./discord.mjs";
import { COLOR, GROUP_NAMES } from "./data.mjs";

const btn = (label, custom_id, style = 2, extra = {}) => ({ type: 2, style, label, custom_id, ...extra });
const row = (...components) => ({ type: 1, components });

// ---------- Turnierleitung: Nachricht an Gruppen ----------
export function tlPanel() {
  const e = (name) => ({ emoji: { name } });
  return {
    embeds: [{
      color: COLOR,
      title: "⚡ TURNIERLEITUNG · SCHNELL-PANEL",
      description:
        "Die wichtigsten Werkzeuge für den Cup – alles Weitere im 🛠️ Admin-Panel.\n\n" +
        "**🏆 Cup** – Neuer Cup\n" +
        "**👥 Teams** – Team hinzufügen · Team abmelden · Nachrücker setzen · 🛠️ Teamzentrale eines Teams bearbeiten (Co-VM, Gruppenleiter, EA, Stream)\n" +
        "**🔀 Gruppen** – Teams tauschen oder komplett selbst einteilen (bis zum Anpfiff)\n" +
        "**⚽ Spiele** – Offene Spiele · Ergebnis festlegen · Ergebnis bearbeiten\n" +
        "**🚫 Sperren** – Spieler oder Team sperren\n" +
        "**📣 Nachricht an Gruppen** – Ansage in den ℹ️ Info-Kanal der Gruppen (Rolle **Gruppe X** wird markiert)",
      footer: { text: "Nur Turnierleitung & Owner · Antworten siehst nur du" },
    }],
    components: [
      row(btn("Neuer Cup", "adm:new", 3, e("🆕")), btn("Team hinzufügen", "adm:add", 2, e("➕")), btn("Team abmelden", "adm:rem", 2, e("➖")), btn("Nachrücker setzen", "adm:sub", 2, e("🔁"))),
      row(btn("Offene Spiele", "adm:games", 2, e("📋")), btn("Ergebnis festlegen", "adm:result", 1, e("✏️")), btn("Ergebnis bearbeiten", "adm:edit", 1, e("📝")), btn("Gruppen ändern", "adm:grp", 2, e("🔀"))),
      row(btn("Teamzentrale (Admin)", "adm:tz", 2, e("🛠️")), btn("Sperren", "ban_start", 4, e("🚫")), btn("Nachricht an Gruppen", "gmsg_start", 2, e("📣"))),
    ],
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
