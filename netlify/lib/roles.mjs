// Warteschlange für Rollen-Änderungen. Discord begrenzt, wie schnell Rollen vergeben werden dürfen –
// deshalb werden Änderungen gesammelt und in mehreren Durchläufen abgearbeitet.
import { get, mutate } from "./store.mjs";
import { addRole, removeRole } from "./discord.mjs";

const KEY = "rolequeue";

/** ops: [{ u: Nutzer-ID, add: [Rollen-IDs], rem: [Rollen-IDs], why: "Grund" }] */
export async function enqueue(ops) {
  const clean = ops
    .map((o) => ({ u: o.u, add: (o.add || []).filter(Boolean), rem: (o.rem || []).filter(Boolean), why: o.why || "Bomber Cup" }))
    .filter((o) => o.u && (o.add.length || o.rem.length));
  if (!clean.length) return;
  await mutate(KEY, (q) => {
    for (const o of clean) q.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, tries: 0, ...o });
  }, { initial: [] });
  drainSoon(); // sofort loslegen, nicht erst beim nächsten Minuten-Takt
}

// Läuft gerade schon jemand die Warteschlange ab? (verhindert, dass zwei Durchläufe sich gegenseitig ausbremsen)
let busy = false, draining = false;
/** Warteschlange im Hintergrund am Stück abarbeiten, bis sie leer ist (max. 10 Min.) */
export function drainSoon() {
  if (draining) return;
  draining = true;
  setTimeout(async () => {
    const until = Date.now() + 10 * 60000;
    try {
      while (Date.now() < until) {
        const n = await processQueue(30000);
        if (!n) { const q = (await get(KEY)) || []; if (!q.length) break; const next = Math.min(...q.map((x) => x.nextAt || 0)); await new Promise((r) => setTimeout(r, Math.max(1000, Math.min(next - Date.now(), 30000)))); }
      }
    } catch (e) { console.error("Rollen-Warteschlange:", e?.message || e); } finally { draining = false; }
  }, 50);
}

const MAX_TRIES = 6;                       // ca. 20 Minuten lang immer wieder versuchen
const backoff = (tries) => Math.min(15000 * 2 ** tries, 5 * 60000); // 15 s, 30 s, 1 min, 2 min, 4 min, 5 min

/**
 * Arbeitet die Warteschlange ab, bis die Zeit um ist.
 * - Fehlgeschlagene Änderungen (z. B. Discord-Rate-Limit) werden später erneut versucht, nicht sofort verworfen.
 * - Pro Person bleibt die Reihenfolge erhalten: eine spätere Änderung wartet, bis die frühere durch ist.
 */
export async function processQueue(budgetMs = 8000) {
  if (busy) return 0; // es arbeitet schon jemand die Warteschlange ab
  busy = true;
  try { return await runQueue(budgetMs); } finally { busy = false; }
}
async function runQueue(budgetMs) {
  const deadline = Date.now() + budgetMs;
  let done = 0;
  while (Date.now() < deadline - 800) {
    const q = (await get(KEY)) || [];
    const now = Date.now(), blocked = new Set();
    let op = null;
    for (const x of q) {
      if (blocked.has(x.u)) continue;
      if ((x.nextAt || 0) <= now) { op = x; break; }
      blocked.add(x.u); // ältere Änderung dieser Person wartet noch → spätere nicht vorziehen
    }
    if (!op) break;
    let ok = true;
    for (const r of op.add) if (!(await addRole(op.u, r, op.why))) ok = false;
    for (const r of op.rem) if (!(await removeRole(op.u, r, op.why))) ok = false;
    await mutate(KEY, (list) => {
      const i = list.findIndex((x) => x.id === op.id);
      if (i < 0) return;
      if (ok || list[i].tries + 1 >= MAX_TRIES) {
        if (!ok) console.error(`Rolle konnte nicht geändert werden (${list[i].why}) für ${list[i].u}`);
        list.splice(i, 1);
      } else { list[i].tries++; list[i].nextAt = Date.now() + backoff(list[i].tries); }
    }, { initial: [] });
    done++;
  }
  return done;
}
