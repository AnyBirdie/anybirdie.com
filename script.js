"use strict";

const intro = document.querySelector("#intro");
const home = document.querySelector("#home");
const explore = document.querySelector("#explore");
const chat = document.querySelector("#chat");
const destinations = { discover: explore, support: chat };
const views = [home, explore, chat];
const theme = home.querySelector(".appearance input");
const switches = document.querySelectorAll(".appearance input");
const themeColor = document.querySelector('meta[name="theme-color"]');
const statusText = document.querySelector("#status");
const buttons = [...document.querySelectorAll("[data-route]")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

let sequence = 0;
let lastChoice;

function setTheme(dark) {
  for (const input of switches) input.checked = dark;
  for (const view of views) view.classList.toggle("light", !dark);
  themeColor.content = dark || !views.some(view => view.classList.contains("visible")) ? "#000000" : "#ffffff";
}

for (const input of switches) input.addEventListener("change", () => {
  setTheme(input.checked);
  try { localStorage.setItem("anybirdie-theme", theme.checked ? "dark" : "light"); }
  catch { /* Storage can be unavailable when opening the standalone file. */ }
});

async function switchView(target) {
  const id = ++sequence;
  intro.hidden = true;
  const leaving = views.filter(view => view !== target && !view.hidden);
  if (leaving.length) {
    themeColor.content = "#000000";
    for (const view of leaving) {
      view.querySelector("dialog[open]")?.close();
      view.classList.remove("visible");
      view.inert = true;
    }
    await Promise.allSettled(leaving.flatMap(view => view.getAnimations().map(a => a.finished)));
    if (id !== sequence) return false;
    for (const view of leaving) view.hidden = true;
  }
  target.hidden = false;
  target.inert = false;
  if (target === explore) explore.scrollTop = history.state?.discoverReturn?.top ?? 0;
  target.getBoundingClientRect();
  target.classList.add("visible");
  setTheme(theme.checked);
  return true;
}

async function showHome() {
  if (!await switchView(home)) return;
  statusText.textContent = "";
  document.title = "AnyBirdie";
  showAnnouncement();
  lastChoice?.focus({ preventScroll: true });
}

async function showDestination(button) {
  const target = destinations[button.dataset.route];
  if (!await switchView(target)) return false;
  document.title = button.dataset.title + " · AnyBirdie";
  if (target === chat) {
    document.querySelector("#leave-chat").setAttribute("aria-label", "Back to " + (history.state?.fromDiscover || "AnyBirdie"));
  }
  const returnButton = target === explore && history.state?.discoverReturn
    ? document.getElementById(history.state.discoverReturn.button) : null;
  (returnButton || target).focus({ preventScroll: true });
  statusText.textContent = button.dataset.title;
  return true;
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

function navigate(button, state = { fromEntrance: true }) {
  history.pushState(state, "", "#" + button.dataset.route);
  return showDestination(button);
}

function renderLocation() {
  const target = buttons.find(button => location.hash === "#" + button.dataset.route);
  if (target) showDestination(target);
  else if (!intro.hidden && location.hash !== "#my-bookings") welcome();
  else showHome();
}

for (const button of buttons) {
  button.dataset.title = button.querySelector(".label").textContent;
  button.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (home.inert) return;
    lastChoice = button;
    navigate(button);
  });
}

function leaveDestination() {
  if (history.state?.fromEntrance || history.state?.fromDiscover) return history.back();
  history.replaceState(null, "", location.pathname + location.search);
  showHome();
}
document.querySelector("#leave-chat").onclick = leaveDestination;
document.querySelector("#leave-discover").onclick = leaveDestination;
intro.addEventListener("click", showHome);
window.addEventListener("popstate", renderLocation);
window.addEventListener("keydown", event => {
  if (document.querySelector("dialog[open]")) return;
  if (!intro.hidden && ["Enter", " ", "Escape", "Tab"].includes(event.key)) {
    if (event.key !== "Tab") event.preventDefault();
    showHome();
  } else if (event.key === "Escape" && location.hash && location.hash !== "#sessions") leaveDestination();
});

let darkMode = true;
try { darkMode = localStorage.getItem("anybirdie-theme") !== "light"; }
catch { /* Use black by default. */ }
setTheme(darkMode);
renderLocation();
