/* Better PASS — l'agenda Alcuin (Eplug/Agenda/Agenda.asp) relu et reconstruit en application calendrier.
   Navigation instantanée : les semaines sont chargées en arrière-plan (POST Agenda.asp) et mises en cache. */
(() => {
  "use strict";
  const NV = globalThis.NV;
  if (NV && /\/eplug\/agenda\/bp-go\.html$/i.test(location.pathname)) {
    document.documentElement.hidden = true;
    NV.api.storage.local.get({ agendaFirst: null }).then(({ agendaFirst }) => {
      const fields = agendaFirst?.page?.C?.fields;
      if (!fields) return location.replace("/Eplug/Agenda/Agenda.asp?bp=full");
      const d = new Date(), p = (n) => String(n).padStart(2, "0");
      const today = { ValGra: globalThis.BP.GRAN, NumDat: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`, CurDat: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}` };
      const f = Object.assign(document.createElement("form"), { method: "post", action: "/Eplug/Agenda/Agenda.asp" });
      for (const [n, v] of fields) if (n !== "DelEve") f.append(Object.assign(document.createElement("input"), { type: "hidden", name: n, value: today[n] ?? v }));
      sessionStorage.setItem("bp-fast", "1");
      document.documentElement.append(f);
      f.submit();
    }, () => location.replace("/Eplug/Agenda/Agenda.asp?bp=full"));
    return;
  }
  if (!/\/eplug\/agenda\/agenda\.asp/i.test(location.pathname) && !window.__nvTestAgenda) return;
  if (!NV) return;

  const VIEWS = [
    { id: "Vis-Jrs.xsl", label: "Jour", key: "1" },
    { id: "Vis-Wek.xsl", label: "Semaine", key: "2" },
    { id: "Vis-Sem.xsl", label: "7 jours", key: "3" },
    { id: "Vis-Moi.xsl", label: "Mois", key: "4" },
  ];
  const { GRAN, readPage, shortRoom, prettyName, ymd, parseYmd, hm, dur, clean, esc, cap, isoWeek, sameDay, nowMin, DAYS, DAYS_LONG, MONTHS, MONTHS_S } = globalThis.BP;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const I = (p, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${p}</svg>`;
  const ICON = {
    left: I('<path d="m15 18-6-6 6-6"/>'),
    right: I('<path d="m9 18 6-6-6-6"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    x: I('<path d="M18 6 6 18M6 6l12 12"/>'),
    clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    pin: I('<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
    user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    note: I('<path d="M4 6h16M4 12h16M4 18h10"/>'),
    dl: I('<path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),
    old: I('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  };

  /* ------------------------------------------------------------------ *
   * Chargement en arrière-plan + cache                                  *
   * ------------------------------------------------------------------ */
  const cache = new Map();
  let state = null; // { C, data, mode }
  let boot = null; // page servie par PASS, tant qu'aucune n'est affichée
  const hooks = { render: [], drawer: [] };
  const runHooks = (k, ...args) => hooks[k].forEach((f) => { try { f(...args); } catch (e) { console.error("[Better PASS] module", e); } });
  const keyOf = (view, date) => `${view}|${date}`;

  /* Cache disque : chaque semaine déjà vue s'affiche instantanément à la visite suivante,
     puis PASS (lent) est relu en arrière-plan et l'affichage se met à jour s'il a changé. */
  let disk = null, diskT = 0;
  const diskLoad = () => disk || (disk = NV.api.storage.local.get({ agendaPages: {} }).then((s) => s.agendaPages || {}).catch(() => ({})));
  function diskSave(keys, page) {
    diskLoad().then((d) => {
      for (const k of keys) d[k] = { at: Date.now(), page };
      clearTimeout(diskT);
      diskT = setTimeout(() => {
        const keep = Object.entries(d).sort((a, b) => b[1].at - a[1].at).slice(0, 30);
        for (const k of Object.keys(d)) if (!keep.some(([x]) => x === k)) delete d[k];
        NV.api.storage.local.set({ agendaPages: d });
      }, 600);
    });
  }
  const sig = (page) => JSON.stringify(page.data, (k, v) => (k === "lane" || k === "lanes" ? undefined : v));
  // même contenu, page fraîche : on garde le rendu en place et on reprend juste le formulaire à jour
  const adopt = (page) => { state = Object.assign(page, { days: state.days, range: state.range, byDate: state.byDate }); };

  async function load(view, date) {
    const k = keyOf(view, date);
    if (cache.has(k)) return cache.get(k);
    const p = (async () => {
      const body = new URLSearchParams();
      for (const [n, v] of (state || boot).C.fields) if (n !== "NumDat" && n !== "TypVis" && n !== "DelEve") body.append(n, v);
      body.set("NumDat", date);
      body.set("TypVis", view);
      body.set("ValGra", GRAN);
      const html = await NV.pageFetchText("Agenda.asp", { method: "POST", body: body.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      const doc = new DOMParser().parseFromString(html, "text/html");
      const page = readPage(doc);
      if (!page) throw new Error(/Session variable/i.test(html) ? "session" : "parse");
      diskSave([k, keyOf(page.C.view, page.C.numDat)], page);
      return page;
    })();
    cache.set(k, p);
    p.catch((e) => { cache.delete(k); console.warn("[Better PASS] chargement", k, e && (e.message || e)); });
    return p;
  }

  function prefetch() {
    const { C } = state;
    const idle = (f) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 300));
    idle(() => { if (C.next) load(C.view, C.next).catch(() => {}); if (C.prev) load(C.view, C.prev).catch(() => {}); });
  }

  let navToken = 0;
  async function go({ date, view, dir = 0 }) {
    const v = view || state.C.view, d = date || state.C.numDat;
    const token = ++navToken;
    const k = keyOf(v, d);
    if (!cache.has(k)) {
      const hit = (await diskLoad())[k];
      if (hit && Date.now() - hit.at < 14 * 864e5) {
        if (token !== navToken) return;
        await swap(hit.page, dir).catch((e) => console.error("[Better PASS] rendu", e));
        root.classList.add("is-stale");
        load(v, d).then((page) => {
          if (token !== navToken) return;
          root.classList.remove("is-stale");
          if (sig(page) !== sig(state)) swap(page, 0); else adopt(page);
        }, () => root.classList.remove("is-stale"));
        return;
      }
    }
    root.classList.remove("is-stale");
    const slow = setTimeout(() => root.classList.add("is-loading"), 120);
    try {
      const page = await load(v, d);
      if (token !== navToken) return;
      clearTimeout(slow);
      root.classList.remove("is-loading");
      try { await swap(page, dir); } catch (e) { console.error("[Better PASS] rendu", e); }
      return;
    } catch (err) {
      clearTimeout(slow);
      console.warn("[Better PASS] navigation", err && (err.stack || err.message || err));
      // repli : soumission classique du formulaire
      const f = document.forms.formul;
      if (f) { f.elements.NumDat.value = d; if (f.elements.TypVis) f.elements.TypVis.value = v; if (f.elements.ValGra) f.elements.ValGra.value = GRAN; f.submit(); }
    }
  }

  /* ------------------------------------------------------------------ *
   * Rendu                                                               *
   * ------------------------------------------------------------------ */
  let root;

  function shell() {
    root = NV.el("div", { id: "bp-cal" });
    root.innerHTML = `
      <header class="bp-head">
        <div class="bp-titles">
          <h1 class="bp-h1"></h1>
          <div class="bp-sub"></div>
          <span class="bp-fresh" aria-live="polite"><i></i>Mise à jour depuis PASS…</span>
        </div>
        <div class="bp-tools">
          <div class="bp-group">
            <button class="nv-raw bp-btn bp-icon" data-act="prev" title="Précédent  ←">${ICON.left}</button>
            <button class="nv-raw bp-btn" data-act="today" title="Aujourd'hui  T">Aujourd'hui</button>
            <button class="nv-raw bp-btn bp-icon" data-act="next" title="Suivant  →">${ICON.right}</button>
          </div>
          <div class="bp-seg" role="group" aria-label="Vue"><span class="bp-thumb"></span>
            ${VIEWS.map((v) => `<button class="nv-raw" data-view="${v.id}" title="${v.label}  ${v.key}">${v.label}</button>`).join("")}
          </div>
          <span class="bp-sep" aria-hidden="true"></span>
          <button class="nv-raw bp-btn bp-icon" data-act="ics" title="Exporter vers Calendrier / Google Agenda (.ics)">${ICON.dl}</button>
          <button class="nv-raw bp-btn bp-primary" data-act="add" title="Nouvel évènement">${ICON.plus}<span>Nouveau</span></button>
          <button class="nv-raw bp-btn bp-icon bp-ghost" data-act="legacy" title="Revenir à l'ancien agenda">${ICON.old}</button>
        </div>
      </header>
      <div class="bp-now-wrap"></div>
      <div class="bp-body"></div>`;
    (document.body || document.documentElement).appendChild(root);
    bind();
  }

  function updateHead() {
    const { C, data, mode } = state;
    let h1 = "", sub = "";
    if (mode === "week") {
      const ds = data.days.map((d) => parseYmd(d.date));
      const first = ds[0], last = ds[ds.length - 1];
      const evs = data.days.flatMap((d) => d.events);
      const total = evs.reduce((a, e) => a + e.end - e.start, 0);
      h1 = first.getMonth() === last.getMonth() ? `${cap(MONTHS[first.getMonth()])} <em>${last.getFullYear()}</em>` : `${cap(MONTHS_S[first.getMonth()])} – ${MONTHS_S[last.getMonth()]} <em>${last.getFullYear()}</em>`;
      const range = ds.length === 1 ? `${cap(DAYS_LONG[first.getDay()])} ${first.getDate()} ${MONTHS[first.getMonth()]}` : `Semaine ${isoWeek(first)} · ${first.getDate()} ${MONTHS_S[first.getMonth()]} – ${last.getDate()} ${MONTHS_S[last.getMonth()]}`;
      sub = `<span>${range}</span><i></i><span>${evs.length} cours</span><i></i><span>${dur(total)} de cours</span>${evs.some((e) => e.exam) ? `<i></i><span class="bp-exam-pill">${evs.filter((e) => e.exam).length} examen${evs.filter((e) => e.exam).length > 1 ? "s" : ""}</span>` : ""}`;
    } else {
      const ref = refMonth(data.cells);
      const n = data.cells.filter((c) => parseYmd(c.date).getMonth() === ref.m).reduce((a, c) => a + c.events.length, 0);
      h1 = `${cap(MONTHS[ref.m])} <em>${ref.y}</em>`;
      sub = `<span>${n} cours</span>${C.counter ? `<i></i><span>${esc(C.counter)} au compteur</span>` : ""}`;
    }
    $(".bp-h1", root).innerHTML = h1;
    $(".bp-sub", root).innerHTML = sub;
    $$(".bp-seg button", root).forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === C.view));
    placeThumb();
  }

  function placeThumb() {
    const seg = $(".bp-seg", root), on = seg && $('button[aria-pressed="true"]', seg), th = seg && $(".bp-thumb", seg);
    if (!th) return;
    if (!on) { th.style.opacity = "0"; return; }
    th.style.opacity = "1";
    th.style.width = on.offsetWidth + "px";
    th.style.transform = `translateX(${on.offsetLeft - 3}px)`;
  }

  function layoutLanes(evs) {
    const sorted = [...evs].sort((a, b) => a.start - b.start || b.end - a.end);
    let cluster = [], end = -1;
    const flush = () => {
      const lanes = [];
      for (const e of cluster) { let k = lanes.findIndex((x) => x <= e.start); if (k < 0) { k = lanes.length; lanes.push(0); } lanes[k] = e.end; e.lane = k; }
      cluster.forEach((e) => (e.lanes = lanes.length));
      cluster = [];
    };
    for (const e of sorted) { if (e.start >= end && cluster.length) flush(); cluster.push(e); end = Math.max(end, e.end); }
    if (cluster.length) flush();
    return sorted;
  }

  function weekHTML() {
    const { C, data } = state;
    const days = data.days.map((d) => ({ ...d, d: parseYmd(d.date), events: layoutLanes(d.events) }));
    const all = days.flatMap((d) => d.events);
    let start = C.start, end = C.end;
    if (all.length) {
      start = Math.max(C.start, Math.min(8, Math.floor(Math.min(...all.map((e) => e.start)) / 60)));
      end = Math.min(C.end, Math.max(18, Math.ceil(Math.max(...all.map((e) => e.end)) / 60)));
    }
    state.range = { start, end };
    state.days = days;
    const today = new Date();
    const cols = days.map((d) => (d.events.length || days.length === 1 || ![0, 6].includes(d.d.getDay()) ? "minmax(0,1fr)" : "minmax(0,.42fr)")).join(" ");
    const hours = []; for (let h = start + 1; h < end; h++) hours.push(h);
    return `<div class="bp-week" style="--cols:${cols};--n:${end - start}">
      <div class="bp-dh bp-corner"></div>
      ${days.map((d) => {
        const off = [0, 6].includes(d.d.getDay()) && !d.events.length;
        const load = d.events.reduce((a, e) => a + e.end - e.start, 0);
        return `<div class="bp-dh${sameDay(d.d, today) ? " is-today" : ""}${off ? " is-off" : ""}" style="--d:${days.indexOf(d)}"><span class="bp-dn">${DAYS[d.d.getDay()]}</span><span class="bp-dd">${d.d.getDate()}</span>${load && days.length > 1 && !off ? `<span class="bp-dl">${dur(load).replace(" ", "")}</span>` : ""}</div>`;
      }).join("")}
      <div class="bp-gut">${hours.map((h) => `<span style="top:calc(${h - start} * var(--hh))">${h}:00</span>`).join("")}</div>
      ${days.map((d, di) => {
        const off = [0, 6].includes(d.d.getDay()) && !d.events.length;
        return `<div class="bp-col${sameDay(d.d, today) ? " is-today" : ""}${off ? " is-off" : ""}" data-day="${d.date}">${d.events.map((e, k) => evHTML(e, di, k, start)).join("")}</div>`;
      }).join("")}
    </div>`;
  }

  function evHTML(e, di, k, start) {
    const top = (e.start - start * 60) / 60, h = (e.end - e.start) / 60;
    const short = e.end - e.start <= 30, w = 100 / e.lanes;
    const room = e.rooms.length ? e.rooms.map(shortRoom).join(", ") : "";
    return `<div class="bp-ev${short ? " is-short" : ""}${e.exam ? " is-exam" : ""}" tabindex="0" data-k="${di}:${k}"
      style="--c:${e.color};--i:${k};--d:${di};top:calc(${top} * var(--hh) + 1px);height:calc(${h} * var(--hh) - 3px);left:calc(${e.lane * w}% + 3px);width:calc(${w}% - 6px)">
      <div class="bp-ev-fill"></div>
      <div class="bp-ev-t">${esc(e.title)}</div>
      <div class="bp-ev-m">${e.kind ? `<b>${esc(e.kind)}</b>` : ""}<span class="bp-mono">${hm(e.start)}${h >= 1 && e.lanes === 1 ? "–" + hm(e.end) : ""}</span>${room ? `<span class="bp-room">${esc(room)}</span>` : ""}</div>
      ${e.sub && h >= 1.6 ? `<div class="bp-ev-s">${esc(e.sub)}</div>` : ""}
    </div>`;
  }

  function refMonth(cells) {
    const counts = {};
    cells.forEach((c) => { const d = parseYmd(c.date); const k = d.getFullYear() * 12 + d.getMonth(); counts[k] = (counts[k] || 0) + 1; });
    const ref = +Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    return { y: Math.floor(ref / 12), m: ref % 12 };
  }

  function monthHTML() {
    const { cells } = state.data;
    const { y, m } = refMonth(cells);
    const first = new Date(y, m, 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const by = Object.fromEntries(cells.map((c) => [c.date, c]));
    state.byDate = by;
    const today = new Date();
    const grid = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); if (i >= 35 && d.getMonth() !== m) break; grid.push(d); }
    return `<div class="bp-month">
      ${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => `<div class="bp-mh">${d}</div>`).join("")}
      ${grid.map((d, i) => {
        const c = by[ymd(d)], evs = c ? c.events : [];
        // une ligne par matière (×n), les évaluations d'abord
        const groups = [];
        evs.forEach((e, k) => { const g = groups.find((x) => x.e.title === e.title && x.e.exam === e.exam); g ? g.n++ : groups.push({ e, k, n: 1 }); });
        groups.sort((a, b) => b.e.exam - a.e.exam || a.k - b.k);
        const shown = groups.slice(0, 4), rest = groups.slice(4).reduce((a, g) => a + g.n, 0);
        return `<div class="bp-mc${d.getMonth() !== m ? " is-out" : ""}${sameDay(d, today) ? " is-today" : ""}${[0, 6].includes(d.getDay()) ? " is-we" : ""}" style="--i:${i}" data-date="${ymd(d)}">
          <span class="bp-mn">${d.getDate()}</span>${c && c.hol ? `<span class="bp-hol">${esc(c.hol)}</span>` : ""}
          ${shown.map(({ e, k, n }) => `<div class="bp-pill${e.exam ? " is-exam" : ""}" data-k="${ymd(d)}:${k}" style="--c:${e.color}" title="${esc(e.rawTitle)}"><i></i><span>${esc(e.title)}</span>${n > 1 ? `<b class="bp-pill-n">×${n}</b>` : ""}</div>`).join("")}
          ${rest ? `<span class="bp-more" data-day="${ymd(d)}">+${rest} autre${rest > 1 ? "s" : ""}</span>` : ""}
        </div>`;
      }).join("")}
    </div>`;
  }

  function fit() {
    const body = $(".bp-body", root), wk = $(".bp-week", root);
    if (!body || !wk) return;
    const n = state.range.end - state.range.start;
    const hh = Math.max(52, Math.min(96, Math.floor((body.clientHeight - 58) / n)));
    root.style.setProperty("--hh", hh + "px");
  }

  async function swap(page, dir) {
    state = page;
    const body = $(".bp-body", root);
    const old = body.firstElementChild;
    const anim = root.ownerDocument.documentElement.classList.contains("nv-anim");
    if (old && anim && dir) {
      const a = old.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: `translateX(${-dir * 28}px)`, filter: "blur(6px)" }], { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
      await Promise.race([a.finished.catch(() => {}), new Promise((r) => setTimeout(r, 220))]);
    }
    const modeChanged = old && old.classList.contains("bp-week") !== (state.mode === "week");
    body.innerHTML = state.mode === "week" ? weekHTML() : monthHTML();
    if (modeChanged || state.mode === "month") body.scrollTop = 0;
    root.classList.toggle("is-first", !old);
    updateHead();
    if (state.mode === "week") {
      fit(); tick();
      const first = !old;
      requestAnimationFrame(() => scrollToNow(first));
      if (first) setTimeout(() => { fit(); scrollToNow(true); }, 480); // après l'ouverture du bloc « Maintenant »
    }
    else { const w = $(".bp-now-wrap", root); w.innerHTML = ""; delete w.dataset.key; w.classList.remove("is-on"); }
    const fresh = body.firstElementChild;
    if (anim && old && dir) fresh.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)`, filter: "blur(8px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: 620, easing: "cubic-bezier(.16,1,.3,1)" });
    else if (anim && old) fresh.animate([{ opacity: 0, transform: "scale(.985)", filter: "blur(6px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: 520, easing: "cubic-bezier(.16,1,.3,1)" });
    prefetch();
    persist();
    runHooks("render", state);
  }

  function scrollToNow(first) {
    const body = $(".bp-body", root);
    const hh = parseFloat(root.style.getPropertyValue("--hh")) || 60;
    const { start } = state.range;
    const today = state.days.find((d) => sameDay(d.d, new Date()));
    const firstEv = Math.min(...state.days.flatMap((d) => d.events.map((e) => e.start)), 8 * 60);
    const target = today ? Math.max(start * 60, nowMin() - 90) : firstEv;
    const top = Math.max(0, ((target - start * 60) / 60) * hh - 8);
    if (first) body.scrollTop = top; else body.scrollTo({ top, behavior: "smooth" });
  }

  /* Ligne « maintenant », états passé / en cours, bloc « Maintenant » */
  function tick() {
    if (!state || state.mode !== "week") return;
    const now = new Date(), min = nowMin(), { start, end } = state.range;
    $$(".bp-now, .bp-now-tag", root).forEach((n) => n.remove());
    const col = $(`.bp-col[data-day="${ymd(now)}"]`, root);
    if (col && min >= start * 60 && min <= end * 60) {
      const top = `calc(${(min - start * 60) / 60} * var(--hh))`;
      const line = NV.el("div", { class: "bp-now" }); line.style.top = top; col.appendChild(line);
      const tag = NV.el("span", { class: "bp-now-tag" }); tag.textContent = hm(min); tag.style.top = top;
      $(".bp-gut", root).appendChild(tag);
    }
    $$(".bp-ev", root).forEach((n) => {
      const [di, k] = n.dataset.k.split(":").map(Number);
      const d = state.days[di], e = d.events[k];
      const isToday = sameDay(d.d, now);
      const past = d.d < new Date(now.getFullYear(), now.getMonth(), now.getDate()) || (isToday && e.end <= min);
      const live = isToday && e.start <= min && min < e.end;
      n.classList.toggle("is-past", past);
      n.classList.toggle("is-live", live);
      n.style.setProperty("--p", live ? ((min - e.start) / (e.end - e.start)).toFixed(3) : 0);
    });
    nowCard(now, min);
  }

  function nowCard(now, min) {
    const wrap = $(".bp-now-wrap", root);
    const today = state.days.find((d) => sameDay(d.d, now));
    const evs = today ? [...today.events].sort((a, b) => a.start - b.start) : [];
    const live = evs.find((e) => e.start <= min && min < e.end);
    const next = evs.find((e) => e.start > min && (!live || e.start >= live.end));
    if (!live && !next) { wrap.innerHTML = ""; delete wrap.dataset.key; wrap.classList.remove("is-on"); root.style.removeProperty("--aura"); return; }
    const di = state.days.indexOf(today);
    const ref = (e) => `${di}:${today.events.indexOf(e)}`;
    const room = (e) => (e.rooms.length ? esc(shortRoom(e.rooms[0])) : "");
    const left = live ? live.end - min : next.start - min;
    const prog = live ? (min - live.start) / (live.end - live.start) : 0;
    const main = live || next;
    const after = live ? next : evs.find((e) => e.start > next.end - 1 && e !== next);
    const gap = live && next ? next.start - live.end : 0;
    const key = `${main.id}|${main.start}|${!!live}`;
    const html = `
      <button type="button" class="nv-raw bp-now-card${live ? " is-live" : ""}" data-k="${ref(main)}" style="--c:${main.color};--p:${prog.toFixed(3)}">
        <span class="bp-now-k"><i></i>${live ? "En cours" : left <= 15 ? "Ça commence" : "À suivre"}</span>
        <span class="bp-now-t">${esc(main.title)}</span>
        <span class="bp-now-m">${main.kind ? `<b>${esc(main.kind)}</b>` : ""}<span class="bp-mono">${hm(main.start)} – ${hm(main.end)}</span>${room(main) ? `<span>${room(main)}</span>` : ""}${main.people[0] ? `<span>${esc(prettyName(main.people[0]))}</span>` : ""}</span>
        <span class="bp-now-count"><span class="bp-now-big">${left >= 60 ? `${Math.floor(left / 60)}<small>h</small>${String(left % 60).padStart(2, "0")}` : `${left}<small>min</small>`}</span><span class="bp-now-cap">${live ? "restantes" : "avant le début"}</span></span>
        ${live ? `<span class="bp-now-bar"><i></i></span>` : ""}
      </button>
      ${after ? `<button type="button" class="nv-raw bp-next-card" data-k="${ref(after)}" style="--c:${after.color}"><span class="bp-next-k">${gap > 0 ? `Pause ${dur(gap)} · ` : ""}Ensuite ${hm(after.start)}</span><span class="bp-next-t">${esc(after.title)}</span><span class="bp-next-m">${room(after)}</span></button>` : `<div class="bp-next-card is-end"><span class="bp-next-k">Ensuite</span><span class="bp-next-t">Fin de journée</span><span class="bp-next-m">Dernier cours à ${hm(evs[evs.length - 1].end)}</span></div>`}`;
    root.style.setProperty("--aura", main.color);
    if (wrap.dataset.key !== key || !$(".bp-now-card", wrap)) { wrap.innerHTML = html; wrap.dataset.key = key; }
    else {
      const card = $(".bp-now-card", wrap);
      card.style.setProperty("--p", prog.toFixed(3));
      const big = $(".bp-now-big", wrap), txt = left >= 60 ? `${Math.floor(left / 60)}<small>h</small>${String(left % 60).padStart(2, "0")}` : `${left}<small>min</small>`;
      if (big.innerHTML !== txt) { big.innerHTML = txt; big.classList.remove("is-tick"); void big.offsetWidth; big.classList.add("is-tick"); }
    }
    wrap.classList.add("is-on");
  }

  /* Sauvegarde pour le popup « Aujourd'hui », les rappels et les notifications */
  function persist() {
    if (state.mode !== "week") return;
    const days = state.data.days.map((d) => ({ date: d.date, events: d.events.map(({ id, date, title, sub, kind, exam, rooms, people, notes, start, end, color }) => ({ id, date, title, sub, kind, exam, rooms, people, notes, start, end, color })) }));
    const today = ymd(new Date());
    const fields = state.C.fields.filter(([n]) => !/^(DelEve|MLG_|NotSup)/.test(n));
    NV.api.storage.local.get({ agenda: {} }).then(({ agenda }) => {
      const byDate = agenda.byDate || {};
      days.forEach((d) => (byDate[d.date] = d.events));
      // on garde 6 semaines autour d'aujourd'hui
      for (const k of Object.keys(byDate)) if (Math.abs(parseYmd(k) - parseYmd(today)) > 42 * 864e5) delete byDate[k];
      NV.api.storage.local.set({ agenda: { byDate, updated: Date.now() }, agendaForm: fields });
    });
  }

  /* ------------------------------------------------------------------ *
   * Tiroir de détail                                                    *
   * ------------------------------------------------------------------ */
  async function fetchDetail(e) {
    try {
      let html = await NV.pageFetchText(`/Eplug/Agenda/Eve-Det.asp?NumEve=${encodeURIComponent(e.id)}&DatSrc=${encodeURIComponent(e.date || "")}&NomCal=${encodeURIComponent(state.C.nomCal)}`);
      const m = html.match(/MajDet\(\s*(['"])((?:\\[\s\S]|(?!\1)[^\\])*)\1\s*\)/);
      if (m) html = m[2].replace(/\\(['"\\/])/g, "$1").replace(/\\n/g, "\n");
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("script, style, img").forEach((n) => n.remove());
      // PASS sépare les noms par <br> : on les remet en liste lisible
      doc.querySelectorAll("br").forEach((b) => b.replaceWith(", "));
      const pairs = [];
      doc.querySelectorAll("tr").forEach((tr) => {
        const tds = [...tr.cells].map((c) => clean(c.textContent).replace(/^,\s*|,\s*$/g, "")).filter(Boolean);
        // la liste des élèves est déjà affichée dans « Participants »
        if (/apprenant/i.test(tds[0] || "")) return;
        if (tds.length >= 2 && tds[0].length < 40) pairs.push([tds[0].replace(/\s*:\s*$/, ""), tds.slice(1).join(" ")]);
      });
      return pairs.length ? `<dl>${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
    } catch (_) { return ""; }
  }

  /* Morphose : un « fantôme » coloré relie la carte du cours et le panneau */
  const EXPO = "cubic-bezier(.16,1,.3,1)";
  let source = null;
  const animOn = () => document.documentElement.classList.contains("nv-anim");
  function unfold(dr, from, reverse) {
    const a = from.getBoundingClientRect(), b = dr.getBoundingClientRect();
    const card = { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)`, clipPath: `inset(0 ${Math.max(0, b.width - a.width)}px ${Math.max(0, b.height - a.height)}px 0 round 7px)` };
    const open = { transform: "translate(0, 0)", clipPath: "inset(0 0 0 0 round 14px)" };
    return dr.animate(reverse ? [open, card] : [card, open], { duration: reverse ? 420 : 560, easing: reverse ? "cubic-bezier(.5,0,.2,1)" : EXPO, fill: "forwards" });
  }

  function closeDrawer() {
    const d = $("#bp-drawer");
    if (!d) return;
    const scrim = $("#bp-scrim"), src = source && source.isConnected ? source : null;
    source = null;
    root.classList.remove("is-drawer");
    scrim?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease-out", fill: "forwards" }).finished.then(() => scrim.remove());
    if (src && animOn()) {
      d.getAnimations().forEach((x) => x.cancel());
      d.classList.add("is-folded");
      unfold(d, src, true).finished.then(() => { src.classList.remove("is-source"); d.remove(); });
      return;
    }
    src?.classList.remove("is-source");
    d.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(18px)" }], { duration: 320, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished.then(() => d.remove());
  }

  function openDrawer(e, from) {
    if (!e) return;
    $("#bp-drawer")?.remove(); $("#bp-scrim")?.remove();
    $$(".is-source").forEach((n) => n.classList.remove("is-source"));
    const d = e.d || parseYmd(e.date);
    const when = cap(`${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`);
    const scrim = NV.el("div", { id: "bp-scrim" });
    const dr = NV.el("aside", { id: "bp-drawer", role: "dialog", "aria-label": e.title, style: `--c:${e.color}` }, `
      <div class="bp-d-top">
        <span class="bp-d-kind"><i></i>${esc(e.kind || "Évènement")}</span>
        <button class="nv-raw bp-btn bp-icon bp-ghost" data-close title="Fermer  Échap">${ICON.x}</button>
      </div>
      <div class="bp-d-body">
        <h2>${esc(e.title)}</h2>
        ${e.sub ? `<p class="bp-d-sub">${esc(e.sub)}</p>` : ""}
        <div class="bp-d-rows">
          <div class="bp-d-row">${ICON.clock}<div><div>${when}</div>${e.start != null ? `<div class="bp-d-k bp-mono">${hm(e.start)} – ${hm(e.end)} · ${dur(e.end - e.start)}</div>` : ""}</div></div>
          ${e.rooms.length ? `<div class="bp-d-row">${ICON.pin}<div>${e.rooms.map((r) => `<div>${esc(shortRoom(r))}</div><div class="bp-d-k">${esc(r)}</div>`).join("")}</div></div>` : ""}
          ${e.people.length ? `<div class="bp-d-row">${ICON.user}<div>${e.people.map((p) => `<div>${esc(prettyName(p))}</div>`).join("")}</div></div>` : ""}
          ${e.notes.length ? `<div class="bp-d-row">${ICON.note}<div>${e.notes.map(esc).join("<br>")}</div></div>` : ""}
        </div>
        <div class="bp-d-extra" data-extra><i class="bp-skel"></i><i class="bp-skel" style="width:55%"></i></div>
      </div>`);
    document.body.append(scrim, dr);
    root.classList.add("is-drawer");
    if (from && animOn()) {
      source = from;
      dr.classList.add("is-morph");
      from.classList.add("is-source");
      dr.classList.add("is-folded");
      unfold(dr, from).finished.then(() => { dr.getAnimations().forEach((x) => x.effect?.getKeyframes().some((k) => k.clipPath) && x.cancel()); dr.classList.remove("is-folded"); });
    }
    scrim.addEventListener("click", closeDrawer);
    $("[data-close]", dr).addEventListener("click", closeDrawer);
    runHooks("drawer", dr, e);
    fetchDetail(e).then((h) => { const x = $("[data-extra]", dr); if (x) h ? (x.innerHTML = h) : x.remove(); });
  }

  /* Export .ics de la vue affichée */
  function exportIcs() {
    if (state.mode !== "week") return NV.toast("Passe en vue semaine pour exporter");
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = (d, min) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
    const txt = (s) => String(s).replace(/\\/g, "\\\\").replace(/[,;]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
    const fold = (l) => l.match(/.{1,73}/g).join("\r\n ");
    const now = new Date();
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Better PASS//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:IMT Atlantique"];
    let n = 0;
    state.days.forEach((d) => d.events.forEach((e) => {
      n++;
      L.push("BEGIN:VEVENT", `UID:${e.id}-${e.date}-${e.start}@better-pass`, `DTSTAMP:${stamp(now, nowMin())}`,
        `DTSTART;TZID=Europe/Paris:${stamp(d.d, e.start)}`, `DTEND;TZID=Europe/Paris:${stamp(d.d, e.end)}`,
        fold(`SUMMARY:${txt((e.kind ? e.kind + " · " : "") + e.title)}`),
        ...(e.rooms.length ? [fold(`LOCATION:${txt(e.rooms.map(shortRoom).join(", "))}`)] : []),
        fold(`DESCRIPTION:${txt([e.sub, ...e.people.map(prettyName), ...e.rooms, ...e.notes].filter(Boolean).join("\n"))}`), "END:VEVENT");
    }));
    L.push("END:VCALENDAR");
    const a = NV.el("a", { href: URL.createObjectURL(new Blob([L.join("\r\n")], { type: "text/calendar;charset=utf-8" })), download: `agenda-imt-${state.data.days[0].date}.ics` });
    document.body.appendChild(a); a.click(); a.remove();
    NV.toast(`${n} cours exportés · ouvre le fichier pour les ajouter à ton calendrier`);
  }

  /* ------------------------------------------------------------------ *
   * Interactions                                                        *
   * ------------------------------------------------------------------ */
  const evFromKey = (k) => { const [di, i] = k.split(":").map(Number); return { ...state.days[di].events[i], d: state.days[di].d }; };

  function bind() {
    root.addEventListener("click", (ev) => {
      const t = ev.target.closest("[data-act], [data-view], .bp-ev, .bp-pill, .bp-more, .bp-now-card, .bp-next-card[data-k]");
      if (!t) return;
      if (t.dataset.view) { if (t.dataset.view !== state.C.view) { $$(".bp-seg button", root).forEach((b) => b.setAttribute("aria-pressed", b === t)); placeThumb(); go({ view: t.dataset.view }); } return; }
      if (t.matches(".bp-ev, .bp-now-card, .bp-next-card")) return openDrawer(evFromKey(t.dataset.k), t);
      if (t.classList.contains("bp-pill")) { const [day, k] = t.dataset.k.split(":"); return openDrawer({ ...state.byDate[day].events[+k], d: parseYmd(day) }, t); }
      if (t.classList.contains("bp-more")) return go({ date: t.dataset.day, view: "Vis-Jrs.xsl" });
      switch (t.dataset.act) {
        case "prev": if (state.C.prev) go({ date: state.C.prev, dir: -1 }); break;
        case "next": if (state.C.next) go({ date: state.C.next, dir: 1 }); break;
        case "today": go({ date: ymd(new Date()), dir: 0 }); break;
        case "ics": exportIcs(); break;
        case "add": $('a[onclick^="VisEve("]')?.click(); break;
        case "legacy": sessionStorage.setItem("bp-legacy-agenda", "1"); location.reload(); break;
      }
    });
    root.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.classList.contains("bp-ev")) ev.target.click(); });
    // projecteur qui suit le curseur sur la grille
    const body = $(".bp-body", root);
    body.addEventListener("pointermove", (ev) => {
      const g = body.firstElementChild;
      if (!g) return;
      const r = g.getBoundingClientRect();
      g.style.setProperty("--mx", ev.clientX - r.left + "px");
      g.style.setProperty("--my", ev.clientY - r.top + "px");
      body.classList.add("is-hover");
    });
    body.addEventListener("pointerleave", () => body.classList.remove("is-hover"));
    addEventListener("keydown", (ev) => {
      if (ev.target.closest && ev.target.closest("input, select, textarea, [contenteditable]")) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "Escape") return closeDrawer();
      if ($("#bp-drawer") || $("#nv-palette")) return;
      if (ev.key === "ArrowLeft" && state.C.prev) go({ date: state.C.prev, dir: -1 });
      else if (ev.key === "ArrowRight" && state.C.next) go({ date: state.C.next, dir: 1 });
      else if (ev.key.toLowerCase() === "t") go({ date: ymd(new Date()) });
      else { const v = VIEWS.find((x) => x.key === ev.key); if (v && v.id !== state.C.view) go({ view: v.id }); }
    });
    let rz; addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { placeThumb(); fit(); }); });
    setInterval(tick, 20000);
  }

  /* Agenda non reconnu (autre formation, autre réglage) : on garde l'affichage d'origine
     et on propose un rapport anonyme (structure seule, sans aucun texte) pour l'ajouter. */
  function unknownLayout() {
    const f = document.forms.formul;
    if (f && f.elements.TypVis && f.elements.TypVis.value === "Vis-Tab.xsl") return; // vue « Tableau » : normal
    const bar = NV.el("div", { id: "bp-unknown" }, `<span>Better PASS ne reconnaît pas encore cet agenda : affichage d'origine.</span><button type="button" class="nv-raw" data-r>Copier un rapport anonyme</button><button type="button" class="nv-raw" data-x>✕</button>`);
    document.body.appendChild(bar);
    bar.querySelector("[data-x]").addEventListener("click", () => bar.remove());
    bar.querySelector("[data-r]").addEventListener("click", async (ev) => {
      await navigator.clipboard.writeText(anonymousReport());
      ev.target.textContent = "Copié ✓ · envoie-le à l'équipe Better PASS";
    });
  }
  function anonymousReport() {
    const out = [];
    const walk = (n, d) => {
      if (out.length > 1500 || d > 14) return;
      if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push("  ".repeat(d) + `#text(${t.length}${/^\d{1,2}h\d{2}$/.test(t) ? ",heure" : ""})`); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|svg)$/i.test(n.tagName) || n.id === "bp-unknown") return;
      const at = ["class", "bgcolor", "rowspan", "colspan", "width"].map((k) => n.getAttribute(k) && `${k}=${n.getAttribute(k)}`).filter(Boolean);
      const js = ["onclick", "onmouseover"].map((k) => n.getAttribute(k) && `${k}=${n.getAttribute(k).replace(/'[^']*'/g, "'…'").slice(0, 40)}`).filter(Boolean);
      out.push("  ".repeat(d) + n.tagName.toLowerCase() + (at.length || js.length ? ` [${at.concat(js).join(" ")}]` : ""));
      for (const c of n.childNodes) walk(c, d + 1);
    };
    const f = document.forms.formul;
    const meta = f ? ["TypVis", "DebHor", "FinHor", "ValGra", "NumLng"].map((k) => `${k}=${f.elements[k] ? f.elements[k].value : "?"}`).join(" ") : "pas de formulaire";
    walk(document.getElementById("DivVis") || document.body, 0);
    return `Better PASS · rapport anonyme d'agenda\n${location.pathname} · ${meta}\n\n${out.join("\n")}`;
  }

  function legacyBack() {
    const b = NV.el("button", { id: "bp-back-new", type: "button" }, "Revenir au nouvel agenda");
    b.addEventListener("click", () => { sessionStorage.removeItem("bp-legacy-agenda"); location.reload(); });
    document.body.appendChild(b);
  }

  const html = document.documentElement;
  const done = () => html.classList.remove("nv-agenda-boot");
  function mount() {
    html.classList.add("nv-agenda");
    shell();
    NV.agenda = {
      get state() { return state; }, get root() { return root; },
      go, openDrawer, closeDrawer, toast: NV.toast,
      on(k, f) { hooks[k].push(f); if (k === "render" && state && state.days) f(state); },
      ICON, I,
    };
    document.dispatchEvent(new CustomEvent("bp-agenda-ready"));
  }

  /* Affichage instantané : PASS met plusieurs secondes à envoyer l'agenda. Dès le début du chargement,
     on affiche la dernière version connue, puis on la remplace par la page fraîche quand elle arrive. */
  let early = null;
  if (!sessionStorage.getItem("bp-legacy-agenda") && !window.__nvTestAgenda) {
    early = NV.api.storage.local.get({ enabled: true, agendaFirst: null }).then(({ enabled, agendaFirst }) => {
      if (!enabled || !agendaFirst || Date.now() - agendaFirst.at > 14 * 864e5 || document.readyState === "complete") return null;
      mount();
      root.classList.add("is-stale");
      return swap(agendaFirst.page, 0).then(() => { done(); document.fonts && document.fonts.ready.then(placeThumb); return agendaFirst.page; });
    }).catch(() => null);
  }

  NV.whenReady(async () => {
    if (sessionStorage.getItem("bp-legacy-agenda")) { done(); return legacyBack(); }
    const shown = early && (await early);
    let page = readPage(document);
    // grille PASS à 30 ou 60 min (réglage du compte) : horaires arrondis, on relit la même page au quart d'heure
    if (page && page.mode === "week" && page.C.gran > +GRAN) {
      boot = page;
      page = await load(page.C.view, page.C.numDat).catch(() => page);
    }
    const fast = sessionStorage.getItem("bp-fast");
    sessionStorage.removeItem("bp-fast");
    if (!page && fast) return location.replace("/Eplug/Agenda/Agenda.asp?bp=full");
    if (!page) { // vue « Tableau » ou structure pas encore connue
      if (shown) { root.remove(); html.classList.remove("nv-agenda"); }
      done(); return unknownLayout();
    }
    NV.api.storage.local.set({ agendaFirst: { at: Date.now(), page } });
    diskSave([keyOf(page.C.view, page.C.numDat)], page);
    if (shown) {
      root.classList.remove("is-stale");
      if (sig(page) === sig(state)) { adopt(page); persist(); return; }
      return swap(page, 0).catch((e) => console.error("[Better PASS]", e));
    }
    mount();
    swap(page, 0).catch((e) => console.error("[Better PASS]", e)).finally(() => { done(); document.fonts && document.fonts.ready.then(placeThumb); });
  });
})();
