/* Better PASS — compatibilité Chrome : espace de noms browser.* et réponses par promesse. */
(() => {
  "use strict";
  if (typeof browser !== "undefined" || typeof chrome === "undefined") return;
  const ev = chrome.runtime.onMessage, add = ev.addListener.bind(ev);
  ev.addListener = (fn) => add((m, sender, send) => {
    const r = fn(m, sender, send);
    if (!r || typeof r.then !== "function") return r === true;
    r.then(send, (e) => send({ ok: false, error: String(e) }));
    return true;
  });
  globalThis.browser = chrome;
})();
