// Spitznamen auf dem Server (Bomber-Format): "VM | Musti | Schwabach", "CO-VM | Name | Team", "GL | Name | Team"
import { discord } from "./discord.mjs";
import { shortClub } from "./data.mjs";
import { nicknamesAllowed } from "./safe.mjs";

const guild = () => process.env.DISCORD_GUILD_ID;
const TAIL = /\s+(VM|CO-VM)\s+\|.*$/;
const ROLE = { manager: "VM", co: "CO-VM", lead: "GL" };
/** Name aus dem Formular prüfen: 2–20 Zeichen, keine Sonderzeichen, die Discord/Spitznamen stören */
export function cleanPersonName(raw) {
  const n = String(raw || "").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 20) return { error: "Der Name braucht 2 bis 20 Zeichen." };
  if (/[|@#<>`*_~:]/.test(n)) return { error: "Im Namen sind keine Sonderzeichen wie | @ # < > * erlaubt." };
  return { name: n };
}

/** Grundname ohne eventuellen alten Zusatz */
export function baseNameOf(member, user) {
  const u = user || member?.user || {};
  const raw = member?.nick || u.global_name || u.username || "Manager";
  return raw.replace(TAIL, "").trim() || "Manager";
}

/** Spitzname „VM | Name | Team“ (max. 32 Zeichen: erst wird der Teamname gekürzt, dann der Name) */
export function nickFor(base, role, club) {
  const r = ROLE[role] || "VM";
  let name = String(base || "Manager").trim(), team = String(club || "").trim();
  const len = () => `${r} | ${name} | ${team}`.length;
  const cut = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)).trimEnd() + "…" : s);
  if (len() > 32) team = cut(team, Math.max(6, team.length - (len() - 32)));
  if (len() > 32) name = cut(name, Math.max(3, name.length - (len() - 32)));
  return `${r} | ${name} | ${team}`.slice(0, 32);
}

/** Spitzname setzen; null = zurück auf den ursprünglichen (keinen) Spitznamen */
export const setNick = (uid, nick) => !nicknamesAllowed() ? Promise.resolve(null) : discord(`/guilds/${guild()}/members/${uid}`, "PATCH", { nick: nick ?? null }, { reason: "Bomber Cup: Mannschaft" });
