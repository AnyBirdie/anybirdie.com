"use strict";

const bookingApi = new BookingAPI(bookingConfig);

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
const venueMap = get("#venue-map");
const addresses = {
  katong: "205A East Coast Road, Singapore 428904",
  kitchener: "147A Kitchener Road, Singapore 208524"
};
let mapTimer;
const games = { course: "Course Game", range: "Range" };
const outlets = new Map();
let selections, inventory;
const results = new Map();
const dayLoads = new Map();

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
// Singapore wall time is UTC+8 year-round. Keep the original UTC instants on cart lines.
const localStamp = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16);
const keyFor = (day, start) => day + "/" + start;
const lineKey = line => localStamp(line.start_time).replace("T", "/");
const durationLabel = minutes => [Math.floor(minutes / 60) && Math.floor(minutes / 60) + "h",
  minutes % 60 && minutes % 60 + "m"].filter(Boolean).join(" ");
const displaySetup = line => (line.bay === "suite" ? "Suite · " + line.setup : "Bay " + line.bay + " · " + games[line.mode])
  + " · " + durationLabel(line.minutes);
function lineRange(line) {
  const start = localStamp(line.start_time);
  const end = localStamp(line.end_time);
  return start.slice(11) + " – " + end.slice(11) +
    (start.slice(0,10) === end.slice(0,10) ? "" : " · " + pretty(end.slice(0,10), { day: "numeric", month: "short" }));
}
function priceLabel({ price_minor, currency }) {
  const format = new Intl.NumberFormat("en-SG", { style: "currency", currency, currencyDisplay: "code" });
  return format.format(price_minor / 10 ** format.resolvedOptions().maximumFractionDigits);
}
const cartLines = () => [...selections.values()].sort((a, b) => a.start_time.localeCompare(b.start_time));
const covering = time => cartLines().filter(line => line.start_time <= time && time < line.end_time);
const canAdd = option => !BookingAPI.conflicts(option, cartLines());
const bayAvailable = (slot, bay) => slot.options.some(option => option.bay === bay && canAdd(option));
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
  const place = "AnyBirdie " + labels[venue] + ", " + addresses[venue];
  venueMap.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place);
  venueMap.title = "Where is this? " + addresses[venue];
  venueMap.setAttribute("aria-label", "Where is this? Open " + place + " in Google Maps (new tab)");
  venueMap.classList.remove("compact");
  mapTimer = setTimeout(() => venueMap.classList.add("compact"), 5000);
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

async function loadDay(location, day, signal) {
  const options = await bookingApi.day(location, day, signal);
  const byStart = new Map();
  for (const option of options) {
    const start = localStamp(option.start_time).slice(11);
    if (!byStart.has(start)) byStart.set(start, { start, time: option.start_time, options: [] });
    byStart.get(start).options.push(option);
  }
  return [...byStart.values()];
}

function cancelRequest() {
  changeId++;
  clearTimeout(mapTimer);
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
  let problem;
  const result = loadDay(venue, date, signal).catch(error => { problem = error.message; return null; });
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
    get("#load-message").textContent = problem || "We couldn’t load session times. Please try again.";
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

function toggleBayTip(button, availability, inSuite) {
  const close = button === tipButton;
  hideBayTip();
  if (close) return;
  tipButton = button;
  button.setAttribute("aria-expanded", "true");
  bayTip.innerHTML = availability.map((available, index) =>
    `<div><i class="light-dot${available ? "" : " off"}"></i>${index ? "Right" : "Left"} · Bay ${index + 1}<span>${inSuite ? "In Suite" : available ? "Available" : "Unavailable"}</span></div>`
  ).join("") + (inSuite ? "<small>Both bays are included in your Suite selection.</small>" : "<small>Hollow lights mean unavailable.</small>");
  bayTip.hidden = false;
  const box = button.getBoundingClientRect();
  const left = Math.min(box.right - bayTip.offsetWidth, innerWidth - bayTip.offsetWidth - 12);
  bayTip.style.left = Math.max(12, left) + "px";
  bayTip.style.top = (box.top > bayTip.offsetHeight + 12
    ? box.top - bayTip.offsetHeight - 4 : box.bottom + 4) + "px";
}

function bayLights(slot, inSuite) {
  const availability = [1, 2].map(bay => bayAvailable(slot, bay));
  if (inSuite) availability.fill(false);
  const button = document.createElement("button");
  button.className = "bay-lights";
  button.innerHTML = availability.map((on, i) =>
    `<i class="light-dot bay-${i + 1}${on ? "" : " off"}"></i>`).join("");
  const detail = availability.map((on, i) => (i ? "Right, Bay 2" : "Left, Bay 1") +
    (inSuite ? " in your Suite" : on ? " available" : " unavailable"));
  button.setAttribute("aria-label", [slot.start, ...detail, "Explain lights"].join(", "));
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "bay-tip");
  button.onclick = () => toggleBayTip(button, availability, inSuite);
  return button;
}

function renderSlot(row) {
  const key = row.dataset.key;
  const slot = inventory.get(key);
  const selected = covering(slot.time);
  const time = slot.start;
  const description = document.createElement("span");
  description.textContent = time;
  let label = dayTitle(key.slice(0, 10)) + ", " + time;
  if (selected.length) {
    const detail = document.createElement("small");
    detail.textContent = selected.map(displaySetup).join(" + ");
    description.append(detail);
    label += ", " + detail.textContent + ", edit session";
  } else if (slot.options.some(option => option.bay === "suite" && canAdd(option))) {
    const tag = document.createElement("span");
    tag.className = "suite-tag";
    tag.textContent = "Suite";
    description.append(tag);
    label += ", Suite available";
  }
  row.replaceChildren(description);
  row.setAttribute("aria-label", label);
  row.setAttribute("aria-pressed", selected.length > 0);
  const lights = bayLights(slot, selected.some(line => line.bay === "suite"));
  if (row.nextElementSibling) row.nextElementSibling.replaceWith(lights);
  else row.after(lights);
}

function refreshRows() {
  hideBayTip();
  for (const row of timeline.querySelectorAll(".row")) renderSlot(row);
}

function storeDay(day, slots) {
  for (const slot of slots) inventory.set(keyFor(day, slot.start), slot);
  return slots;
}

function ensureDay(day) {
  if (dayLoads.has(day)) return dayLoads.get(day);
  const { signal } = request;
  const pending = loadDay(venue, day, signal).then(slots => {
    if (!signal.aborted) return storeDay(day, slots);
  }).catch(error => {
    if (!signal.aborted) dayLoads.delete(day);
    throw error;
  });
  dayLoads.set(day, pending);
  return pending;
}

function drawDay(section, slots) {
  const day = section.dataset.date;
  section.replaceChildren();
  const heading = document.createElement("h3");
  const count = slots.length ? slots.length + (slots.length === 1 ? " time" : " times") : "No times left";
  heading.innerHTML = `${dayTitle(day)} <span>${count}</span>`;
  section.append(heading);
  section.dataset.ready = "";
  for (const slot of slots) {
    const key = keyFor(day, slot.start);
    const row = document.createElement("button");
    row.className = "row";
    row.dataset.key = key;
    row.onclick = event => chooseSlot(key, null, event.target.matches(".suite-tag"));
    const item = document.createElement("div");
    item.className = "slot";
    item.append(row);
    renderSlot(row);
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
  const pending = ensureDay(day).then(slots => {
    if (signal.aborted) return;
    // Inserting the previous day's rows should never move the day being read.
    const anchor = section.nextElementSibling;
    const top = anchor?.offsetTop;
    const keepPosition = anchor && top <= timeline.scrollTop + 1;
    drawDay(section, slots);
    if (keepPosition) timeline.scrollTop += anchor.offsetTop - top;
  }).catch(error => {
    if (signal.aborted) return;
    section.innerHTML = `<h3>${dayTitle(day)}</h3><div class="notice">Couldn’t load this date. <button>Retry</button></div>`;
    section.querySelector(".notice").firstChild.textContent = error.message + " ";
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
  let remaining = 2;
  while (remaining-- && !signal.aborted && section.isConnected && timeline.clientHeight &&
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
  if (timeline.scrollHeight > timeline.clientHeight && timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 150) {
    const last = sections.at(-1);
    if (!last.hasAttribute("data-ready")) return;
    addDay(moveDay(last.dataset.date, 1)).then(() => {
      if (last.isConnected && last !== timeline.lastElementChild && timeline.lastElementChild.querySelector(".row")) trackDay();
    });
  }
}

async function jumpToDay(offset) {
  const target = moveDay(focusedDay, offset);
  if (target < today()) return;
  const active = request;
  await addDay(target, offset < 0);
  if (request !== active) return;
  const section = timeline.querySelector(`[data-date="${target}"]`);
  if (!section || page !== "times") return;
  await fillAhead(section);
  if (!section.isConnected || page !== "times") return;
  if (timeline.scrollHeight <= timeline.clientHeight) {
    focusedDay = target;
    get("#prev-day").disabled = target <= today();
    timeline.querySelector("[aria-current]")?.removeAttribute("aria-current");
    section.querySelector("h3").setAttribute("aria-current", "date");
  }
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
  let problem;
  const slots = await loadDay(nextVenue, day, signal).catch(error => { problem = error.message; return null; });
  if (signal.aborted) return;
  if (!slots) {
    setSwitching(false);
    get("#time-zone").textContent = problem + " Select " + labels[nextVenue] + " to retry.";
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
  inventory.clear();
  dayLoads.clear();
  focusedDay = date;
  home.classList.add("show-times");
  schedule.hidden = false;
  get("#schedule-title").textContent = labels[venue];
  outletToggle.setAttribute("aria-label", labels[venue] + ", change outlet");
  for (const item of outletOptions.children) item.setAttribute("aria-pressed", item.dataset.outlet === venue);
  get("#time-zone").textContent = "Singapore time · SGT";
  const section = daySection(date);
  timeline.replaceChildren(section);
  dayLoads.set(date, Promise.resolve(storeDay(date, slots)));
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
  for (const line of cartLines()) {
    const key = line.id;
    const day = lineKey(line).slice(0,10);
    const item = document.createElement("div");
    item.className = "pick";
    const edit = document.createElement("button");
    edit.textContent = dayTitle(day) + " · " + lineRange(line);
    const detail = document.createElement("small");
    detail.textContent = displaySetup(line) + " · " + priceLabel(line);
    edit.append(detail);
    edit.onclick = () => chooseSlot(lineKey(line), line.id);
    const remove = document.createElement("button");
    remove.className = "round";
    remove.setAttribute("aria-label", "Remove " + edit.textContent);
    remove.textContent = "×";
    item.append(edit, remove);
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
    : "Select a time for one bay, or choose Suite for both bays together. Prices and durations are shown in the next step.";
  area.append(note);
  if (selections.size) {
    const checkout = document.createElement("button");
    checkout.className = "solid quote-sessions";
    checkout.textContent = "Review & checkout";
    checkout.onclick = () => {
      picker.close();
      bookingCheckout.start(venue, cartLines());
    };
    area.append(checkout);
  }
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
  refreshRows();
  renderSelections();
}

function review() {
  const content = get("#picker-content");
  content.replaceChildren(selectionList());
  picker.scrollTop = 0;
  content.querySelector("h3").id = "picker-heading";
  if (!selections.size) picker.close();
  else if (!picker.open) picker.showModal();
}

const spaceIntros = {
  1: ["Bay 1", "Your own simulator", "Play a virtual course on your own simulator. Take a seat on the sofa between shots. Bay 2 can be booked separately."],
  2: ["Bay 2", "The other end of the clubhouse", "Face the opposite screen with your own hitting area and sofa. Bay 1 stays open to other golfers."],
  suite: ["Suite", "Both bays, all yours", "Enjoy the whole clubhouse in private. Play golf, sing karaoke, screen a movie, give a presentation or watch F1 together."]
};

function spaceOption(id, summary) {
  const [name, title, intro] = spaceIntros[id];
  const option = document.createElement("div");
  option.className = "space-option";
  const dots = id === "suite" ? [1, 2] : [id];
  option.innerHTML = `<div class="space-line">
    <button class="space-choice" data-bay="${id}" aria-pressed="false">
      <span class="space-name"><span class="space-dots" aria-hidden="true">${dots.map(bay => `<i class="light-dot bay-${bay}"></i>`).join("")}</span>${name}</span>
      <small></small>
    </button>
    <button class="space-info" aria-label="About ${name}" aria-expanded="false" aria-controls="about-${id}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/></svg>
    </button>
  </div>
  <div class="space-intro" id="about-${id}" role="tooltip" hidden>
    <strong>${title}</strong><p>${intro}</p>
  </div>`;
  option.querySelector("small").textContent = summary;
  if (id === 2 && bookingConfig.outlets[venue].services.some(service => service.bay === id && service.mode === "range")) {
    option.querySelector(".space-intro p").textContent =
      "Face the opposite screen with your own hitting area and sofa. Choose a course or a range session while Bay 1 stays open to other golfers.";
  }
  const info = option.querySelector(".space-info");
  const tip = option.querySelector(".space-intro");
  info.onclick = () => {
    const open = tip.hidden;
    hideSpaceInfo();
    if (open) {
      info.setAttribute("aria-expanded", "true");
      tip.hidden = false;
      tip.scrollIntoView({ block: "nearest" });
      fadeView(tip, 0, 1, 180);
    }
  };
  return option;
}

function hideSpaceInfo() {
  const info = picker.querySelector('.space-info[aria-expanded="true"]');
  if (info) {
    info.setAttribute("aria-expanded", "false");
    get("#" + info.getAttribute("aria-controls")).hidden = true;
  }
  return info;
}

picker.addEventListener("click", event => {
  if (!event.target.closest(".space-info, .space-intro")) hideSpaceInfo();
});
picker.addEventListener("cancel", event => {
  const info = hideSpaceInfo();
  if (info) {
    event.preventDefault();
    info.focus();
  }
});

let choiceRequest;
picker.addEventListener("close", () => choiceRequest?.abort());

function retryNotice(parent, message, retry) {
  const note = document.createElement("p");
  note.setAttribute("role", "alert");
  note.textContent = message + " ";
  const button = document.createElement("button");
  button.className = "retry-choice";
  button.textContent = "Retry";
  button.onclick = retry;
  note.append(button);
  parent.replaceChildren(note);
}

async function chooseSlot(key, editId = null, preferSuite = false) {
  choiceRequest?.abort();
  choiceRequest = new AbortController();
  const signal = AbortSignal.any([request.signal, choiceRequest.signal]);
  const date = key.slice(0,10);
  const current = selections.get(editId);
  const others = cartLines().filter(line => line.id !== editId);
  const content = get("#picker-content");
  const time = inventory.get(key)?.time || current?.start_time;
  if (!time) return;

  content.innerHTML = '<h2 id="picker-heading"></h2><p></p><div class="existing"></div>' +
    '<div class="availability-check" role="status">Checking sessions…</div>';
  get("#picker-heading").textContent = current ? "Edit session" : "Choose a space";
  content.querySelector("p").textContent = labels[venue] + " · " + dayTitle(date) + " · " + key.slice(11);
  const existing = content.querySelector(".existing");
  if (current) {
    const remove = document.createElement("button");
    remove.className = "remove";
    remove.textContent = "Remove " + displaySetup(current);
    remove.onclick = () => { updateSelection(editId, null); picker.close(); };
    content.append(remove);
  } else {
    for (const line of covering(time)) {
      const edit = document.createElement("button");
      edit.textContent = "Edit " + displaySetup(line) + " · " + lineRange(line);
      edit.onclick = () => chooseSlot(lineKey(line), line.id);
      existing.append(edit);
    }
  }
  if (!picker.open) picker.showModal();
  picker.scrollTop = 0;
  const checking = content.querySelector(".availability-check");
  if (others.length >= 20) {
    checking.textContent = "One checkout can include up to 20 sessions.";
    return;
  }

  let options;
  try {
    const result = await bookingApi.search(venue, date, others, signal);
    if (signal.aborted || !picker.open) return;
    const slot = inventory.get(key);
    options = result.filter(item => item.start_time === time &&
      (!slot || slot.options.some(option => option.service_id === item.service_id)));
  } catch (error) {
    if (!signal.aborted) retryNotice(checking, error.message, () => chooseSlot(key, editId, preferSuite));
    return;
  }
  if (!options.length) {
    checking.textContent = "No further sessions are available at this time. Edit a selection or choose another start.";
    return;
  }

  checking.outerHTML = '<div class="space-options bays"></div><div class="modes"></div>';
  const bays = content.querySelector(".bays");
  const modes = content.querySelector(".modes");
  let durationRequest;
  let setup = current?.setup || "Golf";

  function mark(bay) {
    durationRequest?.abort();
    hideSpaceInfo();
    for (const item of bays.querySelectorAll(".space-choice")) {
      item.setAttribute("aria-pressed", item.dataset.bay === String(bay));
    }
    modes.replaceChildren();
  }

  function selectBay(bay, preferred) {
    mark(bay);
    const items = options.filter(option => option.bay === bay);
    if (bay === "suite") return selectMode(items[0], preferred);
    modes.innerHTML = '<p class="subhead">How would you like to play?</p><div class="choice-list"></div>';
    for (const option of items) {
      const button = document.createElement("button");
      button.textContent = games[option.mode];
      button.dataset.mode = option.mode;
      button.setAttribute("aria-pressed", "false");
      button.onclick = () => selectMode(option);
      modes.lastElementChild.append(button);
    }
    if (preferred) selectMode(items.find(item => item.service_id === preferred.service_id), preferred);
    fadeView(modes, 0, 1, 180);
  }

  function selectMode(option, preferred, quick = false) {
    for (const button of modes.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", button.dataset.mode === option.mode);
    }
    modes.querySelector(".duration")?.remove();
    const panel = document.createElement("div");
    panel.className = "duration";
    panel.innerHTML = '<div class="suite-duration"><div><strong></strong><span></span></div>' +
      '<div class="duration-buttons"><button class="round" aria-label="Shorter session">−</button>' +
      '<button class="round" aria-label="Longer session">+</button></div></div>' +
      '<div class="exact" role="status"></div><button class="solid save-suite"></button>';
    modes.append(panel);
    const save = panel.querySelector(".save-suite");
    const exact = panel.querySelector(".exact");
    const [less, more] = panel.querySelectorAll(".duration-buttons button");
    const { min, max, step } = option;
    let minutes = preferred?.minutes || min;
    if ((max && minutes > max) || minutes < min || (minutes !== min && (!step || (minutes - min) % step))) {
      minutes = min;
      quick = false;
    }
    if (option.bay === "suite") {
      const group = document.createElement("div");
      group.innerHTML = '<p class="setup-label" id="setup-label">Preferred setup</p>' +
        '<div class="setup-options" role="group" aria-labelledby="setup-label"></div>';
      for (const name of ["Golf", "Karaoke", "Movie", "Presentation", "F1"]) {
        const button = document.createElement("button");
        button.textContent = name;
        button.setAttribute("aria-pressed", name === setup);
        button.onclick = () => {
          setup = name;
          for (const other of button.parentNode.children) other.setAttribute("aria-pressed", button === other);
        };
        group.lastElementChild.append(button);
      }
      save.before(group);
    }

    async function check(autoSave = false) {
      durationRequest?.abort();
      durationRequest = new AbortController();
      const active = AbortSignal.any([signal, durationRequest.signal]);
      less.disabled = !step || minutes <= min;
      more.disabled = !step || (max != null && minutes + step > max);
      panel.querySelector(".duration-buttons").hidden = !step || max === min;
      panel.querySelector("strong").textContent = durationLabel(minutes);
      panel.querySelector("span").textContent = "";
      save.disabled = true;
      save.textContent = "Checking price…";
      exact.replaceChildren();
      try {
        const choice = await bookingApi.duration(venue, date, option, minutes, others, active);
        if (active.aborted || !picker.open) return;
        if (!choice) {
          save.textContent = "Duration unavailable";
          exact.textContent = "Try a different duration or start time.";
          return;
        }
        panel.querySelector("span").textContent = lineRange(choice);
        save.textContent = (current ? "Update" : "Add session") + " · " + priceLabel(choice);
        save.disabled = false;
        save.onclick = () => {
          if (active.aborted || !picker.open) return;
          const line = { ...choice, id: editId || crypto.randomUUID() };
          if (choice.bay === "suite") line.setup = setup;
          updateSelection(line.id, line);
          picker.close();
          statusText.textContent = "Selected " + lineRange(line) + ", " + displaySetup(line);
        };
        if (autoSave && preferred.price_minor === choice.price_minor && preferred.currency === choice.currency) save.click();
      } catch (error) {
        if (active.aborted) return;
        save.textContent = "Price unavailable";
        retryNotice(exact, error.message, () => check());
      }
    }
    less.onclick = () => { minutes -= step; check(); };
    more.onclick = () => { minutes += step; check(); };
    check(quick);
    panel.scrollIntoView({ block: "nearest" });
  }

  for (const bay of [1, 2, "suite"]) {
    const available = options.filter(item => item.bay === bay);
    const summary = available.length ? (bay === "suite" ? "Both bays · " : "") +
      "From " + durationLabel(Math.min(...available.map(item => item.min))) : "Unavailable";
    const element = spaceOption(bay, summary);
    const choice = element.querySelector(".space-choice");
    choice.disabled = !available.length;
    choice.onclick = () => selectBay(bay);
    bays.append(element);
  }

  const previous = others.filter(line => line.start_time < time).at(-1);
  const preferred = current || previous;
  const similar = options.find(item => item.service_id === preferred?.service_id);
  if (preferSuite && options.some(item => item.bay === "suite")) selectBay("suite");
  else if (similar) {
    if (preferred.setup) setup = preferred.setup;
    if (current) selectBay(current.bay, current);
    else if (!similar.max || preferred.minutes <= similar.max) {
      const repeat = document.createElement("button");
      repeat.className = "solid repeat-setup";
      repeat.textContent = "Use " + displaySetup(previous);
      repeat.onclick = () => {
        mark(similar.bay);
        selectMode(similar, previous, true);
      };
      bays.before(repeat);
    }
  }
  fadeView(bays, 0, 1, 180);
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
