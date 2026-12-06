// 🕶️ Undercover: Konten aus ANON_IDS (Owner) tauchen nirgends auf, solange der Modus an ist.
// - Log-Kanäle (Bot-Log, Audit-Log, Team-Log, Mod-Log, Admin): Einträge mit dieser Person werden gar nicht gepostet.
// - Sichtbare Stellen (Ticket übernommen, Sperren, VM-Anfragen): statt Name steht „Turnierleitung“.
// - Discord-eigenes Server-Protokoll (Grund-Text): ID wird ersetzt.
// Schalter: /undercover an|aus (nur für diese Konten). Standard: an.
import { get, mutate } from "./store.mjs";
import { ANON_IDS } from "./data.mjs";

export const STAFF_NAME = "🛡️ Turnierleitung";
let cache = { at: 0, set: null };

/** Alle Konten, die gerade unsichtbar sind */
export async function hiddenIds() {
  if (cache.set && Date.now() - cache.at < 5000) return cache.set;
  const s = (await get("undercover").catch(() => null)) || {};
  cache = { at: Date.now(), set: new Set([...ANON_IDS].filter((id) => s[id] !== false)) };
  return cache.set;
}
export const canUndercover = (uid) => ANON_IDS.has(String(uid));
export const isHidden = async (uid) => !!uid && (await hiddenIds()).has(String(uid));

export async function setUndercover(uid, on) {
  await mutate("undercover", (s) => { s[uid] = !!on; }, { initial: {} });
  cache.at = 0;
}

const MENTION = /<@!?(\d+)>/g;
/** Kommt eine unsichtbare Person im Text vor? */
export async function mentionsHidden(text) {
  const h = await hiddenIds();
  if (!h.size) return false;
  for (const m of String(text ?? "").matchAll(MENTION)) if (h.has(m[1])) return true;
  for (const id of h) if (String(text ?? "").includes(id)) return true;
  return false;
}
/** Unsichtbare Personen im Text durch „Turnierleitung“ ersetzen */
export async function hideNames(text) {
  const h = await hiddenIds();
  let s = String(text ?? "").replace(MENTION, (m, id) => (h.has(id) ? STAFF_NAME : m));
  for (const id of h) s = s.split(id).join("Turnierleitung");
  return s;
}
/** Für sichtbare Texte: `<@uid>` oder „Turnierleitung“ */
export const actor = async (uid) => ((await isHidden(uid)) ? STAFF_NAME : `<@${uid}>`);
