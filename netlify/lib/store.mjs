import { AsyncLocalStorage } from "node:async_hooks";
import { getStore } from "./local-store.mjs";

const data = () => getStore({ name: "bomber-cup", consistency: "strong" });

export const get = (key) => data().get(key, { type: "json" });
export const set = (key, value) => data().setJSON(key, value);
export const del = (key) => data().delete(key);

export async function keys(prefix) {
  const { blobs } = await data().list({ prefix });
  return blobs.map((b) => b.key);
}

/**
 * Liest, ändert und speichert nur, wenn niemand zwischendurch gespeichert hat –
 * sonst neuer Versuch. So gehen keine Klicks verloren, wenn mehrere gleichzeitig drücken.
 * initial: Startwert, falls der Eintrag fehlt (sonst Fehler mit missingMessage).
 */
// Klicks auf denselben Eintrag stellen sich an (z. B. 72 Teams checken gleichzeitig ein) – sonst gäbe der Bot nach 8 Versuchen auf.
// Wer den Eintrag gerade schon bearbeitet und ihn darin nochmal ändert, wartet nicht auf sich selbst (held).
// Notausgang nach 30 Sek., falls ein Vorgänger hängt; das Speichern unten bleibt trotzdem sicher (onlyIfMatch).
const tails = new Map(), held = new AsyncLocalStorage();
export async function mutate(key, fn, opts) {
  const mineAlready = held.getStore();
  if (mineAlready?.has(key)) return mutateNow(key, fn, opts);
  const prev = tails.get(key);
  let release; const mine = new Promise((ok) => { release = ok; });
  tails.set(key, mine);
  try {
    if (prev) { let timer; await Promise.race([prev, new Promise((ok) => { timer = setTimeout(ok, 30000); })]); clearTimeout(timer); }
    const mark = new Set(mineAlready || []).add(key);
    return await held.run(mark, () => mutateNow(key, fn, opts)).finally(() => mark.delete(key));
  } finally { release(); if (tails.get(key) === mine) tails.delete(key); }
}
async function mutateNow(key, fn, { initial, missing = "Nicht gefunden." } = {}) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const entry = await data().getWithMetadata(key, { type: "json" });
    let value, options;
    if (entry?.data != null) {
      value = entry.data;
      options = { onlyIfMatch: entry.etag };
    } else if (initial !== undefined) {
      value = structuredClone(initial);
      options = { onlyIfNew: true };
    } else {
      throw new Error(missing);
    }
    const result = await fn(value);
    const write = await data().setJSON(key, value, options);
    if (write?.modified !== false) return { value, result };
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 160));
  }
  throw new Error("Gerade ist viel los – bitte nochmal versuchen.");
}

// Bequeme Kurzformen
export const getConfig = async () => (await get("config")) ?? { channels: {}, roles: { groups: {}, rounds: {} } };
export const getClubs = async () => (await get("clubs")) ?? {};
export const mutateClubs = (fn) => mutate("clubs", fn, { initial: {} });
export const tKey = (channelId) => `t:${channelId}`;
