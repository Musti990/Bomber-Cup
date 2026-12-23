// ➖ Team aus einem Cup nehmen (Admin-Panel, /cup-admin abmelden und KI-Helfer nutzen dieselbe Funktion)
import { get, mutate, getClubs, tKey } from "./store.mjs";
import * as T from "./tournament.mjs";
import * as F from "./flow.mjs";
import * as V from "./views.mjs";
import { COLOR, flagOf } from "./data.mjs";

/** Teams, die man gerade abmelden kann: Anmeldung = alle, Check-in = nur noch die Warteliste */
export const removableTeams = (t) => (t.status === "anmeldung" ? t.reg || [] : t.status === "checkin" ? t.wait || [] : []).filter((n) => !/^freilos/i.test(n));

export async function removeTeam(ch, name, byUid, grund = "") {
  const { value: t } = await mutate(tKey(ch), (t) => {
    if (t.status === "anmeldung") return T.unregister(t, name, { force: true });
    if (t.status === "checkin" && t.wait?.includes(name)) { t.wait = t.wait.filter((c) => c !== name); t.waitChecked = (t.waitChecked || []).filter((c) => c !== name); return; }
    throw new Error(t.status === "checkin" ? "Nach der Auslosung kann nur noch die Warteliste bearbeitet werden. Spielt das Team schon mit, lass es nicht einchecken – es wird dann automatisch ersetzt." : "Die Anmeldung ist schon vorbei.");
  });
  await F.refreshSignup(t);
  await (await import("./teamlog.mjs")).teamLog(byUid, `❌ **Abgemeldet (durch Turnierleitung <@${byUid}>):** ${flagOf(name)} **${V.esc(name)}** · ${V.esc(t.name)} · jetzt ${t.reg.length} ${t.reg.length === 1 ? "Team" : "Teams"}`);
  const users = F.membersOf(await getClubs(), name);
  if (users.length) await (await import("./notify.mjs")).notify(users, { embeds: [{ color: COLOR, title: `${flagOf(name)} Von der Anmeldung entfernt`, description: `Eure Mannschaft **${name}** wurde von der Turnierleitung aus der Liste für **${t.name}** entfernt.${grund ? `\n**Grund:** ${grund}` : ""}` }] });
  return `✅ ${flagOf(name)} **${V.esc(name)}** wurde aus der Liste entfernt${users.length ? " und benachrichtigt" : ""}.`;
}
