// All API traffic, including lookup and confirmed-booking changes, is simulated.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit } = require("playwright");
const config = require("../booking-config.js");
const root = "https://anybirdie.invalid/";
const endpoint = config.baseUrl + "/bookings";
const cacheKey = "hyperscheduling-booking-library:" + encodeURIComponent(config.baseUrl);
const now = Date.now();
const at = hours => new Date(now + hours * 3600000).toISOString();
const booking = (id, hour, status = "confirmed") => ({
  org_id: "anybirdie", id, version: 2, service_name: "Katong Bay 1 · " + id,
  start_time: at(hour), end_time: at(hour + 1), time_zone: "Asia/Singapore", status,
  manage_token: "private-" + id, manage_url: "https://example.invalid/manage/" + id,
  cancellation: { allowed: true, reason: null }, rescheduling: { allowed: true, reason: null },
  price_minor: 5000, currency: "SGD", payment_status: "paid", extra: "unwanted-data"
});
const rows = [booking("later", 100), booking("past", -20), booking("now", -.5),
  booking("old", -48), booking("next", 48), booking("cancelled", 24, "cancelled")];
const pageOf = (items, next_cursor, total = rows.length) => ({
  org_id: "anybirdie", organization_name: "AnyBirdie", as_of: at(0), total, items, next_cursor
});
let browser;
before(async () => {
  browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
});
after(() => browser.close());

async function fixture(t, width = 360) {
  const page = await browser.newPage({ viewport: { width, height: 760 }, reducedMotion: "reduce" });
  const calls = [], errors = [];
  const scenario = { first: rows, details: {} };
  page.setDefaultTimeout(4500);
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (req.url().startsWith(root)) {
      return route.fulfill({ path: path.resolve(__dirname, "..", url.pathname.slice(1) || "index.html") });
    }
    if (!req.url().startsWith(endpoint)) {
      errors.push("Unexpected request");
      return route.abort();
    }
    const parts = url.pathname.slice(new URL(endpoint).pathname.length).split("/");
    const [, id, action] = parts;
    const key = req.headers()["idempotency-key"];
    const token = req.headers().authorization;
    const body = req.postDataJSON();
    const method = req.method();
    if (method === "POST" && !key) errors.push("Missing key");
    if (id === "lookup" ? token : token !== "Bearer " + (id ? "private-" + id : "lookup-secret")) errors.push("Incorrect bearer");
    if (/secret|private|0042|example|phone|pin/i.test(req.url())) errors.push("Sensitive query");
    calls.push({ id, action, key, method, query: url.searchParams, body });
    const ok = result => route.fulfill({ json: { ok: true, result } });
    const fail = (status, error) => route.fulfill({ status, headers: { "Retry-After": "2" }, json: { ok: false, error } });
    if (id === "lookup") {
      if (scenario.failLookup) return fail(...scenario.failLookup);
      if (scenario.dropLookup) return route.abort();
      const items = scenario.first;
      return ok({ ...pageOf(items.slice(0, 2), items.length > 2 ? "two" : null, items.length),
        lookup_token: "lookup-secret", expires_at: at(.25) });
    }
    if (!id) {
      if (scenario.failPage) return fail(409, scenario.failPage);
      if (scenario.pageDelay) await scenario.pageDelay;
      if (scenario.truncated) return ok(pageOf([], null));
      const next = url.searchParams.get("cursor") === "two";
      return ok(next ? pageOf(rows.slice(2, 4), "four") : pageOf(rows.slice(4), null));
    }
    const row = { ...rows.find(b => b.id === id), ...scenario.details };
    if (scenario.revoked) return fail(404, "NOT_FOUND");
    if (!action) return ok(row);
    if (action === "availability") return ok({ slots: [
      { start: row.start_time, end: row.end_time, remaining: 1 },
      { start: at(73), end: at(74), remaining: 0 },
      { start: at(72), end: at(73), remaining: 1 },
      { start: at(76), end: at(78), remaining: 1 }
    ] });
    if (scenario.drop) return route.abort();
    if (scenario.editError) return fail(409, scenario.editError);
    if (action === "reschedule") return ok({ ...row, ...body, version: 3 });
    if (action === "cancel") return ok({ ...row, status: "cancelled", version: 3 });
    errors.push("Unexpected booking action");
    return route.abort();
  });
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(root + "#my-bookings");
  await page.waitForSelector("#booking-history[open]");
  const click = name => page.getByRole("button", { name, exact: true }).click();
  async function search(byPhone = false, pin = "0042", number = "012 345 6789") {
    if (!await page.isVisible("#lookup-pin")) await page.click(".lookup summary");
    if (byPhone) {
      await click("Phone");
      await page.click("#booking-history .dial");
      await page.fill("#lookup-country-menu input", "Malaysia");
      await page.click("#lookup-dial-MY");
      await page.fill("#lookup-phone", number);
    } else await page.fill("#lookup-email", "customer@example.invalid");
    await page.fill("#lookup-pin", pin);
    await click("Find my bookings");
  }
  const cache = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), cacheKey);
  const imported = async () => { await page.waitForSelector(".library-groups"); };
  const fits = async () => assert.ok(await page.locator("#booking-history").evaluate(el =>
    el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width <= innerWidth));
  return { page, calls, scenario, click, search, cache, imported, fits };
}

test("email and leading-zero PIN import all pages, group and reload without another lookup", async t => {
  const { page, search, calls, cache, imported, fits, click } = await fixture(t, 320);
  assert.equal(await page.getAttribute("#lookup-pin", "type"), "password");
  await fits();
  await search(); await imported();
  assert.deepEqual(calls[0].body, { email: "customer@example.invalid", pin: "0042" });
  assert.deepEqual(calls.map(c => c.method), ["POST", "GET", "GET"]);
  assert.deepEqual(calls.slice(1).map(c => c.query.get("cursor")), ["two", "four"]);
  assert.equal((await cache()).items.length, 6);
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert.doesNotMatch(stored, /customer@|lookup-secret|unwanted-data|"pin"|lookup_token/);
  const order = () => page.locator(".library-row:visible").evaluateAll(rows => rows.map(el => el.dataset.booking));
  assert.deepEqual(await order(), ["now", "next", "later"]);
  await page.getByRole("tab", { name: "Past" }).click();
  assert.deepEqual(await order(), ["past", "old"]);
  await page.click(".library-groups summary");
  assert.deepEqual(await order(), ["past", "old", "cancelled"]);
  await click("Search saved bookings");
  await page.fill(".library-groups input", "Katong old");
  assert.deepEqual(await order(), ["old"]);
  await page.getByRole("tab", { name: "Past" }).press("ArrowLeft");
  assert.deepEqual(await order(), []);
  await page.fill(".library-groups input", "next");
  assert.deepEqual(await order(), ["next"]);
  await fits();
  await page.reload(); await imported();
  assert.equal(calls.length, 3);
  assert.match(await page.innerText("#booking-history"), /Last imported/);
  assert.equal(await page.locator(".library-row:visible").count(), 3);
  page.once("dialog", d => d.accept());
  await click("Forget saved bookings");
  await page.waitForSelector("#lookup-pin");
  assert.equal(await cache(), null);
});

test("phone lookup uses searchable dial codes and sign-out removes the cached library", async t => {
  const { page, search, calls, cache, imported, fits } = await fixture(t);
  await search(true); await imported();
  assert.deepEqual(calls[0].body, { phone: "+60123456789", pin: "0042" });
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert.doesNotMatch(stored, /60123456789|lookup-secret|"pin"/);
  await fits();
  await page.evaluate(() => window.dispatchEvent(new Event("anybirdie:signout")));
  assert.equal(await cache(), null);
  assert.equal(await page.locator(".library-row").count(), 0);
});

test("invalid PIN, list changes, incomplete pages and throttling preserve the previous list", async t => {
  const { page, scenario, search, calls, cache, imported } = await fixture(t);
  scenario.first = rows.slice(0, 1);
  await search(); await imported();
  const start = await cache();
  scenario.first = rows;
  scenario.failLookup = [401, "PIN_NOT_RECOGNIZED"];
  await search();
  await page.getByText(/didn’t match/).waitFor();
  assert.equal(await page.inputValue("#lookup-pin"), "");
  scenario.failLookup = null;
  for (const [code, message] of [["LIST_CHANGED", /changed during/], ["LOOKUP_EXPIRED", /search expired/]]) {
    scenario.failPage = code;
    await search();
    await page.getByText(message).waitFor();
    assert.deepEqual(await cache(), start);
  }
  scenario.failPage = null;
  scenario.truncated = true;
  await search(); await page.getByText(/verify its response/).waitFor();
  assert.deepEqual(await cache(), start);
  scenario.failLookup = [429, "RATE_LIMITED"];
  await search(); await page.getByText(/Too many requests/).waitFor();
  const count = calls.length;
  await search(); await page.getByText(/Too many requests/).waitFor();
  assert.equal(calls.length, count);
  assert.deepEqual(await cache(), start);
});

test("a dropped lookup reuses its key and only a completed import adds bookings", async t => {
  const { page, scenario, search, calls, cache, imported } = await fixture(t);
  await search(); await imported();
  scenario.first = [booking("different", 30)];
  scenario.dropLookup = true;
  await search(); await page.getByText(/verify its response/).waitFor();
  const key = calls.at(-1).key;
  assert.notEqual(key, calls[0].key);
  scenario.dropLookup = false;
  await search(); await page.waitForSelector('[data-booking="different"]');
  assert.equal(key, calls.at(-1).key);
  assert.deepEqual((await cache()).items.map(b => b.id), [...rows.map(b => b.id), "different"]);
});

test("two PINs on one phone and another number stack, refresh and survive a reload", async t => {
  const { page, scenario, calls, search, cache, imported, fits } = await fixture(t, 320);
  const first = booking("first", 26), second = booking("second", 28), third = booking("third", 30);
  scenario.first = [first];
  await search(true); await imported();
  scenario.first = [second];
  await search(true, "0078");
  await page.waitForSelector('[data-booking="second"]');
  assert.equal(calls[0].body.phone, calls[1].body.phone);
  assert.equal(calls[1].body.pin, "0078");
  assert.equal(await page.locator(".library-row").count(), 2);
  scenario.first = [third];
  await search(true, "0011", "012 345 1234");
  await page.waitForSelector('[data-booking="third"]');
  assert.notEqual(calls[2].body.phone, calls[0].body.phone);
  scenario.first = [{ ...first, version: 3, service_name: "Updated first", manage_token: "renewed-access" }];
  await search(true);
  await page.getByText("Updated first").waitFor();
  assert.equal((await cache()).items.find(b => b.id === first.id).manage_token, "renewed-access");
  const beforeEmpty = await cache();
  scenario.first = [];
  await search(true, "0099");
  await page.getByText(/No bookings are linked/).waitFor();
  assert.deepEqual(await cache(), beforeEmpty);
  await page.reload(); await imported();
  assert.equal(await page.locator(".library-row").count(), 3);
  assert.deepEqual((await cache()).items.map(b => b.id), ["first", "second", "third"]);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
    /60123456789|60123451234|lookup-secret|"pin"|"0078"|"0011"/);
  await fits();
});

test("searches retain original confirmation links until the customer forgets them", async t => {
  const { page, search, click, cache } = await fixture(t);
  const key = "anybirdie.booking-link.v1.original";
  await page.evaluate(([key, line]) => localStorage.setItem(key, JSON.stringify(line)), [key, {
    venue: "katong", bay: 1, mode: "course", minutes: 60, start_time: at(3), end_time: at(4),
    url: "https://example.invalid/manage/original"
  }]);
  await page.reload();
  await page.waitForSelector('[data-booking="original"]');
  await search(); await page.waitForSelector('[data-booking="next"]');
  // Locally saved and imported sessions have the same single action.
  assert.equal(await page.locator("#sessions-upcoming button").count(), 4);
  assert.equal(await page.locator(".library-panel .library-icon, .library-panel a").count(), 0);
  await page.click('[data-booking="original"]');
  assert.equal(await page.innerText("#history-title"), "Booking details");
  assert.equal(await page.getByRole("link", { name: /Open in HyperScheduling/ }).getAttribute("href"), "https://example.invalid/manage/original");
  const href = await page.getByText("Request invoice by email").getAttribute("href");
  assert.match(href, /^mailto:team@anybirdie.com/);
  assert.doesNotMatch(href, /example.invalid|manage|https/);
  await page.click("#library-content .library-link");
  page.once("dialog", d => d.accept());
  await click("Forget saved bookings");
  await page.waitForSelector("#lookup-pin");
  assert.equal(await cache(), null);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), null);
});

test("PDF invoices use the fresh session price and payment status in both tabs", async t => {
  const { page, scenario, calls, search, imported, fits } = await fixture(t, 320);
  const invoiceText = require("./invoice-assert.cjs");
  await search(); await imported();
  assert.doesNotMatch(await page.innerText("#booking-history"), /Each search adds|Anyone using this browser|Private confirmations/);
  scenario.details = { price_minor: 1795, payment_status: "paid" };
  await page.click('[data-booking="next"]');
  const next = await invoiceText(page);
  assert.equal(calls.at(-1).id, "next");
  assert.match(next, /AB-next/);
  assert.match(next, /SGD 17\.95/);
  assert.match(next, /\nPaid\n/);
  await fits();
  await page.click("#library-content .library-link");
  await page.getByRole("tab", { name: "Past" }).click();
  scenario.details = { price_minor: 0, payment_status: "pay_at_venue" };
  await page.click('[data-booking="old"]');
  const old = await invoiceText(page);
  assert.match(old, /AB-old/);
  assert.match(old, /SGD 0\.00/);
  assert.doesNotMatch(old, /\nPaid\n/);
  await page.click("#library-content .library-link");
  await page.click(".library-groups summary");
  await page.click('[data-booking="cancelled"]');
  const cancelled = await invoiceText(page);
  assert.match(cancelled, /CANCELLED/);
  assert.match(cancelled, /Original session total/);
});

test("rescheduling uses the server pair and version, preserves import time and survives a lost response", async t => {
  const { page, search, calls, cache, imported, click, scenario, fits } = await fixture(t, 320);
  await search(); await imported();
  const start = await cache();
  scenario.details = { version: 5 };
  await page.click('[data-booking="next"]');
  await click("Reschedule");
  assert.equal(calls[3].method, "GET");
  assert.equal(calls[3].id, "next");
  await page.waitForSelector(".replacement-grid button");
  const date = new Date(now + 80 * 3600000).toISOString().slice(0, 10);
  await page.fill("#library-content input[type=date]", date);
  await page.waitForSelector(".replacement-grid button");
  assert.equal(calls.at(-1).action, "availability");
  assert.equal(calls.at(-1).query.get("date"), date);
  assert.equal(calls.at(-1).query.get("time_zone"), "Asia/Singapore");
  assert.equal(await page.locator(".replacement-grid button").count(), 1);
  await fits();
  await page.click(".replacement-grid button");
  scenario.drop = true;
  await click("Confirm new time");
  await page.getByText(/result is uncertain/).waitFor();
  const initial = calls.at(-1);
  assert.deepEqual(initial.body, { version: 5, start_time: at(72), end_time: at(73) });
  scenario.drop = false;
  await click("Retry same request");
  await page.getByText(/Booking rescheduled/).waitFor();
  assert.equal(calls.at(-1).key, initial.key);
  const end = await cache();
  assert.equal(end.saved_at, start.saved_at);
  assert.equal(end.items.find(b => b.id === "next").start_time, at(72));
  await page.reload(); await imported();
  assert.deepEqual(await cache(), end);
});

test("server permissions, explicit cancellation and stale edit recovery", async t => {
  const { page, scenario, search, calls, click, cache, imported } = await fixture(t, 1280);
  await search(); await imported();
  scenario.details = { cancellation: { allowed: false, reason: "Too late" }, rescheduling: { allowed: false, reason: "Too late" } };
  await page.click('[data-booking="now"]');
  await page.getByText(/Cancellation unavailable/).waitFor();
  assert.equal(await page.getByRole("button", { name: /Reschedule|Cancel booking/ }).count(), 0);
  await page.click("#library-content .library-link");
  scenario.details = {};
  await page.click('[data-booking="later"]');
  await click("Cancel booking");
  assert.equal(calls.at(-1).method, "GET");
  scenario.editError = "STALE_EDIT";
  await click("Confirm cancellation");
  await page.getByText(/This booking changed/).waitFor();
  const previous = calls.at(-1);
  scenario.editError = null;
  scenario.details = { version: 9 };
  await click("Reload booking"); await click("Cancel booking"); await click("Confirm cancellation");
  await page.getByText(/Booking cancelled/).waitFor();
  assert.equal(calls.at(-1).action, "cancel");
  assert.deepEqual(calls.at(-1).body, { version: 9 });
  assert.notEqual(calls.at(-1).key, previous.key);
  assert.equal((await cache()).items.find(b => b.id === "later").status, "cancelled");
  assert.equal(await page.isVisible('[data-booking="later"]'), false);
  await page.getByRole("tab", { name: "Past" }).click();
  await page.click(".library-groups summary");
  assert.equal(await page.isVisible('[data-booking="later"]'), true);
});

test("a conflict keeps the time and revoked access removes only the affected row", async t => {
  const { page, scenario, search, click, cache, imported } = await fixture(t);
  await search(); await imported();
  await page.click('[data-booking="next"]');
  await click("Reschedule");
  await page.click(".replacement-grid button");
  scenario.editError = "CONFLICT";
  await click("Confirm new time");
  await page.getByText(/no longer be available/).waitFor();
  assert.equal((await cache()).items.find(b => b.id === "next").start_time, at(48));
  scenario.revoked = true;
  await click("Reload booking");
  await page.getByText(/access has expired/).waitFor();
  assert.equal((await cache()).items.length, 5);
  assert.equal(await page.locator('[data-booking="next"]').count(), 0);
});

test("signing out during pagination prevents a late response from repopulating storage", async t => {
  const { page, search, scenario, cache, imported } = await fixture(t);
  scenario.first = rows.slice(0, 1);
  await search(); await imported();
  scenario.first = rows;
  let release;
  scenario.pageDelay = new Promise(resolve => { release = resolve; });
  const request = page.waitForRequest(req => req.url().includes("/bookings?cursor=two"));
  await search(); await request;
  assert.equal((await cache()).items.length, 1);
  await page.evaluate(() => window.dispatchEvent(new Event("anybirdie:signout")));
  release();
  await page.waitForSelector("#lookup-pin");
  assert.equal(await cache(), null);
  assert.equal(await page.locator(".library-row").count(), 0);
});

test("blocked storage permits an in-memory import and displays a warning", async t => {
  const { page, search, imported, cache } = await fixture(t);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new Error("Storage denied"); };
  });
  await search(); await imported();
  assert.match(await page.innerText("#library-storage"), /this tab only/);
  assert.equal(await cache(), null);
  await page.click('[data-booking="next"]');
  await page.getByRole("button", { name: "Reschedule" }).waitFor();
});

test("old libraries survive beyond 30 days and navigation never repeats a lookup", async t => {
  const { page, calls, search, imported, cache, click } = await fixture(t, 320);
  await search(); await imported();
  await click("Close My Bookings");
  await page.waitForURL(root);
  await click("My Bookings"); await imported();
  await page.goBack();
  await page.waitForSelector("#booking-history", { state: "hidden" });
  await page.goForward(); await imported();
  await page.evaluate(key => {
    const saved = JSON.parse(localStorage.getItem(key));
    saved.saved_at -= 730 * 86400000;
    localStorage.setItem(key, JSON.stringify(saved));
  }, cacheKey);
  await page.reload();
  await imported();
  assert.equal((await cache()).items.length, rows.length);
  assert.ok((await cache()).saved_at < now - 729 * 86400000);
  assert.equal(calls.length, 3);
});
