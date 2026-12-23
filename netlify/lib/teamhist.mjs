// =========================================================
// 🕰️ Team-Historie für den KI-Helfer (nur für die Turnierleitung)
// - watchTeams() vergleicht jede Minute die Vereine mit dem letzten Stand und merkt sich, was sich geändert hat:
//   registriert, umbenannt, aufgelöst, neuer VM, Co-VM dazu/weg, EA-Club gewechselt, Cup gespielt
// - postet nichts; Konten aus ANON_IDS werden nicht gespeichert
// =========================================================
import { get, set, mutate, getClubs } from "./store.mjs";
import { coIds } from "./co.mjs";
import { isAnon } from "./data.mjs";
import { chronik, key } from "./chronik.mjs";

const SNAP = "teamsnap", LOG = "teamhist", MAX = 5000;
const day = (ms) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Vienna" }); // JJJJ-MM-TT
const when = (ms) => (ms ? new Date(ms).toLocaleString("de-AT", { timeZone: "Europe/Vienna", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);
const who = (id) => (id && !isAnon(id) ? id : null);
const snapOf = (c) => ({ vm: c.manager || null, co: coIds(c), ea: c.eaId ? String(c.eaId) : null, eaName: c.eaName || null, since: c.since || null, cups: c.cups || 0 });

/** Unterschiede zwischen zwei Ständen → Ereignisse (reine Funktion) */
export function diffTeams(old, now, at = Date.now(), cupOf = () => null) {
  const ev = [], add = (team, was, x = {}) => ev.push({ at, team, was, ...x });
  const gone = new Set(Object.keys(old).filter((n) => !now[n]));
  for (const [n, c] of Object.entries(now)) {
    let o = old[n];
    if (!o) {
      const from = [...gone].find((g) => old[g].since && old[g].since === c.since); // gleiches Startdatum = gleiches Team mit neuem Namen
      if (from) { gone.delete(from); add(n, "umbenannt", { alt: from, neu: n }); o = old[from]; }
      else { add(n, "registriert", { p: who(c.vm) }); continue; }
    } else if (o.since !== c.since && c.since) { add(n, "aufgelöst", { p: who(o.vm) }); add(n, "registriert", { p: who(c.vm) }); continue; }
    if (o.vm !== c.vm) add(n, "neuer VM", { pAlt: who(o.vm), p: who(c.vm) });
    for (const u of c.co) if (!o.co.includes(u)) add(n, "Co-VM dazu", { p: who(u) });
    for (const u of o.co) if (!c.co.includes(u)) add(n, "Co-VM weg", { p: who(u) });
    if (o.ea !== c.ea) add(n, "EA-Club geändert", { alt: o.eaName, neu: c.eaName });
    if (c.cups > o.cups) add(n, "Cup gespielt", cupOf(n) || {});
  }
  for (const n of gone) add(n, "aufgelöst", { p: who(old[n].vm) });
  return ev;
}

/** Wie weit kam das Team im zuletzt beendeten Cup? */
function cupResult(all, TT, team) {
  const t = all.filter((x) => x.status === "fertig" && !x.test && x.checked?.includes(team)).sort((a, b) => (b.times?.kickoff || 0) - (a.times?.kickoff || 0))[0];
  if (!t) return null;
  const ko = t.matches.filter((m) => m.phase === "ko" && (m.home === team || m.away === team)).sort((a, b) => b.round - a.round)[0];
  return { cup: t.name, ergebnis: t.champion === team ? "Sieger 🏆" : ko ? (ko.p3 ? "Spiel um Platz 3" : `bis ${TT.koRoundName(t, ko.round)}`) : "Gruppenphase" };
}

/** Jede Minute (tick): Änderungen mitschreiben */
export async function watchTeams() {
  const clubs = await getClubs(), now = Object.fromEntries(Object.entries(clubs).map(([n, c]) => [n, snapOf(c)]));
  const old = await get(SNAP);
  if (!old) { await set(SNAP, now); await mutate(LOG, () => {}, { initial: { start: Date.now(), list: [] } }); return 0; } // erster Lauf: nur Stand merken
  if (JSON.stringify(old) === JSON.stringify(now)) return 0;
  const all = Object.keys(now).some((n) => old[n] && now[n].cups > old[n].cups) ? await (await import("./flow.mjs")).allTournaments() : [];
  const TT = await import("./tournament.mjs");
  const ev = diffTeams(old, now, Date.now(), (n) => cupResult(all, TT, n));
  if (ev.length) await mutate(LOG, (x) => { x.list.push(...ev); if (x.list.length > MAX) x.list.splice(0, x.list.length - MAX); }, { initial: { start: Date.now(), list: [] } });
  await set(SNAP, now);
  return ev.length;
}

// ---------- Werkzeuge für die KI (nur lesen) ----------
const line = (e, person) => ({ am: when(e.at), was: e.was, ...(e.alt ? { alt: e.alt } : {}), ...(e.neu ? { neu: e.neu } : {}), ...(e.p ? { person: person(e.p) } : {}), ...(e.pAlt ? { vorher: person(e.pAlt) } : {}), ...(e.cup ? { cup: e.cup, ergebnis: e.ergebnis } : {}) });

export async function teamHistory({ team } = {}, person = () => "?") {
  const clubs = await getClubs(), log = (await get(LOG)) || { start: null, list: [] }, q = key(team || "");
  if (!q) return { fehler: "Kein Teamname angegeben." };
  const names = Object.keys(clubs), known = [...new Set([...names, ...log.list.map((e) => e.team), ...log.list.map((e) => e.was === "umbenannt" && e.alt).filter(Boolean)])];
  const exact = known.find((n) => key(n) === q), part = known.filter((n) => key(n).includes(q));
  if (!exact && part.length > 1) return { mehrere_teams_passen: part.slice(0, 15), hinweis: "Frag nach, welches Team gemeint ist." };
  let name = exact || part[0], cups = await chronik();
  const winsOf = (n) => cups.filter((c) => key(c.winner) === key(n)).map((c) => ({ cup: c.special || (c.nr ? `Bomber Cup Nr. ${c.nr}` : "Cup"), ...(c.at ? { am: when(c.at) } : {}) }));
  if (!name) { const w = winsOf(q); return w.length ? { team, info: "Aktuell nicht registriert, steht aber als Sieger in der Cup-Chronik.", cupsiege: w.length, letzte_cupsiege: w.slice(-5) } : { fehler: `Kein Team gefunden zu „${team}“.` }; }
  for (let k = 0; k < 5 && !clubs[name]; k++) { const r = [...log.list].reverse().find((e) => e.was === "umbenannt" && e.alt === name); if (!r) break; name = r.neu; }
  const c = clubs[name], olds = new Set([name]);
  for (const e of [...log.list].reverse()) if (e.was === "umbenannt" && olds.has(e.neu)) olds.add(e.alt);
  if (c?.renamedFrom) olds.add(c.renamedFrom);
  const s = (((await get("stats")) || {}).clubs || {})[name], wins = [...olds].flatMap(winsOf), ev = log.list.filter((e) => olds.has(e.team));
  return {
    team: name, status: c ? "registriert" : "aufgelöst",
    ...(c ? { im_bot_registriert_am: when(c.since), tage_dabei: Math.floor((Date.now() - c.since) / 86400000), vm: c.manager ? person(c.manager) : "keiner", co_vm: coIds(c).map(person), ea_club: c.eaName || c.ea || null } : {}),
    fruehere_namen: [...olds].filter((n) => n !== name), ...(c?.renamedAt ? { umbenannt_am: when(c.renamedAt) } : {}),
    bilanz_seit_bot_start: s ? { cups: s.cups, siege: s.w, unentschieden: s.d, niederlagen: s.l, tore: `${s.gf}:${s.ga}`, gold: s.g, silber: s.s, bronze: s.b } : "noch keine gewerteten Spiele",
    cupsiege_laut_chronik: wins.length, letzte_cupsiege: wins.slice(-5),
    ereignisse: ev.slice(-25).map((e) => line(e, person)), verlauf_erst_ab: when(log.start) || "noch nicht", hinweis: "VM-Wechsel, Umbenennungen und einzelne Cups vor verlauf_erst_ab sind nicht gespeichert.",
  };
}

export async function teamsByDate({ von, bis, sortierung, anzahl } = {}) {
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""), clubs = await getClubs();
  const all = Object.entries(clubs).filter(([, c]) => c.since).map(([n, c]) => ({ n, at: c.since })).filter((x) => (!ok(von) || day(x.at) >= von) && (!ok(bis) || day(x.at) <= bis));
  all.sort((a, b) => (sortierung === "aelteste" ? a.at - b.at : b.at - a.at));
  const je = {}; for (const x of all) je[day(x.at)] = (je[day(x.at)] || 0) + 1;
  const show = all.slice(0, Math.min(40, Math.max(1, Number(anzahl) || 15)));
  return { heute: day(Date.now()), teams_gesamt: Object.keys(clubs).length, treffer: all.length, je_tag: Object.fromEntries(Object.entries(je).sort()), gezeigt: show.length, teams: show.map((x) => ({ team: x.n, registriert_am: when(x.at) })) };
}
