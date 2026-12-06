// 🗒️ Team-Log (nur Admins): wer ein Team erstellt und wer sich zu einem Cup an- oder abmeldet.
// Aktionen von anonymen Konten (ANON_IDS) erscheinen hier nicht.
import { getConfig } from "./store.mjs";
import { sendMessage } from "./discord.mjs";
import { isHidden } from "./undercover.mjs";

/** uid = wer es gemacht hat (bei anonymen Konten wird nichts geschrieben) */
export async function teamLog(uid, text) {
  try {
    if (await isHidden(uid)) return;
    const cfg = await getConfig();
    const ch = cfg.channels.teamlog;
    if (!ch) return;
    await sendMessage(ch, { content: `${String(text).slice(0, 1900)} · <t:${Math.floor(Date.now() / 1000)}:f>`, allowed_mentions: { parse: [] } });
  } catch { /* das Log darf nie etwas blockieren */ }
}
