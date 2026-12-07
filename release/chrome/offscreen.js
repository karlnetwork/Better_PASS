browser.runtime.onMessage.addListener((m) => {
  if (!m || m.type !== "bp-parse") return;
  return Promise.resolve(globalThis.BP.readPage(new DOMParser().parseFromString(m.html, "text/html")));
});
