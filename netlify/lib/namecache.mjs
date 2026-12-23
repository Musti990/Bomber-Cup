// Server-Spitznamen für Listen. Discord zeigt Markierungen in Kästen als „unbekannter Benutzer“, wenn die App die Person
// nicht geladen hat – darum schreibt der Bot den Namen selbst hin (blauer Link zum Profil, ohne Ping).
import { listMembers, discord } from "./discord.mjs";
const MAX_AGE = 10 * 60000;
let names = new Map(), at = 0, job = null;
const nameOf = (m) => m?.nick || m?.user?.global_name || m?.user?.username || null;

function load() {
  return (job ||= (async () => {
    const all = await listMembers().catch(() => null);
    if (all?.length) names = new Map(all.map((m) => [m.user.id, nameOf(m)]));
    at = Date.now(); // auch nach einem Fehler erst später wieder versuchen
  })().finally(() => { job = null; }));
}
/** Namen zu IDs. wait = false: nur was schon bekannt ist (für Antworten, die in 3 Sekunden da sein müssen) */
export async function memberNames(ids, { wait = true } = {}) {
  if (wait) {
    if (Date.now() - at > MAX_AGE) await load();
    for (const id of ids.filter((x) => !names.has(x)).slice(0, 15)) { // gerade erst beigetreten
      const m = await discord(`/guilds/${process.env.DISCORD_GUILD_ID}/members/${id}`).catch(() => null);
      if (nameOf(m)) names.set(id, nameOf(m));
    }
  }
  return new Map(ids.filter((x) => names.get(x)).map((x) => [x, names.get(x)]));
}
