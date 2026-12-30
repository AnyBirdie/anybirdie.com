"use strict";

const intro = document.querySelector("#intro");
const home = document.querySelector("#home");
const theme = document.querySelector(".appearance input");
const themeColor = document.querySelector('meta[name="theme-color"]');
const statusText = document.querySelector("#status");
const buttons = [...document.querySelectorAll("[data-route]")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const messages = {
  booking: ["Getting your bay ready…", "Preparing the tees…"],
  discover: ["Getting the clubs ready…", "Cleaning the driver…"],
  support: ["Getting things ready…", "Preparing your chat…"]
};

let active;
let sequence = 0;
let lastChoice;

function setTheme(dark) {
  theme.checked = dark;
  home.classList.toggle("light", !dark);
  themeColor.content = dark || !home.classList.contains("visible") ? "#000000" : "#ffffff";
}

theme.addEventListener("change", () => {
  setTheme(theme.checked);
  try { localStorage.setItem("anybirdie-theme", theme.checked ? "dark" : "light"); }
  catch { /* Storage can be unavailable when opening the standalone file. */ }
});

function showHome() {
  sequence++;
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
  lastChoice?.focus({ preventScroll: true });
}

function showDestination(button) {
  sequence++;
  intro.hidden = true;
  home.classList.remove("visible");
  home.hidden = true;
  home.inert = true;
  themeColor.content = "#000000";
  document.title = button.dataset.title + " · AnyBirdie";
  statusText.textContent = "Blank preview. Go back to return to AnyBirdie.";
}

async function welcome() {
  const id = ++sequence;
  const duration = reduced.matches ? 850 : 2000;
  const content = intro.querySelector(".intro-content");
  const fade = content.animate([
    { opacity: 0 }, { opacity: 1, offset: .3 },
    { opacity: 1, offset: .76 }, { opacity: 0 }
  ], { duration, delay: reduced.matches ? 0 : 100, easing: "ease-in-out", fill: "both" });
  if (!reduced.matches) {
    intro.querySelector("p").animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 450, delay: 420, fill: "backwards" }
    );
  }
  await fade.finished;
  if (id === sequence) showHome();
}

async function choose(button) {
  if (active || home.inert) return;
  const id = ++sequence;
  const route = button.dataset.route;
  const label = button.querySelector(".label");
  lastChoice = active = button;
  home.inert = true;
  home.classList.add("busy");
  button.classList.add("pending");

  for (const message of messages[route]) {
    const duration = reduced.matches ? 60 : 140;
    await label.animate([{ opacity: 1 }, { opacity: 0 }], { duration }).finished;
    if (id !== sequence) return;
    label.textContent = statusText.textContent = message;
    label.animate([{ opacity: 0 }, { opacity: 1 }], { duration });
    await pause(reduced.matches ? 620 : 900);
    if (id !== sequence) return;
  }

  home.classList.remove("visible");
  themeColor.content = "#000000";
  await Promise.all(home.getAnimations().map(animation => animation.finished.catch(() => {})));
  if (id !== sequence) return;

  // Each future destination currently has an intentionally empty black view.
  history.pushState({ fromEntrance: true }, "", "#" + route);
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
  button.addEventListener("click", () => choose(button));
}

intro.addEventListener("click", showHome);
window.addEventListener("popstate", renderLocation);
window.addEventListener("keydown", event => {
  if (!intro.hidden && ["Enter", " ", "Escape", "Tab"].includes(event.key)) {
    if (event.key !== "Tab") event.preventDefault();
    showHome();
  } else if (event.key === "Escape") {
    if (home.hidden && history.state?.fromEntrance) history.back();
    else if (home.hidden) {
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
