/* Better PASS — cœur : réglages, thème, coque (bandeau / menu / connexion), palette ⌘K. */
(() => {
  "use strict";
  const api = typeof browser !== "undefined" ? browser : chrome;
  const root = document.documentElement;
  const isTop = window === window.top;
  const DEFAULTS = { enabled: true, animations: true, dark: false, autoSso: true };
  let S = { ...DEFAULTS };

  const AGENDA = /\/eplug\/agenda\/agenda\.asp/i.test(location.pathname);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Application immédiate (document_start) pour éviter le flash de l'ancien site
  root.classList.add("nv", "nv-anim");
  if (AGENDA) root.classList.add("nv-agenda-boot");

  function apply() {
    root.classList.toggle("nv", S.enabled);
    root.classList.toggle("nv-anim", S.enabled && S.animations && !reduced);
    root.classList.toggle("nv-dark", S.enabled && S.dark);
    if (!S.enabled) root.classList.remove("nv-agenda-boot");
  }

  const el = (tag, attrs = {}, html = "") => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (html) n.innerHTML = html;
    return n;
  };
  const onReady = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());

  // Stockage tolérant aux pannes : si le stockage de Firefox échoue (profil abîmé, disque plein…),
  // l'extension continue avec les valeurs par défaut au lieu de rester bloquée.
  const safeLocal = {
    get: (q) => {
      const fallback = () => (q && typeof q === "object" && !Array.isArray(q) ? { ...q } : {});
      const timeout = new Promise((r) => setTimeout(() => r(fallback()), 1500));
      let p;
      try { p = api.storage.local.get(q).catch(fallback); } catch (_) { p = Promise.resolve(fallback()); }
      return Promise.race([p, timeout]);
    },
    set: (o) => {
      let p;
      try { p = api.storage.local.set(o).catch(() => {}); } catch (_) { p = Promise.resolve(); }
      return Promise.race([p, new Promise((r) => setTimeout(r, 1500))]);
    },
  };
  const safeOnChanged = { addListener: (fn) => { try { api.storage.onChanged.addListener(fn); } catch (_) {} } };
  const safeApi = { runtime: api.runtime, storage: { local: safeLocal, onChanged: safeOnChanged } };
  // API partagée avec agenda.js — les modules démarrent dès que Better PASS est actif
  let pending = [], loaded = false;
  const flush = () => { if (!loaded || !S.enabled) return; const fns = pending; pending = []; fns.forEach((f) => onReady(f)); };
  /* Requêtes « au nom de la page » : dans Firefox, fetch() d'un script d'extension est vu comme intersite
     et le cookie de session PASS (SameSite=Lax) n'est pas envoyé. content.fetch passe par la page. */
  async function pageFetchText(url, init = {}) {
    if (window.__bpFakeFetch) return window.__bpFakeFetch(url); // pages de test locales uniquement
    const f = typeof content !== "undefined" && content.fetch ? content.fetch.bind(content) : fetch;
    const abs = new URL(url, location.href).href;
    const r = await f(abs, typeof cloneInto === "function" ? cloneInto({ credentials: "include", ...init }, window) : { credentials: "include", ...init });
    return await r.text();
  }
  globalThis.NV = { api: safeApi, el, onReady, toast, pageFetchText, get S() { return S; }, whenReady(fn) { pending.push(fn); flush(); } };

  // L'arrière-plan nous demande de lire une semaine d'agenda (lui n'a pas accès au cookie de session)
  if (isTop) api.runtime.onMessage.addListener((m) => {
    if (m && m.type === "bp-ping") return Promise.resolve(true);
    if (!m || m.type !== "bp-fetch") return;
    return pageFetchText(m.url, m.init || {}).then((html) => ({ ok: true, html }), (e) => ({ ok: false, error: String(e) }));
  });

  safeLocal.get(DEFAULTS).then((v) => {
    S = { ...DEFAULTS, ...v };
    apply();
    loaded = true;
    if (S.enabled) boot();
    flush();
  });

  /* Activer / désactiver : la page se transforme (révélation circulaire depuis l'icône de l'extension) */
  safeOnChanged.addListener((ch) => {
    const was = S.enabled;
    for (const k in ch) if (k in DEFAULTS) S[k] = ch[k].newValue;
    const toggled = "enabled" in ch && was !== S.enabled;
    const run = () => { apply(); if (S.enabled) { boot(); flush(); } if (isTop && booted) setFavicon(); };
    if ((toggled || "dark" in ch) && document.startViewTransition && !reduced && document.visibilityState === "visible") {
      root.classList.add("nv-vt");
      root.style.setProperty("--vt-x", `${innerWidth - 40}px`);
      const vt = document.startViewTransition(run);
      vt.finished.finally(() => root.classList.remove("nv-vt"));
    } else run();
  });

  function injectFonts() {
    if (document.getElementById("nv-fonts")) return;
    const st = el("style", { id: "nv-fonts" });
    const u = (f) => api.runtime.getURL("fonts/" + f);
    st.textContent = `
      @font-face { font-family: "BP Sans"; src: url("${u("inter.woff2")}") format("woff2"); font-weight: 100 900; font-display: swap; }
      @font-face { font-family: "BP Mono"; src: url("${u("geistmono.woff2")}") format("woff2"); font-weight: 100 900; font-display: swap; }
`;
    (document.head || root).appendChild(st);
  }

  let booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    injectFonts();
    if (isTop) { smoothSidebar(); onReady(setFavicon); }
    onReady(() => {
      const body = document.body;
      if (!body || body.tagName !== "BODY") return;
      if (sessionExpired()) return;
      if (body.classList.contains("loginPage")) initLogin();
      else if (!body.classList.contains("bandeauPage") && !body.classList.contains("mainMenuPage")) body.classList.add("nv-content");
      if (document.getElementById("menu")) initMenu();
      if (document.getElementById("lblCurrentUserName")) initBanner();
      if (body.id === "portail") initPortal();
    });
  }

  /* ---------- Menu latéral : le site fait sauter le frameset de 50 à 284 px ; on l'anime ---------- */
  function smoothSidebar() {
    onReady(() => {
      const fs = document.getElementById("frameset2");
      if (!fs) return;
      const born = performance.now();
      let shown = fs.cols, written = fs.cols, target = fs.cols, run = 0;
      const write = (v) => { written = v; fs.cols = v; };
      new MutationObserver(() => {
        const v = fs.cols;
        if (v === written) return;                       // notre propre écriture
        target = v;
        const from = parseInt(shown, 10), to = parseInt(v, 10);
        // initialisation du site, valeurs non numériques ou animations coupées : on suit sans animer
        if (performance.now() - born < 2500 || isNaN(from) || isNaN(to) || !S.enabled || !S.animations || from === to) { shown = written = v; return; }
        const rest = v.slice(String(to).length), id = ++run, t0 = performance.now(), D = 280;
        const ease = (t) => 1 - Math.pow(1 - t, 4);
        write(shown);
        const step = (now) => {
          if (id !== run) return;
          const t = Math.min(1, (now - t0) / D);
          shown = Math.round(from + (to - from) * ease(t)) + rest;
          write(t < 1 ? shown : (shown = target));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        setTimeout(() => { if (id === run && written !== target) { shown = target; write(target); } }, D + 150);
      }).observe(fs, { attributes: true, attributeFilter: ["cols"] });
    });
  }

  /* ---------- Favicon : la boucle PASS redessinée en vectoriel net (même couleurs) ---------- */
  const FAVICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#ffffff"/><g transform="translate(0 -2)"><path d="M57 67H39a12 12 0 0 1-12-12V37a12 12 0 0 1 12-12h18a12 12 0 0 1 12 12v37" fill="none" stroke="#9f2064" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><circle cx="42" cy="40" r="8" fill="#5d2f90"/></g></svg>');
  let originalIcons = null;
  function setFavicon() {
    const head = document.head || document.documentElement;
    if (!originalIcons) originalIcons = [...document.querySelectorAll('link[rel~="icon"]')];
    document.getElementById("bp-favicon")?.remove();
    if (!S.enabled) { originalIcons.forEach((l) => head.appendChild(l)); return; }
    originalIcons.forEach((l) => l.remove());
    head.appendChild(el("link", { id: "bp-favicon", rel: "icon", type: "image/svg+xml", href: FAVICON }));
  }

  /* ---------- Portail : une seule page qui contient un iframe -> plein cadre ---------- */
  function initPortal() {
    const frames = document.querySelectorAll("iframe");
    const tabs = document.querySelectorAll("#nav > li");
    if (frames.length === 1 && tabs.length <= 1) document.body.classList.add("nv-single");
  }

  /* ---------- Session expirée : au lieu d'une page d'erreur grise, on se reconnecte ---------- */
  function sessionExpired() {
    const txt = document.body.innerText || "";
    if (!/commun\/erreur\.asp/i.test(location.pathname) || !/Session variable does not exist/i.test(txt)) return false;
    document.body.innerHTML = `
      <div style="height:100vh;display:grid;place-items:center;text-align:center">
        <div>
          <h2 style="margin:0 0 8px;font-size:24px">Ta session a expiré</h2>
          <div style="color:var(--muted);font-size:14px;margin-bottom:18px">Reconnexion automatique en cours…</div>
          <button type="button" id="nv-relog">Se reconnecter maintenant</button>
        </div>
      </div>`;
    const relog = () => { window.top.location.href = "/"; };
    document.getElementById("nv-relog").addEventListener("click", relog);
    setTimeout(relog, 1600);
    return true;
  }

  /* ---------- Connexion ---------- */
  const MARK = `<svg viewBox="0 0 96 96" aria-hidden="true"><path d="M57 65H39a12 12 0 0 1-12-12V35a12 12 0 0 1 12-12h18a12 12 0 0 1 12 12v37" fill="none" stroke="#9f2064" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="42" cy="38" r="6.5" fill="#5d2f90"/></svg>`;
  function initLogin() {
    const body = document.body;
    // fond : rosace de lignes fines qui tourne très lentement
    const rays = Array.from({ length: 72 }, (_, i) => `<line x1="700" y1="700" x2="${700 + 700 * Math.cos((i * 5 * Math.PI) / 180)}" y2="${700 + 700 * Math.sin((i * 5 * Math.PI) / 180)}"/>`).join("");
    body.prepend(el("div", { id: "nv-login-art" }, `<svg viewBox="0 0 1400 1400"><defs><radialGradient id="nvf"><stop offset="0" stop-color="#2aa9d2" stop-opacity=".0"/><stop offset=".25" stop-color="#2aa9d2" stop-opacity=".22"/><stop offset=".7" stop-color="#2aa9d2" stop-opacity="0"/></radialGradient></defs><g stroke="url(#nvf)" stroke-width="1">${rays}</g></svg>`));
    const h = new Date().getHours();
    const greet = h < 5 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
    const brand = el("div", { id: "nv-brand" }, `
      <div class="nv-mark">${MARK}</div>
      <h2>${greet}, <em>on s'y remet ?</em></h2>
      <p>Better PASS · ton agenda, ta scolarité, en mieux.</p>`);
    (document.getElementById("loginTitle") || body).appendChild(brand);

    const find = () => document.querySelector("#remoteAuth button.provider");
    const withBtn = (cb) => {
      const b = find();
      if (b) return cb(b);
      const mo = new MutationObserver(() => { const x = find(); if (x) { mo.disconnect(); cb(x); } });
      mo.observe(body, { childList: true, subtree: true });
      setTimeout(() => mo.disconnect(), 10000);
    };
    withBtn((btn) => { if (S.autoSso) ssoCountdown(btn); });
  }

  function ssoCountdown(btn) {
    const last = Number(sessionStorage.getItem("nv-sso-at") || 0);
    if (Date.now() - last < 60000 || document.querySelector("#ucLoginMessages li") || /cmd=|auth=/.test(location.search)) return;
    const MS = 2000;
    const box = el("div", { id: "nv-sso" }, `<span>Connexion SSO automatique</span><span class="nv-bar"><i></i></span><button type="button" class="nv-raw">Annuler</button>`);
    box.style.setProperty("--nv-sso-ms", MS + "ms");
    (document.getElementById("mainProviderContainer") || btn.parentNode).appendChild(box);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add("nv-run")));
    const timer = setTimeout(() => { sessionStorage.setItem("nv-sso-at", String(Date.now())); box.firstChild.textContent = "Redirection…"; btn.click(); }, MS);
    const cancel = () => { clearTimeout(timer); box.remove(); removeEventListener("keydown", onKey, true); };
    const onKey = (e) => { if (e.key === "Escape") cancel(); };
    box.querySelector("button").addEventListener("click", cancel);
    addEventListener("keydown", onKey, true);
  }

  /* ---------- Bandeau ---------- */
  function initBanner() {
    if (document.getElementById("nv-avatar")) return;
    const first = document.getElementById("lblCurrentUserSurname"), last = document.getElementById("lblCurrentUserName");
    const words = [first, last].filter(Boolean).map((n) => n.textContent.trim()).join(" ").split(/\s+/).filter(Boolean);
    const av = el("span", { id: "nv-avatar" });
    av.textContent = words.map((p) => p[0]).join("").slice(0, 2).toUpperCase();
    (first || last).parentNode.insertBefore(av, first || last);
    if (last && last.textContent === last.textContent.toUpperCase()) last.textContent = last.textContent.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  }

  /* ---------- Menu ---------- */
  function initMenu() {
    const menu = document.getElementById("menu");
    if (!menu || document.getElementById("nv-menu-search")) return;
    const mac = /Mac/.test(navigator.platform);
    const b = el("button", { id: "nv-menu-search", type: "button", class: "nv-raw", title: "Rechercher" },
      `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Rechercher</span><kbd>${mac ? "⌘" : "Ctrl"} K</kbd>`);
    b.addEventListener("click", () => requestPalette());
    menu.parentNode.insertBefore(b, menu);
  }

  /* ==========================================================================
     Palette de commandes (fonctionne à travers les frames du site)
     ========================================================================== */
  const ORIGIN = location.origin !== "null" ? location.origin : "https://pass.imt-atlantique.fr";
  const FRAME_KEY = Math.random().toString(36).slice(2);
  let localLinks = [];
  const PUA = /[-]/g;

  function allWindows(w = window.top, out = []) {
    out.push(w);
    for (let i = 0; i < w.frames.length; i++) allWindows(w.frames[i], out);
    return out;
  }
  const broadcast = (msg) => { for (const w of allWindows()) { try { w.postMessage(msg, ORIGIN); } catch (_) {} } };
  const toTop = (msg) => { try { window.top.postMessage(msg, ORIGIN); } catch (_) {} };
  const requestPalette = () => toTop({ nv: "open-request" });

  function collectLinks() {
    if (!document.body) return [];
    localLinks = [];
    const seen = new Set(), out = [];
    document.querySelectorAll("a[href], a[onclick]").forEach((a) => {
      const text = (a.innerText || a.textContent || "").replace(PUA, "").replace(/\s+/g, " ").trim();
      const href = a.getAttribute("href") || "";
      if (!text || text.length > 80 || /^mailto:/i.test(href) || a.closest("#nv-palette, #nv-cal")) return;
      if (href === "#" && !a.getAttribute("onclick") && !a.closest("#menu")) return;
      const key = text + "|" + href;
      if (seen.has(key)) return;
      seen.add(key);
      localLinks.push(a);
      out.push({ i: localLinks.length - 1, text, inMenu: !!a.closest("#menu") });
    });
    return out;
  }

  addEventListener("message", (e) => {
    if (e.origin !== ORIGIN || !e.data || typeof e.data.nv !== "string") return;
    const m = e.data;
    switch (m.nv) {
      case "open-request": {
        if (!isTop) return;
        const b = document.body;
        if (b && b.tagName === "BODY" && !b.classList.contains("bandeauPage")) window.postMessage({ nv: "render" }, ORIGIN);
        else {
          let best = null, area = 0;
          for (const f of document.querySelectorAll("frame, iframe")) {
            const r = f.getBoundingClientRect();
            if (r.width * r.height > area) { area = r.width * r.height; best = f; }
          }
          best?.contentWindow?.postMessage({ nv: "render" }, ORIGIN);
        }
        break;
      }
      case "render": openPalette(); break;
      case "friends": document.dispatchEvent(new CustomEvent("bp-open-friends")); break;
      case "collect": if (isTop) broadcast({ nv: "collect-fwd", req: m.req }); break;
      case "collect-fwd": { const links = collectLinks(); if (links.length) toTop({ nv: "links", req: m.req, frame: FRAME_KEY, links }); break; }
      case "links": if (isTop && !m.relayed) broadcast({ ...m, relayed: true }); else if (m.relayed) palette?.receive(m); break;
      case "go":
        if (isTop && !m.relayed) broadcast({ ...m, relayed: true });
        else if (m.relayed && m.frame === FRAME_KEY) localLinks[m.i]?.click();
        break;
    }
  });

  addEventListener("keydown", (e) => {
    if (!S.enabled) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault(); e.stopPropagation();
      if (palette) palette.close(); else requestPalette();
    }
  }, true);

  let palette = null;
  const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ARROW = '<svg class="nv-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const CLOCK = '<svg class="nv-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  function openPalette() {
    if (palette || !document.body) return;
    const req = Math.random().toString(36).slice(2);
    const items = [];
    let filtered = [], sel = 0, recents = [];
    safeLocal.get({ recents: [] }).then((v) => { recents = v.recents || []; render(); });
    const mac = /Mac/.test(navigator.platform);
    const wrap = el("div", { id: "nv-palette", role: "dialog", "aria-label": "Recherche" }, `
      <div class="nv-box">
        <div class="nv-q"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="text" class="nv-raw" placeholder="Aller à une page…" autocomplete="off" spellcheck="false"><kbd>Échap</kbd></div>
        <ul role="listbox"></ul>
        <div class="nv-foot"><span>↑↓ naviguer</span><span>↵ ouvrir</span><span style="margin-left:auto">${mac ? "⌘" : "Ctrl"} K</span></div>
      </div>`);
    document.body.appendChild(wrap);
    const input = wrap.querySelector("input"), list = wrap.querySelector("ul");
    input.focus();

    const score = (it, q) => {
      const t = norm(it.text), r = recents.indexOf(it.text);
      if (!q) return (it.inMenu ? 2 : 1) + (r >= 0 ? 10 - r : 0);
      if (t.startsWith(q)) return 100 + (it.inMenu ? 5 : 0);
      const i = t.indexOf(q);
      if (i >= 0) return 60 - i + (it.inMenu ? 5 : 0);
      let j = 0; for (const c of t) if (c === q[j]) j++;
      return j === q.length ? 10 : -1;
    };
    const hl = (text, q) => {
      const i = q ? norm(text).indexOf(q) : -1;
      return i < 0 ? esc(text) : esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + q.length)) + "</mark>" + esc(text.slice(i + q.length));
    };
    function render() {
      const q = norm(input.value.trim());
      filtered = items.map((it) => [score(it, q), it]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, it]) => it);
      sel = Math.min(sel, Math.max(filtered.length - 1, 0));
      if (!items.length) { list.innerHTML = `<div class="nv-empty">Chargement…</div>`; return; }
      if (!filtered.length) { list.innerHTML = `<div class="nv-empty">Aucun résultat pour « ${esc(input.value)} »</div>`; return; }
      list.innerHTML = (!q ? `<div class="nv-label">Pages</div>` : "") + filtered.map((it, i) =>
        `<li role="option" data-i="${i}" aria-selected="${i === sel}">${recents.includes(it.text) && !q ? CLOCK : ARROW}<span>${hl(it.text, q)}</span><span class="nv-s">${it.hint || (it.inMenu ? "Menu" : "Page")}</span></li>`).join("");
    }
    const move = (d) => {
      if (!filtered.length) return;
      sel = (sel + d + filtered.length) % filtered.length;
      list.querySelectorAll("li").forEach((li) => { const on = +li.dataset.i === sel; li.setAttribute("aria-selected", on); if (on) li.scrollIntoView({ block: "nearest" }); });
    };
    const close = () => { wrap.remove(); palette = null; };
    const go = (i) => {
      const it = filtered[i];
      if (!it) return;
      safeLocal.set({ recents: [it.text, ...recents.filter((x) => x !== it.text)].slice(0, 6) });
      if (it.cmd === "results") api.runtime.sendMessage({ type: "bp-open", page: "results.html" });
      else if (it.cmd === "options") api.runtime.sendMessage({ type: "bp-open", page: "options.html" });
      else if (it.cmd === "friends") broadcast({ nv: "friends" });
      else if (it.cmd === "campus") api.runtime.sendMessage({ type: "bp-open", page: "campus.html" + (it.q ? "#q=" + encodeURIComponent(it.q) : "") });
      else toTop({ nv: "go", frame: it.frame, i: it.i });
      close();
    };
    input.addEventListener("input", () => { sel = 0; render(); });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { e.preventDefault(); go(sel); }
    });
    wrap.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) go(+li.dataset.i); else if (!e.target.closest(".nv-box")) close(); });
    list.addEventListener("pointermove", (e) => {
      const li = e.target.closest("li");
      if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; list.querySelectorAll("li").forEach((x) => x.setAttribute("aria-selected", x === li)); }
    });
    // commandes propres à Better PASS
    const CMDS = [
      { text: "Mes résultats", cmd: "results", hint: "Better PASS" },
      { text: "Réglages Better PASS", cmd: "options", hint: "Better PASS" },
      { text: "Mes amis · cours en commun", cmd: "friends", hint: "Agenda" },
      { text: "Plan du campus · ma position et mes salles du jour", cmd: "campus", hint: "Brest" },
      ...["Scolarité", "Sécurité", "Stages", "Fablab", "Restaurant", "Gymnase", "DRIPA", "CARAE", "DELMA", "DEVRE"].map((s) => ({ text: `Où est : ${s}`, cmd: "campus", q: s, hint: "Plan" })),
    ];
    CMDS.forEach((x) => items.push({ ...x, inMenu: true, frame: null }));
    palette = {
      close,
      receive(m) {
        if (m.req !== req) return;
        const known = new Set(items.map((x) => x.text));
        for (const l of m.links) if (!known.has(l.text)) { known.add(l.text); items.push({ ...l, frame: m.frame }); }
        render();
      },
    };
    render();
    toTop({ nv: "collect", req });
  }

  function toast(text) {
    document.getElementById("nv-toast")?.remove();
    const t = el("div", { id: "nv-toast" });
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2500);
  }
})();
