// Benachrichtigungen an Mitglieder: per Direktnachricht vom Bot (der Kanal „Benachrichtigungen“ ist entfernt).
// Hat jemand Direktnachrichten gesperrt, kommt die Nachricht nicht an – das blockiert nichts.
import { get, mutate, getConfig } from "./store.mjs";
import { sendMessage, deleteMessage, discord } from "./discord.mjs";

export const NOTIFY_TTL_MS = 60 * 60 * 1000;

/** users: eine ID oder Liste von IDs; payload: { embeds } */
export async function notify(users, payload) {
  const ids = [].concat(users).filter(Boolean);
  if (!ids.length) return null;
  let last = null;
  for (const u of [...new Set(ids)]) {
    try {
      const dm = await discord("/users/@me/channels", "POST", { recipient_id: u });
      if (dm?.id) last = (await sendMessage(dm.id, { ...payload, allowed_mentions: { parse: [] } })) || last;
    } catch { /* DMs gesperrt – egal */ }
  }
  return last;
}

/** Vom Timer: abgelaufene Benachrichtigungen löschen */
export async function runAutoDelete(now = Date.now()) {
  const list = (await get("autodelete")) || [];
  const due = list.filter((x) => x.at <= now).slice(0, 20);
  if (!due.length) return;
  for (const d of due) await deleteMessage(d.ch, d.id);
  const ids = new Set(due.map((d) => d.id));
  await mutate("autodelete", (l) => { for (let i = l.length - 1; i >= 0; i--) if (ids.has(l[i].id)) l.splice(i, 1); }, { initial: [] });
}
