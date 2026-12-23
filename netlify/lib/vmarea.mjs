// 👔 VM-Bereich (VM-Chat, VM-Infos, VM-Blacklist): nicht mehr automatisch mit der Manager-Rolle.
// Wer „VM werden“ drückt, bekommt sofort die Manager-Rolle (Team registrieren geht). Erst wenn das Team registriert
// ist, öffnet sich für den VM-Bereich ein Ticket – die Turnierleitung entscheidet dort mit „Freigeben“ / „Ablehnen“.
import { getConfig, mutate } from "./store.mjs";
import { getRoles, createRole, sendMessage, editMessage, discord } from "./discord.mjs";
import { enqueue } from "./roles.mjs";
import { role as roleName } from "./safe.mjs";
import { getLang, localize } from "./i18n.mjs";
import { COLOR } from "./data.mjs";

const ROLE = () => roleName("👔 VM-Bereich");

/** Rolle „VM-Bereich“ finden oder anlegen (ID wird in der Einrichtung gemerkt) */
export async function vmAreaRole() {
  const cfg = await getConfig();
  if (cfg.roles?.vmarea) return cfg.roles.vmarea;
  const existing = ((await getRoles()) || []).find((r) => r.name === ROLE());
  const id = existing?.id ?? (await createRole(ROLE(), 0))?.id ?? null;
  if (id) await mutate("config", (c) => { c.roles = c.roles || {}; c.roles.vmarea = id; }, { initial: { channels: {}, roles: {} } });
  return id;
}

/** Anfrage-Post im Ticket (mit Knöpfen, solange offen) */
export function vmRequestPost(uid, state = "offen", byText = "", club = "", kind = "co", intro = "") {
  const status = { offen: "\n\n**Turnierleitung:** Soll dieses Mitglied den VM-Bereich sehen?", ok: `\n\n✅ **Freigegeben** von ${byText} – <@${uid}> sieht jetzt den VM-Bereich.`, no: `\n\n❌ **Abgelehnt** von ${byText} – kein Zugang zum VM-Bereich.` }[state];
  return {
    allowed_mentions: { parse: [] },
    embeds: [{ color: COLOR, title: "👔 VM-ANFRAGE · VM-BEREICH", description: `${intro || (club ? (kind === "new" ? `<@${uid}> hat das Team **${club}** registriert und ist **VM**.` : kind === "vm" ? `<@${uid}> ist jetzt **VM** von **${club}** (Team übergeben).` : `<@${uid}> wurde als **Co-VM** von **${club}** eingetragen.`) : `<@${uid}> hat **„VM werden“** gedrückt und ist jetzt Manager (kann ein Team registrieren).`)}\nDen **VM-Bereich** (VM-Chat, VM-Infos, VM-Blacklist) sieht er erst nach Freigabe.${status}` }],
    components: state === "offen" ? [{ type: 1, components: [
      { type: 2, style: 3, label: "VM-Bereich freigeben", emoji: { name: "✅" }, custom_id: `vma_ok:${uid}` },
      { type: 2, style: 4, label: "Ablehnen", emoji: { name: "❌" }, custom_id: `vma_no:${uid}` },
    ] }] : [],
  };
}

/** Ticket für die VM-Anfrage öffnen (bzw. ins offene Ticket schreiben) */
export async function requestVmArea(uid, name, club = "", kind = "co") {
  const SUP = await import("./support.mjs");
  const { channelId } = await SUP.createTicket({ uid, name, cat: "vm", text: club ? (kind === "new" ? `Ich habe das Team ${club} registriert und möchte den VM-Bereich sehen.` : kind === "vm" ? `Ich bin jetzt VM von ${club} und möchte den VM-Bereich sehen.` : `Ich bin jetzt Co-VM von ${club} und möchte den VM-Bereich sehen.`) : "Ich möchte VM werden und den VM-Bereich sehen." });
  await sendMessage(channelId, vmRequestPost(uid, "offen", "", club, kind));
  return channelId;
}

/** Entscheidung der Turnierleitung: Rolle geben (ok) oder nicht (no) – Post im Ticket aktualisieren */
export async function decideVmArea(uid, ok, byText, channelId, messageId) {
  if (ok) {
    const role = await vmAreaRole();
    if (role) await enqueue([{ u: uid, add: [role], why: "VM-Bereich freigegeben" }]);
  }
  if (channelId && messageId) await editMessage(channelId, messageId, vmRequestPost(uid, ok ? "ok" : "no", byText)).catch(() => {});
  if (channelId) await sendMessage(channelId, localize({ content: ok ? `✅ <@${uid}>, du siehst jetzt den **VM-Bereich** (VM-Chat, VM-Infos, VM-Blacklist). Viel Erfolg als VM!` : `❌ <@${uid}>, der Zugang zum **VM-Bereich** wurde abgelehnt. Bei Fragen einfach hier im Ticket schreiben.`, allowed_mentions: { users: [uid] } }, await getLang(uid)));
}

/** Co-VM eingetragen: Ticket nur, wenn er den VM-Bereich noch nicht hat */
export async function requestVmAreaCo(uid, club, kind = "co") {
  const cfg = await getConfig();
  const m = await discord(`/guilds/${process.env.DISCORD_GUILD_ID}/members/${uid}`).catch(() => null);
  if (cfg.roles?.vmarea && (m?.roles || []).includes(cfg.roles.vmarea)) return null;
  return requestVmArea(uid, m?.user?.username || m?.nick || uid, club, kind);
}
