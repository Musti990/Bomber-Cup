// =========================================================
// 🟢 Live-Anzeige im Kanal „Streams“
// Alle 2 Minuten wird geprüft, welche eingetragenen Streams gerade live sind:
// - Twitch: über das öffentliche Vorschaubild (ohne Anmeldung), Ersatz: Kanal-Seite + decapi.me
// - YouTube: über die öffentliche Seite „/live“ des Kanals
// Kick und TikTok werden (noch) nicht geprüft und bleiben rot.
// Klappt eine Abfrage nicht, bleibt der letzte bekannte Stand stehen.
// =========================================================
import { get, set } from "./store.mjs";
import { getClubs } from "./store.mjs";

const EVERY = 2 * 60000; // alle 2 Minuten
const TIMEOUT = 8000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

async function fetchText(url, headers = {}) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: ctl.signal, redirect: "follow" });
    if (!r.ok) return null;
    return await r.text();
  } catch { return null; } finally { clearTimeout(tm); }
}

/** Twitch-Name aus dem Link (twitch.tv/name) */
export function twitchLogin(url) {
  try { const u = new URL(url); if (!/(^|\.)twitch\.tv$/i.test(u.hostname)) return null; const n = u.pathname.split("/").filter(Boolean)[0]; return n && /^[a-z0-9_]{2,25}$/i.test(n) && !["videos", "directory", "settings", "p", "search"].includes(n.toLowerCase()) ? n.toLowerCase() : null; } catch { return null; }
}

/** YouTube-Kanal-Pfad aus dem Link (@name, channel/ID, c/name, user/name) */
export function youtubePath(url) {
  try {
    const u = new URL(url); if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return null;
    const p = u.pathname.split("/").filter(Boolean);
    if (p[0]?.startsWith("@")) return p[0];
    if (["channel", "c", "user"].includes(p[0]) && p[1]) return `${p[0]}/${p[1]}`;
    return null;
  } catch { return null; }
}

/** true = live, false = offline, null = unbekannt (Abfrage fehlgeschlagen) */
export function parseDecapi(text) {
  if (text == null) return null;
  const t = String(text).trim();
  if (/is offline/i.test(t)) return false;
  if (/\d+\s+(second|minute|hour|day)s?/i.test(t)) return true;
  return null; // z. B. „User not found“ oder Fehler
}

/** true = live, false = offline, null = unbekannt */
async function previewLive(login) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(`https://static-cdn.jtvnw.net/previews-ttv/live_user_${encodeURIComponent(login)}-80x45.jpg?t=${Date.now()}`, { redirect: "manual", signal: ctl.signal, headers: { "User-Agent": UA } });
    if (r.status === 200) return true;
    if (r.status >= 300 && r.status < 400) return /404_preview/.test(r.headers.get("location") || "") ? false : null;
    if (r.status === 404) return false;
    return null;
  } catch { return null; } finally { clearTimeout(tm); }
}

export async function checkOne(url) {
  const tw = twitchLogin(url);
  if (tw) {
    // 1) Vorschaubild von Twitch: gibt es nur, solange der Kanal live ist (offline → Umleitung auf „404_preview“).
    //    Zuverlässiger als die Kanal-Seite (zeigt nach Stream-Ende noch eine Weile „live“) und decapi.me
    //    (meldete kleine Kanäle fälschlich offline).
    const pv = await previewLive(tw);
    if (pv !== null) return pv;
    // 2) Ersatz, falls das Vorschaubild nicht erreichbar ist: Kanal-Seite + decapi.me
    const [page, dec] = await Promise.all([
      fetchText(`https://www.twitch.tv/${encodeURIComponent(tw)}`),
      fetchText(`https://decapi.me/twitch/uptime/${encodeURIComponent(tw)}`),
    ]);
    const p = page && page.length > 50000 ? /"isLiveBroadcast":true/.test(page) : null, d = parseDecapi(dec);
    if (p === true || d === true) return true;
    if (p === false || d === false) return false;
    return null;
  }
  const yt = youtubePath(url);
  if (yt) {
    const html = await fetchText(`https://www.youtube.com/${yt}/live`, { "Accept-Language": "de-DE", Cookie: "SOCS=CAI; CONSENT=PENDING+987" });
    if (html == null || html.length < 10000) return null;
    return /"isLiveNow":true/.test(html);
  }
  return null; // Kick/TikTok: nicht geprüft
}

/** Gespeicherter Stand: { at, live: { url: { live, since } } } */
export async function liveState() { return (await get("streamlive")) || { at: 0, live: {} }; }

/** Alle 2 Minuten aufrufen (Tick). Gibt true zurück, wenn sich etwas geändert hat (dann Streams-Kanal neu schreiben). */
export async function updateLive({ force = false, now = Date.now() } = {}) {
  const st = await liveState();
  if (!force && now - (st.at || 0) < EVERY - 5000) return false;
  const clubs = await getClubs();
  const urls = [...new Set(Object.values(clubs).map((c) => c.stream).filter(Boolean))];
  const next = {};
  let changed = false;
  for (let i = 0; i < urls.length; i += 4) {
    const part = urls.slice(i, i + 4);
    const res = await Promise.all(part.map((u) => checkOne(u).catch(() => null)));
    part.forEach((u, k) => {
      const old = st.live?.[u];
      const isLive = res[k] == null ? !!old?.live : res[k]; // unbekannt → alten Stand behalten
      next[u] = { live: isLive, since: isLive ? (old?.live ? old.since : now) : null };
      if (!!old?.live !== isLive) changed = true;
    });
  }
  if (Object.keys(st.live || {}).some((u) => !next[u] && st.live[u]?.live)) changed = true; // Link entfernt, war live
  await set("streamlive", { at: now, live: next });
  return changed;
}
