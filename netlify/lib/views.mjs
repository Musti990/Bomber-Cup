// Alle Discord-Ansichten (Embeds, Buttons, Formulare). Alle Ränder in Blau.
import { coIds, isCo, MAX_CO, maxCo, leadIds, MAX_LEADS } from "./co.mjs";
import { COLOR, LEAGUES, CLUBS, FORMATS, KO_SIZE, KO_NAME, MIN_TEAMS, GROUP_NAMES, koRule, koRuleText, BAN_REASONS, BAN_DAYS, BAN_DEFAULT_DAYS, banDur, banIsPerm, banUntilText, VIDEO_LIMIT, VIDEO_WINDOW_MIN, RULES, FREIGABE_MIN, TOLERANZ_MIN, isFreilos, flagOf, club as clubInfo, clubIndex } from "./data.mjs";
import { fmtOf, nextFmt, standings, currentMatches, winner, koRoundName, ruleOf, regClosed, roundStart, freilosAt } from "./tournament.mjs";

const FOOTER = { text: "Bomber Cup Bot" };

// ---------- Neues Discord-Layout („Components V2“): alles in einem Kasten ----------
const V2 = 1 << 15;
const box = (...children) => ({ type: 17, accent_color: COLOR, components: children.flat().filter(Boolean) });
const txt = (content) => ({ type: 10, content });
const line = (divider = true) => ({ type: 14, divider, spacing: 1 });
const gallery = (url) => ({ type: 12, items: [{ media: { url } }] });
const section = (texts, thumb) => ({ type: 9, components: texts.map(txt), accessory: { type: 11, media: { url: thumb } } });
export const esc = (s) => String(s).replace(/([*_`~|\\>])/g, "\\$1");
const unix = (ms) => Math.floor(ms / 1000);
const hhmm = (ms) => `<t:${unix(ms)}:t>`;
export const site = () => process.env.SITE_URL || process.env.URL || process.env.PUBLIC_URL || "";
const btn = (label, custom_id, style = 2, extra = {}) => ({ type: 2, style, label, custom_id, ...extra });
const row = (...components) => ({ type: 1, components });
const ping = (ids) => ids.map((id) => `<@${id}>`).join(" ");
export const teamLine = (c) => `${flagOf(c)} **${esc(c)}**`;
/** (Shop entfernt – keine Zusatz-Hinweise mehr) */
export const bigIVNote = () => "";
const pad = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));

/** Öffentliche Adresse eines Team-Logos (gespeichert im Bot, ausgeliefert über /api/logo) */
export const logoUrl = (team, v = "") => `${site()}/api/logo?t=${encodeURIComponent(team)}${v ? `&v=${v}` : ""}`;

// ---------- Team registrieren ----------
// Texte der Registrier-Kartei: Deutsch (Kanal), Englisch + Türkisch (per Knopf, nur für den Klickenden)
const REG_TXT = {
  de: {
    head: (n) => `## 🧨 Gründe dein Team
Dein Name. Dein Logo. Dein Weg durch den Bomber Cup.
🔥 **${n} ${n === 1 ? "Team ist" : "Teams sind"}** schon dabei`,
    how: `### 📋 Das brauchst du
🎮 **EA-Clubname** – genau wie in EA FC Pro Clubs, wird auch dein **Teamname**
🙋 **Dein Name** – wird zu **VM | Name | Team**
🖼️ **Logo** – PNG oder JPG, max. 10 MB`,
    after: `### 🏁 Danach
👔 Du bist automatisch **VM** deines Teams
👥 In der **Teamzentrale** stellst du **1 Co-VM** und **2 Gruppenleiter** auf
💣 Dann ab in die **Anmeldung** – Freitag oder Samstag`,
    btn: "Team gründen", foot: "Pro Person ein Team · Fragen? Ab in den Support",
    m: { title: "Eigene Mannschaft gründen", me: ["Dein Name", "Für deinen Spitznamen: VM | Name | Team", "z. B. Musti"], name: ["Teamname", "So heißt dein Team im Cup", "z. B. Night Wolves FC"], ea: ["EA-Clubname", "Genau wie in EA FC Pro Clubs – wird auch dein Teamname", "z. B. NightWolvesFC"], logo: ["Team-Logo", "PNG oder JPG, max. 10 MB"] },
  },
  en: {
    head: (n) => `## 🧨 Found your team
Your name. Your logo. Your road through the Bomber Cup.
🔥 **${n} ${n === 1 ? "team is" : "teams are"}** already in`,
    how: `### 📋 What you need
🎮 **EA club name** – exactly as in EA FC Pro Clubs, also becomes your **team name**
🙋 **Your name** – becomes **VM | Name | Team**
🖼️ **Logo** – PNG or JPG, max. 10 MB`,
    after: `### 🏁 After that
👔 You automatically become the **VM** of your team
👥 In the **team HQ** you set up **1 co-manager** and **2 group leaders**
💣 Then off to the **sign-up** – Friday or Saturday`,
    btn: "Found team", foot: "One team per person · Questions? Head to support",
    m: { title: "Create your own team", me: ["Your name", "For your nickname: VM | Name | Team", "e.g. Musti"], name: ["Team name", "Your team's name in the cup", "e.g. Night Wolves FC"], ea: ["EA club name", "Exactly as in EA FC Pro Clubs – also your team name", "e.g. NightWolvesFC"], logo: ["Team logo", "PNG or JPG, max. 10 MB"] },
  },
  tr: {
    head: (n) => `## 🧨 Takımını kur
Senin adın. Senin logon. Bomber Cup yolculuğun.
🔥 **${n} takım** zaten burada`,
    how: `### 📋 Gerekenler
🙋 **Adın** – **VM | Ad | Takım** olur
🎮 **EA kulüp adı** – EA FC Pro Clubs'taki gibi birebir, aynı zamanda **takım adın**
🖼️ **Logo** – PNG veya JPG, en fazla 10 MB`,
    after: `### 🏁 Sonrasında
👔 Otomatik olarak takımının **VM**'i olursun
👥 **Takım merkezinde** **1 yardımcı menajer** ve **2 grup lideri** belirlersin
💣 Sonra **kayda** – Cuma veya Cumartesi`,
    btn: "Takım kur", foot: "Kişi başı bir takım · Soruların mı var? Destek kanalına",
    m: { title: "Kendi takımını kur", me: ["Adın", "Takma adın için: VM | Ad | Takım", "ör. Musti"], name: ["Takım adı", "Takımının kupadaki adı", "ör. Night Wolves FC"], ea: ["EA kulüp adı", "EA FC Pro Clubs'taki adıyla aynı – takım adın da bu olur", "ör. NightWolvesFC"], logo: ["Takım logosu", "PNG veya JPG, en fazla 10 MB"] },
  },
};

export function regPanel(clubs, lang = "de") {
  const taken = Object.keys(clubs).length;
  const T = REG_TXT[lang] || REG_TXT.de;
  return {
    flags: V2,
    components: [box(
      gallery(`${site()}/banner-registrieren.jpg`),
      txt(T.head(taken)),
      line(),
      txt(T.how),
      line(),
      txt(T.after),
      line(),
      row(btn(T.btn, lang === "de" ? "reg_start" : `reg_start:${lang}`, 1, { emoji: { name: "🧨" } }), ...(lang === "de" ? [btn("English", "reg_lang:en", 2, { emoji: { name: "🇬🇧" } }), btn("Türkçe", "reg_lang:tr", 2, { emoji: { name: "🇹🇷" } })] : [])),
      txt(`-# ${T.foot}`),
    )],
  };
}

// ---------- 💎 Premium (Info-Kanal) ----------
const PREM_TXT = {
  de: {
    head: "## 💎 Premium-Team Anmeldung – So funktioniert es\nAls **Premium-Team** habt ihr Vorteile bei der Turnieranmeldung:",
    perks: "✅ Meldet ihr euch **bis 18:30 Uhr** am Turniertag an, bekommt ihr automatisch einen **festen Startplatz** im Turnier.\n\n⏰ Erfolgt die Anmeldung **nach 18:30 Uhr**, landet ihr zwar auf der **Warteliste**, habt dort aber weiterhin die **höchste Nachrück-Priorität** vor allen anderen Teams.",
    rules: "### 📋 Wann ist man Premium?\nEin Team gilt als offizielles Premium-Team, sobald die **5 €** bezahlt wurden.\n\n👤 Premium ist **personenbezogen** und gilt nur für **eine Person bzw. ein Teamkonto**.\n📅 Premium gilt **30 Tage ab der Zahlung** und läuft danach automatisch aus. 3 Tage vorher bekommt ihr eine Erinnerung.\n💳 Zahlbar über **PayPal** an: **cl-jb1986@web.de**",
    use: "### 💡 Wofür wird das Premiumgeld verwendet?\n• Finanzierung des Spielplans\n• Unterstützung & Bezahlung des Streamers\n• Ausschüttung von Preisgeldern\n• Verbesserung & Ausbau des Discords",
    foot: "❤️ Mit Premium unterstützt ihr direkt die Organisation und Weiterentwicklung der Turniere.\n\n💎 **Premium kaufen:** Drückt unten auf **Premium kaufen** – ihr kommt auf die Warteliste und bekommt ein Ticket. Nach der Zahlung trägt euch das Team ein.\n🎫 **Frage zu Premium?** Dafür gibt es den Ticket-Knopf.",
    btn: "Frage zu Premium", buy: "Premium kaufen",
  },
  en: {
    head: "## 💎 Premium Team Sign-up – How it works\nAs a **Premium team** you get advantages when signing up for tournaments:",
    perks: "✅ If you sign up **by 6:30 pm** on tournament day, you automatically get a **guaranteed spot** in the tournament.\n\n⏰ If you sign up **after 6:30 pm**, you go on the **waiting list**, but you still have the **highest priority** to move up – ahead of all other teams.",
    rules: "### 📋 When are you Premium?\nA team counts as an official Premium team as soon as the **€5** has been paid.\n\n👤 Premium is **personal** and only applies to **one person or one team account**.\n📅 Premium is valid for **30 days from payment** and then expires automatically. You get a reminder 3 days before.\n💳 Pay via **PayPal** to: **cl-jb1986@web.de**",
    use: "### 💡 What is the Premium money used for?\n• Funding the tournament schedule\n• Supporting & paying the streamer\n• Prize money payouts\n• Improving & expanding the Discord",
    foot: "❤️ With Premium you directly support the organisation and growth of the tournaments.\n\n💎 **Buy Premium:** Press **Buy Premium** below – you join the waiting list and get a ticket. After payment the team adds you.\n🎫 **Question about Premium?** Use the ticket button.",
    btn: "Question about Premium", buy: "Buy Premium",
  },
  tr: {
    head: "## 💎 Premium Takım Kaydı – Nasıl çalışır?\n**Premium takım** olarak turnuva kaydında avantajlarınız var:",
    perks: "✅ Turnuva günü **saat 18:30'a kadar** kaydolursanız, turnuvada otomatik olarak **garantili bir yer** alırsınız.\n\n⏰ Kayıt **18:30'dan sonra** yapılırsa **bekleme listesine** girersiniz, ama orada da diğer tüm takımlardan önce **en yüksek öncelik** sizde olur.",
    rules: "### 📋 Ne zaman Premium olursunuz?\nBir takım, **5 €** ödendiği anda resmi Premium takım sayılır.\n\n👤 Premium **kişiseldir** ve yalnızca **bir kişi veya bir takım hesabı** için geçerlidir.\n📅 Premium **ödemeden itibaren 30 gün** geçerlidir ve sonra otomatik olarak sona erer. 3 gün önce bir hatırlatma alırsınız.\n💳 Ödeme **PayPal** ile: **cl-jb1986@web.de**",
    use: "### 💡 Premium parası ne için kullanılıyor?\n• Turnuva programının finansmanı\n• Yayıncının desteklenmesi ve ödenmesi\n• Para ödüllerinin dağıtılması\n• Discord'un geliştirilmesi ve büyütülmesi",
    foot: "❤️ Premium ile turnuvaların organizasyonunu ve gelişimini doğrudan destekliyorsunuz.\n\n💎 **Premium satın al:** Aşağıdaki **Premium satın al** düğmesine basın – bekleme listesine girersiniz ve bir bilet açılır. Ödemeden sonra ekip sizi ekler.\n🎫 **Premium hakkında soru?** Bilet düğmesini kullanın.",
    btn: "Premium hakkında soru", buy: "Premium satın al",
  },
};

/** 💎 Premium-Kanal: Banner + Infos (DE), Knöpfe für Englisch/Türkisch (nur für den Klickenden) */
export function premiumPanel(lang = "de") {
  const T = PREM_TXT[lang] || PREM_TXT.de;
  return {
    flags: V2,
    components: [box(
      gallery(`${site()}/banner-premium.jpg`),
      txt(T.head),
      line(),
      txt(T.perks),
      line(),
      txt(T.rules),
      line(),
      txt(T.use),
      line(),
      txt(T.foot),
      row(btn(T.buy, "tk_buy", 3, { emoji: { name: "💎" } }), btn(T.btn, "tk_prem", 2, { emoji: { name: "🎫" } }), ...(lang === "de" ? [btn("English", "prem_lang:en", 2, { emoji: { name: "🇬🇧" } }), btn("Türkçe", "prem_lang:tr", 2, { emoji: { name: "🇹🇷" } })] : [])),
    )],
  };
}

/** Formular: neue eigene Mannschaft – Name, EA-Clubname und Logo (Datei-Upload direkt im Formular) */
export function regModal(lang = "de") {
  const M = (REG_TXT[lang] || REG_TXT.de).m;
  const label = (lbl, desc, component) => ({ type: 18, label: lbl, ...(desc ? { description: desc } : {}), component });
  return {
    type: 9,
    data: {
      custom_id: "reg_new", title: M.title,
      components: [
        label(M.me[0], M.me[1], { type: 4, custom_id: "vmname", style: 1, required: true, min_length: 2, max_length: 20, placeholder: M.me[2] }),
        label(M.ea[0], M.ea[1], { type: 4, custom_id: "ea", style: 1, required: true, min_length: 2, max_length: 40, placeholder: M.ea[2] }),
        label(M.logo[0], M.logo[1], { type: 19, custom_id: "logo", min_values: 1, max_values: 1, required: true }),
      ],
    },
  };
}

/** Formular: Logo ändern (Datei-Upload direkt im Formular) */
export function logoModal() {
  return { type: 9, data: { custom_id: "team_logo_m", title: "Logo ändern", components: [{ type: 18, label: "Neues Logo", description: "PNG, JPG oder WEBP, max. 10 MB. Das alte Logo wird ersetzt.", component: { type: 19, custom_id: "logo", min_values: 1, max_values: 1, required: true } }] } };
}

/** Formular: EA-Club ändern (per Name) */
export function eaIdModal(customId, title, value = "") {
  return { type: 9, data: { custom_id: customId, title, components: [row({ type: 4, custom_id: "ea", label: "EA-Clubname (genau wie in EA FC)", style: 1, required: true, min_length: 2, max_length: 40, value: value || undefined, placeholder: "z. B. NightWolvesFC" })] } };
}

/** Auswahl, wenn EA mehrere Clubs mit ähnlichem Namen findet */
export function eaPick(customId, list, intro) {
  return { content: intro, embeds: [], components: [row({ type: 3, custom_id: customId, placeholder: "Deinen EA-Club wählen…", options: list.slice(0, 25).map((c) => ({ label: c.name.slice(0, 100), description: `EA-Club-ID ${c.id}`, value: c.id })) })] };
}

export function eaModal(customId, title, value = "") {
  return {
    type: 9,
    data: {
      custom_id: customId, title,
      components: [row({ type: 4, custom_id: "ea", label: "EA-FC-Clubname", style: 1, required: true, min_length: 3, max_length: 40, value: value || undefined, placeholder: "So wie er in EA FC Pro Clubs heißt" })],
    },
  };
}

export function newManagerPost(c, userId) {
  return { embeds: [{ color: COLOR, description: `💥 **Frischer Zündstoff!** <@${userId}> bringt ${flagOf(c)} **${esc(c)}** an den Start.` }] };
}
export function freeAgainPost(c, reason) {
  return { embeds: [{ color: COLOR, description: `🧯 ${flagOf(c)} **${esc(c)}** ist nicht mehr am Start.${reason ? `\n-# ${reason}` : ""}` }] };
}

// ---------- Meine Mannschaft ----------
import { streamTag, streamInfo } from "./stream.mjs";
import { langButtons } from "./i18n.mjs";

/** Eingabefenster für den Stream-Link */
export function streamModal(value = "") {
  return { type: 9, data: { custom_id: "team_stream_m", title: "Stream-Link", components: [row({ type: 4, custom_id: "stream", label: "Stream-Link (leer lassen = löschen)", style: 1, required: false, max_length: 200, value: value || undefined, placeholder: "Twitch, YouTube, Kick oder TikTok – z. B. twitch.tv/deinkanal" })] } };
}

export function teamPanel() {
  return {
    embeds: [{ color: COLOR, title: "💣 TEAMZENTRALE", description: "Dein Kommandostand als VM:\n👥 Co-VM und Gruppenleiter aufstellen\n🔗 EA-Club verknüpfen · 📺 Stream-Link setzen\n🚪 Team abgeben oder auflösen\n\n🔒 Dein Fenster siehst nur du.", footer: FOOTER }],
    components: [row(btn("Teamzentrale öffnen", "team_open", 1, { emoji: { name: "🧨" } })), langButtons("team")],
  };
}

export function teamDetail(c, data, role, todayDaysRaw, st = null) {
  const s = { w: 0, d: 0, l: 0, gf: 0, ga: 0, ...(st || {}) };
  const protectedNow = todayDaysRaw < 0 || data.protectUntil > Date.now();
  const todayDays = Math.max(0, todayDaysRaw);
  const left = Math.max(0, 7 - todayDays);
  const bar = "🟩".repeat(Math.min(7, todayDays)).replace(/🟩/g, todayDays >= 5 ? "🟨" : "🟩") + "⬛".repeat(left);
  return {
    content: "",
    embeds: [{
      color: COLOR,
      title: `${flagOf(c)} ${c.toUpperCase()}`,
      description: `Eigene Mannschaft${role === "co" ? " · Du bist **Co-VM**" : role === "lead" ? " · Du bist **Gruppenleiter** (einchecken + Ergebnisse)" : ""}${data.logoV ? "" : "\n-# Noch kein Logo – VM und Co-VM können es über **Logo ändern** hochladen"}`,
      ...(data.logoV ? { thumbnail: { url: logoUrl(c, data.logoV) } } : {}),
      fields: [
        { name: "VM", value: `<@${data.manager}>`, inline: true },
        { name: `Co-VM (${coIds(data).length}/${maxCo(data)})`, value: coIds(data).length ? coIds(data).map((u) => `<@${u}>`).join("\n") : "–", inline: true },
        { name: `Gruppenleiter (${leadIds(data).length}/${MAX_LEADS})`, value: leadIds(data).length ? leadIds(data).map((u) => `<@${u}>`).join("\n") : "–", inline: true },
        { name: "EA-Club", value: data.eaId ? `${esc(data.eaName || data.ea || "–")}\n-# ID ${data.eaId}${data.eaVerified === false ? " · ⚠️ von EA nicht bestätigt" : " · ✅ verknüpft"}` : "–\n-# ⚠️ kein EA-Club verknüpft", inline: true },
        { name: "Cups", value: String(data.cups ?? 0), inline: true },
        { name: "Titel", value: String(data.titles ?? 0), inline: true },
        { name: "✅ Siege", value: String(s.w), inline: true },
        { name: "🤝 Unentschieden", value: String(s.d), inline: true },
        { name: "❌ Niederlagen", value: String(s.l), inline: true },
        { name: "⚽ Tore", value: `${s.gf}:${s.ga}`, inline: true },
        { name: "📺 Stream", value: streamInfo(data.stream) ? `[${streamInfo(data.stream).name}](${data.stream})` : "–\n-# Noch kein Stream-Link", inline: true },
      ],
    }],
    components: role === "manager"
      ? [
          row(btn("Co-VM hinzufügen", "team_co_add", 1, { disabled: coIds(data).length >= maxCo(data) }), btn("EA-Club ändern", "team_ea", 1), btn("Logo ändern", "team_logo", 1, { emoji: { name: "🖼️" } }), btn("Stream-Link", "team_stream", 1, { emoji: { name: "📺" } })),
          row(btn("Gruppenleiter hinzufügen", "team_gl_add", 1, { disabled: leadIds(data).length >= MAX_LEADS }), btn("Gruppenleiter entfernen", "team_gl_rem", 2, { disabled: !leadIds(data).length })),
          row(btn("Co-VM entfernen", "team_co_rem", 2, { disabled: !coIds(data).length }), btn("VM übergeben", "team_vm_give", 2, { emoji: { name: "👑" } })),
          row(btn("Mannschaft verlassen", "team_leave", 4), btn("Mannschaft löschen", "team_del", 4)),
        ]
      : role === "lead"
        ? [row(btn("Als Gruppenleiter austreten", "team_gl_quit", 4))]
        : [row(btn("EA-Club ändern", "team_ea", 1), btn("Logo ändern", "team_logo", 1, { emoji: { name: "🖼️" } }), btn("Stream-Link", "team_stream", 1, { emoji: { name: "📺" } }), btn("Als Co-VM austreten", "team_co_quit", 4))],
  };
}

export function coSelect(max = MAX_CO) {
  return {
    content: `**Wähle einen Co-VM** (${max} pro Mannschaft). Er kann die Mannschaft anmelden, einchecken und Ergebnisse melden. Er bekommt die Rolle Manager, die Rolle Spieler wird entfernt.`,
    embeds: [],
    components: [row({ type: 5, custom_id: "team_co_pick", placeholder: "Mitglied auswählen", min_values: 1, max_values: 1 }), row(btn("Zurück", "team_open"))],
  };
}

/** Nach der Auswahl: Name für den Spitznamen abfragen (CO-VM | Name | Team bzw. GL | Name | Team) */
export function personNameModal(kind, target) {
  const co = kind === "co";
  return { type: 9, data: { custom_id: `team_${co ? "co" : "gl"}_nm:${target}`, title: co ? "Name des Co-VM" : "Name des Gruppenleiters", components: [row({ type: 4, custom_id: "nm", label: co ? "Name (wird zu: CO-VM | Name | Team)" : "Name (wird zu: GL | Name | Team)", style: 1, required: true, min_length: 2, max_length: 20, placeholder: "z. B. Musti" })] } };
}

export function leadSelect() {
  return {
    content: `**Wähle einen Gruppenleiter** (bis zu ${MAX_LEADS} pro Mannschaft). Er darf **einchecken** und **Ergebnisse eintragen / von EA holen** – nicht an- oder abmelden und nichts am Team ändern. Er bekommt die Rolle Gruppenleiter.`,
    embeds: [],
    components: [row({ type: 5, custom_id: "team_gl_pick", placeholder: "Mitglied auswählen", min_values: 1, max_values: 1 }), row(btn("Zurück", "team_open"))],
  };
}
export function leadRemoveSelect(ids) {
  return { content: "**Welchen Gruppenleiter willst du entfernen?**", embeds: [], components: [row({ type: 3, custom_id: "team_gl_rem_pick", placeholder: "Gruppenleiter wählen", options: ids.map((u, k) => ({ label: `Gruppenleiter ${k + 1}`, description: u, value: u })) }), row(btn("Zurück", "team_open"))] };
}

export function coRemoveSelect(cos) {
  return {
    content: "**Welchen Co-VM willst du entfernen?** Er bekommt die Rolle Spieler zurück.",
    embeds: [],
    components: [
      row({ type: 3, custom_id: "team_co_rem_pick", placeholder: "Co-VM auswählen", min_values: 1, max_values: 1, options: cos.map((x) => ({ label: (x.base || x.id).slice(0, 100), value: x.id })) }),
      row(btn("Zurück", "team_open")),
    ],
  };
}

/** 👑 Haupt-VM übergeben: neues Mitglied auswählen */
export function vmGiveSelect(note = "") {
  return {
    content: `${note ? note + "\n\n" : ""}👑 **Wer soll neuer VM werden?** Wähle ein Mitglied (auch dein Co-VM oder ein Gruppenleiter geht).\nDu wirst danach **Co-VM**, wenn der Platz frei ist – sonst bekommst du wieder die Rolle Spieler.`,
    embeds: [],
    components: [row({ type: 5, custom_id: "team_vm_pick", placeholder: "Neuen VM auswählen", min_values: 1, max_values: 1 }), row(btn("Zurück", "team_open"))],
  };
}

export function confirmView(text, okId, okLabel) {
  return { content: `⚠️ ${text}`, embeds: [], components: [row(btn("Abbrechen", "team_open"), btn(okLabel, okId, 4))] };
}

/** Name als blauer Link zum Profil; kennt der Bot den Namen (noch) nicht → normale Markierung */
const nameLink = (id, names) => { const nm = names.get(id); return nm ? `[${esc(nm.replace(/[\[\]]/g, (x) => (x === "[" ? "(" : ")")).replace(/:\/\//g, " ").slice(0, 40))}](https://discord.com/users/${id})` : `<@${id}>`; };

// ---------- Mannschaftsübersicht ----------
/** Spitzname „VM | Firas | Abus Aynek FC“ → nur „Firas“ (Rolle und Verein stehen in der Übersicht schon daneben) */
export function shortNick(nick, club) {
  const parts = String(nick).split("|").map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && /^(co[- ]?vm|vm)$/i.test(parts[0])) parts.shift();
  const same = (x) => { const s = x.replace(/…$|\.{2,3}$/, "").trim().toLowerCase(); return s.length > 1 && club.toLowerCase().startsWith(s); };
  if (parts.length > 1 && same(parts.at(-1))) parts.pop();
  return parts.join(" | ") || String(nick);
}
/**
 * 🗂️ Mannschaftsübersicht: je Buchstabe eine eigene Nachricht (große Buchstaben in Teilen), je Team ein Block mit
 * Verein, 👔 VM und 🤝 Co-VM (Name als Link) und einer Leerzeile Abstand. Ganz oben ein Verzeichnis zum Springen.
 * Ergebnis: { head(links), pages: [{ letter, part, msg }] }
 */
export function overviewPages(clubs, people = new Map()) {
  const names = Object.keys(clubs).sort((x, y) => x.localeCompare(y, "de"));
  const letter = (n) => { const ch = n.normalize("NFD").replace(/[^A-Za-z0-9]/g, "")[0]?.toUpperCase() || "#"; return /[0-9]/.test(ch) ? "0–9" : ch; };
  const by = new Map();
  for (const n of names) { const L = letter(n); if (!by.has(L)) by.set(L, []); by.get(L).push(n); }
  const letters = [...by.keys()].sort((x, y) => (x === "0–9" ? -1 : y === "0–9" ? 1 : x.localeCompare(y)));
  const link = (id, club) => nameLink(id, new Map(people.has(id) ? [[id, shortNick(people.get(id), club)]] : []));
  const block = (n) => { const c = clubs[n], co = coIds(c)[0]; return [`**${esc(n)}**${streamTag(c)}`, ...(c.manager ? [`👔 ${link(c.manager, n)}`] : []), ...(co ? [`🤝 ${link(co, n)}`] : [])].join("\n"); };
  const pages = [];
  for (const L of letters) {
    const parts = [[]]; let len = 0;
    for (const n of by.get(L)) { const b = block(n); if (parts.at(-1).length && (parts.at(-1).length >= 12 || len + b.length > 3500)) { parts.push([]); len = 0; } parts.at(-1).push(b); len += b.length + 2; }
    const n = by.get(L).length;
    parts.forEach((p, k) => pages.push({ letter: L, part: k, msg: { embeds: [{ color: COLOR, title: `${L}  ·  ${n} ${n === 1 ? "Team" : "Teams"}${parts.length > 1 ? `  ·  Teil ${k + 1} von ${parts.length}` : ""}`, description: p.join("\n\n") }] } }));
  }
  const head = (links = {}) => ({ embeds: [{ color: COLOR, title: "🗂️ MANNSCHAFTSÜBERSICHT", footer: { text: "Aktualisiert sich automatisch" },
    description: `**${names.length}** ${names.length === 1 ? "Mannschaft" : "Mannschaften"} beim Bomber Cup\n\n👔 VM\n🤝 Co-VM\nName antippen, um das Profil zu öffnen\n\n**Direkt zum Buchstaben springen:**\n${letters.map((L) => (links[L] ? `**[${L}](${links[L]})**` : `**${L}**`)).join("  ·  ") || "-# Noch keine Mannschaften registriert."}` }] });
  return { head, pages };
}

// ---------- Anmeldeliste ----------
const SQ = { g: "🟩", y: "🟨", x: "⬛" };
function formatBlock(n, closed, t = null) {
  const f = fmtOf(n), next = nextFmt(n);
  const prog = (from, to) => {
    if (!to) return "Maximales Format erreicht – weitere Mannschaften kommen auf die Warteliste.";
    const fill = Math.round(((n - from) / (to - from)) * 10);
    return `${"▰".repeat(fill)}${"▱".repeat(10 - fill)} noch **${to - n} ${to - n === 1 ? "Mannschaft" : "Mannschaften"}** bis zum **${to}er**`;
  };
  if (!f) return `**⚠️ Noch kein Format**\nMindestens **${MIN_TEAMS} Mannschaften** nötig, damit der Cup stattfindet.\n${prog(0, MIN_TEAMS)}`;
  const d = closed && t?.rule ? t.rule : koRule(f, t?.koChoice || 0, !!t?.ko32), mixed = new Set(d.g).size > 1;
  const grid = d.g.map((s, k) => `\`${GROUP_NAMES[k]}\` ${Array.from({ length: s }, (_, p) => (p < d.top ? SQ.g : p === d.top && d.ex ? SQ.y : SQ.x)).join("")}`);
  const rows = [];
  for (let i = 0; i < grid.length; i += 2) rows.push(grid.slice(i, i + 2).join("   "));
  const PL = ["Gruppensieger", "beste Zweite", "beste Dritte", "beste Vierte", "beste Fünfte"];
  const rule = `${d.top ? `${SQ.g} **${d.top === 1 ? "Gruppensieger" : d.top === 2 ? "Platz 1 + 2" : `Platz 1–${d.top}`}**` : ""}${d.ex ? ` ${SQ.y} **${d.ex === 1 ? "der " + (d.top === 0 ? "beste Gruppensieger" : PL[d.top]) : `${d.ex} ${d.top === 0 ? "beste Gruppensieger" : PL[d.top]}`}**` : ""}`.trim();
  return `**🏟️ Format: ${f}er**\n**Gruppen:** ${mixed ? d.g.join(" · ") : `${d.g.length} × ${d.g[0]}`}  ·  **Weiter:** ${d.ko} von ${f}  ·  **K.-o. ab:** ${KO_NAME[d.ko]}\n${rows.join("\n")}\n${rule} ${SQ.x} **raus**${mixed && d.ex ? "\n-# Bei unterschiedlich großen Gruppen zählt der Punkteschnitt pro Spiel." : ""}${closed ? "" : "\n" + prog(f, next)}`;
}

const STATUS = {
  anmeldung: "🟢 **Anmeldung offen**",
  checkin: "🟡 **Check-in läuft** in den Gruppenkanälen",
  gruppen: "⚽ **Gruppenphase läuft**",
  ko: "🔥 **K.-o.-Phase läuft**",
  fertig: "🏆 **Turnier beendet**",
  abgesagt: "⚠️ **Cup abgesagt** – zu wenige Mannschaften",
  geloescht: "🗑️ **Turnier abgebrochen**",
};

/** 📝 Anmeldung (Bomber-Aufbau): Lunte statt Kästchen, Fahrplan untereinander, Startfeld ohne Nummern, Nachrücker. */
export const signupPanel = (...a) => signupPanels(...a)[0];
/**
 * Alle Anmelde-Posts: [Hauptpost, Teil 2, …]. Discord erlaubt 4000 Zeichen Text pro Nachricht – passt die Teamliste nicht
 * mehr in den Hauptpost, wird sie auf weitere Posts verteilt. So wird nie ein Team abgeschnitten.
 */
export function signupPanels(t, clubs = {}, prio = new Set(), names = new Map()) {
  const n = t.reg.length, f = fmtOf(n), next = nextFmt(n);
  const closed = t.status !== "anmeldung";
  if (closed && t.premium) prio = new Set(t.premium);
  const real0 = t.reg.filter((c) => !isFreilos(c)), free = t.reg.filter(isFreilos);
  const real = [...real0.filter((c) => prio.has(c)), ...real0.filter((c) => !prio.has(c))]; // 💎 Premium zuerst
  const ordered = [...real.slice(0, f || n), ...free, ...real.slice(f || n)];
  const playing = closed ? (t.playing.length ? t.playing : t.reg) : f ? ordered.slice(0, f) : ordered;
  const wait = closed ? t.wait : f ? ordered.slice(f).filter((c) => !isFreilos(c)) : [];
  const person = (id) => nameLink(id, names);
  const tl = (c, waitList) => isFreilos(c)
    ? "🎟️ **Freilos**"
    : `${prio.has(c) ? "💎" : flagOf(c)} **${esc(c)}**${clubs[c]?.manager ? ` — ${person(clubs[c].manager)}` : ""}${t.status === "checkin" && waitList ? (t.waitChecked.includes(c) ? " ✅" : " ⏳") : ""}`;
  const freeCount = playing.filter(isFreilos).length;
  const times = t.times, drawAt = times.draw ?? times.close, shut = t.status === "anmeldung" && regClosed(t);
  // --- Kopf ---
  const state = shut ? `🔒 **Anmeldeschluss** · Gruppenauslosung um ${hhmm(drawAt)}` : t.status === "anmeldung" ? `🟢 **Anmeldung offen** – bis ${hhmm(times.close)}` : STATUS[t.status];
  const head = `## 💣 ${esc(t.name)}\n${state}\n🧨 **Zündung:** <t:${unix(times.kickoff)}:F> · <t:${unix(times.kickoff)}:R>`;
  // --- Format + Lunte ---
  const fuse = (part) => { const k = Math.max(0, Math.min(18, Math.round(part * 18))); return `🧨${"━".repeat(k)}${"┄".repeat(18 - k)}💥`; };
  let format;
  if (!f) {
    format = `### 🎯 Turnier-Format\n⚠️ **Noch kein Format** – mindestens ${MIN_TEAMS} Teams nötig.\n${fuse(n / MIN_TEAMS)}\n**${n} von ${MIN_TEAMS}** · noch ${MIN_TEAMS - n} bis der Cup stattfindet`;
  } else {
    const d = closed && t.rule ? t.rule : koRule(f, t?.koChoice || 0, !!t?.ko32);
    const size = closed ? playing.length || f : f;
    format = `### 🎯 Turnier-Format\n**${size} Teams · ${d.g.length} Gruppen à 6 · danach ${KO_NAME[d.ko]}**\nWeiter: ${koRuleText(d)}`;
    if (!closed) format += next ? `\n${fuse((n - f) / (next - f))}\n**${n} angemeldet** · ${f}er-Feld steht · noch ${next - n} bis zum ${next}er-Feld` : `\n${fuse(1)}\nMaximales Feld erreicht – weitere Teams kommen auf die Nachrückerliste`;
  }
  // --- Fahrplan ---
  // Uhrzeiten fett (in `Code-Schrift` zeigt Discord <t:…> nicht als Uhrzeit an)
  const plan = `### 🕘 Fahrplan\n🔒 **${hhmm(times.close)}** · Anmelde- & Abmeldeschluss\n🎲 **${hhmm(drawAt)}** · Gruppenauslosung · Check-in startet\n✅ **${hhmm(times.checkinEnd)}** · Check-in-Ende\n💥 **${hhmm(times.kickoff)}** · Anpfiff\n⚽ **Spieltage:** ${[1, 2, 3, 4, 5].map((r) => hhmm(roundStart(t, r))).join(" · ")}\n-# Pro Spieltag: ${FREIGABE_MIN} Min. Einladezeit + ${TOLERANZ_MIN} Min. Toleranz`;
  // --- Startfeld + Nachrücker ---
  const startHead = `### 💣 Startfeld · ${playing.length}${freeCount ? ` (davon ${freeCount} Freilos)` : ""}`;
  const items = playing.length ? playing.map((c) => tl(c)) : ["_Noch keine Anmeldungen_"];
  if (wait.length) { const w = wait.map((c) => tl(c, true)); w[0] = `\n### ⏳ Nachrücker · ${wait.length}\n${w[0]}`; w[w.length - 1] += "\n-# Rücken nach, wenn ein Team beim Check-in fehlt"; items.push(...w); }
  const notes =
    (freeCount ? "\n-# 🎟️ Wer gegen ein Freilos spielt, gewinnt automatisch 3:0. Freilose kommen nie weiter." : "") +
    (playing.concat(wait).some((c) => prio.has(c)) ? "\n-# 💎 Premium-Teams stehen vorne" : "");
  const len = (a) => a.reduce((s, x) => s + x.length + 1, 0), all = len(items) + notes.length;
  const FIRST = Math.min(2900, 3850 - head.length - format.length - plan.length), NEXT = 3700; // Luft für Überschriften und Übersetzungen
  const pages = [[]];
  if (all <= FIRST) pages[0] = items;
  else { // möglichst gleichmäßig: Hauptpost ~Hälfte, Rest darunter
    const first = Math.min(FIRST, Math.max(all / 2, all - NEXT));
    for (const it of items) {
      if (len(pages.at(-1)) + it.length > (pages.length === 1 ? first : NEXT - notes.length)) pages.push([]);
      pages.at(-1).push(it);
    }
  }
  const body = (p, k) => (k ? `### 💣 Teamliste · Teil ${k + 1} von ${pages.length}` : startHead) + "\n" + p.join("\n").replace(/^\n/, "") + (k === pages.length - 1 ? notes : k ? "" : "\n-# ⬇️ Weitere Teams in der Nachricht darunter");
  const buttons = [];
  if (t.status === "anmeldung" && !shut) buttons.push(row(btn("Ich bin dabei", "cup_join", 1, { emoji: { name: "💣" } }), btn("Abmelden", "cup_leave")));
  if (t.status === "checkin" && t.wait.length) buttons.push(row(btn("Nachrücker: Einchecken", "cup_waitci", 3, { emoji: { name: "✅" } })));
  const extra = pages.slice(1).map((p, k) => ({ flags: V2, components: [box(txt(body(p, k + 1)), ...(buttons.length && k === pages.length - 2 ? [line(false), ...buttons] : []))] }));
  return [{
    flags: V2,
    components: [box(
      gallery(`${site()}/${t.banner && /^[a-z0-9-]+\.jpg$/.test(t.banner) ? t.banner : "banner-anmeldung.jpg"}`), // eigenes Bild je Cup (z. B. Special-Cup-Plakat)
      txt(head),
      line(),
      txt(format),
      line(),
      txt(plan),
      line(),
      txt(body(pages[0], 0)),
      ...(buttons.length ? [line(false), ...buttons] : []),
      langButtons("signup"),
    )],
  }, ...extra];
}

export function drawPost(t) {
  const d = ruleOf(t);
  const rule = koRuleText(d);
  return {
    content: `🎲 **Die Lunte brennt – die Gruppen stehen!** Meldet euch bis ${hhmm(t.times.checkinEnd)} in eurem Gruppenkanal an.${t.wait.length ? `\n⏳ ${t.wait.length} ${t.wait.length === 1 ? "Team wartet" : "Teams warten"} auf einen freien Platz – Check-in oben im Anmelde-Post.` : ""}`,
    embeds: [{ color: COLOR, title: `💣 GRUPPENAUSLOSUNG · ${t.fmt} TEAMS`, fields: t.groups.map((g) => ({ name: `💥 Gruppe ${g.name}`, value: g.teams.map((c) => `${flagOf(c)} ${esc(c)}`).join("\n"), inline: true })), description: `**Ab ins ${KO_NAME[d.ko]}:** ${rule}` }],
  };
}

// ---------- Gruppenkanal ----------
export function groupCheckin(t, g, roleId) {
  const lines = g.teams.map((c) => `${t.checked.includes(c) ? "✅" : t.out.includes(c) ? "❌" : "⏳"} ${flagOf(c)} ${esc(c)}`);
  const open = t.status === "checkin";
  return {
    content: open && roleId ? `<@&${roleId}>` : "",
    allowed_mentions: { roles: open && roleId ? [roleId] : [] },
    embeds: [{
      color: COLOR, title: `🧨 Gruppe ${g.name} · Anwesenheit`,
      description: (open ? `Seid ihr da? Meldet euch bis **${hhmm(t.times.checkinEnd)}** – wer fehlt, kann von der Turnierleitung ersetzt werden.\n\n` : t.status === "gruppen" && g.teams.some((c) => t.out.includes(c) && !isFreilos(c)) ? "❌ = nicht eingecheckt. **Zu spät?** Einfach unten einchecken – bis **" + hhmm(freilosAt(t)) + "**, danach wird automatisch ein 🎟️ Freilos eingesetzt.\n\n" : "") + lines.join("\n") + `\n\n-# Bereit: ${g.teams.filter((c) => t.checked.includes(c)).length} von ${g.teams.length}`,
    }],
    components: open || (t.status === "gruppen" && g.teams.some((c) => t.out.includes(c) && !isFreilos(c))) ? [row(btn(open ? "Wir sind da" : "Zu spät? Jetzt noch einchecken", "grp_ci", 3, { emoji: { name: "✅" } }))] : [],
  };
}

export function tableText(t, gName) {
  const rows = standings(t, gName);
  return "```\n#  Verein            Sp S-U-N  TD Pkt\n" + rows.map((r, i) => `${i + 1}  ${pad(r.id + (t.out.includes(r.id) ? " ✗" : ""), 17)} ${String(r.sp).padStart(2)} ${`${r.s}-${r.u}-${r.n}`.padStart(5)} ${((r.t - r.gt) > 0 ? "+" + (r.t - r.gt) : String(r.t - r.gt)).padStart(3)} ${String(r.p).padStart(3)}`).join("\n") + "\n```";
}

export function matchLine(m, showId = true) {
  const st = m.ff ? "gewertet" : m.status === "fertig" ? "" : m.status === "konflikt" ? "⚠️" : "";
  const id = showId ? `\`#${m.id}\` ` : "";
  if (m.status !== "fertig") return `${id}${flagOf(m.home)} ${esc(m.home)} – ${esc(m.away)} ${flagOf(m.away)} ${st}`.trim();
  const w = m.phase === "ko" ? winner(m) : m.h > m.a ? m.home : m.a > m.h ? m.away : null;
  const nm = (c) => (c === w ? `**${esc(c)}**` : esc(c));
  return `${id}${flagOf(m.home)} ${nm(m.home)} **${m.h}:${m.a}**${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""} ${nm(m.away)} ${flagOf(m.away)}${m.ff ? " · gewertet" : ""}`;
}

export function groupPlan(t, g, resultChannel) {
  const ms = t.matches.filter((m) => m.phase === "gruppe" && m.group === g.name);
  const rounds = [...new Set(ms.map((m) => m.round))];
  // Kurz und knapp: nur Gegner und Ergebnisse
  const line = (m) => {
    if (m.status !== "fertig") return `${flagOf(m.home)} ${esc(m.home)} – ${esc(m.away)} ${flagOf(m.away)}`;
    const w = m.h > m.a ? m.home : m.a > m.h ? m.away : null;
    const nm = (c) => (c === w ? `**${esc(c)}**` : esc(c));
    return `${flagOf(m.home)} ${nm(m.home)} **${m.h}:${m.a}** ${nm(m.away)} ${flagOf(m.away)}`;
  };
  const desc = rounds.map((r) => `**Spieltag ${r}**\n` + ms.filter((m) => m.round === r).map(line).join("\n")).join("\n\n");
  const fallback = t.status === "gruppen" && !resultChannel; // ohne Ergebniskanal bleiben die Buttons hier
  return {
    embeds: [{ color: COLOR, title: `📋 Gruppe ${g.name} · Spielplan`, description: desc.slice(0, 4096) }],
    components: fallback ? [row(btn("Gespielt – Ergebnis von EA holen", "ea_find", 3, { emoji: { name: "🔎" } }), btn("Ergebnis melden", "res_open", 1, { emoji: { name: "⚽" } }), btn("Größenvideo anfordern", "vid_req", 2, { emoji: { name: "📏" } }))] : [],
  };
}

// ---------- Ergebnis melden ----------
export function resultModal(m, koLabel) {
  const input = (id, label, required, max, placeholder) => row({ type: 4, custom_id: id, label: label.slice(0, 45), style: 1, required, max_length: max, placeholder });
  const comps = [input("h", `Tore ${m.home}`, true, 2, "0"), input("a", `Tore ${m.away}`, true, 2, "0")];
  if (m.phase === "ko") comps.push(input("pen", "Elfmeter, nur bei Unentschieden (z. B. 4:3)", false, 5, "leer lassen, wenn kein Remis"));
  return { type: 9, data: { custom_id: `res:${m.id}`, title: (m.phase === "gruppe" ? `Ergebnis · Spiel #${m.id}` : `${koLabel} · Spiel #${m.id}`).slice(0, 45), components: comps } };
}

export function matchPicker(ms) {
  return {
    content: "Für welches Spiel willst du das Ergebnis melden?",
    components: [row({ type: 3, custom_id: "res_pick", placeholder: "Spiel auswählen", options: ms.slice(0, 25).map((m) => ({ label: `#${m.id} ${m.home} vs ${m.away}`.slice(0, 100), value: String(m.id), description: m.phase === "gruppe" ? `Gruppe ${m.group} · Spieltag ${m.round}` : "K.-o.-Runde" })) })],
  };
}

export function resultConfirmed(m, byAdmin) {
  return { embeds: [{ color: COLOR, description: `${byAdmin ? "🛠️ **Von der Turnierleitung gesetzt**" : "💥 **Ergebnis steht**"}\n${matchLine(m, false)}` }] };
}

// ---------- Live-Spielplan ----------
/** 📋 Text-Spielplan bis zur Freigabe: je Gruppe alle Spieltage mit Uhrzeit, auf mehrere Nachrichten verteilt (Discord: 6000 Zeichen je Nachricht) */
export function liveTextPages(t) {
  const pages = [[{ color: COLOR, title: "📋 SPIELPLAN", description: `**${esc(t.name)}** · ${t.playing.length} Teams in ${t.groups.length} Gruppen\nAnpfiff **${hhmm(t.times.kickoff)}** – mit der Freigabe kommen hier die Grafiken.` }]];
  const size = (e) => (e.title || "").length + (e.description || "").length;
  for (const g of t.groups) {
    const rounds = [];
    for (let r = 1; r <= t.maxRounds; r++) {
      const ms = t.matches.filter((m) => m.phase === "gruppe" && m.group === g.name && m.round === r);
      if (ms.length) rounds.push(`**Spieltag ${r}** · ${hhmm(roundStart(t, r))}\n${ms.map((m) => `${esc(m.home)} – ${esc(m.away)}`).join("\n")}`);
    }
    const e = { color: COLOR, title: `⚽ Gruppe ${g.name}`, description: rounds.join("\n\n").slice(0, 4000) };
    const cur = pages.at(-1);
    if (cur.reduce((n, x) => n + size(x), 0) + size(e) > 5500 || cur.length >= 10) pages.push([e]); else cur.push(e);
  }
  return pages.map((embeds) => ({ content: "", embeds }));
}
export function livePlan(t) {
  // Fortschritt: ✅ Spieltag 1 › 🔴 Spieltag 2 › Spieltag 3 › Halbfinale › Finale
  const steps = [];
  for (let r = 1; r <= t.maxRounds; r++) steps.push({ k: "g", r, n: `Spieltag ${r}` });
  let n = t.koSize || ruleOf(t).ko, kr = 1;
  while (n > 2) { steps.push({ k: "k", r: kr, n: KO_NAME[n] }); n /= 2; kr++; }
  steps.push({ k: "k", r: kr, n: "Finale" });
  const on = (s) => (t.status === "gruppen" && s.k === "g" && s.r === t.round) || (t.status === "ko" && s.k === "k" && s.r === t.koRound);
  const done = (s) => t.status === "fertig" || (s.k === "g" && (t.status === "ko" || (t.status === "gruppen" && s.r < t.round))) || (s.k === "k" && t.status === "ko" && s.r < t.koRound);
  const prog = steps.map((s) => (on(s) ? `🔴 **${s.n}**` : done(s) ? `✅ ${s.n}` : s.n)).join(" › ");
  const cur = currentMatches(t);
  const status =
    t.status === "checkin" ? `🕗 **Check-in läuft** · ${t.fmt}er-Format · Anpfiff ${hhmm(t.times.kickoff)}`
    : t.status === "fertig" ? `🏆 **Turnier beendet** · ${t.fmt}er-Format`
    : `🔴 **${t.status === "gruppen" ? `Spieltag ${t.round}` : koRoundName(t) + (cur.some((m) => m.p3) ? " + Spiel um Platz 3" : "")} läuft** · ${cur.filter((m) => m.status === "fertig").length}/${cur.length} Spiele beendet · ${t.fmt}er-Format`;

  // Ein Spiel als Zeile mit Status
  const icon = (m) => (m.status === "fertig" ? "✅" : m.status === "konflikt" ? "⚠️" : m.pendingBy ? "⏳" : t.status === "checkin" ? "🕗" : "🔴");
  const sc = (m) => (m.status === "fertig" ? `\`${m.h}:${m.a}\`${m.pen ? ` (${m.pen[0]}:${m.pen[1]} i.E.)` : ""}` : "`–:–`");
  const mline = (m) => `${icon(m)} ${flagOf(m.home)} **${esc(m.home)}** ${sc(m)} **${esc(m.away)}** ${flagOf(m.away)}`;

  const d = ruleOf(t);
  const parts = [];
  if (t.status === "checkin" || t.status === "gruppen") {
    const r = t.status === "checkin" ? 1 : t.round;
    const budget = Math.floor(3300 / Math.max(1, t.groups.length));
    for (const g of t.groups) {
      const ms = t.matches.filter((m) => m.group === g.name && m.round === r);
      const tab = standings(t, g.name).map((x, k) => {
        const out = isFreilos(x.id) || t.out?.includes(x.id);
        const mark = out ? "⬛" : k < d.top ? "🟩" : k === d.top && d.ex ? "🟨" : "⬛";
        const td = x.t - x.gt;
        return `${mark} \`${k + 1}\` ${flagOf(x.id)} ${esc(x.id)} · **${x.p} Pkt** · TD ${td > 0 ? "+" + td : td}`;
      });
      parts.push(`### ⚽ Gruppe ${g.name} · Spieltag ${r}\n${ms.length ? ms.map(mline).join("\n") : "_spielfrei_"}\n\n${tab.join("\n")}`.slice(0, budget));
    }
  }
  if (t.status === "ko") {
    const lbl = (m) => (m.p3 ? "🥉 Platz 3" : m.final ? "🏆 Finale" : `Spiel ${m.slot + 1}`);
    parts.push(`### ⚔️ ${koRoundName(t)}${cur.some((m) => m.p3) ? " + Spiel um Platz 3" : ""}\n` + cur.sort((a, b) => a.slot - b.slot).map((m) => `\`${lbl(m)}\` ${mline(m)}`).join("\n"));
  }
  if (t.status === "fertig" && t.podium) parts.push("### 🏆 Endstand\n" + t.podium.map((c, i) => `${["🥇", "🥈", "🥉"][i]} ${teamLine(c)}`).join("\n"));
  const legend = t.status === "gruppen" || t.status === "checkin"
    ? `-# 🟩 weiter${d.ex ? ` · 🟨 ${d.top === 1 ? "beste Zweite" : "beste Dritte"}` : ""} · ⬛ raus · ✅ bestätigt · 🔴 läuft · ⏳ wartet auf Bestätigung · aktualisiert <t:${unix(Date.now())}:t>`
    : `-# ✅ bestätigt · 🔴 läuft · ⏳ wartet auf Bestätigung · aktualisiert <t:${unix(Date.now())}:t>`;
  return {
    flags: V2,
    components: [box(
      txt(`## 📺 Live-Spielplan · ${esc(t.name)}\n${status}\n-# ${prog}`),
      ...parts.flatMap((p) => [line(), txt(p)]),
      line(),
      txt(legend),
    )],
  };
}

// ---------- K.-o.-Phase ----------
/** only: "final" = nur Finale, "p3" = nur Spiel um Platz 3 (eigene Kanäle), sonst die ganze Runde */
export function koRoundPost(t, members, roleIds, resultChannel, only = null) {
  const cur = currentMatches(t).sort((a, b) => a.slot - b.slot).filter((m) => (only === "final" ? !m.p3 : only === "p3" ? m.p3 : true));
  if (only === "p3") {
    const m = cur[0]; if (!m) return { content: "Kein Spiel um Platz 3." };
    const users = [...(members[m.home] || []), ...(members[m.away] || [])], role = roleIds["Spiel um Platz 3"];
    return {
      content: `${role ? `<@&${role}> ` : ""}💥 **ANPFIFF FREI · Spiel um Platz 3** – das Finale läuft gleichzeitig.\n${freigabeWindow()}`,
      allowed_mentions: { roles: role ? [role] : [], users },
      embeds: [{ color: COLOR, title: "🥉 Spiel um Platz 3", description: `${teamLine(m.home)} vs ${teamLine(m.away)}${bigIVNote(t, [m.home, m.away])}\n${ping(users)}` + (resultChannel ? `\n\n📋 Ergebnisse und Größenvideos: <#${resultChannel}>` : "") + "\n\n-# Unentschieden? Dann Elfmeterschießen mit angeben.", footer: FOOTER }],
      components: resultChannel ? [] : [row(btn("Gespielt – Ergebnis von EA holen", "ea_find", 3, { emoji: { name: "🔎" } }), btn("Ergebnis melden", "res_open", 1, { emoji: { name: "⚽" } }), btn("Größenvideo anfordern", "vid_req", 2, { emoji: { name: "📏" } }))],
    };
  }
  const pair = (m) => `${teamLine(m.home)} vs ${teamLine(m.away)}${bigIVNote(t, [m.home, m.away])}\n${ping([...(members[m.home] || []), ...(members[m.away] || [])])}`;
  const fin = cur.find((m) => m.final), p3 = cur.find((m) => m.p3);
  const name = koRoundName(t);
  const roles = fin ? [roleIds["Finale"], p3 ? roleIds["Spiel um Platz 3"] : null] : [roleIds[name]];
  const desc = fin ? `**🏆 Finale**\n${pair(fin)}${p3 ? `\n\n**🥉 Spiel um Platz 3**\n${pair(p3)}` : ""}` : cur.map(pair).join("\n\n");
  const userIds = cur.flatMap((m) => [...(members[m.home] || []), ...(members[m.away] || [])]);
  return {
    content: `${roles.filter(Boolean).map((r) => `<@&${r}>`).join(" ")} 💥 **ANPFIFF FREI · ${fin ? (p3 ? "Finale & Spiel um Platz 3" : "Finale") : name}**${fin && p3 ? " – beide Spiele laufen gleichzeitig." : ""}\n${freigabeWindow()}`,
    allowed_mentions: { roles: roles.filter(Boolean), users: userIds },
    embeds: [{ color: COLOR, title: fin ? (p3 ? "🏆 Finale & Spiel um Platz 3" : "🏆 Finale") : `⚔️ ${name}`, description: desc + (resultChannel ? `\n\n📋 Ergebnisse und Größenvideos: <#${resultChannel}>` : "") + "\n\n-# Unentschieden? Dann Elfmeterschießen mit angeben.", footer: FOOTER }],
    components: resultChannel ? [] : [row(btn("Gespielt – Ergebnis von EA holen", "ea_find", 3, { emoji: { name: "🔎" } }), btn("Ergebnis melden", "res_open", 1, { emoji: { name: "⚽" } }), btn("Größenvideo anfordern", "vid_req", 2, { emoji: { name: "📏" } }))],
  };
}

export function bracket(t) {
  const fields = [];
  for (let r = 1; r <= t.koRound; r++) {
    const ms = t.matches.filter((m) => m.phase === "ko" && m.round === r).sort((a, b) => a.slot - b.slot);
    const fin = ms.find((m) => m.final);
    if (fin) {
      fields.push({ name: "🏆 Finale", value: matchLine(fin, false) });
      const p3 = ms.find((m) => m.p3);
      if (p3) fields.push({ name: "🥉 Spiel um Platz 3", value: matchLine(p3, false) });
    } else fields.push({ name: koRoundName(t, r), value: ms.map((m) => matchLine(m, false)).join("\n").slice(0, 1024) });
  }
  return { embeds: [{ color: COLOR, title: `⭐ Turnierbaum · ${t.name}`, fields, footer: { text: "Aktualisiert sich automatisch" } }] };
}

// ---------- Hall of Fame ----------
// Sprüche für die Hall of Fame – pro Cup zufällig, damit es nicht immer gleich klingt
const HOF_INTRO = [
  "Der Rauch verzieht sich, die Arena hält den Atem an – und ein Team steht ganz oben.",
  "Was für ein Abend! Tore, Drama, Explosionen – jetzt ist es offiziell.",
  "Der Zünder wurde gedrückt, die Arena hat gebebt – und wir haben einen Sieger.",
  "Stundenlang Feuer auf dem Platz – am Ende bleibt nur einer übrig.",
  "Die Bombe ist geplatzt! Ein neuer Name kommt in die Hall of Fame.",
];
const HOF_CHAMP = [
  "Die Lunte ist abgebrannt, der Pokal gehört euch!",
  "Ihr habt das ganze Feld in die Luft gejagt – verdienter Champion!",
  "Keiner konnte euch stoppen. Heute seid ihr die Bombe des Abends!",
  "Mit voller Sprengkraft bis ganz nach oben – Respekt!",
  "Gezündet, durchgezogen, gewonnen. So sieht ein Champion aus!",
];
const HOF_SILVER = [
  "Bis zum letzten Knall gekämpft – stark!",
  "Nur ein Schritt hat gefehlt. Nächstes Mal knallt es für euch!",
  "Ein Finale ist kein Zufall – starke Leistung!",
  "Ganz knapp vorbei, aber das Feuer brennt weiter!",
];
const HOF_BRONZE = [
  "Bronze erkämpft – Podest ist Podest!",
  "Das kleine Finale gewonnen – Medaille gesichert!",
  "Mit Bronze nach Hause – das kann sich sehen lassen!",
  "Platz 3 im Feuerhagel – stark durchgezogen!",
];
const HOF_OUTRO = [
  "Respekt an alle {n} Teams, die heute ins Feuer gegangen sind.",
  "Danke an alle {n} Teams – ohne euch kein Knall!",
  "{n} Teams, ein Pokal – danke fürs Mitzünden!",
  "Großer Respekt an alle {n} Teams – jeder hat Feuer gezeigt.",
];
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

/** Bilanz einer Mannschaft im Cup (nur gespielte Spiele, ohne Freilos/kampflos) */
function cupRecord(t, club) {
  const r = { sp: 0, s: 0, u: 0, n: 0, gf: 0, ga: 0 };
  for (const m of t.matches || []) {
    if (m.status !== "fertig" || m.ff || isFreilos(m.home) || isFreilos(m.away)) continue;
    if (m.home !== club && m.away !== club) continue;
    const [f, a] = m.home === club ? [m.h, m.a] : [m.a, m.h];
    const w = winner(m);
    r.sp++; r.gf += f; r.ga += a;
    if (w === club) r.s++; else if (w) r.n++; else r.u++;
  }
  return r;
}

export function hofText(t, members, titleNo, finalLine, cupNr = null) {
  const [a, b, c] = t.podium;
  const who = (club) => { const m = (members[club] || []).map((id) => `<@${id}>`).join(" "); return m ? ` – ${m}` : ""; };
  const n = t.playing.length - t.out.length;
  const rec = cupRecord(t, a);
  const head = cupNr ? `💣💥 **BOOM! BOMBER CUP #${cupNr} IST ENTSCHIEDEN!** 💥💣` : `💣💥 **BOOM! ${esc(t.name).toUpperCase()} IST ENTSCHIEDEN!** 💥💣`;
  const title = titleNo <= 1 ? "Der **erste Titel** überhaupt – willkommen im Club der Champions!" : `Titel Nr. **${titleNo}** – die Sammlung wächst!`;
  const unbeaten = rec.sp && !rec.n ? " · ungeschlagen 🛡️" : "";
  const lines = [
    head,
    pickOne(HOF_INTRO),
    `👑 **CHAMPION: ${esc(a)}**${who(a)}\n${pickOne(HOF_CHAMP)}\n> 🏟️ Finale: **${esc(finalLine)}**${rec.sp ? `\n> 📊 Bilanz: ${rec.sp} Spiele · ${rec.s} S · ${rec.u} U · ${rec.n} N · ${rec.gf}:${rec.ga} Tore${unbeaten}` : ""}\n> 🏆 ${title}`,
    `🥈 **VIZE: ${esc(b)}**${who(b)}\n${pickOne(HOF_SILVER)}`,
    c ? `🥉 **BRONZE: ${esc(c)}**${who(c)}\n${pickOne(HOF_BRONZE)}` : null,
    pickOne(HOF_OUTRO).replace("{n}", n),
  ].filter(Boolean);
  return {
    content: `${lines.join("\n\n")}\n-# 🔥 Die nächste Lunte brennt schon · Freitag & Samstag · One Game, One Family 👑`,
    allowed_mentions: { users: t.podium.flatMap((x) => members[x] || []) },
  };
}

// ---------- Sperrliste ----------
export function banPanel(bans, clubs) {
  const clubOf = (u) => Object.entries(clubs).find(([, c]) => c.manager === u || isCo(c, u) || leadIds(c).includes(u))?.[0];
  const lines = bans.map((b) => {
    const c = clubOf(b.user) || b.club;
    return `🚫 <@${b.user}>${c ? ` · ${flagOf(c)} **${esc(c)}**` : ""}\n${BAN_REASONS[b.reason]} · ${banIsPerm(b) ? "🔒 **unbefristet** (bis auf Weiteres)" : `bis <t:${unix(b.until)}:f> (<t:${unix(b.until)}:R>)`}`;
  });
  return {
    embeds: [{
      color: COLOR,
      title: "🚫 GESPERRTE SPIELER · BOMBER CUP",
      description:
        "Wer den Cup-Abend sprengt – nicht erscheint, mitten im Turnier abhaut oder sich danebenbenimmt – landet hier.\n" +
        "-# Solange ein gesperrter Spieler VM, Co-VM oder Gruppenleiter eines Teams ist, kann sich das Team nicht anmelden.\n\n" +
        "**Sperrgründe**\n" + BAN_REASONS.map((r) => `• ${r}`).join("\n") +
        "\n\n" +
        `**Auf der Bank (${bans.length})**\n` + (lines.length ? lines.join("\n\n") : "_Kein Spieler gesperrt – weiter so!_"),
      footer: { text: "Aktualisiert sich automatisch · Ganze Teams: Kanal Team-Sperren" },
    }],
    components: [row(btn("Spieler sperren", "ban_start", 4, { emoji: { name: "🚫" } }), btn("Sperre aufheben", "ban_lift", 2, { disabled: !bans.length }))],
  };
}

/** ⛔ Liste der gesperrten Teams (eigener Kanal „Team-Sperren“) */
export function banTeamPanel(bans) {
  const lines = bans.map((b) => `⛔ ${flagOf(b.club)} **${esc(b.club)}**\n${BAN_REASONS[b.reason]} · ${banIsPerm(b) ? "🔒 **unbefristet** (bis auf Weiteres)" : `bis <t:${unix(b.until)}:f> (<t:${unix(b.until)}:R>)`}`);
  return {
    embeds: [{
      color: 0xe02424,
      title: "⛔ GESPERRTE TEAMS · BOMBER CUP",
      description:
        "Ganze Mannschaften, die gesperrt sind – sie können sich in dieser Zeit **zu keinem Cup anmelden**.\n\n" +
        "**Sperrgründe**\n" + BAN_REASONS.map((r) => `• ${r}`).join("\n") +
        "\n\n" +
        `**Gesperrte Teams (${bans.length})**\n` + (lines.length ? lines.join("\n\n") : "_Kein Team gesperrt – weiter so!_"),
      footer: { text: "Aktualisiert sich automatisch · Einzelne Spieler: Kanal Spieler-Sperren" },
    }],
    components: [row(btn("Team sperren", "bant_start", 4, { emoji: { name: "⛔" } }), btn("Team-Sperre aufheben", "bant_lift", 2, { disabled: !bans.length }))],
  };
}

// Team sperren – Schritte (das gewählte Team merkt sich der Bot pro Person, daher steht es nicht in den IDs)
export const banTeamPick = (names) => ({
  content: "**Schritt 1 · Welches Team sperren?**", embeds: [],
  components: [row({ type: 3, custom_id: "bant_team", placeholder: "Team auswählen", options: names.slice(0, 25).map((n) => ({ label: n.slice(0, 100), value: n.slice(0, 100) })) })],
});
export const banTeamSearchModal = () => ({ type: 9, data: { custom_id: "bant_search", title: "Team sperren", components: [row({ type: 4, custom_id: "q", label: "Teamname (oder ein Teil davon)", style: 1, required: true, max_length: 40 })] } });
export const banTeamStep2 = (club) => ({
  content: `**Schritt 2 · Grund** für ${flagOf(club)} **${esc(club)}**`, embeds: [],
  components: [row({ type: 3, custom_id: "bant_r", placeholder: "Grund auswählen", options: BAN_REASONS.map((r, i) => ({ label: r.slice(0, 100), value: String(i) })) })],
});
export const banTeamStep3 = (club, r) => ({
  content: `**Schritt 3 · Dauer** für ${flagOf(club)} **${esc(club)}** – ${BAN_REASONS[r]}`, embeds: [],
  components: [row({ type: 3, custom_id: `bant_d:${r}`, placeholder: "Dauer auswählen", options: BAN_DAYS.map((d) => ({ label: d === 0 ? "Unbefristet" : `${banDur(d)}${d === BAN_DEFAULT_DAYS ? " (Standard)" : ""}`, description: d === 0 ? "Gilt, bis die Turnierleitung die Sperre aufhebt" : undefined, emoji: { name: d === 0 ? "🔒" : "⏳" }, value: String(d) })) })],
});
export const banTeamStep4 = (club, r, d) => ({
  content: `**Bestätigen:** Team ${flagOf(club)} **${esc(club)}** ${d === 0 ? "**unbefristet** (bis zur Aufhebung)" : `für **${banDur(d)}**`} sperren – ${BAN_REASONS[r]}\n-# VM, Co-VM und Gruppenleiter bekommen eine Nachricht.`,
  embeds: [],
  components: [row(btn("Team sperren", `bant_ok:${r}:${d}`, 4, { emoji: { name: "⛔" } }), btn("Mit Notiz sperren", `bant_note:${r}:${d}`, 2))],
});
export const banTeamNoteModal = (r, d) => ({ type: 9, data: { custom_id: `bant_m:${r}:${d}`, title: "Team-Sperre mit Notiz", components: [row({ type: 4, custom_id: "note", label: "Notiz (nur für die Turnierleitung)", style: 2, required: true, max_length: 300 })] } });
export const banTeamLiftPicker = (bans) => ({
  content: "**Welche Team-Sperre aufheben?**", embeds: [],
  components: [row({ type: 3, custom_id: "bant_lift_pick", placeholder: "Gesperrtes Team auswählen", options: bans.slice(0, 25).map((b) => ({ label: `${b.club} – ${banIsPerm(b) ? "unbefristet" : `bis ${new Date(b.until).toLocaleDateString("de-AT")}`}`.slice(0, 100), description: BAN_REASONS[b.reason].slice(0, 100), value: String(b.club).slice(0, 100) })) })],
});

export const banStep1 = () => ({ content: "**Schritt 1 · Welchen Spieler sperren?** Wähle die Person.\n-# Ganze Mannschaft sperren: Kanal **Team-Sperren**.", embeds: [], components: [row({ type: 5, custom_id: "ban_user", placeholder: "Mitglied auswählen", min_values: 1, max_values: 1 })] });

export const banStep2 = (u) => ({
  content: `**Schritt 2 · Grund** für <@${u}>`, embeds: [],
  components: [row({ type: 3, custom_id: `ban_r:${u}`, placeholder: "Grund auswählen", options: BAN_REASONS.map((r, i) => ({ label: r.slice(0, 100), value: String(i) })) })],
});

export const banStep3 = (u, r) => ({
  content: `**Schritt 3 · Dauer** für <@${u}> – ${BAN_REASONS[r]}`, embeds: [],
  components: [row({ type: 3, custom_id: `ban_d:${u}:${r}`, placeholder: "Dauer auswählen", options: BAN_DAYS.map((d) => ({ label: d === 0 ? "Unbefristet" : `${banDur(d)}${d === BAN_DEFAULT_DAYS ? " (Standard)" : ""}`, description: d === 0 ? "Gilt, bis die Turnierleitung die Sperre aufhebt" : undefined, emoji: { name: d === 0 ? "🔒" : "⏳" }, value: String(d) })) })],
});

export const banStep4 = (u, r, d, partners = []) => ({
  content: `**Bestätigen:** <@${u}> ${d === 0 ? "**unbefristet** (bis zur Aufhebung)" : `für **${banDur(d)}**`} sperren – ${BAN_REASONS[r]}${partners.length ? "\n-# Die ganze Mannschaft sperren? Das geht im Kanal **Team-Sperren**." : ""}`,
  embeds: [],
  components: [row(
    btn("Sperren", `ban_ok:${u}:${r}:${d}:1`, 4),
    btn("Mit Notiz sperren", `ban_note:${u}:${r}:${d}:1`, 2),
  )],
});

export const banNoteModal = (rest) => ({ type: 9, data: { custom_id: `ban_m:${rest}`, title: "Sperre mit Notiz", components: [row({ type: 4, custom_id: "note", label: "Notiz (nur für die Turnierleitung)", style: 2, required: true, max_length: 300 })] } });

export const banLiftPicker = (bans) => ({
  content: "**Welche Sperre aufheben?**", embeds: [],
  components: [row({ type: 3, custom_id: "ban_lift_pick", placeholder: "Gesperrte Person auswählen", options: bans.slice(0, 25).map((b) => ({ label: `${b.club || "ohne Mannschaft"} – ${banIsPerm(b) ? "unbefristet" : `bis ${new Date(b.until).toLocaleDateString("de-AT")}`}`.slice(0, 100), description: BAN_REASONS[b.reason].slice(0, 100), value: b.user })) })],
});

// ---------- Ergebniskanal pro Gruppe ----------
export function resultPanel(t, g) {
  const r = t.status === "gruppen" ? t.round : t.status === "checkin" ? 1 : null;
  const ms = r ? t.matches.filter((m) => m.group === g.name && m.round === r) : [];
  const open = t.status === "gruppen";
  return {
    embeds: [{
      color: COLOR,
      title: `🎯 Gruppe ${g.name} · Ergebnis-Zentrale`,
      description:
        "**1️⃣ Abpfiff?** → **🔎 Ergebnis von EA holen** – der Bot sucht euer Spiel bei EA und trägt es ein.\n" +
        "**2️⃣ Klappt nicht?** → **⚽ Ergebnis eintragen** – der Gegner hat 2 Minuten zum Bestätigen, danach zählt es. Bei Streit entscheidet die Turnierleitung.\n" +
        `**📏 Größenvideo:** in den ersten ${VIDEO_WINDOW_MIN} Spielminuten · max. ${VIDEO_LIMIT}× pro Turnier · 1× pro Spiel – der Gegner postet es bis Spielende hier.\n\n` +
        (t.status === "checkin" ? "_Los geht’s nach dem Check-in._" : r ? `**Spieltag ${r}**\n${ms.length ? ms.map((m) => matchLine(m)).join("\n") : "_spielfrei_"}${(() => { const late = t.matches.filter((m) => m.group === g.name && m.round < r && m.status !== "fertig"); return late.length ? `\n\n**⏳ Noch offen – bitte nachtragen**\n${late.map((m) => matchLine(m)).join("\n")}` : ""; })()}` : "_Die Gruppenphase ist beendet._"),
      footer: { text: "Aktualisiert sich automatisch" },
    }],
    components: open ? [row(btn("Gespielt – Ergebnis von EA holen", "ea_find", 3, { emoji: { name: "🔎" } }), btn("Ergebnis eintragen", "res_open", 1, { emoji: { name: "⚽" } }), btn("Größenvideo anfordern", "vid_req", 2, { emoji: { name: "📏" } }))] : [],
  };
}

export function videoPost(v, users) {
  return {
    content: users.map((u) => `<@${u}>`).join(" "),
    allowed_mentions: { users },
    embeds: [{
      color: COLOR, title: "📏 Größenvideo angefordert",
      description: `${flagOf(v.by)} **${esc(v.by)}** fordert von ${flagOf(v.to)} **${esc(v.to)}** ein Größenvideo an (Spiel #${v.matchId}${v.minute ? `, ${v.minute}. Spielminute` : ""}).\n\n⏳ **Bis nach Ende des Spiels hast du Zeit, das Video in diesem Kanal zu posten.**`,
    }],
  };
}
export const videoModal = (id) => ({ type: 9, data: { custom_id: `vid_m:${id}`, title: "Größenvideo einreichen", components: [row({ type: 4, custom_id: "link", label: "Video-Link (YouTube, Streamable, Medal …)", style: 1, required: true, max_length: 300, placeholder: "https://" })] } });

export function koResultPanel(t, only = null) {
  const open = t.status === "ko";
  const cur = open ? currentMatches(t).sort((a, b) => a.slot - b.slot).filter((m) => (only === "final" ? !m.p3 : only === "p3" ? m.p3 : true)) : [];
  const lbl = (m) => (m.p3 ? "Platz 3" : m.final ? "Finale" : `Spiel ${m.slot + 1}`);
  const title = open ? (only === "p3" ? "Spiel um Platz 3" : koRoundName(t) + (cur.some((m) => m.p3) ? " + Spiel um Platz 3" : "")) : null;
  return {
    embeds: [{
      color: COLOR,
      title: "🎯 K.-o. · Ergebnis-Zentrale",
      description:
        "**1️⃣ Abpfiff?** → **🔎 Ergebnis von EA holen** – der Bot sucht euer Spiel bei EA.\n" +
        "**2️⃣ Unentschieden oder klappt nicht?** → **⚽ Ergebnis eintragen** (mit Elfmeterschießen) – der Gegner hat 2 Minuten zum Bestätigen.\n" +
        `**📏 Größenvideo:** in den ersten ${VIDEO_WINDOW_MIN} Spielminuten, zählt zu euren ${VIDEO_LIMIT} pro Turnier.\n\n` +
        (open ? `**${title}**\n${cur.map((m) => `\`${lbl(m)}\` ${matchLine(m, false)}`).join("\n")}` : t.status === "fertig" ? "_Das Turnier ist beendet._" : t.status === "vorbei" ? "_Diese Runde ist beendet – die nächste Runde steht weiter unten._" : "_Die K.-o.-Phase hat noch nicht begonnen._"),
      footer: { text: "Aktualisiert sich automatisch" },
    }],
    components: open ? [row(btn("Gespielt – Ergebnis von EA holen", "ea_find", 3, { emoji: { name: "🔎" } }), btn("Ergebnis eintragen", "res_open", 1, { emoji: { name: "⚽" } }), btn("Größenvideo anfordern", "vid_req", 2, { emoji: { name: "📏" } }))] : [],
  };
}

/** Nachricht an den Gegner: bestätigen oder anderes Ergebnis */
export function confirmAsk(m, reporter, users, h, a, pen, state = "offen") {
  const score = `${flagOf(m.home)} **${esc(m.home)} ${h}:${a}${pen ? ` (${pen[0]}:${pen[1]} i.E.)` : ""} ${esc(m.away)}** ${flagOf(m.away)}`;
  const until = Math.floor((Date.now() + 3 * 60 * 1000) / 1000); // 2 Min. Frist + bis zu 1 Min., bis der Timer läuft
  const text = {
    offen: `📨 **${esc(reporter)}** meldet für Spiel #${m.id}: ${score}\n⏱️ Stimmt das? Ihr habt 2 Minuten – danach zählt es automatisch (<t:${until}:R>).`,
    bestaetigt: `💥 Ergebnis steht: ${score}`,
    auto: `💥 Ergebnis steht (keine Antwort in 2 Minuten): ${score}`,
    konflikt: `🧯 Spiel #${m.id}: Die Meldungen passen nicht zusammen – die Turnierleitung schaut drüber.`,
  }[state];
  return {
    content: state === "offen" ? `${users.map((u) => `<@${u}>`).join(" ")} ${text}` : text,
    allowed_mentions: { users: state === "offen" ? users : [] },
    components: state === "offen" ? [row(btn("Passt so", `res_ok:${m.id}`, 3, { emoji: { name: "✅" } }), btn("Stimmt nicht", "res_open", 2, { emoji: { name: "✏️" } }))] : [],
  };
}

// ---------- Regelwerk ----------
export function rulesPanel(count, R = RULES) {
  return {
    embeds: [{
      color: COLOR,
      title: R.title,
      thumbnail: { url: `${site()}/logo.jpg` },
      fields: R.sections.slice(0, 25).map(([name, value]) => ({ name: String(name).slice(0, 256), value: String(value).slice(0, 1024) })),
    }, { color: COLOR, image: { url: `${site()}/regeln-de.jpg` } }, ...(R.highlight?.text ? [{
      color: 0xe02424, // rot, damit die Regel sofort auffällt
      title: R.highlight.title,
      description: R.highlight.text,
    }] : []), {
      color: COLOR,
      description: "Mit dem Button unten akzeptierst du das Regelwerk.",
      footer: { text: `${count} ${count === 1 ? "Mitglied hat" : "Mitglieder haben"} das Regelwerk akzeptiert · Erst danach ist die Anmeldung zum Cup möglich` },
    }],
    components: [
      row(btn("Regeln akzeptieren", "rules_ok", 3, { emoji: { name: "✅" } }), btn("English", "rules_lang:en", 2, { emoji: { name: "🇬🇧" } }), btn("Türkçe", "rules_lang:tr", 2, { emoji: { name: "🇹🇷" } })),
      row(btn("Bearbeiten", "rules_edit", 2, { emoji: { name: "✏️" } })),
    ],
  };
}

/** Übersetztes Regelwerk (nur für den, der den Knopf drückt) */
export function rulesTranslated(R, lang) {
  const note = lang === "tr" ? "Bu, kuralların çevirisidir – geçerli olan Almanca versiyondur." : "This is a translation – the German version is the official one.";
  return {
    embeds: [{
      color: COLOR,
      title: R.title,
      thumbnail: { url: `${site()}/logo.jpg` },
      fields: R.sections.slice(0, 25).map(([name, value]) => ({ name: String(name).slice(0, 256), value: String(value).slice(0, 1024) })),
    }, ...(lang === "en" ? [{ color: COLOR, image: { url: `${site()}/regeln-en.jpg` } }] : []), ...(R.highlight?.text ? [{ color: 0xe02424, title: R.highlight.title, description: R.highlight.text }] : []), { color: COLOR, description: `-# ${note}` }],
  };
}

/** Auswahl: welcher Teil des Regelwerks bearbeitet werden soll */
export function rulesEditMenu(R) {
  const opts = [
    { label: "Überschrift", value: "title", emoji: { name: "🏷️" }, description: String(R.title).slice(0, 100) },
    { label: "Roter Hinweis-Kasten", value: "hl", emoji: { name: "🔴" }, description: (R.highlight?.title || "(leer)").slice(0, 100) },
    ...R.sections.slice(0, 20).map(([t], k) => ({ label: `${k + 1}. ${String(t).replace(/[*_`]/g, "")}`.slice(0, 100), value: `s${k}`, emoji: { name: "📄" } })),
    ...(R.sections.length < 25 ? [{ label: "Neuer Abschnitt", value: "new", emoji: { name: "➕" } }] : []),
    { label: "Alle müssen neu akzeptieren", value: "reaccept", emoji: { name: "🔁" }, description: "Nach wichtigen Änderungen" },
    { label: "Standard wiederherstellen", value: "reset", emoji: { name: "↩️" }, description: "Original-Regelwerk zurück" },
  ];
  return { content: "✏️ **Regelwerk bearbeiten** – was möchtest du ändern?\n-# Abschnitt löschen: Abschnitt wählen und beide Felder leeren.", components: [row({ type: 3, custom_id: "rules_edsel", placeholder: "Teil wählen…", options: opts.slice(0, 25) })] };
}

/** Formular für einen Teil */
export function rulesEditModal(which, R) {
  const f = (id, label, value, max, long = true, req = false) => row({ type: 4, custom_id: id, label, style: long ? 2 : 1, required: req, max_length: max, ...(value ? { value: String(value).slice(0, max) } : {}) });
  if (which === "title") return { type: 9, data: { custom_id: "rules_ed:title", title: "Überschrift", components: [f("t", "Überschrift", R.title, 256, false, true)] } };
  if (which === "hl") return { type: 9, data: { custom_id: "rules_ed:hl", title: "Roter Hinweis-Kasten", components: [f("t", "Titel (leer = Kasten weg)", R.highlight?.title, 256, false), f("x", "Text", R.highlight?.text, 4000)] } };
  if (which === "new") return { type: 9, data: { custom_id: "rules_ed:new", title: "Neuer Abschnitt", components: [f("t", "Überschrift", "", 256, false, true), f("x", "Text", "", 1024, true, true)] } };
  const k = Number(which.slice(1)), [t, x] = R.sections[k] || ["", ""];
  return { type: 9, data: { custom_id: `rules_ed:s${k}`, title: `Abschnitt ${k + 1}`, components: [f("t", "Überschrift (beide leer = löschen)", t, 256, false), f("x", "Text", x, 1024)] } };
}

export const videoMinuteModal = (limit) => ({ type: 9, data: { custom_id: "vid_min", title: "Größenvideo anfordern", components: [row({ type: 4, custom_id: "min", label: `Aktuelle Spielminute (nur bis zur ${limit}.)`, style: 1, required: true, max_length: 3, placeholder: "z. B. 23" })] } });

// ---------- Willkommen & Rollenauswahl ----------
export function welcomePost(uid, ch) {
  const link = (k, name) => (ch[k] ? `<#${ch[k]}>` : name);
  return {
    content: `<@${uid}>`,
    allowed_mentions: { users: [uid] },
    embeds: [{
      color: COLOR,
      title: "👋 Willkommen beim Bomber Cup!",
      description:
        `Schön, dass du da bist, <@${uid}>!\n\n` +
        `📜 Die Regeln findest du in ${link("rules", "Regelwerk")}.\n` +
        `🎭 Deine Rolle wählst du in ${link("roles", "Rollenauswahl")}.`,
      image: { url: `${site()}/willkommen.jpg?v=1` }, // Banner „Herzlich Willkommen“
    }],
  };
}

export function rolesPanel() {
  return {
    embeds: [{
      color: COLOR,
      title: "🎭 WÄHLE DEINE SEITE",
      thumbnail: { url: `${site()}/logo.jpg` },
      description: "Ohne Rolle bleibt der Server dunkel 🔒 – sag uns, wie du beim Bomber Cup dabei bist.",
      fields: [
        { name: "👔 Vereinsmanager (VM)", value: "Gründe dein eigenes Team, melde es zu den Cups an und stell Co-VM und Gruppenleiter auf." },
        { name: "⚽ Spieler", value: "Du spielst mit oder fieberst mit? Spielpläne, Ergebnisse und Statistiken warten auf dich." },
      ],
      footer: { text: "VM ersetzt die Spieler-Rolle · nochmal drücken = Rolle weg" },
    }],
    components: [row(btn("VM werden", "role_manager", 1, { emoji: { name: "👔" } }), btn("Spieler werden", "role_player", 3, { emoji: { name: "⚽" } })), langButtons("roles")],
  };
}

export function managerRequest(uid, rulesOk, state = "offen", byId = null) {
  const status = { offen: "", ok: `\n\n✅ **Angenommen** von <@${byId}> – Rolle Manager vergeben, Spieler entfernt.`, no: `\n\n❌ **Abgelehnt** von <@${byId}>.` }[state];
  return {
    embeds: [{ color: COLOR, title: "👔 Neue VM-Anfrage", description: `<@${uid}> möchte VM werden.\nRegelwerk akzeptiert: ${rulesOk ? "✅" : "❌ noch nicht"}${status}` }],
    components: state === "offen" ? [row(btn("Annehmen", `mreq_ok:${uid}`, 3, { emoji: { name: "✅" } }), btn("Ablehnen", `mreq_no:${uid}`, 4, { emoji: { name: "❌" } }))] : [],
  };
}

// ---------- Spielfreigabe ----------
/** Freigabe einer Runde im Gruppenkanal: Ping an die Gruppe, Paarungen mit Managern */
/** Freigabe-Zeitfenster: 5 Min. Einladezeit + 1 Min. Toleranz, z. B. 21:25 → einladen bis 21:30, spätestens 21:31 anpfeifen */
export function freigabeWindow(at = Date.now()) {
  const start = Math.floor(at / 60000) * 60000, inv = start + FREIGABE_MIN * 60000, last = inv + TOLERANZ_MIN * 60000;
  return `🕗 **Freigabe <t:${unix(start)}:t>** · Einladen bis <t:${unix(inv)}:t> · spätestens **<t:${unix(last)}:t>** anpfeifen (${TOLERANZ_MIN} Min. Toleranz)`;
}

export function freigabePost(t, g, round, roleId, resultCh) {
  const ms = t.matches.filter((m) => m.group === g.name && m.round === round);
  const mgr = (c) => (isFreilos(c) ? "" : t.members?.[c]?.[0] ? ` <@${t.members[c][0]}>` : "");
  const pairs = ms.map((m) => {
    const free = isFreilos(m.home) || isFreilos(m.away);
    return `${flagOf(m.home)} **${esc(m.home)}**${mgr(m.home)}  vs  **${esc(m.away)}**${mgr(m.away)} ${flagOf(m.away)}${free ? "\n-# 🎟️ Freilos – wird automatisch 3:0 gewertet" : ""}${bigIVNote(t, [m.home, m.away])}`;
  });
  const playing = new Set(ms.flatMap((m) => [m.home, m.away]));
  const bye = g.teams.filter((c) => !playing.has(c) && !isFreilos(c));
  return {
    flags: V2,
    allowed_mentions: { roles: roleId ? [roleId] : [] },
    components: [box(
      txt(`${roleId ? `<@&${roleId}> ` : ""}\n## 🟢 FREIGABE · Spieltag ${round}\nGruppe ${g.name} – **ihr dürft jetzt spielen!**\n${freigabeWindow()}`),
      line(),
      txt("### ⚽ Paarungen\n" + (pairs.length ? pairs.join("\n") : "_spielfrei_") + (bye.length ? `\n\n💤 Spielfrei: ${bye.map((c) => `${flagOf(c)} ${esc(c)}`).join(", ")}` : "")),
      line(),
      txt(`📋 Nach dem Spiel das Ergebnis ${resultCh ? `in <#${resultCh}>` : "über den Button im Spielplan"} eintragen – der Gegner bestätigt.\n-# Die nächste Runde wird automatisch freigegeben, sobald alle Spiele dieser Runde bestätigt sind.`),
    )],
  };
}
