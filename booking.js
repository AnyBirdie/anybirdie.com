"use strict";

// Only the availability service knows how each bay is scheduled.
const availabilityEndpoint = document.querySelector('meta[name="availability-api"]').content;
const preview = !availabilityEndpoint;

const get = selector => document.querySelector(selector);
const space = get(".booking-space");
const calendar = get(".calendar");
const loading = get(".loading");
const venues = get(".venues");
const schedule = get("#schedule");
const timeline = get("#timeline");
const picker = get("#picker");
const outletToggle = get("#outlet-toggle");
const outletOptions = get("#outlet-options");
const bayTip = get("#bay-tip");
const labels = { katong: "Katong", kitchener: "Kitchener" };
const games = { course: "Course Game", range: "Range" };
const outlets = new Map();
let selections, inventory;
const results = new Map();

let venue;
let date;
let month;
let request;
let page = "entry";
let changeId = 0;
let focusedDay;
const pad = n => String(n).padStart(2, "0");
const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const moveDay = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
const pretty = (day, options = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(day).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
const dayTitle = day => day === today() ? "Today, " + pretty(day, { day:"numeric", month:"short" }) : pretty(day);
const displayRange = slot => slot.start + " – " + slot.end;
const displaySetup = ({ bay, mode }) => `Bay ${bay} · ${games[mode]}`;
const keyFor = (day, start) => day + "/" + start;
const bayAvailable = (slot, bay) => Array.isArray(slot.bays[bay]) && slot.bays[bay].some(mode => Object.hasOwn(games, mode));
const motion = ms => reduced.matches ? 60 : ms;
const fadeView = (node, from, to, ms) => node.animate([
  { opacity: from }, { opacity: to }
], { duration: motion(ms), easing: "ease-in-out" }).finished;

function setPanel(panel) {
  for (const child of space.children) child.hidden = child !== panel;
  space.closest("main").classList.toggle("expanded", panel === calendar || panel === loading);
  panel.inert = false;
  space.inert = false;
}

function remember(step) {
  const hash = step === "times" ? "#sessions" : "";
  history.pushState({ booking: step, venue, date }, "", location.pathname + location.search + hash);
}

function enterVenues(push = true) {
  cancelRequest();
  const opening = page === "entry";
  page = "venues";
  if (push) remember(page);
  venues.classList.remove("fading", "merging");
  venues.querySelector(".chosen")?.classList.remove("chosen");
  setPanel(venues);
  if (opening) {
    // Let the original card show through as the two halves separate.
    const oldCard = get(".putting-card");
    oldCard.hidden = false;
    oldCard.inert = true;
    oldCard.style.position = "absolute";
    fadeView(oldCard, 1, 0, 320).then(() => {
      oldCard.style.position = "";
      if (page !== "entry") oldCard.hidden = true;
    });
  }
  const horizontal = venues.clientWidth >= 2 * venues.clientHeight;
  const halves = venues.querySelectorAll(".venue");
  const gap = horizontal ? venues.clientWidth - 2 * halves[0].offsetWidth
                         : venues.clientHeight - 2 * halves[0].offsetHeight;
  halves.forEach((half, i) => {
    const shift = (i ? -1 : 1) * gap / 2;
    half.animate([
      { opacity: 0, transform: "translate" + (horizontal ? "X" : "Y") + "(" + shift + "px)" },
      { opacity: 1, transform: "none" }
    ], { duration: motion(480), easing: "cubic-bezier(.22,.75,.24,1)" });
  });
  halves[0].focus({ preventScroll: true });
}

async function chooseVenue(button) {
  const id = ++changeId;
  venues.inert = true;
  button.classList.add("chosen");
  venues.classList.add("fading");
  const fades = button.querySelector("img").getAnimations().filter(a => a.transitionProperty === "opacity");
  await Promise.allSettled(fades.map(a => a.finished));
  if (id !== changeId) return;
  venues.classList.add("merging");
  await Promise.allSettled(button.getAnimations().map(a => a.finished));
  if (id !== changeId) return;
  await fadeView(venues, 1, 0, 160);
  if (id !== changeId) return;
  openCalendar(button.dataset.venue, null);
  remember("calendar");
}

function activateOutlet(nextVenue) {
  if (!outlets.has(nextVenue)) outlets.set(nextVenue, { selections: new Map(), inventory: new Map() });
  venue = nextVenue;
  ({ selections, inventory } = outlets.get(venue));
}

function openCalendar(nextVenue, selected) {
  cancelRequest();
  activateOutlet(nextVenue);
  date = selected && selected >= today() ? selected : null;
  month = (date || today()).slice(0, 7) + "-01";
  page = "calendar";
  setPanel(calendar);
  get("#venue-name").textContent = labels[venue];
  drawMonth();
  fadeView(calendar, 0, 1, 300);
  get("#change-venue").focus({ preventScroll: true });
}

function drawMonth() {
  const first = new Date(month);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  get("#month-label").textContent = pretty(month, { month: "long", year: "numeric" });
  get("#previous-month").disabled = month.slice(0,7) <= today().slice(0,7);
  get("#days").replaceChildren();
  for (let n = 1; n <= count; n++) {
    const day = month.slice(0,8) + pad(n);
    const button = document.createElement("button");
    button.textContent = n;
    button.dataset.day = day;
    button.setAttribute("aria-label", pretty(day, { dateStyle: "full" }));
    button.setAttribute("aria-pressed", day === date);
    if (day === today()) button.setAttribute("aria-current", "date");
    if (n === 1) button.style.gridColumnStart = offset + 1;
    button.disabled = day < today();
    get("#days").append(button);
  }
  get("#submit-day").disabled = !date;
}

function browseMonth(offset) {
  const first = new Date(month);
  first.setUTCMonth(first.getUTCMonth() + offset);
  month = first.toISOString().slice(0,10);
  date = null;
  drawMonth();
  fadeView(get("#days"), 0, 1, 180);
}

get(".booking").onclick = () => enterVenues();
get(".close-venues").onclick = get("#change-venue").onclick = get("#change-day").onclick = () => history.back();
for (const button of venues.querySelectorAll(".venue")) button.onclick = () => chooseVenue(button);
get("#previous-month").onclick = () => browseMonth(-1);
get("#next-month").onclick = () => browseMonth(1);
get("#days").onclick = event => {
  const button = event.target.closest("[data-day]");
  if (!button || button.disabled) return;
  date = button.dataset.day;
  get('#days [aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", "true");
  get("#submit-day").disabled = false;
  history.replaceState({ booking: page, date, venue }, "");
};

// Static previews run the example schedule in an isolated worker, including offline.
function previewDay(location, day, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("availability-worker.js?v=sessions");
    const stop = () => {
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
    };
    const fail = () => {
      stop();
      reject(new Error("Preview unavailable"));
    };
    const timer = setTimeout(fail, 10000);
    worker.onerror = fail;
    worker.onmessage = event => { stop(); resolve(event.data); };
    signal.addEventListener("abort", fail, { once: true });
    worker.postMessage({ venue: location, date: day });
  });
}

async function loadDay(location, day, signal) {
  let data;
  if (preview) {
    data = await previewDay(location, day, signal);
  } else {
    const url = new URL(availabilityEndpoint, document.baseURI);
    url.search = new URLSearchParams({ venue: location, date: day });
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), cache: "no-store"
    });
    if (!response.ok) throw new Error("Availability service is unavailable");
    data = await response.json();
  }
  if (data.date !== day || data.venue !== location || !Array.isArray(data.slots)) throw new Error("Unexpected day");
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const seen = new Set();
  return data.slots.filter(slot => {
    if (!clock.test(slot.start) || !clock.test(slot.end) || !slot.bays || seen.has(slot.start)) throw new Error("Invalid session");
    seen.add(slot.start);
    if (Date.parse(day + "T" + slot.start + ":00+08:00") <= Date.now()) return false;
    return [1, 2].some(bay => bayAvailable(slot, bay));
  }).sort((a, b) => a.start.localeCompare(b.start));
}

function cancelRequest() {
  changeId++;
  request?.abort();
  request = null;
  hideBayTip();
  showOutlets(false);
  setSwitching(false);
  get(".discover").inert = get("footer").inert = false;
}

// Approach the cup while the request is pending. Only success can finish the putt.
async function loadingPutt(result, signal) {
  const ball = get(".load-ball");
  const shadow = get(".load-shadow");
  const dimples = get(".load-texture");
  const message = get("#load-message");
  const start = performance.now();
  let progress = 0;
  let frame;
  function paint(t, drop = 0) {
    const x = 192 + 189 * t;
    const y = 250 - 61 * t + 15 * t * t + 42 * drop;
    ball.style.transform = "translate(" + x + "px," + y + "px)";
    dimples.style.transform = "rotate(" + 690 * t + "deg)";
    shadow.style.opacity = Math.max(0, Math.min(1, (1 - t) * 7));
  }
  function approach(now) {
    progress = .86 * (1 - Math.exp(-(now - start) / 4200));
    paint(progress);
    frame = requestAnimationFrame(approach);
  }
  paint(0);
  message.textContent = "Checking session times…";
  if (!reduced.matches) frame = requestAnimationFrame(approach);
  const slots = await result;
  cancelAnimationFrame(frame);
  if (signal.aborted || !slots || reduced.matches) return slots;

  const finish = performance.now();
  const duration = 310 + 340 * (1 - progress);
  await new Promise(resolve => {
    function roll(now) {
      if (signal.aborted) return resolve();
      const t = Math.max(0, Math.min(1, (now - finish) / duration));
      const drop = Math.max(0, Math.min(1, (now - finish - duration) / 155));
      paint(progress + (1 - progress) * t * (1.6 - .6 * t), drop * drop);
      if (drop === 1) resolve();
      else requestAnimationFrame(roll);
    }
    requestAnimationFrame(roll);
  });
  return slots;
}

async function submitDay(push = true) {
  if (!date || date < today()) return openCalendar(venue, null);
  cancelRequest();
  const id = changeId;
  request = new AbortController();
  const { signal } = request;
  page = "loading";
  get(".discover").inert = get("footer").inert = true;
  const result = loadDay(venue, date, signal).catch(() => null);
  if (!calendar.hidden) {
    calendar.inert = true;
    await fadeView(calendar, 1, 0, 220);
  }
  if (id !== changeId) return;
  setPanel(loading);
  get("#retry-day").hidden = true;
  get(".loader-art").removeAttribute("hidden");
  fadeView(loading, 0, 1, 250);
  get(".loading-back").focus({ preventScroll: true });
  const slots = await loadingPutt(result, signal);
  if (id !== changeId) return;
  if (!slots) {
    request.abort();
    get(".loader-art").setAttribute("hidden", "");
    get("#load-message").textContent = "We couldn’t load session times. Please try again.";
    get("#retry-day").hidden = false;
    return;
  }
  space.inert = true;
  await fadeView(get("main"), 1, 0, 340);
  if (id !== changeId) return;
  request.abort();
  if (push) remember("times");
  presentSchedule(slots);
}

get("#submit-day").onclick = get("#retry-day").onclick = () => submitDay();
get(".loading-back").onclick = () => openCalendar(venue, date);


function daySection(day) {
  const section = document.createElement("section");
  section.dataset.date = day;
  section.innerHTML = `<h3>${dayTitle(day)} <span>Loading…</span></h3>`;
  return section;
}

let tipButton;
function hideBayTip() {
  if (!tipButton) return;
  tipButton.setAttribute("aria-expanded", "false");
  tipButton = null;
  bayTip.hidden = true;
}

function toggleBayTip(button, availability) {
  const close = button === tipButton;
  hideBayTip();
  if (close) return;
  tipButton = button;
  button.setAttribute("aria-expanded", "true");
  bayTip.innerHTML = availability.map((available, index) =>
    `<div><i class="light-dot bay-${index + 1}"></i>${index ? "Green" : "Blue"} means Bay ${index + 1}<span>${available ? "Available" : "Unavailable"}</span></div>`
  ).join("") + "<small>Hollow lights mean unavailable.</small>";
  bayTip.hidden = false;
  const box = button.getBoundingClientRect();
  const left = Math.min(box.right - bayTip.offsetWidth, innerWidth - bayTip.offsetWidth - 12);
  bayTip.style.left = Math.max(12, left) + "px";
  bayTip.style.top = (box.top > bayTip.offsetHeight + 12
    ? box.top - bayTip.offsetHeight - 4 : box.bottom + 4) + "px";
}

function bayLights(slot) {
  const availability = [1, 2].map(bay => bayAvailable(slot, bay));
  const button = document.createElement("button");
  button.className = "bay-lights";
  button.innerHTML = availability.map((on, i) =>
    `<i class="light-dot bay-${i + 1}${on ? "" : " off"}"></i>`).join("");
  const detail = availability.map((on, i) => "Bay " + (i + 1) + (on ? " available" : " unavailable"));
  button.setAttribute("aria-label", [displayRange(slot), ...detail, "Explain lights"].join(", "));
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "bay-tip");
  button.onclick = () => toggleBayTip(button, availability);
  return button;
}

function renderSlot(row) {
  const key = row.dataset.key;
  const selection = selections.get(key);
  const time = displayRange(inventory.get(key));
  const description = document.createElement("span");
  description.textContent = time;
  let label = dayTitle(key.slice(0, 10)) + ", " + time;
  if (selection) {
    const detail = document.createElement("small");
    detail.textContent = displaySetup(selection);
    description.append(detail);
    label += ", " + detail.textContent + ", edit session";
  }
  row.replaceChildren(description);
  row.setAttribute("aria-label", label);
  row.setAttribute("aria-pressed", Boolean(selection));
}

function drawDay(section, slots) {
  const day = section.dataset.date;
  // Recheck restored choices against the latest inventory for this outlet.
  let changed = false;
  for (const [key, choice] of selections) {
    if (!key.startsWith(day + "/")) continue;
    const slot = slots.find(item => item.start === choice.slot.start);
    if (slot && bayAvailable(slot, choice.bay) && slot.bays[choice.bay].includes(choice.mode)) {
      choice.slot = slot;
    } else {
      selections.delete(key);
    }
    changed = true;
  }
  if (changed) renderSelections();
  section.replaceChildren();
  const heading = document.createElement("h3");
  const count = slots.length ? slots.length + (slots.length === 1 ? " time" : " times") : "No times left";
  heading.innerHTML = `${dayTitle(day)} <span>${count}</span>`;
  section.append(heading);
  section.dataset.ready = "";
  for (const slot of slots) {
    const key = keyFor(day, slot.start);
    inventory.set(key, slot);
    const row = document.createElement("button");
    row.className = "row";
    row.dataset.key = key;
    renderSlot(row);
    row.onclick = () => chooseSlot(key);
    const item = document.createElement("div");
    item.className = "slot";
    item.append(row, bayLights(slot));
    section.append(item);
  }
}

async function addDay(day, first = false, section = null) {
  if (day < today()) return;
  if (!section && results.has(day)) return results.get(day);
  const prev = first ? timeline.firstElementChild : null;
  const before = prev?.offsetTop;
  section ||= daySection(day);
  if (!section.isConnected) {
    if (first) timeline.prepend(section);
    else timeline.append(section);
  }
  if (prev) timeline.scrollTop += prev.offsetTop - before;
  const { signal } = request;
  const pending = loadDay(venue, day, signal).then(slots => {
    if (signal.aborted) return;
    // Inserting the previous day's rows should never move the day being read.
    const anchor = section.nextElementSibling;
    const top = anchor?.offsetTop;
    const keepPosition = anchor && top <= timeline.scrollTop + 1;
    drawDay(section, slots);
    if (keepPosition) timeline.scrollTop += anchor.offsetTop - top;
  }).catch(() => {
    if (signal.aborted) return;
    section.innerHTML = `<h3>${dayTitle(day)}</h3><div class="notice">Couldn’t load this date. <button>Retry</button></div>`;
    section.querySelector("button").onclick = () => addDay(day, false, section);
  });
  results.set(day, pending);
  return pending;
}

// Short days flow into the next date. Fill past the viewport before prepending
// earlier dates so the scroll position can stay anchored on the requested day.
async function fillAhead(section) {
  if (!request) return;
  const { signal } = request;
  while (!signal.aborted && section.isConnected && timeline.clientHeight &&
         timeline.scrollHeight - section.offsetTop < timeline.clientHeight + 120) {
    const last = timeline.lastElementChild;
    await addDay(moveDay(last.dataset.date, 1));
    if (last === timeline.lastElementChild || !timeline.lastElementChild.hasAttribute("data-ready")) break;
  }
}

function trackDay() {
  if (page !== "times" || !request) return;
  hideBayTip();
  const sections = [...timeline.children];
  const current = sections.filter(section => section.offsetTop <= timeline.scrollTop + 4).at(-1);
  if (!current) return;
  focusedDay = current.dataset.date;
  get("#prev-day").disabled = focusedDay <= today();
  if (current === sections[0] && current.hasAttribute("data-ready") &&
      timeline.scrollTop < 120 && timeline.scrollHeight > timeline.clientHeight) {
    addDay(moveDay(sections[0].dataset.date, -1), true);
  }
  if (timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 150) {
    const last = sections.at(-1);
    if (!last.hasAttribute("data-ready")) return;
    addDay(moveDay(last.dataset.date, 1)).then(() => {
      if (last.isConnected && last !== timeline.lastElementChild) trackDay();
    });
  }
}

async function jumpToDay(offset) {
  const target = moveDay(focusedDay, offset);
  if (target < today()) return;
  await addDay(target, offset < 0);
  const section = timeline.querySelector(`[data-date="${target}"]`);
  if (!section || page !== "times") return;
  await fillAhead(section);
  if (!section.isConnected || page !== "times") return;
  timeline.scrollTo({ top: section.offsetTop, behavior: reduced.matches ? "instant" : "smooth" });
}

function showOutlets(open) {
  hideBayTip();
  outletOptions.hidden = !open;
  outletToggle.setAttribute("aria-expanded", open);
  if (open) outletOptions.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function setSwitching(busy) {
  schedule.setAttribute("aria-busy", busy);
  for (const node of [timeline, get("#basket"), get("#review"), get(".day-nav"), outletToggle]) node.inert = busy;
}

async function switchOutlet(nextVenue) {
  showOutlets(false);
  outletToggle.focus({ preventScroll: true });
  if (nextVenue === venue) return;
  const day = focusedDay;
  const { signal } = request;
  setSwitching(true);
  get("#time-zone").textContent = "Checking " + labels[nextVenue] + "…";
  const slots = await loadDay(nextVenue, day, signal).catch(() => null);
  if (signal.aborted) return;
  if (!slots) {
    setSwitching(false);
    get("#time-zone").textContent = "Couldn’t load " + labels[nextVenue] + ". Try again.";
    return;
  }
  await fadeView(timeline, 1, 0, 150);
  if (signal.aborted) return;
  cancelRequest();
  activateOutlet(nextVenue);
  date = day;
  history.replaceState({ booking: "times", venue, date }, "");
  presentSchedule(slots, true);
}

outletToggle.onclick = () => showOutlets(outletOptions.hidden);
for (const item of outletOptions.children) item.onclick = () => switchOutlet(item.dataset.outlet);
get(".outlet").addEventListener("keydown", event => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  if (outletOptions.hidden) return showOutlets(true);
  const options = [...outletOptions.children];
  const direction = event.key === "ArrowDown" ? 1 : -1;
  options[(options.indexOf(document.activeElement) + direction + options.length) % options.length].focus();
});
function closePopups(event) {
  if (!outletOptions.hidden && !event.target.closest(".outlet")) showOutlets(false);
  if (!event.target.closest(".bay-lights, #bay-tip")) hideBayTip();
}
document.addEventListener("pointerdown", closePopups);
document.addEventListener("focusin", closePopups);
window.addEventListener("resize", hideBayTip);
new ResizeObserver(trackDay).observe(timeline);

function presentSchedule(slots, switched = false) {
  page = "times";
  request = new AbortController();
  results.clear();
  focusedDay = date;
  home.classList.add("show-times");
  schedule.hidden = false;
  get("#schedule-title").textContent = labels[venue];
  outletToggle.setAttribute("aria-label", labels[venue] + ", change outlet");
  for (const item of outletOptions.children) item.setAttribute("aria-pressed", item.dataset.outlet === venue);
  get("#time-zone").textContent = preview ? "Sample times · Singapore" : "Singapore time · SGT";
  const section = daySection(date);
  timeline.replaceChildren(section);
  drawDay(section, slots);
  results.set(date, Promise.resolve());
  timeline.scrollTop = 0;
  renderSelections();
  get("#prev-day").disabled = date <= today();
  fillAhead(section).then(() => { if (section.isConnected) trackDay(); });
  fadeView(switched ? timeline : schedule, 0, 1, switched ? 230 : 420);
  (switched ? outletToggle : get("#change-day")).focus({ preventScroll: true });
}

function selectionList() {
  const area = document.createElement("div");
  area.innerHTML = `<div class="summary-head"><h3>Your sessions</h3><span>${selections.size}</span></div>`;
  for (const key of [...selections.keys()].sort()) {
    const selection = selections.get(key);
    const { slot } = selection;
    const day = key.slice(0,10);
    const item = document.createElement("div");
    item.className = "pick";
    item.innerHTML = `<button>${dayTitle(day)} · ${displayRange(slot)}<small>${displaySetup(selection)}</small></button>
      <button class="round" aria-label="Remove ${dayTitle(day)} ${slot.start}">×</button>`;
    item.firstElementChild.onclick = () => chooseSlot(key);
    item.lastElementChild.onclick = () => {
      updateSelection(key, null);
      if (picker.open) review();
    };
    area.append(item);
  }
  const note = document.createElement("p");
  note.className = "notice";
  note.textContent = selections.size
    ? "Your selections are not reserved."
    : "Select a time, then choose a bay and how you’d like to play. You can add more than one session.";
  area.append(note);
  return area;
}

function renderSelections() {
  get("#basket").replaceChildren(selectionList());
  get("#review").textContent = selections.size ? "Review sessions (" + selections.size + ")" : "Select one or more times";
  get("#review").disabled = !selections.size;
}

function updateSelection(key, selection) {
  if (selection) selections.set(key, selection);
  else selections.delete(key);
  const row = timeline.querySelector(`[data-key="${key}"]`);
  if (row) renderSlot(row);
  renderSelections();
}

function review() {
  const content = get("#picker-content");
  content.replaceChildren(selectionList());
  content.querySelector("h3").id = "picker-heading";
  if (!selections.size) picker.close();
  else if (!picker.open) picker.showModal();
}

function previousSetup(key) {
  // Date/time keys sort in timeline order, even when days load out of order.
  const keys = [...selections.keys()];
  const above = keys.filter(other => other < key).sort().at(-1);
  return selections.get(above ?? keys.at(-1));
}

function chooseSlot(key) {
  const slot = inventory.get(key);
  if (!slot) return;
  const current = selections.get(key);
  const previous = !current && previousSetup(key);
  const content = get("#picker-content");
  content.innerHTML = `<h2 id="picker-heading">${current ? "Edit session" : previous ? "Add session" : "Choose a bay"}</h2>
    <p>${labels[venue]} · ${dayTitle(key.slice(0,10))} · ${displayRange(slot)}</p>
    <div class="choice-list bays"></div><div class="modes"></div>`;
  const bayList = content.querySelector(".bays");
  const modes = content.querySelector(".modes");

  function confirmSlot(bay, mode) {
    const selection = { slot, bay, mode };
    updateSelection(key, selection);
    picker.close();
    statusText.textContent = "Selected " + displayRange(slot) + ", " + displaySetup(selection);
  }

  function selectBay(bay) {
    for (const item of bayList.children) item.setAttribute("aria-pressed", item.dataset.bay === String(bay));
    modes.innerHTML = '<p class="subhead">How would you like to play?</p><div class="choice-list"></div>';
    for (const [mode, label] of Object.entries(games)) {
      if (!slot.bays[bay].includes(mode)) continue;
      const button = document.createElement("button");
      button.textContent = label;
      button.setAttribute("aria-pressed", current?.mode === mode && current.bay === bay);
      button.onclick = () => confirmSlot(bay, mode);
      modes.lastElementChild.append(button);
    }
    fadeView(modes, 0, 1, 220);
  }

  for (const bay of [1, 2]) {
    if (!bayAvailable(slot, bay)) continue;
    const button = document.createElement("button");
    button.textContent = "Bay " + bay;
    button.dataset.bay = bay;
    button.onclick = () => selectBay(bay);
    bayList.append(button);
  }
  const preferred = current || previous;
  const available = slot.bays[preferred?.bay];
  if (preferred && bayAvailable(slot, preferred.bay)) {
    selectBay(preferred.bay);
  }
  let repeat;
  if (previous) {
    const hint = document.createElement("p");
    hint.className = "subhead";
    if (Array.isArray(available) && available.includes(previous.mode)) {
      repeat = document.createElement("button");
      repeat.className = "solid repeat-setup";
      repeat.textContent = "Use " + displaySetup(previous);
      repeat.onclick = () => confirmSlot(previous.bay, previous.mode);
      bayList.before(repeat);
      hint.textContent = "Or choose a bay and mode";
    } else {
      hint.textContent = displaySetup(previous) + " is unavailable at this time.";
    }
    bayList.before(hint);
  }
  if (current) {
    const remove = document.createElement("button");
    remove.className = "remove";
    remove.textContent = "Remove session";
    remove.onclick = () => { updateSelection(key, null); picker.close(); };
    content.append(remove);
  }
  if (!picker.open) picker.showModal();
  (repeat || bayList.querySelector('[aria-pressed="true"]') || bayList.firstElementChild)?.focus();
}

timeline.addEventListener("scroll", trackDay, { passive: true });
get("#prev-day").onclick = () => jumpToDay(-1);
get("#next-day").onclick = () => jumpToDay(1);
get("#review").onclick = review;
get(".close-picker").onclick = () => picker.close();
picker.addEventListener("click", event => {
  const box = picker.getBoundingClientRect();
  if (event.target === picker && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) picker.close();
});

async function restore(state) {
  const previous = page;
  cancelRequest();
  if (picker.open) picker.close();
  if (previous === "times") {
    const id = changeId;
    await fadeView(schedule, 1, 0, 210);
    if (id !== changeId) return;
    home.classList.remove("show-times");
    schedule.hidden = true;
    fadeView(get("main"), 0, 1, 260);
  }
  if (state?.booking === "venues") return enterVenues(false);
  if (state?.booking === "calendar") {
    if (previous === "times") {
      history.replaceState({ booking: "calendar", venue, date: focusedDay }, "");
      return openCalendar(venue, focusedDay);
    }
    return openCalendar(state.venue, state.date);
  }
  if (state?.booking === "times") {
    openCalendar(state.venue, state.date);
    return submitDay(false);
  }
  page = "entry";
  setPanel(get(".putting-card"));
  if (previous !== "entry") {
    fadeView(get(".booking"), 0, 1, 210);
    get(".booking").focus({ preventScroll: true });
  }
}

window.addEventListener("popstate", event => {
  if (location.hash && location.hash !== "#sessions") return;
  restore(event.state);
});
window.addEventListener("keydown", event => {
  if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]") || home.inert) return;
  if (!bayTip.hidden) return hideBayTip();
  if (!outletOptions.hidden) {
    showOutlets(false);
    return outletToggle.focus({ preventScroll: true });
  }
  if (page === "loading") openCalendar(venue, date);
  else if (page !== "entry") history.back();
});
if (history.state?.booking) history.replaceState(null, "", location.pathname + location.search);
