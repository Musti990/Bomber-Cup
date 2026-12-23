// 🖼️ Logo-Sammlung: jedes Team-Logo als eigener Post mit Teamnamen (zum Speichern).
// Neues oder geändertes Logo → alter Post wird gelöscht, neuer Post kommt unten dazu. Team aufgelöst → Post weg.
import { get, set, del, getConfig } from "./store.mjs";
import { sendWithFile, deleteMessage } from "./discord.mjs";
import { forgetLogo } from "./teamlogo.mjs";

const fileName = (name, type) => (String(name).normalize("NFKD").replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "_") || "logo") + "." + String(type || "image/png").split("/")[1].replace("jpeg", "jpg");

export async function postLogo(name) {
  forgetLogo(name);
  try {
    const ch = (await getConfig()).channels?.logos;
    if (!ch) return;
    const l = await get(`logo:${name}`);
    if (!l?.b64) return;
    const old = await get(`logomsg:${name}`);
    if (old) await deleteMessage(ch, old).catch(() => {});
    const m = await sendWithFile(ch, { content: `**${name}**` }, fileName(name, l.type), Buffer.from(l.b64, "base64"), l.type || "image/png");
    if (m?.id) await set(`logomsg:${name}`, m.id);
  } catch (e) { console.error("Logo-Sammlung:", e?.message || e); }
}

export async function removeLogo(name) {
  forgetLogo(name);
  try {
    const ch = (await getConfig()).channels?.logos, old = await get(`logomsg:${name}`);
    if (ch && old) await deleteMessage(ch, old).catch(() => {});
    if (old) await del(`logomsg:${name}`);
  } catch (e) { console.error("Logo-Sammlung:", e?.message || e); }
}
