/* Better PASS — lecture des pages Agenda.asp d'Alcuin (partagé : pages + arrière-plan). */
(() => {
  "use strict";
  const $$ = (s, r) => [...r.querySelectorAll(s)];
  const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
  const DAYS_LONG = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const MONTHS_S = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  // Palette chaude et désaturée : une couleur stable par matière
  const PALETTE = ["#2aa9d2", "#4f7fd9", "#2f9a72", "#e3a33b", "#dd6b7f", "#e0794f", "#5a8fa8", "#7d9a3e", "#8e9db0", "#c58b5c"];

  const clean = (s) => (s || "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const cap = (x) => x.replace(/^./, (c) => c.toUpperCase());
  const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const parseYmd = (s) => new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}` : `${m} min`);
  const sameDay = (a, b) => ymd(a) === ymd(b);
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const isoWeek = (d) => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
  };
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const colorFor = (title) => PALETTE[hash(title.toLowerCase()) % PALETTE.length];

  /* ------------------------------------------------------------------ *
   * Lecture d'une page Agenda.asp (document courant ou chargé)          *
   * ------------------------------------------------------------------ */
  function shortKind(k) {
    if (!k || /^d[ée]tail/i.test(k)) return "";
    if (/exam|surveil|partiel|contr[ôo]le/i.test(k)) return "Exam";
    if (/^cours/i.test(k)) return "Cours";
    return k.length > 8 ? k.split(/\s+/)[0].slice(0, 8) : k;
  }
  const shortRoom = (r) => { const m = r.match(/([A-Z]\d{2}-\d{3}[A-Z]?)/); return m ? m[1] : r.replace(/\s*\(.*$/, ""); };
  const prettyName = (p) => p.replace(/^([A-ZÀ-ÖØ-Þ' -]+)\s+(.*)$/, (_, a, b) => b + " " + a.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, x, y) => x + y.toUpperCase()));

  function readEventCell(img) {
    const m = (img.getAttribute("onmouseover") || "").match(/DetEve\('(\d+)'.*?'(\d{8})'\)/);
    const host = img.closest("td");
    const bold = host.querySelector("b");
    const fonts = $$('font[size="1"]', host).map((f) => clean(f.textContent)).filter(Boolean);
    let title = clean(bold ? bold.textContent : "");
    if (!title) {
      let n = img.nextSibling, t = "";
      while (n && !(n.nodeType === 1 && n.tagName === "BR")) { t += n.textContent || ""; n = n.nextSibling; }
      title = clean(t);
    }
    const kindRaw = clean((img.getAttribute("alt") || "").replace(/^Détail\s*:\s*/i, "")).replace(/\s*\d+$/, "");
    const rooms = [], people = [], notes = [];
    for (const f of fonts) {
      if (/^[A-Z]{2,3}-[A-Z0-9]{2,4}-[A-Z0-9]/.test(f) || /\(V[^)]*-\d+\)/.test(f) || /^(salle|amphi|room)\b/i.test(f)) rooms.push(f);
      else if (/^[A-ZÀ-ÖØ-Þ' -]{2,}\s+[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]/.test(f)) people.push(f);
      else notes.push(f);
    }
    const parts = title.split(/\s+-\s+[A-Z0-9]{1,3}\s+-\s+/);
    const base = parts[0];
    const kind = shortKind(kindRaw);
    return {
      id: m ? m[1] : "", date: m ? m[2] : "", rawTitle: title,
      title: base, sub: parts.slice(1).join(" · ").replace(/\s+[–-]\s+/g, " · "),
      kind, exam: kind === "Exam" || /examen|exam\b|partiel|\bDS\b|contr[ôo]le|soutenance|rattrapage/i.test(title),
      rooms, people, notes, color: colorFor(base),
    };
  }

  // grille au quart d'heure demandée à PASS : en 30 ou 60 min, les horaires des cours sont arrondis à la case
  const GRAN = "15";

  function readCommon(doc) {
    const f = doc.forms.formul || doc.querySelector('form[name="formul"]');
    const fields = [];
    if (f) for (const el of f.elements) {
      if (!el.name || el.disabled) continue;
      if ((el.type === "checkbox" || el.type === "radio") && !el.checked) continue;
      fields.push([el.name, el.name === "ValGra" ? GRAN : el.value]);
    }
    const val = (n) => (fields.find(([k]) => k === n) || [])[1] || "";
    const navs = $$('a[onclick*="NavDat("]', doc).map((a) => (a.getAttribute("onclick").match(/NavDat\('(\d{8})'\)/) || [])[1]).filter(Boolean);
    const counter = ((doc.body.textContent || "").match(/Compteur temps\s*:\s*([0-9]+H[0-9]+mn)/i) || [])[1] || "";
    return {
      fields, view: val("TypVis") || "Vis-Sem.xsl", numDat: val("NumDat"), nomCal: val("NomCal"),
      start: parseInt(val("DebHor") || "7", 10), end: parseInt(val("FinHor") || "20", 10), gran: parseInt((f && f.elements.ValGra && f.elements.ValGra.value) || "15", 10) || 15,
      prev: navs[0], next: navs[navs.length - 1],
      counter: counter.replace(/H/, " h ").replace(/mn/, "").replace(/ h 00$/, " h"),
    };
  }

  function readTimeGrid(doc, gran) {
    const rows = $$("tr", doc).filter((tr) => tr.cells.length > 1 && /^\d{1,2}h\d{2}$/.test(clean(tr.cells[0].textContent)));
    if (!rows.length) return null;
    const ncol = rows[0].closest("table").rows[0].cells.length - 1;
    const days = Array.from({ length: ncol }, () => ({ date: "", events: [] }));
    for (const tr of rows) for (let j = 0; j < ncol; j++) {
      const c = tr.cells[j + 1];
      if (!c || days[j].date) continue;
      const v = c.innerHTML.match(/VisEve\('[^']*','[^']*','[^']*','(\d{8})'/) || c.innerHTML.match(/DetEve\('\d+',.*?'(\d{8})'\)/);
      if (v) days[j].date = v[1];
    }
    const open = new Array(ncol).fill(null);
    for (const tr of rows) {
      const [h, m] = clean(tr.cells[0].textContent).split("h").map(Number);
      const t = h * 60 + m;
      for (let j = 0; j < ncol; j++) {
        const c = tr.cells[j + 1];
        if (!c) continue;
        const bg = (c.getAttribute("bgcolor") || "").toLowerCase();
        const imgs = $$('img[onmouseover*="DetEve"]', c);
        if (imgs.length) {
          const evs = imgs.map((img) => ({ ...readEventCell(img), start: t, end: t + gran }));
          evs.forEach((e) => { if (!e.date) e.date = days[j].date; days[j].events.push(e); });
          open[j] = { bg, evs };
        } else if (open[j] && bg && bg === open[j].bg && bg !== "#ededed") open[j].evs.forEach((e) => { e.end = t + gran; });
        else open[j] = null;
      }
    }
    return days.filter((d) => d.date).length ? { days } : null;
  }

  function readMonth(doc) {
    const out = [];
    for (const td of $$("td", doc)) {
      if (!td.querySelector(':scope > table > tbody > tr > td > a[onclick^="VisEve("]')) continue;
      const v = td.innerHTML.match(/VisEve\('[^']*','[^']*','[^']*','(\d{8})'/);
      if (!v) continue;
      out.push({
        date: v[1],
        events: $$('img[onmouseover*="DetEve"]', td).map(readEventCell),
        hol: clean($$("font.TexteInfo, font.texteinfo", td).map((f) => f.textContent).join(" ")),
      });
    }
    return out.length ? { cells: out } : null;
  }

  function readPage(doc) {
    const C = readCommon(doc);
    if (!C.fields.length) return null;
    let data = null, mode = null;
    if (C.view === "Vis-Moi.xsl") { data = readMonth(doc); mode = "month"; }
    else if (C.view !== "Vis-Tab.xsl") { data = readTimeGrid(doc, C.gran); mode = "week"; }
    return data ? { C, data, mode } : null;
  }


  globalThis.BP = { GRAN, readPage, readEventCell, shortRoom, prettyName, colorFor, shortKind, ymd, parseYmd, hm, dur, clean, esc, cap, isoWeek, sameDay, nowMin, DAYS, DAYS_LONG, MONTHS, MONTHS_S };
})();
