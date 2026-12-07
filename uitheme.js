/* Better PASS — applique le thème choisi (clair / sombre) aux pages de l'extension, sans suivre macOS */
(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const set = (dark, animate) => {
    const go = () => document.documentElement.classList.toggle("dark", !!dark);
    if (animate && document.startViewTransition && document.visibilityState === "visible") document.startViewTransition(go); else go();
  };
  api.storage.local.get({ dark: false }).then((s) => set(s.dark, false));
  api.storage.onChanged.addListener((ch) => { if (ch.dark) set(ch.dark.newValue, true); });
})();
