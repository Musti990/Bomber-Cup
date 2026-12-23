// 🤖 KI-Helfer: Aktionen vorbereiten (Ergebnis, Team-Sperre, Abmelden).
// prepare() ändert NICHTS – es prüft nur und baut die Vorschau. Der Vorschautext kommt vom Bot, nicht von der KI.
// run() läuft erst nach dem Klick der Turnierleitung und bricht ab, wenn sich seit der Vorschau etwas geändert hat.
import { get, mutate, getClubs, tKey } from "./store.mjs";
import * as T from "./tournament.mjs";
import * as F from "./flow.mjs";
import * as V from "./views.mjs";
import * as B from "./bans.mjs";
import { BAN_REASONS, BAN_DAYS, BAN_DEFAULT_DAYS, banDur, banUntilText } from "./data.mjs";
import { removeTeam, removableTeams } from "./cupteams.mjs";

export const ACTIONS = ["ergebnis", "team_sperren", "team_sperre_aufheben", "team_abmelden"];
const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Genau ein Team finden – bei mehreren Treffern lieber nachfragen als raten */
export function findTeam(names, q) {
  const n = norm(q); if (!n) throw new Error("Welches Team? Bitte den Namen angeben.");
  const exact = names.filter((x) => norm(x) === n); if (exact.length === 1) return exact[0];
  const part = names.filter((x) => norm(x).includes(n));
  if (part.length === 1) return part[0];
  if (!part.length) throw new Error(`Kein passendes Team zu „${String(q).slice(0, 60)}“ gefunden.`);
  throw new Error(`Mehrere Teams passen: ${part.slice(0, 8).join(", ")}. Bitte den genauen Namen nennen.`);
}
const int = (v) => (v === undefined || v === null || v === "" ? NaN : Number(v));
const scoreOf = (m) => (m.status === "fertig" ? `${m.h}:${m.a}${m.pen ? ` (${m.pen.join(":")} i.E.)` : ""}` : "offen");

export async function prepare(a, cup) {
  if (a.action === "ergebnis") {
    if (!cup || !["gruppen", "ko"].includes(cup.status)) throw new Error("Ergebnisse gehen nur in der Gruppen- oder K.-o.-Phase.");
    const nr = int(a.spiel_nr), h = int(a.heim_tore), g = int(a.gast_tore), pen = a.elfmeter ? T.parseScore(a.elfmeter) : null;
    if (!Number.isInteger(nr)) throw new Error("Die Spiel-Nummer fehlt.");
    if (a.elfmeter && !pen) throw new Error("Elfmeter bitte als 4:3 angeben.");
    const old = cup.matches.find((m) => m.id === nr);
    const m = T.adminSet(structuredClone(cup), nr, h, g, pen); // Probe auf einer Kopie
    return { label: `Spiel #${nr}: ${h}:${g} eintragen`, danger: false,
      preview: `**${V.esc(cup.name)} · Spiel #${nr}**\n${V.esc(m.home)} **${h}:${g}**${m.pen ? ` (${m.pen.join(":")} i.E.)` : ""} ${V.esc(m.away)}\nBisher: ${scoreOf(old)}`,
      data: { ch: cup.channelId, cup: cup.createdAt, nr, h, a: g, pen: m.pen, home: m.home, away: m.away, before: scoreOf(old) } };
  }
  if (a.action === "team_abmelden") {
    if (!cup || !["anmeldung", "checkin"].includes(cup.status)) throw new Error("Abmelden geht nur während Anmeldung oder Check-in.");
    const club = findTeam(removableTeams(cup), a.team);
    return { label: `${club} abmelden`, danger: true, preview: `**${V.esc(club)}** wird aus **${V.esc(cup.name)}** ${cup.status === "checkin" ? "von der Warteliste " : ""}genommen und bekommt eine Nachricht.`, data: { ch: cup.channelId, cup: cup.createdAt, club } };
  }
  if (a.action === "team_sperren") {
    const club = findTeam(Object.keys(await getClubs()), a.team);
    const days = a.tage === undefined || a.tage === null ? BAN_DEFAULT_DAYS : int(a.tage), reason = int(a.grund_nr);
    if (!BAN_DAYS.includes(days)) throw new Error("Möglich sind 1, 3, 7, 14 oder 28 Tage oder unbefristet (0).");
    if (!BAN_REASONS[reason]) throw new Error(`Der Grund fehlt. Möglich: ${BAN_REASONS.map((r, k) => `${k} = ${r}`).join("; ")}`);
    const old = await B.teamBanOf(club);
    return { label: `${club} sperren`, danger: true, preview: `Team **${V.esc(club)}** wird ${days === 0 ? "**unbefristet**" : `für **${banDur(days)}**`} gesperrt.\nGrund: ${BAN_REASONS[reason]}${old ? `\n⚠️ Ersetzt die jetzige Sperre (${banUntilText(old, "f")}).` : ""}\nVM, Co-VM und Gruppenleiter bekommen eine Nachricht. Schon angemeldete Cups bleiben bestehen.`, data: { club, days, reason } };
  }
  if (a.action === "team_sperre_aufheben") {
    const club = findTeam((await B.getTeamBans()).map((b) => b.club), a.team);
    return { label: `Sperre von ${club} aufheben`, danger: false, preview: `Die Team-Sperre von **${V.esc(club)}** wird aufgehoben. Das Team bekommt eine Nachricht.`, data: { club } };
  }
  throw new Error("Diese Aktion gibt es nicht.");
}

const sameCup = async (d) => {
  const t = await get(tKey(d.ch));
  if (!t || t.createdAt !== d.cup) throw new Error("Diesen Cup gibt es nicht mehr – nichts geändert.");
  return t;
};

export async function run(action, d, uid) {
  if (action === "ergebnis") {
    await sameCup(d);
    const { value: t, result } = await mutate(tKey(d.ch), (t) => {
      const m = t.matches.find((x) => x.id === d.nr);
      if (t.createdAt !== d.cup || !m || m.home !== d.home || m.away !== d.away || scoreOf(m) !== d.before) throw new Error("Das Spiel hat sich seit der Vorschau geändert – bitte nochmal fragen. Nichts geändert.");
      T.adminSet(t, d.nr, d.h, d.a, d.pen); return { events: T.advance(t) };
    });
    const m = t.matches.find((x) => x.id === d.nr);
    await F.afterResult(t, m, result.events, true);
    return `✅ Spiel #${m.id} festgelegt: ${V.matchLine(m, false)}`;
  }
  if (action === "team_abmelden") { await sameCup(d); return removeTeam(d.ch, d.club, uid); }
  if (action === "team_sperren") {
    if (!(await getClubs())[d.club]) throw new Error("Dieses Team gibt es nicht mehr – nichts geändert.");
    await B.banTeam(d.club, d.reason, d.days, uid); return `⛔ Team **${V.esc(d.club)}** ist ${d.days === 0 ? "**unbefristet**" : `für **${banDur(d.days)}**`} gesperrt.`;
  }
  if (action === "team_sperre_aufheben") return (await B.liftTeam(d.club, uid)) ? `✅ Team-Sperre von **${V.esc(d.club)}** aufgehoben.` : "Das Team ist nicht (mehr) gesperrt.";
  throw new Error("Unbekannte Aktion.");
}
