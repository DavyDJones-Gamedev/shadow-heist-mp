// Port Hallow Heist website
// - cookie consent banner
// - lazy game loading (click to play) + fullscreen with immersive fallback
// - ad slot loader (AdSense is plugged in after approval)
// - forwards ?join=ROOMCODE to the game iframe
(() => {
  // AdSense publisher id (the adsbygoogle.js loader is in each page's <head>).
  const ADSENSE_CLIENT = "ca-pub-7080529979137775";

  // ------------------------------------------------ cookie consent
  const KEY = "sh-consent";
  const banner = document.getElementById("consent");
  const saved = (() => { try { return localStorage.getItem(KEY); } catch (_) { return null; } })();
  if (banner && !saved) banner.hidden = false;
  const store = (v) => { try { localStorage.setItem(KEY, v); } catch (_) {} if (banner) banner.hidden = true; };
  const accept = document.getElementById("consent-accept");
  const decline = document.getElementById("consent-decline");
  if (accept) accept.addEventListener("click", () => store("accept"));
  if (decline) decline.addEventListener("click", () => store("decline"));

  // ------------------------------------------------ game embed (lazy)
  const frame = document.getElementById("gameFrame");
  const playBtn = document.getElementById("playBtn");

  function loadGame() {
    if (!frame || frame.dataset.loaded) return;
    const url = new URL(frame.dataset.src || "/game/index.html", location.origin);
    // Share links like /?join=CREW42 open the lobby with the code already filled in.
    const params = new URLSearchParams(location.search);
    const join = params.get("join");
    const autostart = params.get("autostart");
    if (join) url.searchParams.set("join", join);
    if (autostart) url.searchParams.set("autostart", autostart);
    frame.src = url.pathname + url.search;
    frame.dataset.loaded = "1";
    frame.style.display = "block";
    if (playBtn) playBtn.style.display = "none";
  }
  if (playBtn) playBtn.addEventListener("click", loadGame);
  // Deep links jump straight into the game.
  if (frame && new URLSearchParams(location.search).get("join")) loadGame();

  // ------------------------------------------------ fullscreen
  // Uses the Fullscreen API when the browser supports it (desktop, Android).
  // iPhone Safari and many in-app browsers don't support element fullscreen,
  // so we fall back to an "immersive" mode that fills the page with the game.
  const fullscreen = document.getElementById("fullscreen");
  const stage = document.getElementById("gameStage");
  let immersive = false;
  const setLabel = () => {
    if (!fullscreen) return;
    const on = !!document.fullscreenElement || immersive;
    fullscreen.textContent = on ? "✕ EXIT FULLSCREEN" : "⛶ FULLSCREEN";
  };
  const setImmersive = (on) => {
    immersive = on;
    document.body.classList.toggle("immersive", on);
    if (on) window.scrollTo(0, 0);
    setLabel();
  };
  if (fullscreen && stage) {
    const canUseFsApi = !!(stage.requestFullscreen && document.fullscreenEnabled);
    fullscreen.addEventListener("click", async () => {
      if (document.fullscreenElement) {
        try { await document.exitFullscreen(); } catch (_) {}
        return;
      }
      if (immersive) { setImmersive(false); return; }
      loadGame();
      if (canUseFsApi) {
        try {
          await stage.requestFullscreen();
          try { if (screen.orientation && matchMedia("(pointer: coarse)").matches) await screen.orientation.lock("landscape"); } catch (_) {}
          return;
        } catch (_) { /* fall through to immersive mode */ }
      }
      setImmersive(true);
    });
    document.addEventListener("fullscreenchange", () => setLabel());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && immersive) setImmersive(false);
    });
  }

  // ------------------------------------------------ ad slots
  const consentGiven = saved === "accept";
  const slots = document.querySelectorAll(".ad-slot");
  if (ADSENSE_CLIENT && consentGiven) {
    slots.forEach((slot) => {
      const unit = slot.dataset.adSlot || "";
      // A real numeric ad unit id is required - placeholders like "top" are skipped.
      if (!/^\d+$/.test(unit)) return;
      const w = parseInt(slot.dataset.adWidth || "0", 10);
      const h = parseInt(slot.dataset.adHeight || "0", 10);
      // fixed-size units would overflow narrow (phone) screens - skip them there
      if (w && window.innerWidth < w + 24) return;
      const ins = document.createElement("ins");
      ins.className = "adsbygoogle";
      if (w && h) {
        ins.style.display = "inline-block";
        ins.style.width = w + "px";
        ins.style.height = h + "px";
      } else {
        ins.style.display = "block";
        ins.setAttribute("data-full-width-responsive", "true");
      }
      ins.setAttribute("data-ad-client", ADSENSE_CLIENT);
      ins.setAttribute("data-ad-slot", unit);
      slot.appendChild(ins);
      slot.classList.add("show");
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
    });
  }
})();
