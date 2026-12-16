// Service Worker registrieren: App-Shell offline faehig (nur same-origin).
// Wetter-APIs bleiben bewusst ungecacht (siehe sw.js) — Live-Werte vor Cache.
// Ausgelagert aus index.html, damit die CSP (script-src 'self') greift —
// ein Inline-Script wuerde blockiert und der Worker nie registriert.
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
