// Protokoll: Jede Aktion der Turnierleitung / des Staffs wird im Admin-Kanal festgehalten,
// damit die Server-Admins nachvollziehen können, wer was gemacht hat.
import { getConfig } from "./store.mjs";
import { sendMessage } from "./discord.mjs";
import { BAN_REASONS, banDur, isAnon, anonText } from "./data.mjs";

const OPT_TYPES = { 6: (v) => `<@${v}>`, 7: (v) => `<#${v}>`, 8: (v) => `<@&${v}>`, 9: (v) => `<@${v}>` };

/** Slash-Befehl mit allen Optionen als lesbare Zeile, z. B. `/cup-admin ergebnis spiel: 4 heim: 2 gast: 1` */
export function describeCommand(data) {
  const parts = [`/${data.name}`];
  const walk = (opts = []) => {
    for (const o of opts) {
      if (o.type === 1 || o.type === 2) { parts.push(o.name); walk(o.options); continue; }
      const fmt = OPT_TYPES[o.type];
      parts.push(`${o.name}: ${fmt ? fmt(o.value) : String(o.value)}`);
    }
  };
  walk(data.options);
  return parts.join(" ");
}

/** Text für Staff-Buttons und -Formulare (null = nicht protokollieren) */
export function describeComponent(i) {
  const id = i.data.custom_id, v = i.data.values || [];
  if (id.startsWith("ban_ok:") || id.startsWith("ban_m:")) {
    const [u, r, d, both] = id.split(":").slice(1);
    const note = id.startsWith("ban_m:") ? modalText(i, "note") : "";
    return `🚫 sperrt <@${u}>${both === "2" ? " (und Partner)" : ""} ${d === "0" ? "**unbefristet**" : `für **${banDur(d)}**`} · Grund: ${BAN_REASONS[Number(r)] ?? r}${note ? ` · Notiz: ${note.slice(0, 200)}` : ""}`;
  }
  if (id === "ban_lift_pick") return `🔓 hebt die Sperre von <@${v[0]}> auf`;
  if (id.startsWith("bant_ok:") || id.startsWith("bant_m:")) {
    const [r, d] = id.split(":").slice(1);
    const note = id.startsWith("bant_m:") ? modalText(i, "note") : "";
    return `⛔ sperrt ein Team ${d === "0" ? "**unbefristet**" : `für **${banDur(d)}**`} · Grund: ${BAN_REASONS[Number(r)] ?? r}${note ? ` · Notiz: ${note.slice(0, 200)}` : ""}`;
  }
  if (id === "gmsg_m") return `📣 schickt eine Nachricht an Gruppen: ${modalText(i, "title") || ""} ${(modalText(i, "text") || "").slice(0, 200)}`;
  if (id === "bant_lift_pick") return `🔓 hebt die Team-Sperre von **${v[0]}** auf`;
  if (id.startsWith("reset_ok:")) return `♻️ setzt zurück: **${{ stats: "Statistik", setup: "Einrichtung", all: "ALLES" }[id.split(":")[1]] || id}**`;
  if (id === "tk_claim") return `🙋 übernimmt das Ticket <#${i.channel_id}>`;
  if (id === "tk_add_pick") return `➕ fügt <@${v[0]}> zum Ticket <#${i.channel_id}> hinzu`;
  return null;
}

function modalText(i, key) {
  for (const r of i.data.components ?? []) { const c = r.components?.[0] ?? r.component; if (c?.custom_id === key) return String(c.value ?? "").trim(); }
  return "";
}

// =====================================================================
// 📋 Audit-Log: JEDE Aktion von JEDEM (Befehl, Knopf, Auswahl, Formular)
// =====================================================================
const cut = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const clean = (s) => String(s ?? "").replace(/[`*_~|>]/g, "").replace(/@(everyone|here)/g, "@​$1");

/** Knopf/Auswahl in der Nachricht suchen (auch in Komponenten-V2-Boxen) */
function findComp(list, id) {
  for (const c of list || []) {
    if (c.custom_id === id) return c;
    const sub = findComp(c.components, id) || (c.accessory ? findComp([c.accessory], id) : null);
    if (sub) return sub;
  }
  return null;
}

/** Lesbare Beschreibung einer Interaktion: { icon, text } */
export function describeAny(i) {
  const d = i.data || {};
  if (i.type === 2 && d.name === "undercover") return null; // der Schalter selbst taucht nie auf
  if (i.type === 2) return { icon: "⌨️", text: `nutzt Befehl ${cut(describeCommand(d).replace(/[`*_~|]/g, "").replace(/@(everyone|here)/g, "@​$1"), 300)}` };
  if (i.type === 4) return null; // Autovervollständigung beim Tippen → nicht loggen
  if (i.type === 3) {
    const c = findComp(i.message?.components, d.custom_id);
    const v = d.values || [];
    if (d.component_type === 2 || (!v.length && !d.component_type)) {
      const label = c ? `${c.emoji?.name ? c.emoji.name + " " : ""}${c.label || ""}`.trim() : "";
      return { icon: "🖱️", text: `drückt Knopf **„${cut(clean(label || d.custom_id), 80)}“**` };
    }
    let picked;
    if (d.component_type === 3) picked = v.map((x) => clean(c?.options?.find((o) => o.value === x)?.label || x));
    else if (d.component_type === 6) picked = v.map((x) => `<@&${x}>`);
    else if (d.component_type === 8) picked = v.map((x) => `<#${x}>`);
    else picked = v.map((x) => (d.resolved?.roles?.[x] ? `<@&${x}>` : `<@${x}>`)); // Mitglieder-Auswahl
    const what = c?.placeholder ? clean(c.placeholder) : d.custom_id;
    return { icon: "🔽", text: `wählt bei **„${cut(what, 60)}“** → ${cut(picked.join(", ") || "nichts", 300)}` };
  }
  if (i.type === 5) {
    const fields = [];
    for (const r of d.components ?? []) for (const c of r.components ?? (r.component ? [r.component] : [])) {
      const val = c.value ?? (c.values || []).join(", ");
      if (c.custom_id && val !== undefined && val !== "") fields.push(`${c.custom_id}: „${cut(clean(val), 120)}“`);
    }
    return { icon: "📝", text: `schickt Formular **${cut(d.custom_id, 40)}**${fields.length ? ` · ${cut(fields.join(" · "), 600)}` : ""}` };
  }
  return null;
}

/** Eintrag in den Audit-Log-Kanal (ohne Pings). Fehler werden ignoriert. */
export async function auditAll(i) {
  try {
    const cfg = await getConfig();
    const ch = cfg.channels.auditlog;
    if (!ch) return;
    const e = describeAny(i);
    if (!e) return;
    const u = i.member?.user || i.user || {};
    const who = `<@${u.id}> (${cut(clean(u.global_name || u.username || "?"), 32)})`; // Undercover blockt zentral
    const where = i.channel_id ? ` · in <#${i.channel_id}>` : "";
    const link = i.message?.id && i.guild_id && !((i.message.flags ?? 0) & 64) ? ` · [Nachricht](https://discord.com/channels/${i.guild_id}/${i.channel_id}/${i.message.id})` : "";
    await sendMessage(ch, {
      content: `${e.icon} ${who} ${e.text}${where}${link} · <t:${Math.floor(Date.now() / 1000)}:T>`.slice(0, 1990),
      allowed_mentions: { parse: [] }, flags: 4, // 4 = keine Link-Vorschau
    });
  } catch (err) { console.error("Audit-Log:", err?.message || err); }
}

/** Eintrag in den Admin-Kanal (ohne Pings) */
export async function audit(uid, text, channelId) {
  const cfg = await getConfig();
  const ch = cfg.channels.botlog || cfg.channels.admin;
  if (!ch || !text) return;
  await sendMessage(ch, {
    content: `🛠️ <@${uid}> · ${text}${channelId ? ` · in <#${channelId}>` : ""} · <t:${Math.floor(Date.now() / 1000)}:f>`,
    allowed_mentions: { parse: [] },
  });
}
