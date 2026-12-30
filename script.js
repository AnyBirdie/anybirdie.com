"use strict";

const intro = document.querySelector("#intro");
const home = document.querySelector("#home");
const explore = document.querySelector("#explore");
const exploreTheme = document.querySelector("#explore-theme");
const theme = document.querySelector(".appearance input");
const themeColor = document.querySelector('meta[name="theme-color"]');
const statusText = document.querySelector("#status");
const buttons = [...document.querySelectorAll("[data-route]")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const supportSteps = ["Getting things ready…", "Preparing your chat…"];

let active;
let sequence = 0;
let lastChoice;

function setTheme(dark) {
  theme.checked = dark;
  exploreTheme.checked = dark;
  home.classList.toggle("light", !dark);
  explore.classList.toggle("light", !dark);
  themeColor.content = dark || !(home.classList.contains("visible") || explore.classList.contains("visible")) ? "#000000" : "#ffffff";
}

exploreTheme.addEventListener("change", () => {
  theme.checked = exploreTheme.checked;
  theme.dispatchEvent(new Event("change"));
});

theme.addEventListener("change", () => {
  setTheme(theme.checked);
  try { localStorage.setItem("anybirdie-theme", theme.checked ? "dark" : "light"); }
  catch { /* Storage can be unavailable when opening the standalone file. */ }
});

async function showHome() {
  const id = ++sequence;
  if (!explore.hidden) {
    explore.querySelector("dialog[open]")?.close();
    explore.classList.remove("visible");
    explore.inert = true;
    await Promise.allSettled(explore.getAnimations().map(a => a.finished));
    if (id !== sequence) return;
    explore.hidden = true;
  }
  intro.hidden = true;
  home.hidden = false;
  home.inert = false;
  home.classList.remove("busy");
  if (active) {
    active.classList.remove("pending");
    active.querySelector(".label").textContent = active.dataset.title;
    active = null;
  }
  statusText.textContent = "";
  document.title = "AnyBirdie";
  // Start the return transition from black even when the view was hidden.
  home.getBoundingClientRect();
  home.classList.add("visible");
  setTheme(theme.checked);
  showAnnouncement();
  lastChoice?.focus({ preventScroll: true });
}

function showDestination(button) {
  const id = ++sequence;
  intro.hidden = true;
  home.classList.remove("visible");
  home.inert = true;
  themeColor.content = "#000000";
  document.title = button.dataset.title + " · AnyBirdie";
  Promise.allSettled(home.getAnimations().map(a => a.finished)).then(() => {
    if (id !== sequence) return;
    home.hidden = true;
    if (button.dataset.route === "discover") {
      explore.hidden = false;
      explore.inert = false;
      explore.scrollTop = 0;
      explore.getBoundingClientRect();
      explore.classList.add("visible");
      setTheme(theme.checked);
      explore.focus({ preventScroll: true });
    }
  });
  statusText.textContent = button.dataset.route === "discover" ? "Discover AnyBirdie" : "Blank preview. Go back to return to AnyBirdie.";
}

async function welcome() {
  const id = ++sequence;
  const content = intro.querySelector(".intro-content");
  const word = content.querySelector("img");
  await word.decode().catch(() => {}); // Allow the alt text to appear if the SVG fails.
  if (id !== sequence) return;

  const still = reduced.matches;
  const fade = content.animate([
    { opacity: 0, easing: "ease-out" }, { opacity: 1, offset: .11 },
    { opacity: 1, offset: .87, easing: "ease-in" }, { opacity: 0 }
  ], { duration: still ? 2500 : 4400, fill: "both" });
  if (!still) {
    // Each stop falls in the gap between letters of the original outlined wordmark.
    const stops = [0, 15.1, 27.5, 40.5, 55.2, 59.9, 68.6, 81.4, 86.2, 100];
    const typing = { delay: 360, duration: 990, fill: "backwards" };
    word.animate(stops.map(x => ({
      clipPath: `inset(0 ${100 - x}% 0 0)`, easing: "step-end"
    })), typing);
    const caret = content.querySelector(".caret");
    caret.animate(stops.map(x => ({ left: x + "%", easing: "step-end" })), {
      ...typing, fill: "forwards"
    });
    caret.animate([
      { opacity: 0 }, { opacity: 1, offset: .09 },
      { opacity: 1, offset: .82 }, { opacity: 0 }
    ], { delay: typing.delay, duration: typing.duration + 320 });
    content.querySelector(".intro-message").animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 480, delay: typing.delay + typing.duration + 120, fill: "backwards" }
    );
  }
  await fade.finished;
  if (id === sequence) showHome();
}

async function prepareSupport(button) {
  const id = ++sequence;
  const label = button.querySelector(".label");
  home.classList.add("busy");
  button.classList.add("pending");
  for (const message of supportSteps) {
    const duration = reduced.matches ? 60 : 140;
    await label.animate([{ opacity: 1 }, { opacity: 0 }], { duration }).finished;
    if (id !== sequence) return;
    label.textContent = statusText.textContent = message;
    label.animate([{ opacity: 0 }, { opacity: 1 }], { duration });
    await pause(reduced.matches ? 620 : 900);
    if (id !== sequence) return;
  }

  navigate(button);
}

function navigate(button) {
  history.pushState({ fromEntrance: true }, "", "#" + button.dataset.route);
  showDestination(button);
}

function renderLocation() {
  const target = buttons.find(button => location.hash === "#" + button.dataset.route);
  if (target) showDestination(target);
  else if (!intro.hidden) welcome();
  else showHome();
}

for (const button of buttons) {
  button.dataset.title = button.querySelector(".label").textContent;
  button.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (active || home.inert) return;
    lastChoice = active = button;
    home.inert = true;
    if (button.dataset.route === "support") prepareSupport(button);
    else navigate(button);
  });
}

intro.addEventListener("click", showHome);
window.addEventListener("popstate", renderLocation);
window.addEventListener("keydown", event => {
  if (explore.querySelector("dialog[open]")) return;
  if (!intro.hidden && ["Enter", " ", "Escape", "Tab"].includes(event.key)) {
    if (event.key !== "Tab") event.preventDefault();
    showHome();
  } else if (event.key === "Escape" && location.hash !== "#sessions") {
    if (location.hash && history.state?.fromEntrance) history.back();
    else if (home.hidden || location.hash) {
      history.replaceState(null, "", location.pathname + location.search);
      showHome();
    } else if (active) showHome();
  }
});

let darkMode = true;
try { darkMode = localStorage.getItem("anybirdie-theme") !== "light"; }
catch { /* Use black by default. */ }
setTheme(darkMode);
renderLocation();
