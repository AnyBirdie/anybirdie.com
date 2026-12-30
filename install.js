"use strict";

const showAnnouncement = (() => {
  const banner = document.querySelector("#announcement");
  const help = document.querySelector("#install-help");
  let shown = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  let promptEvent, timer;

  function dismiss() {
    clearTimeout(timer);
    if (banner.hidden || banner.inert) return;
    banner.inert = true;
    banner.animate([{ opacity: 1 }, { opacity: 0 }], 200).finished.then(() => {
      banner.hidden = true;
    });
  }

  window.addEventListener("beforeinstallprompt", event => {
    if (shown && (banner.hidden || banner.inert)) return;
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => {
    shown = true;
    promptEvent = null;
    dismiss();
    help.close();
  });

  function instructions() {
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) {
      return "In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add.";
    }
    if (/Android/.test(ua)) {
      return "Open the browser menu and tap Add to Home screen or Install app. Confirm the installation. If neither option appears, open this page in Chrome.";
    }
    if (/Macintosh/.test(ua) && /Version\/.+Safari/.test(ua)) {
      return "In Safari, choose File, then Add to Dock. Select Add to finish.";
    }
    return "In Chrome or Edge, select the install icon in the address bar. You can also open the browser menu and look for Install page as app or Apps.";
  }

  document.querySelector("#dismiss-announcement").onclick = dismiss;
  document.querySelector("#install-app").onclick = async () => {
    dismiss();
    if (promptEvent) {
      const event = promptEvent;
      promptEvent = null;
      try {
        await event.prompt();
        return;
      } catch { /* A browser can withdraw its prompt before the tap. */ }
    }
    const text = help.querySelector("p");
    text.textContent = instructions();
    if (location.protocol === "file:") {
      const site = document.createElement("a");
      site.href = "https://anybirdie.github.io/anybirdie.com/";
      site.textContent = "Open the live site";
      text.prepend(site, " to install AnyBirdie. ");
    }
    help.showModal();
  };

  return () => {
    if (shown) return;
    shown = true;
    banner.hidden = false;
    timer = setTimeout(dismiss, 10000);
  };
})();
