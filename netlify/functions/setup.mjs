// Einmal im Browser aufrufen: https://DEINE-SEITE.netlify.app/api/setup?key=DEIN_SETUP_KEY
import { BASE_CHANNEL_TYPES, GROUP_NAMES } from "../lib/data.mjs";

const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"].map((name, i) => ({ name, value: i + 1 }));
const INTERN = ["teamlog", "adminchat", "admin", "adminpanel", "botlog", "auditlog", "modlog", "eaabort", "eastatus"];
const isKoKey = (k) => /^k[or]\d+$/.test(k) || INTERN.includes(k); // Staff- und KO-Runden-Kanäle
const tag = { type: 4, name: "tag", description: "Wochentag", required: true, choices: DAYS };

const COMMANDS = [
  {
    name: "cup-einrichten", description: "Bot einrichten (Turnierleitung)",
    options: [
      { type: 1, name: "alles", description: "Alles auf einmal: Rollen, Kanäle erkennen/anlegen, Rechte, Panels", options: [
          { type: 5, name: "fehlende_erstellen", description: "Fehlende Kanäle automatisch anlegen (Standard: ja)" },
        { type: 5, name: "rechte_setzen", description: "Rechte der Kanäle automatisch setzen (Standard: ja)" },
      ] },
      { type: 1, name: "schrift", description: "Alle Kanalnamen des Servers in die fette Schrift umstellen (𝐁𝐞𝐢𝐬𝐩𝐢𝐞𝐥)" },
      { type: 1, name: "rechte", description: "Nur die Rechte aller verknüpften Kanäle neu setzen" },
      { type: 1, name: "kanal", description: "Einen Kanal verknüpfen", options: [
        { type: 3, name: "typ", description: "Welcher Kanal?", required: true, choices: Object.entries(BASE_CHANNEL_TYPES).filter(([k]) => !isKoKey(k)).map(([value, name]) => ({ name, value })) },
        { type: 7, name: "kanal", description: "Leer lassen = der Kanal, in dem du gerade schreibst", required: false, channel_types: [0, 5] },
      ] },
      // Discord erlaubt max. 25 Auswahlen – Staff- und KO-Runden-Kanäle deshalb extra
      { type: 1, name: "kanal-intern", description: "Staff-Kanal oder KO-Runden-Kanal verknüpfen", options: [
        { type: 3, name: "typ", description: "Welcher Kanal?", required: true, choices: Object.entries(BASE_CHANNEL_TYPES).filter(([k]) => isKoKey(k)).map(([value, name]) => ({ name, value })) },
        { type: 7, name: "kanal", description: "Leer lassen = der Kanal, in dem du gerade schreibst", required: false, channel_types: [0, 5] },
      ] },
      { type: 1, name: "gruppe", description: "Gruppenkanal oder Ergebniskanal einer Gruppe verknüpfen", options: [
        { type: 3, name: "gruppe", description: "Welche Gruppe?", required: true, choices: GROUP_NAMES.map((g) => ({ name: "Gruppe " + g, value: g })) },
        { type: 3, name: "art", description: "Welcher Kanal der Gruppe?", required: true, choices: [{ name: "Gruppenkanal (Check-in & Spielplan)", value: "gruppe" }, { name: "Ergebniskanal", value: "ergebnisse" }, { name: "Info-Kanal (Ansagen der Turnierleitung)", value: "info" }] },
        { type: 7, name: "kanal", description: "Leer lassen = der Kanal, in dem du gerade schreibst", required: false, channel_types: [0, 5] },
      ] },
      { type: 1, name: "rollen", description: "Rollen verknüpfen bzw. fehlende anlegen" },
      { type: 1, name: "zurücksetzen", description: "Einrichtung (oder alles) zurücksetzen – mit Sicherheitsabfrage", options: [
        { type: 3, name: "umfang", description: "Was soll zurückgesetzt werden?", required: true, choices: [
          { name: "Nur Statistik (Titel & Cups)", value: "stats" },
          { name: "Nur Einrichtung (Kanäle, Panels)", value: "setup" },
          { name: "Alles (auch Vereine, Sperren, Turniere, Regeln)", value: "all" },
        ] },
      ] },
      { type: 1, name: "panels", description: "Panels posten: Regelwerk, Rollenauswahl, Registrieren, Meine Mannschaft, Übersicht, Sperrliste" },
      { type: 1, name: "status", description: "Zeigen, was schon eingerichtet ist" },
    ],
  },
  {
    name: "cup-turnier", description: "Neuen Cup erstellen – Liste kommt in den Anmelde-Kanal (Turnierleitung)",
    options: [
      { type: 3, name: "name", description: "Name des Turniers", required: true, max_length: 60 },
      { type: 3, name: "anpfiff", description: "Anpfiff, z. B. 31.10.2026 21:00", required: true },
      { type: 5, name: "special", description: "Special Cup: eigener Kanal, jeder Wochentag, ohne Cup-Nummer" },
    ],
  },
  { name: "cup-ergebnis", description: "Ergebnis deines Spiels melden" },
  { name: "cup-logo", description: "Logo deiner Mannschaft hochladen (Manager/Co-VM)", options: [{ type: 11, name: "bild", description: "PNG oder JPG, max. 10 MB", required: true }] },
  {
    name: "cup-admin", description: "Werkzeuge für die Turnierleitung",
    options: [
      { type: 1, name: "anmeldeschluss", description: "Anmeldung in diesem Kanal sofort schließen und auslosen" },
      { type: 1, name: "checkin-ende", description: "Check-in sofort beenden" },
      { type: 1, name: "spiele", description: "Offene Spiele und Meldungen anzeigen" },
      { type: 1, name: "ergebnis", description: "Ergebnis festlegen oder korrigieren", options: [
        { type: 4, name: "spiel", description: "Spiel-Nr. (siehe /cup-admin spiele)", required: true, min_value: 1 },
        { type: 4, name: "heim", description: "Tore Heim", required: true, min_value: 0, max_value: 99 },
        { type: 4, name: "gast", description: "Tore Gast", required: true, min_value: 0, max_value: 99 },
        { type: 3, name: "elfmeter", description: "Nur K.-o. bei Unentschieden, z. B. 4:3" },
      ] },
      { type: 1, name: "abmelden", description: "Eine Mannschaft aus der Anmeldeliste dieses Kanals entfernen", options: [
        { type: 3, name: "verein", description: "Vereinsname genau wie in der Liste", required: true },
        { type: 3, name: "grund", description: "Grund (bekommt das Team per Direktnachricht)", required: false, max_length: 200 },
      ] },
      { type: 1, name: "freilos-hinzufügen", description: "Ein Freilos in die Anmeldeliste dieses Kanals setzen" },
      { type: 1, name: "freilos-entfernen", description: "Ein Freilos aus der Anmeldeliste dieses Kanals entfernen" },
      { type: 1, name: "abbrechen", description: "Laufendes Turnier abbrechen und Rollen entfernen" },
      { type: 1, name: "ea-verknüpfen", description: "EA-Club eines Vereins neu suchen oder die EA-Club-ID direkt eintragen", options: [
        { type: 3, name: "verein", description: "Vereinsname genau wie in der Übersicht", required: true },
        { type: 3, name: "ea_id", description: "EA-Club-ID (leer lassen = per Name suchen)", required: false, max_length: 12 },
      ] },
      { type: 1, name: "ea-status", description: "TOTT: Zeigen, welche Mannschaften mit EA verknüpft sind und wie viele Daten gesammelt wurden" },
      { type: 1, name: "tott", description: "TOTT des letzten Turniers sofort (neu) posten" },
      { type: 1, name: "testcup-start", description: "Test-Cup allein testen: deine Mannschaft + Test-Teams, ohne Statistik", options: [
        { type: 4, name: "teams", description: "Anzahl Teams (immer 6er-Gruppen)", required: false, choices: [{ name: "12 Teams (2 Gruppen)", value: 12 }, { name: "18 Teams (3 Gruppen)", value: 18 }, { name: "24 Teams (4 Gruppen)", value: 24 }] },
      ] },
      { type: 1, name: "testcup-weiter", description: "Spiele zwischen Test-Teams sofort ausspielen" },
      { type: 1, name: "rollen-check", description: "Prüfen, ob alle Cup-Teilnehmer die richtigen Gruppen-/KO-Rollen haben, und korrigieren" },
      { type: 1, name: "willkommen-test", description: "Willkommensnachricht testweise für dich selbst posten" },
      { type: 1, name: "verein-freigeben", description: "Einen Verein freigeben (z. B. bei Streit)", options: [
        { type: 3, name: "verein", description: "Vereinsname genau wie in der Übersicht", required: true },
      ] },
    ],
  },
  // ---------- Neu im Bomber Cup ----------
  { name: "profil", description: "Abzeichen, Titel und Statistik eines Spielers", options: [
    { type: 6, name: "spieler", description: "Leer lassen = dein eigenes Profil", required: false },
  ] },
  { name: "premium", description: "💎 Premium vergeben oder entfernen (Turnierleitung)", default_member_permissions: String(1 << 28), options: [
    { type: 1, name: "geben", description: "Premium an ein Mitglied vergeben (oder verlängern)", options: [
      { type: 6, name: "mitglied", description: "Wer bekommt Premium?", required: true },
      { type: 4, name: "tage", description: "Wie viele Tage? Leer = unbegrenzt", required: false, min_value: 1, max_value: 3650 },
      { type: 3, name: "notiz", description: "z. B. „bezahlt bis Juni“ (nur für das Team sichtbar)", required: false, max_length: 100 },
    ] },
    { type: 1, name: "entfernen", description: "Premium wegnehmen", options: [{ type: 6, name: "mitglied", description: "Mitglied", required: true }] },
    { type: 1, name: "liste", description: "Alle Premium-Mitglieder anzeigen" },
  ] },
  { name: "vorgabe", description: "🎯 Gruppen vor der Auslosung festlegen", default_member_permissions: "8", options: [
    { type: 3, name: "cup", description: "Welcher Cup?", required: true, choices: [{ name: "Freitag", value: "signup5" }, { name: "Samstag", value: "signup6" }, { name: "Special", value: "signupx" }] },
    { type: 3, name: "gruppe", description: "Gruppe – leer lassen = Vorgabe nur anzeigen", choices: GROUP_NAMES.map((g) => ({ name: "Gruppe " + g, value: g })) },
    { type: 3, name: "vereine", description: "Vereine mit Komma, z. B. Ulm ESports, OS Brabos · „-“ = Gruppe leeren", max_length: 300 },
  ] },
  { name: "ki", description: "🤖 KI-Helfer fragen (Turnierleitung): Stand prüfen, Fehler finden, Anleitungen", default_member_permissions: "8", options: [
    { type: 3, name: "frage", description: "Deine Frage, z. B. Wie setze ich einen Nachrücker ein?", required: true, max_length: 1000 },
  ] },
  { name: "undercover", description: "🕶️ Unsichtbar-Modus: deine Aktionen tauchen in keinem Log auf (nur für den Owner)", default_member_permissions: "8", options: [
    { type: 3, name: "status", description: "an = unsichtbar · aus = normal · leer = anzeigen", required: false, choices: [{ name: "an (unsichtbar)", value: "an" }, { name: "aus (normal)", value: "aus" }] },
  ] },
  { name: "mod", description: "🛡️ Moderation (Turnierleitung)", default_member_permissions: String(1n << 40n), options: [
    { type: 1, name: "verwarnen", description: "Mitglied verwarnen (ab 3 Verwarnungen automatisch Timeout)", options: [
      { type: 6, name: "mitglied", description: "Mitglied", required: true },
      { type: 3, name: "grund", description: "Grund", required: true, max_length: 300 },
    ] },
    { type: 1, name: "verwarnungen", description: "Verwarnungen eines Mitglieds anzeigen", options: [{ type: 6, name: "mitglied", description: "Mitglied", required: true }] },
    { type: 1, name: "verwarnungen-löschen", description: "Alle Verwarnungen eines Mitglieds löschen", options: [{ type: 6, name: "mitglied", description: "Mitglied", required: true }] },
    { type: 1, name: "timeout", description: "Mitglied stummschalten (0 Minuten = aufheben)", options: [
      { type: 6, name: "mitglied", description: "Mitglied", required: true },
      { type: 4, name: "minuten", description: "Dauer in Minuten (max. 40320 = 28 Tage), 0 = aufheben", required: true, min_value: 0, max_value: 40320 },
      { type: 3, name: "grund", description: "Grund", required: false, max_length: 300 },
    ] },
    { type: 1, name: "kick", description: "Mitglied vom Server werfen", options: [
      { type: 6, name: "mitglied", description: "Mitglied", required: true },
      { type: 3, name: "grund", description: "Grund", required: true, max_length: 300 },
    ] },
    { type: 1, name: "bann", description: "Mitglied bannen", options: [
      { type: 6, name: "mitglied", description: "Mitglied", required: true },
      { type: 3, name: "grund", description: "Grund", required: true, max_length: 300 },
      { type: 4, name: "nachrichten_löschen", description: "Nachrichten der letzten X Tage löschen (0–7)", required: false, min_value: 0, max_value: 7 },
    ] },
    { type: 1, name: "entbannen", description: "Bann aufheben", options: [{ type: 3, name: "user_id", description: "Discord-ID des Mitglieds", required: true, max_length: 20 }] },
    { type: 1, name: "automod", description: "Discord-AutoMod einschalten: fremde Einladungslinks + Massen-Erwähnungen blockieren" },
  ] },
];

export default async (req) => {
  const key = new URL(req.url).searchParams.get("key");
  const text = (s, status = 200) => new Response(s, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!process.env.SETUP_KEY || key !== process.env.SETUP_KEY) return text("❌ Falscher oder fehlender Schlüssel.", 401);
  const { DISCORD_APP_ID, DISCORD_GUILD_ID, DISCORD_TOKEN } = process.env;
  const res = await fetch(`https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${DISCORD_GUILD_ID}/commands`, {
    method: "PUT", headers: { Authorization: `Bot ${DISCORD_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(COMMANDS),
  });
  return res.ok ? text(`✅ ${COMMANDS.length} Befehle registriert. Du kannst die Seite schließen.`) : text(`❌ Fehler ${res.status}: ${await res.text()}`, 500);
};

export const config = { path: "/api/setup" };
export { COMMANDS };
