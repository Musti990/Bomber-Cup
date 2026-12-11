// Co-VMs eines Vereins. Neu: Liste `cos` = [{ id, base, orig }].
// Alte Daten (Felder co / coBase / coOrigNick) werden automatisch mitgelesen und beim nächsten Speichern umgestellt.
export const MAX_CO = 1;    // Mannschaftskartei: 1 VM + 1 Co-VM + 2 Gruppenleiter
/** Co-VM-Grenze je Verein: Standard MAX_CO, Ausnahme per Feld maxCo am Verein (z. B. OS Brabos = 2) */
export const maxCo = (c) => Math.max(MAX_CO, Number(c?.maxCo) || 0);
export const MAX_LEADS = 2; // Gruppenleiter: dürfen nur einchecken und Ergebnisse eintragen / von EA holen

export function coList(c) {
  if (!c) return [];
  const list = Array.isArray(c.cos) ? c.cos.filter((x) => x && x.id).map((x) => ({ ...x })) : [];
  if (c.co && !list.some((x) => x.id === c.co)) list.unshift({ id: c.co, base: c.coBase ?? null, orig: c.coOrigNick ?? null });
  return list;
}
export const coIds = (c) => coList(c).map((x) => x.id);
export const isCo = (c, uid) => !!uid && coIds(c).includes(uid);

export function setCos(c, list) {
  c.cos = list;
  c.co = null; c.coBase = null; c.coOrigNick = null;
}
export function addCo(c, entry) {
  const list = coList(c).filter((x) => x.id !== entry.id);
  list.push(entry);
  setCos(c, list);
}
export function removeCo(c, uid) {
  const list = coList(c);
  const found = list.find((x) => x.id === uid) || null;
  setCos(c, list.filter((x) => x.id !== uid));
  return found;
}

// ---------- Gruppenleiter: Liste `leads` = [{ id, since }] ----------
export const leadList = (c) => (Array.isArray(c?.leads) ? c.leads.filter((x) => x && x.id) : []);
export const leadIds = (c) => leadList(c).map((x) => x.id);
export const isLead = (c, uid) => !!uid && leadIds(c).includes(uid);
export function addLead(c, entry) { c.leads = [...leadList(c).filter((x) => x.id !== entry.id), entry]; }
export function removeLead(c, uid) { const l = leadList(c), f = l.find((x) => x.id === uid) || null; c.leads = l.filter((x) => x.id !== uid); return f; }
