/* Better PASS — modèles d'e-mails (HTML compatible Gmail / Outlook : tableaux + styles en ligne). */
(() => {
  "use strict";
  const B = globalThis.BP;
  const C = { bg: "#f6f8fa", card: "#ffffff", border: "#e1e7ec", text: "#0f1f33", text2: "#2f4054", muted: "#5f7083", subtle: "#97a5b3", clay: "#2aa9d2", clayText: "#0b7aa4" };
  const SERIF = "Georgia, 'Times New Roman', serif";
  const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
  const MONO = "'SF Mono', Menlo, Consolas, monospace";
  const esc = B.esc;
  const room = (e) => (e.rooms && e.rooms.length ? e.rooms.map(B.shortRoom).join(", ") : "");

  const frame = (pre, inner) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>Better PASS</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:32px 16px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td style="padding:0 6px 18px;font:600 12px ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${C.clayText};">
      <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${C.clay};margin-right:8px;vertical-align:1px"></span>Better PASS
    </td></tr>
    <tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:18px;padding:34px 32px 30px;">${inner}</td></tr>
    <tr><td style="padding:18px 8px 0;font:12px/1.6 ${SANS};color:${C.subtle};text-align:center;">
      Envoyé par Better PASS depuis ton propre navigateur, via ton script Google personnel.<br>Aucune donnée ne passe par un serveur tiers.
    </td></tr>
  </table>
</td></tr></table></body></html>`;

  const h1 = (t, sub) => `<h1 style="margin:0 0 6px;font:400 32px/1.15 ${SERIF};letter-spacing:-.02em;color:${C.text};">${t}</h1>
    ${sub ? `<p style="margin:0 0 26px;font:14px/1.5 ${SANS};color:${C.muted};">${sub}</p>` : ""}`;

  const eventRow = (e, opts = {}) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border:1px solid ${C.border};border-radius:12px;${opts.strike ? "opacity:.6;" : ""}">
    <tr>
      <td width="4" style="background:${e.color || C.clay};border-radius:12px 0 0 12px;font-size:0;">&nbsp;</td>
      <td width="74" valign="top" style="padding:12px 0 12px 14px;font:500 13px/1.4 ${MONO};color:${C.text2};white-space:nowrap;">${B.hm(e.start)}<br><span style="color:${C.subtle}">${B.hm(e.end)}</span></td>
      <td valign="top" style="padding:12px 14px 12px 6px;">
        <div style="font:600 15px/1.35 ${SANS};color:${C.text};${opts.strike ? "text-decoration:line-through;" : ""}">${esc(e.title)}${e.exam ? `&nbsp;<span style="display:inline-block;padding:1px 7px;border-radius:5px;background:#d1495b;color:#fff;font:700 10px ${SANS};letter-spacing:.06em;text-transform:uppercase;vertical-align:2px">Exam</span>` : ""}</div>
        <div style="margin-top:3px;font:13px/1.45 ${SANS};color:${C.muted};">${[e.kind && !e.exam ? e.kind : "", room(e), e.people && e.people[0] ? B.prettyName(e.people[0]) : ""].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ")}</div>
        ${opts.note ? `<div style="margin-top:6px;font:500 13px/1.45 ${SANS};color:${C.clayText};">${opts.note}</div>` : ""}
      </td>
    </tr></table>`;

  const dayTitle = (date) => {
    const d = B.parseYmd(date);
    return `${B.cap(B.DAYS_LONG[d.getDay()])} ${d.getDate()} ${B.MONTHS[d.getMonth()]}`;
  };

  function week(days) {
    const all = days.flatMap((d) => d.events);
    const total = all.reduce((a, e) => a + e.end - e.start, 0);
    const exams = all.filter((e) => e.exam);
    const first = B.parseYmd(days[0].date);
    const busiest = [...days].sort((a, b) => b.events.length - a.events.length)[0];
    const stat = (n, l) => `<td width="33%" style="padding:14px 16px;border:1px solid ${C.border};border-radius:12px;background:${C.bg};"><div style="font:400 26px/1 ${SERIF};color:${C.text};">${n}</div><div style="margin-top:6px;font:12px ${SANS};color:${C.muted};">${l}</div></td>`;
    const inner = h1(`Ta semaine <span style="color:${C.subtle}">du ${first.getDate()} ${B.MONTHS[first.getMonth()]}</span>`, `Semaine ${B.isoWeek(first)} · voici ce qui t'attend.`) + `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="margin:0 -6px 22px;"><tr>
        ${stat(all.length, "cours")}${stat(B.dur(total).replace(" ", "&nbsp;"), "en salle")}${stat(exams.length || "0", exams.length > 1 ? "examens" : "examen")}
      </tr></table>
      ${exams.length ? `<div style="margin:0 0 22px;padding:12px 14px;border-radius:12px;background:#fdecee;font:14px/1.5 ${SANS};color:#b23447;"><b>À ne pas manquer :</b> ${exams.map((e) => `${esc(e.title)} (${dayTitle(e.date).toLowerCase()}, ${B.hm(e.start)})`).join(" · ")}</div>` : ""}
      ${days.filter((d) => d.events.length).map((d) => `
        <h2 style="margin:22px 0 10px;font:400 19px/1.3 ${SERIF};color:${C.text};">${dayTitle(d.date)} <span style="font:13px ${SANS};color:${C.subtle};">· ${d.events.length} cours${d === busiest && d.events.length > 3 ? " · journée chargée" : ""}</span></h2>
        ${d.events.slice().sort((a, b) => a.start - b.start).map((e) => eventRow(e)).join("")}`).join("")}
      ${all.length ? "" : `<p style="font:15px ${SANS};color:${C.muted};">Rien de prévu cette semaine. Profite.</p>`}`;
    return frame(`${all.length} cours, ${B.dur(total)}${exams.length ? `, ${exams.length} exam` : ""}`, inner);
  }

  function changes(list) {
    const label = { added: ["Nouveau", "#2f9a72"], removed: ["Annulé", "#d1495b"], moved: ["Déplacé", "#e0794f"], room: ["Changement de salle", C.clayText] };
    const inner = h1(list.length === 1 ? "Ton agenda a changé" : `${list.length} changements dans ton agenda`, "Détecté automatiquement par Better PASS.") +
      list.map((c) => {
        const [l, col] = label[c.type];
        let note = "";
        if (c.type === "room") note = `Salle : ${esc(room(c.from) || "—")} → <b>${esc(room(c.e) || "—")}</b>`;
        if (c.type === "moved") note = `Avant : ${dayTitle(c.from.date).toLowerCase()} à ${B.hm(c.from.start)}`;
        return `<div style="margin:18px 0 8px;font:600 11px ${SANS};letter-spacing:.07em;text-transform:uppercase;color:${col};">${l} · ${dayTitle(c.date)}</div>${eventRow(c.e, { strike: c.type === "removed", note })}`;
      }).join("");
    return frame(list.map((c) => c.e.title).slice(0, 3).join(", "), inner);
  }

  function results(news, all) {
    const GC = { A: "#2f9a72", B: "#5aa469", C: "#b39a3e", D: "#e3a33b", E: "#e0794f", FX: "#d1495b", F: "#d1495b" };
    const got = Number((all.credits || {}).credits_obtenus || 0), tried = Number((all.credits || {}).credits_tentes || 0);
    const inner = h1(news.length === 1 ? "Un nouveau résultat" : `${news.length} nouveaux résultats`, `Crédits ECTS : <b>${got}</b> obtenus sur ${tried} tentés.`) +
      news.map((u) => { const g = (u.grade || u.grade_calcule || "").toUpperCase(); return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px;border:1px solid ${C.border};border-radius:12px;"><tr>
        <td width="64" style="padding:12px 0 12px 14px;"><div style="width:44px;height:44px;border-radius:12px;background:${GC[g] || C.muted};color:#fff;font:400 24px/44px ${SERIF};text-align:center;">${esc(g)}</div></td>
        <td style="padding:12px 14px 12px 4px;"><div style="font:600 15px/1.35 ${SANS};color:${C.text};">${esc(u.nom)}</div><div style="margin-top:3px;font:13px ${SANS};color:${C.muted};">${esc(u.valide || "")}${u.credit_calcule != null ? ` · ${esc(String(u.credit_calcule))} ECTS` : ""}</div></td></tr></table>`; }).join("");
    return frame(news.map((u) => `${u.nom} : ${(u.grade || u.grade_calcule || "").toUpperCase()}`).join(", "), inner);
  }

  function test() {
    return frame("Tout est prêt.", h1("Tout est prêt ✓", "Ton relais e-mail fonctionne. Tu recevras ici le récapitulatif de ta semaine chaque dimanche soir et une alerte dès qu'un cours change.") +
      eventRow({ title: "Exemple · Cours de démonstration", kind: "Cours", rooms: ["BR-B01-010A (V-64) DF"], people: ["MARTIN Camille"], start: 9 * 60 + 30, end: 10 * 60 + 45, color: "#4f7fd9" }));
  }

  globalThis.BPMail = { week, changes, results, test };
})();
