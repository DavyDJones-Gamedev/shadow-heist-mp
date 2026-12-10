// Shadow Heist website
// - cookie consent banner
// - fullscreen button for the game embed
// - ad slot loader (AdSense is plugged in after approval)
// - forwards ?join=ROOMCODE to the game iframe
(() => {
  // Set this to your AdSense publisher id (e.g. "ca-pub-1234567890123456") once approved.
  const ADSENSE_CLIENT = "";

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

  // ------------------------------------------------ fullscreen
  // Uses the Fullscreen API when the browser supports it (desktop, Android).
  // iPhone Safari and many in-app browsers don't support element fullscreen,
  // so we fall back to an "immersive" mode that hides the page around the game.
  const fullscreen = document.getElementById("fullscreen");
  const stage = document.getElementById("gameStage");
  let immersive = false;
  const setLabel = () => {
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

  // ------------------------------------------------ game embed
  const frame = document.getElementById("gameFrame");
  if (frame) {
    frame.style.display = "block";
    // Share links like /?join=CREW42 open the lobby with the code already filled in.
    const params = new URLSearchParams(location.search);
    const join = params.get("join");
    const autostart = params.get("autostart");
    if (join || autostart) {
      const url = new URL(frame.src, location.origin);
      if (join) url.searchParams.set("join", join);
      if (autostart) url.searchParams.set("autostart", autostart);
      frame.src = url.pathname + url.search;
    }
  }

  // ------------------------------------------------ ad slots
  const consentGiven = saved === "accept";
  const slots = document.querySelectorAll(".ad-slot");
  if (ADSENSE_CLIENT && consentGiven) {
    const s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + ADSENSE_CLIENT;
    document.head.appendChild(s);
    slots.forEach((slot) => {
      const ins = document.createElement("ins");
      ins.className = "adsbygoogle";
      ins.style.display = "block";
      ins.setAttribute("data-ad-client", ADSENSE_CLIENT);
      ins.setAttribute("data-ad-slot", slot.dataset.adSlot || "");
      ins.setAttribute("data-full-width-responsive", "true");
      slot.appendChild(ins);
      slot.classList.add("show");
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
    });
  }
})();
