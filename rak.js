/* Better PASS — menu du RAK dans l'agenda : une tuile dans la pause de midi, le détail midi et soir en un clic. */
(() => {
  "use strict";
  if (!/\/eplug\/agenda\/agenda\.asp/i.test(location.pathname) && !window.__nvTestAgenda) return;
  const NV = globalThis.NV, B = globalThis.BP;
  if (!NV || !B) return;
  const { esc, ymd, parseYmd, cap, DAYS, DAYS_LONG, MONTHS, nowMin } = B;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const SITE = "https://hub.imt-atlantique.fr/rak/";
  const C = "#e0794f";
  let hours = { lunch: [690, 795], dinner: [1140, 1200] }; // relu sur la page « Horaires » du RAK
  const hh = (m) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`.replace(/h00$/, "h");

  const weeks = new Map();
  const monday = (d) => { const m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(m); };
  function menuWeek(date) {
    const k = monday(parseYmd(date));
    if (!weeks.has(k)) {
      const p = NV.api.runtime.sendMessage({ type: "bp-rak", date }).then((r) => { if (r && r.hours) hours = r.hours; return r && r.ok ? r.week : null; }, () => null);
      weeks.set(k, p);
      p.then((w) => { if (!w) setTimeout(() => weeks.delete(k), 60000); });
    }
    return weeks.get(k);
  }
  const menuDay = (date) => menuWeek(date).then((w) => (w && w.days[date]) || null);

  const label = (it) => (it.veg ? "Végé" : /^plat\s*(\d)/i.test(it.k) ? "Plat " + it.k.match(/\d/)[0] : /^entr/i.test(it.k) ? "Entrée" : /^accomp/i.test(it.k) ? "Avec" : it.k);
  // pictogramme par type de plat, d'après les mots du nom : marche aussi pour les plats jamais vus
  const PICS = [
    [/soupe|veloute|potage|creme de|bouillon|gaspacho|gazpacho|minestrone|bouillabaisse|bisque/, "🥣"],
    [/pizza|flammek|tarte flamb/, "🍕"], [/sushi|maki|california/, "🍣"], [/ramen|pho\b|bo bun|pad tha|nouilles|udon|soba/, "🍜"],
    [/paella/, "🥘"], [/moussaka|aubergine|parmigiana/, "🍆"],
    [/lasagne|spaghet|\bpates?\b|penne|tagliatel|tortell|cappellet|cannellon|ravio|gnocchi|coquillette|macaroni|mac (and|&) cheese|carbonara|bolognaise|fusilli|linguine/, "🍝"],
    [/fondue (savoyarde|au fromage|de fromage)|raclette|welsh/, "🧀"],
    [/tartiflette|parmentier|hachis|gratin|pommes? de terre|puree|patate|rosti/, "🥔"],
    [/couscous|semoule|boulgour|quinoa|taboule/, "🌾"],
    [/chili (con|sin|veg|au|de)|curry|colombo|tandoori|tikka|korma|biryani|butter chicken|tajine|rougail|goulash|massala|masala|dahl?\b|mafe|yassa/, "🍛"],
    [/cassoulet|pot-au-feu|pot au feu|navarin|bourguignon|daube|ragout|stroganoff|potee|blanquette|choucroute|petit sale|bibimbap/, "🍲"],
    [/encornet|calam|seiche|poulpe/, "🦑"], [/fish|acras|beignets? de (poisson|crevette)|crevette|gambas|scampi/, "🍤"], [/crabe|moule|fruits de mer|coquille st|saint-jacques/, "🦀"],
    [/kebab|fajita|wrap|burrito|gyros|kefta|shawarma/, "🌯"], [/tacos?\b|enchilada|quesadilla|nachos/, "🌮"],
    [/\bnems?\b|samoussa|samosa|brick|rouleau|dim sum|gyoza|bao\b/, "🥟"], [/panini|croque|sandwich|hot.?dog|bagel|club/, "🥪"],
    [/burger|steak hache|rissolette|cordon bleu|nuggets/, "🍔"], [/crepe|galette (bretonne|complete|de sarrasin|saucisse)|pancake/, "🥞"],
    [/quiche|tarte|tourte|feuillete|friand|pastilla/, "🥧"], [/omelette|(^|\s)oeufs?\b|frittata|tortilla/, "🍳"],
    [/(steak|galette|hache|emince|boulette|nuggets?)s? (de |d.)?(soja|tofu)|tofu|seitan|tempeh|falafel|vegetal|veggie|sin carne/, "🥦"],
    [/poisson|colin|dorade|merlu|limande|merlan|eglefin|morue|brandade|thon|saumon|cabillaud|\blieu\b|truite|sardine|maquereau|brochet|sole|bar\b|tilapia|poke/, "🐟"],
    [/brochette|chich|souvlaki/, "🍢"], [/saucisse|merguez|chipolata|boudin|knack|andouillette|diots?\b/, "🌭"],
    [/poulet|chicken|dinde|volaille|pintade|canard|magret|caille|jambonn?ette|pilons|manchons|sot-l|nuggets/, "🍗"],
    [/b(oe|œ)uf|steak|rosbeef|rosbif|bavette|entrecote|veau|agneau|gigot|mouton|lapin|paupiette|osso|porc|jambon|roti|cote|lard|filet mignon|carpaccio|tartare|boulettes?|keftas?/, "🍖"],
    [/riz|risotto/, "🍚"], [/frite/, "🍟"], [/salade|crudit|cesar/, "🥗"], [/fromage|cheddar|comte|mozzarella|chevre/, "🧀"],
    [/legume|brocoli|haricot|carotte|epinard|chou|courgette|poivron|champignon|ratatouille|poelee|petits?.pois|lentille|pois|\bble\b|endive|poireau|farci|boul/, "🥦"],
  ];
  const norm = (v) => v.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const HUES = { "🥣": 35, "🍕": 15, "🍝": 40, "🥔": 45, "🌾": 50, "🍛": 30, "🍤": 25, "🦀": 5, "🌯": 30, "🥟": 38, "🥪": 35, "🍔": 20, "🥞": 42, "🥧": 40, "🍳": 50, "🐟": 210, "🍢": 18, "🌭": 12, "🍗": 28, "🍖": 10, "🍣": 5, "🍜": 35, "🥘": 30, "🍆": 270, "🍲": 25, "🦑": 330, "🌮": 40, "🍚": 60, "🍟": 48, "🥗": 120, "🧀": 52, "🥦": 135 };
  const hue = (e) => HUES[e] ?? 30;
  const pic = (it) => (PICS.find(([re]) => re.test(norm(it.v.split(/\s+[–-]\s+/)[0]))) || [0, it.veg ? "🥦" : "🍽️"])[1];
  const mains = (meal) => (meal || []).filter((it) => /^plat/i.test(it.k) || it.veg);
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17"/></svg>';
  const LEAF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19c3-4 6-6.5 10-8.5"/></svg>';

  document.addEventListener("bp-agenda-ready", () => {
    const A = NV.agenda;
    addButton(A);
    A.on("render", tiles);
  });

  function addButton(A) {
    const tools = $(".bp-tools", A.root);
    if (!tools || $(".bp-rak-btn", tools)) return;
    const b = NV.el("button", { class: "nv-raw bp-btn bp-rak-btn", title: "Menu du RAK  M" }, `${ICON}<span>RAK</span>`);
    b.addEventListener("click", () => openRak(defaultDay(), b));
    tools.insertBefore(b, $(".bp-friends-btn", tools) || $('[data-act="ics"]', tools));
    addEventListener("keydown", (ev) => {
      if (ev.key.toLowerCase() !== "m" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.target.closest && ev.target.closest("input, select, textarea, [contenteditable]")) return;
      if ($("#bp-drawer") || $("#nv-palette")) return;
      openRak(defaultDay(), b);
    });
  }

  function defaultDay() {
    const s = NV.agenda.state, today = new Date();
    const dates = s && s.mode === "week" ? s.data.days.map((d) => d.date) : [];
    if (!dates.length || dates.includes(ymd(today))) {
      const d = new Date(today);
      if (nowMin() > 21 * 60) d.setDate(d.getDate() + 1);
      while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1);
      return ymd(d);
    }
    return dates.find((x) => ![0, 6].includes(parseYmd(x).getDay())) || dates[0];
  }

  /* Tuile dans le créneau libre de midi de chaque jour */
  function tiles(state) {
    if (state.mode !== "week") return;
    const root = NV.agenda.root, start = state.range.start * 60;
    const days = state.data.days.filter((d) => ![0, 6].includes(parseYmd(d.date).getDay()));
    if (!days.length) return;
    menuWeek(days[0].date).then((w) => {
      if (!w || NV.agenda.state !== state) return;
      for (const d of days) {
        const menu = w.days[d.date], col = $(`.bp-col[data-day="${d.date}"]`, root);
        if (!menu || !col || $(".bp-rak-tile", col)) continue;
        for (const key of ["lunch", "dinner"]) {
          const win = hours[key];
          if (!menu[key] || win[0] + 30 > state.range.end * 60) continue;
          const gap = freeGap(d.events, [win[0] - 15, Math.min(win[1], state.range.end * 60)]);
          if (!gap) continue;
          const h = (gap[1] - gap[0]) / 60, list = mains(menu[key]);
          const t = NV.el("button", {
            class: `nv-raw bp-rak-tile${h < 0.9 ? " is-short" : ""}`, title: `Menu du RAK · ${key === "lunch" ? "midi" : "soir"} · ouvert de ${hh(win[0])} à ${hh(win[1])}`,
            style: `top:calc(${(gap[0] - start) / 60} * var(--hh) + 2px);height:calc(${h} * var(--hh) - 5px)`,
          }, `<span class="bp-rak-k">${ICON}RAK<span class="bp-rak-mini">${list.map((it) => pic(it)).join("")}</span></span>${list.map((it) => `<span class="bp-rak-l${it.veg ? " is-veg" : ""}"><i class="bp-rak-e" aria-hidden="true">${pic(it)}</i>${esc(it.v.split(/\s+[–-]\s+/)[0])}</span>`).join("")}`);
          t.addEventListener("click", () => openRak(d.date, t));
          col.appendChild(t);
          const ls = $$(".bp-rak-l", t);
          while (ls.length && t.scrollHeight > t.clientHeight + 1) ls.pop().remove();
          if (!$(".bp-rak-l", t)) t.classList.add("is-mini");
        }
      }
    });
  }
  function freeGap(evs, [from, to]) {
    let best = null, cur = from;
    const busy = evs.filter((e) => e.end > from && e.start < to).sort((a, b) => a.start - b.start);
    for (const e of [...busy, { start: to, end: to }]) {
      if (Math.min(e.start, to) - cur >= 30 && (!best || Math.min(e.start, to) - cur > best[1] - best[0])) best = [cur, Math.min(e.start, to)];
      cur = Math.max(cur, e.end);
    }
    return best;
  }

  /* Panneau : menu du jour, midi et soir, avec les autres jours de la semaine */
  async function openRak(date, from) {
    const A = NV.agenda;
    $("#bp-drawer")?.remove(); $("#bp-scrim")?.remove();
    const scrim = NV.el("div", { id: "bp-scrim" });
    const dr = NV.el("aside", { id: "bp-drawer", class: "bp-rak", role: "dialog", "aria-label": "Menu du RAK", style: `--c:${C}` }, `
      <div class="bp-d-top"><span class="bp-d-kind"><i></i>Menu du RAK</span><button class="nv-raw bp-btn bp-icon bp-ghost" data-close title="Fermer  Échap">${A.ICON.x}</button></div>
      <div class="bp-d-body"><h2></h2><div class="bp-rak-days" role="tablist"></div><div class="bp-rak-meals"><i class="bp-skel"></i><i class="bp-skel" style="width:60%"></i><i class="bp-skel" style="width:70%"></i></div>
        <a class="bp-rak-site" href="${SITE}" target="_blank" rel="noopener">Site du RAK ↗</a></div>`);
    document.body.append(scrim, dr);
    const close = () => A.closeDrawer();
    scrim.addEventListener("click", close);
    $("[data-close]", dr).addEventListener("click", close);
    const show = async (day) => {
      const d = parseYmd(day);
      $("h2", dr).textContent = cap(`${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`);
      const w = await menuWeek(day);
      if (!dr.isConnected) return;
      const box = $(".bp-rak-meals", dr), tabs = $(".bp-rak-days", dr);
      const list = w ? Object.keys(w.days).sort() : [];
      tabs.innerHTML = list.map((k) => { const x = parseYmd(k); return `<button class="nv-raw${k === ymd(new Date()) ? " is-today" : ""}" role="tab" data-day="${k}" aria-selected="${k === day}"><span>${DAYS[x.getDay()]}</span><b>${x.getDate()}</b><i aria-hidden="true">${(() => { const l = w.days[k].lunch; const p = l && mains(l)[0]; return p ? pic(p) : ""; })()}</i></button>`; }).join("");
      const m = w && w.days[day];
      if (!m) {
        box.innerHTML = `<p class="bp-rak-none">${w ? "Pas de menu publié pour ce jour." : "Menu introuvable : le RAK n'a peut-être pas encore publié celui de cette semaine."}</p>`;
        return;
      }
      const evening = day === ymd(new Date()) && nowMin() >= hours.lunch[1];
      const now = day === ymd(new Date());
      const meal = (key, title, ico) => {
        const items = m[key];
        if (!items) return "";
        const isNow = now && (key === "dinner") === evening, [o, c] = hours[key], t = nowMin();
        const status = !now ? "" : t < o ? (o - t <= 120 ? `Ouvre dans ${o - t >= 60 ? hh(o - t).replace(/^(\d+)h$/, "$1 h") : (o - t) + " min"}` : `Ouvre à ${hh(o)}`) : t < c ? `Ouvert · ferme dans ${c - t} min` : "Fermé";
        const starter = items.filter((it) => /^entr/i.test(it.k)), sides = items.filter((it) => /^accomp/i.test(it.k));
        const dishes = items.filter((it) => !starter.includes(it) && !sides.includes(it));
        const row = (it) => `<li class="bp-rak-dish${it.veg ? " is-veg" : ""}"><span class="bp-rak-ic" style="--h:${hue(pic(it))}" aria-hidden="true">${pic(it)}</span><span class="bp-rak-dt"><small>${it.veg ? `${LEAF}Végétarien` : esc(label(it))}</small><b>${esc(it.v.split(/\s+[–-]\s+/)[0])}</b>${/\s[–-]\s/.test(it.v) ? `<span class="bp-rak-sauce">${esc(it.v.split(/\s+[–-]\s+/).slice(1).join(" · "))}</span>` : ""}</span></li>`;
        return `<section class="bp-rak-meal${isNow ? " is-now" : ""}">
          <h3><span>${ico}</span>${title}<small>${hh(o)} – ${hh(c)}</small>${status ? `<em class="${t >= o && t < c ? "is-open" : t >= c ? "is-closed" : ""}">${status}</em>` : ""}</h3>
          ${starter.map((it) => `<p class="bp-rak-starter"><span aria-hidden="true">${pic(it)}</span>${esc(it.v)}</p>`).join("")}
          <ul>${dishes.map(row).join("")}</ul>
          ${sides.length ? `<p class="bp-rak-sides"><span>Avec</span>${sides.flatMap((it) => it.v.split(/\s+et\s+|,\s*|\s+[–-]\s+/)).filter(Boolean).map((x) => `<i>${esc(x.trim())}</i>`).join("")}</p>` : ""}
        </section>`;
      };
      box.innerHTML = evening ? meal("dinner", "Soir", "🌙") + meal("lunch", "Midi", "☀️") : meal("lunch", "Midi", "☀️") + meal("dinner", "Soir", "🌙");
    };
    $(".bp-rak-days", dr).addEventListener("click", (ev) => { const b = ev.target.closest("[data-day]"); if (b) show(b.dataset.day); });
    show(date);
  }
})();
