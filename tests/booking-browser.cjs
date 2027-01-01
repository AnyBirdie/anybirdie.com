// Run with Playwright installed. Every URL is intercepted. There is no live checkout path.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit } = require("playwright");
const config = require("../booking-config.js");
const root = new URL("../", config.checkout.return_url).href;
const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const dayAfter = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
const outlet = config.outlets.kitchener;
const slot = time => '.row[data-key="' + today + "/" + time + '"]';
const later = () => new Date(Date.now() + 300000).toISOString();
let browser;
before(async () => {
  browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
});
after(() => browser.close());

async function fixture(t, scenario = {}) {
  const page = await browser.newPage({ storageState: scenario.storageState, reducedMotion: "reduce", viewport: { width: scenario.mobile ? 360 : 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  const calls = [], errors = [];
  let items, total, status = "pending";
  const details = () => ({
    checkout_id: "attempt-1", status, reserved: status === "confirmed", expires_at: later(), server_time: new Date().toISOString(),
    currency: "SGD", total_minor: total, payment_status: scenario.payment || (scenario.online ? "unpaid" : "pay_at_venue"),
    bookings: status === "confirmed" ? items.map((item, i) => ({ ...item, manage_url: "https://example.invalid/manage/" + i })) : []
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.href.startsWith(root)) {
      let file = url.pathname.slice(new URL(root).pathname.length) || "index.html";
      if (file === "booking/confirmation") file += "/index.html";
      return route.fulfill({ path: path.resolve(__dirname, "..", file) });
    }
    if (url.origin === "https://payment.invalid") return route.fulfill({ body: "Mock payment page" });
    if (!url.href.startsWith(config.baseUrl + "/")) {
      errors.push("Unexpected network access");
      return route.abort();
    }
    const endpoint = url.pathname.slice(new URL(config.baseUrl).pathname.length);
    const method = request.method(), headers = request.headers();
    const body = request.postDataJSON();
    const date = body?.date || url.searchParams.get("date");
    calls.push({ endpoint, date, body, method, key: headers["idempotency-key"] });
    if (method !== "GET" && !headers["idempotency-key"]) errors.push("Missing request key");
    if (endpoint.startsWith("/checkouts/") && headers.authorization !== "Bearer mock-private") errors.push("Missing bearer");
    if (endpoint === "/checkouts" && headers.authorization) errors.push("Unexpected bearer");
    if (url.href.includes("mock-private")) errors.push("Token in URL");
    const ok = result => route.fulfill({ json: { ok: true, result } });
    const reject = (error, message) => route.fulfill({ status: 409, json: { ok: false, error, message } });
    if (endpoint === "/quotes") {
      items = body.items;
      total = body.voucher_code === "BIRDIE" ? 0 : 4500 * items.length;
      return ok({ quote_id: "q", quote_token: "mock-quote", expires_at: scenario.expiredQuote ? new Date(Date.now() - 5000).toISOString() : later(),
        payment_required: !!scenario.online && total > 0,
        currency: "SGD", total_minor: total, items: items.map(item => ({ ...item, price_minor: total ? 4500 : 0, currency: "SGD" })),
        policies: [{ name: "House rules", content: "Review before confirming.", id: "required", required: true }] });
    }
    if (endpoint === "/checkouts" && method === "POST") {
      if (scenario.checkoutError) return reject(scenario.checkoutError, "Review your selection.");
      if (scenario.noStripe) return reject("PAYMENTS_NOT_READY", "Online payments are not configured.");
      status = scenario.status || (scenario.online && total > 0 ? "pending" : "confirmed");
      if (scenario.lostCheckout) {
        scenario.lostCheckout = false;
        return route.abort();
      }
      return ok({ ...details(), checkout_token: "mock-private",
        checkout_url: scenario.redirect ? "https://payment.invalid/session" : undefined });
    }
    if (endpoint === "/checkouts/attempt-1/resume" && method === "POST") {
      return ok({ ...details(), checkout_url: "https://payment.invalid/same-attempt" });
    }
    if (endpoint === "/checkouts/attempt-1") {
      if (method === "DELETE") status = "cancelled";
      else if (scenario.status) status = scenario.status;
      return ok(details());
    }
    if (!/^\/(resources|services)\//.test(endpoint) && endpoint !== "/availability/search") {
      errors.push("Unexpected API request");
      return route.abort();
    }
    if (scenario.delay && endpoint.includes(outlet.bays[1])) await scenario.delay;
    if (scenario.failBay && endpoint.includes(outlet.bays[1])) return reject("FORBIDDEN", "Try this date again.");
    if (method === "GET" && endpoint.endsWith("/blocks")) {
      if (scenario.waitForDay) await scenario.waitForDay(date);
      if (date === scenario.failedDay) return reject("FORBIDDEN", "Couldn’t check this date.");
    }
    const location = scenario.katong ? config.outlets.katong : outlet;
    const services = location.services.filter(s => body ? body.filters.service_ids.includes(s.id) :
      endpoint.includes(s.id) || endpoint.includes(location.bays[s.bay]));
    const availability = services.map(service => {
      const suite = service.bay === "suite", range = service.mode === "range";
      const min = suite ? 180 : range ? 30 : 60;
      const minutes = body?.duration_minutes || Number(url.searchParams.get("duration_minutes")) || min;
      const ids = suite ? Object.values(location.bays) : [location.bays[service.bay]];
      const slots = Array.from({ length: scenario.slotsPerDay ?? 16 }, (_, i) => {
        const start = Date.parse(date + "T04:00:00Z") + i * 1800000;
        return { start: new Date(start).toISOString(), end: new Date(start + minutes * 60000).toISOString(),
          price_minor: minutes === min ? 5000 : 8350, currency: "SGD", remaining: 1, maximum_duration_minutes: min + 60 };
      });
      return { service_id: service.id, resource_ids: ids, service: {
        minimum_duration_minutes: min, duration_step_minutes: range ? 30 : 60, maximum_duration_minutes: min + 60
      }, slots };
    });
    return ok({ date, time_zone: config.timeZone, complete: true, availability });
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const click = selector => page.click(selector);
  const button = name => page.getByRole("button", { name, exact: true }).click();
  const open = async (day = today) => {
    await page.goto(root);
    await click("#intro");
    await click(".booking");
    await click(scenario.katong ? "[data-venue=katong]" : "[data-venue=kitchener]");
    await page.waitForSelector("#month-label");
    if (day.slice(0, 7) !== today.slice(0, 7)) await click("#next-month");
    await click('[data-day="' + day + '"]');
    await click("#submit-day");
  };
  const select = async (time = "12:00", bay = 1, mode = "course") => {
    await click(slot(time));
    await click('.space-choice[data-bay="' + bay + '"]');
    if (bay !== "suite") await click('[data-mode="' + mode + '"]');
    await click(".save-suite:enabled");
  };
  const review = async () => {
    if (scenario.mobile) await click("#review");
    await click((scenario.mobile ? "#picker" : "#basket") + " .quote-sessions");
    await page.fill("#checkout [name=name]", "Test Person");
    await page.fill("#checkout [name=email]", "test@example.invalid");
    await page.fill("#checkout [name=phone]", "+6580000000");
    await page.check("#checkout [type=checkbox]");
  };
  return { page, calls, click, button, open, select, review };
}

test("mobile cart, simultaneous bays, edit exclusion, policy, double submit, lost checkout response and refresh", async t => {
  const { page, calls, click, button, open, select, review } = await fixture(t, { mobile: true, lostCheckout: true });
  await open();
  await select();
  await select("12:00", 2, "range");
  assert.match(await page.innerText(slot("12:00")), /Bay 1.*Bay 2/s);
  await click(slot("12:00"));
  await click(".existing button:first-child");
  await page.waitForSelector(".save-suite:enabled");
  const search = calls.filter(call => call.endpoint === "/availability/search").at(-1);
  assert.deepEqual(search.body.items.map(item => item.service_id), [outlet.services[2].id]);
  assert.ok(await page.isDisabled('[data-bay="suite"]'));
  await click(".close-picker");
  await click(slot("13:00"));
  await click(".repeat-setup");
  await page.waitForSelector("#picker", { state: "hidden" });
  await review();
  await page.uncheck("#checkout [type=checkbox]");
  await click("#checkout .customer button[type=submit]");
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 0);
  await page.check("#checkout [type=checkbox]");
  await page.locator("#checkout .customer button[type=submit]").evaluate(button => { button.click(); button.click(); });
  await page.getByText("Request interrupted").waitFor();
  await page.reload();
  await button("Retry");
  await page.getByText("Booking confirmed — payment at venue").waitFor();
  const attempts = calls.filter(c => c.endpoint === "/checkouts");
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.deepEqual(attempts[0].body.accepted_policy_ids, ["required"]);
  assert.equal(attempts[0].body.customer.phone, "+6580000000");
  assert.equal(attempts[0].body.return_url, config.checkout.return_url);
  assert.equal(attempts[0].body.cancel_url, config.checkout.cancel_url);
  assert.equal(attempts[0].body.quote_token, "mock-quote");
  assert.match(await page.innerText("#checkout"), /SGD\s*135\.00/);
  assert.equal(await page.getByText("Manage booking").count(), 3);
  await page.reload();
  await page.getByText("Booking confirmed — payment at venue").waitFor();
  assert.equal(calls.at(-1).method, "GET");
  await button("Done");
  await button("My Bookings");
  assert.equal(await page.locator(".library-row").count(), 3);
  // The fixed noon fixtures can be over by the time the test runs in Singapore.
  if (!await page.locator(".library-row").first().isVisible()) await page.click("#tab-past");
  await page.locator(".library-row").first().click();
  const pdf = await require("./invoice-assert.cjs")(page);
  assert.match(pdf, /SGD 45\.00/);
  assert.match(pdf, /Payment at venue/);
  assert.doesNotMatch(pdf, /SGD 135\.00|SGD 50\.00|\nPaid\n/);
});

test("required online payment error stays unconfirmed, Suite extension", async t => {
  const { page, calls, click, button, open, review } = await fixture(t, { online: true, noStripe: true });
  await open();
  await click(slot("12:00"));
  await click('[data-bay="suite"]');
  await button("Longer session");
  await page.getByText(/Add session.*83.50/).waitFor();
  await click(".save-suite:enabled");
  await click(slot("13:00"));
  await page.getByText(/No further sessions/).waitFor();
  await click(".close-picker");
  await review();
  await button("Continue to payment");
  await page.getByText("Online payments are not configured.").waitFor();
  assert.equal(await page.getByText(/Booking confirmed/).count(), 0);
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 1);
  assert.equal(calls.at(-1).endpoint, "/checkouts");
});

const warning = "Your time is not reserved while you pay. We’ll check availability again after payment. If your sessions cannot be confirmed, your payment will be refunded.";

test("paid checkout persists before redirect, recovery only reads, resume keeps the attempt, paid status alone is insufficient", async t => {
  const scenario = { online: true, redirect: true, mobile: true };
  const { page, calls, open, select, review, button } = await fixture(t, scenario);
  await open(); await select(); await review();
  assert.equal(await page.innerText("#checkout .payment-warning"), warning);
  await button("Continue to payment");
  await page.waitForURL("https://payment.invalid/session");
  await page.goto(config.checkout.return_url + "?status=confirmed&paid=true");
  await page.getByText("Checking payment", { exact: true }).waitFor();
  assert.equal(await page.getByText(/Booking confirmed/).count(), 0);
  await page.reload();
  await page.getByText("Checking payment", { exact: true }).waitFor();
  assert.equal(calls.at(-1).method, "GET");
  await button("Resume payment");
  await page.waitForURL("https://payment.invalid/same-attempt");
  assert.deepEqual(calls.at(-1).body, config.checkout);
  assert.equal(calls.at(-1).endpoint, "/checkouts/attempt-1/resume");
  scenario.payment = "paid";
  await page.goto(config.checkout.return_url);
  await page.getByText("Checking payment", { exact: true }).waitFor();
  assert.equal(await page.getByText(/Booking confirmed/).count(), 0);
  scenario.status = "confirmed";
  await page.getByText("Booking confirmed", { exact: true }).waitFor();
  assert.equal(await page.getByText("Manage booking").getAttribute("href"), "https://example.invalid/manage/0");
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 1);
});

test("a pending attempt can be cancelled privately, a return without a token cannot confirm", async t => {
  const { page, calls, open, select, review, button } = await fixture(t, { online: true });
  await open(); await select(); await review(); await button("Continue to payment");
  await button("Cancel checkout");
  await page.getByText("Checkout cancelled").waitFor();
  assert.equal(calls.at(-1).method, "DELETE");
  assert.equal(calls.at(-1).endpoint, "/checkouts/attempt-1");
  await button("Close");
  await page.goto(config.checkout.return_url + "?status=confirmed");
  await page.getByText(/no private booking details/).waitFor();
});

test("paid but unavailable multi-session cart shows a full refund, never a partial confirmation", async t => {
  const scenario = { online: true, redirect: true };
  const { page, calls, open, select, review, button } = await fixture(t, scenario);
  await open(); await select(); await select("12:00", 2); await review(); await button("Continue to payment");
  await page.waitForURL("https://payment.invalid/session");
  scenario.status = "failed";
  scenario.payment = "refund_pending";
  await page.goto(config.checkout.return_url + "?status=success");
  await page.getByText("Full refund pending").waitFor();
  assert.equal(await page.getByText("Manage booking").count(), 0);
  scenario.payment = "refunded";
  await page.getByText("Refund issued").waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => key.includes("booking-link"))), false);
  assert.match(await page.innerText("#checkout"), /Bank posting time varies/);
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 1);
  assert.equal(calls.find(c => c.endpoint === "/quotes").body.items.length, 2);
});

test("refund failure displays the reference and contact route even on an HTTP 200", async t => {
  const { page, open, select, review, button } = await fixture(t, { online: true, status: "failed", payment: "refund_failed" });
  await open(); await select(); await review(); await button("Continue to payment");
  await page.getByText("Refund failed").waitFor();
  assert.match(await page.innerText("#checkout"), /attempt-1/);
  assert.equal(await page.getByRole("link", { name: "Contact AnyBirdie" }).getAttribute("href"), "mailto:team@anybirdie.com");
});

test("a failed checkout never offers booking links even on an HTTP 200", async t => {
  const { page, open, select, review, button } = await fixture(t, { online: true, status: "failed" });
  await open(); await select(); await review(); await button("Continue to payment");
  await page.getByText("Checkout failed").waitFor();
  assert.match(await page.innerText("#checkout"), /No booking was confirmed/);
  assert.equal(await page.locator("#checkout a").count(), 0);
});

test("pending polling has a fixed budget and never starts or resumes payment", async t => {
  const { page, calls, open, select, review, button } = await fixture(t, { online: true });
  await page.clock.install();
  await open(); await select(); await review(); await button("Continue to payment");
  await page.getByText("Checking payment", { exact: true }).waitFor();
  for (const delay of [1000, 2000, 4000, 8000, 16000]) {
    const read = page.waitForResponse(response => response.url().endsWith("/checkouts/attempt-1"));
    await page.clock.fastForward(delay + 50);
    await read;
    await page.getByText("Checking payment", { exact: true }).waitFor();
  }
  await page.getByText(/Automatic checks have paused/).waitFor();
  await page.clock.fastForward(120000);
  const attempts = calls.filter(c => c.endpoint.startsWith("/checkouts"));
  assert.deepEqual(attempts.map(c => c.method), ["POST", "GET", "GET", "GET", "GET", "GET"]);
});

test("optional voucher requires a fresh quote and agreement, zero due confirms directly", async t => {
  const { page, calls, open, select, review, button } = await fixture(t, { online: true });
  await open(); await select(); await review();
  await page.click(".voucher summary");
  await page.fill(".voucher input", "BIRDIE");
  await button("Apply");
  await page.getByText("No payment required.").waitFor();
  assert.equal(await page.isChecked("#checkout [type=checkbox]"), false);
  await page.check("#checkout [type=checkbox]");
  await button("Confirm booking");
  await page.getByText(/Booking confirmed/).waitFor();
  assert.equal(calls.at(-2).body.voucher_code, "BIRDIE");
  assert.equal(calls.at(-1).body.voucher_code, undefined);
  assert.equal(calls.at(-1).endpoint, "/checkouts");
});

test("availability error and changed quote are recoverable with details preserved and new consent", async t => {
  const scenario = { failBay: true, checkoutError: "QUOTE_CHANGED" };
  const { page, click, button, open, select, review } = await fixture(t, scenario);
  await open();
  await page.waitForSelector("#retry-day");
  scenario.failBay = false;
  await click("#retry-day");
  await select();
  await review();
  await button("Confirm booking");
  await button("Refresh quote");
  await page.waitForSelector("#checkout .customer");
  assert.equal(await page.inputValue("#checkout [name=email]"), "test@example.invalid");
  assert.equal(await page.isChecked("#checkout [type=checkbox]"), false);
});

test("expired checkout restores sessions and contact details without submitting a new booking", async t => {
  const scenario = { online: true };
  const { page, calls, open, select, review, button, click } = await fixture(t, scenario);
  await open(); await select(); await review(); await button("Continue to payment");
  await page.getByText("Checking payment", { exact: true }).waitFor();
  scenario.status = "expired";
  await button("Check booking status");
  await page.getByText("Checkout expired").waitFor();
  await button("Review sessions");
  await click("#basket .quote-sessions");
  await page.waitForSelector("#checkout .customer");
  assert.equal(await page.inputValue("#checkout [name=email]"), "test@example.invalid");
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 1);
});

test("expired quote requires fresh review, slot conflict goes back to updated availability", async t => {
  const scenario = { expiredQuote: true, checkoutError: "SLOT_UNAVAILABLE" };
  const { page, calls, open, select, review, button } = await fixture(t, scenario);
  await open(); await select(); await review();
  scenario.expiredQuote = false;
  await button("Refresh quote");
  await page.waitForSelector("#checkout .customer");
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 0);
  await page.check("#checkout [type=checkbox]");
  await button("Confirm booking");
  await page.getByText("Session unavailable", { exact: true }).waitFor();
  await button("Back to sessions");
  await page.waitForSelector(slot("12:00"));
  assert.equal(calls.filter(c => c.endpoint === "/checkouts").length, 1);
});

test("a superseded date request cannot replace a newer outlet", async t => {
  let unblock;
  const scenario = { delay: new Promise(resolve => { unblock = resolve; }) };
  const { page, click, open } = await fixture(t, scenario);
  await open();
  await click(".loading-back");
  await click("#change-venue");
  await click("[data-venue=katong]");
  await click('[data-day="' + today + '"]');
  await click("#submit-day");
  await page.waitForSelector("#schedule-title");
  unblock();
  await page.waitForTimeout(250);
  assert.equal(await page.innerText("#schedule-title"), "Katong");
  assert.equal(await page.locator(".row").count(), 0);
});

test("narrow voucher controls and searchable phone codes handle national numbers", async t => {
  const { page, calls, open, select, review, click, button } = await fixture(t, { mobile: true });
  await open(); await select(); await review();
  assert.doesNotMatch(await page.innerText("#checkout"), /Quote valid until/);
  await click(".voucher summary");
  for (const width of [280, 320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    const fits = await page.locator(".voucher button").evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length === 1 && el.getBoundingClientRect().right <= el.form.getBoundingClientRect().right + 1;
    });
    assert.ok(fits);
  }
  assert.equal(await page.innerText(".dial"), "+65");
  await click(".dial");
  await page.fill("#country-menu input", "+44");
  await page.getByRole("option", {name: /United Kingdom/}).click();
  assert.equal(await page.innerText(".dial"), "+44");
  await click(".dial");
  await page.fill("#country-menu input", "Malay");
  await page.press("#country-menu input", "Enter");
  assert.equal(await page.innerText(".dial"), "+60");
  await page.fill("#phone-number", "012 345 6789");
  await page.reload();
  await page.getByText("Review your booking").waitFor();
  assert.equal(await page.innerText(".dial"), "+60");
  await page.check("#checkout [type=checkbox]");
  await button("Confirm booking");
  await page.getByText(/Booking confirmed/).waitFor();
  assert.equal(calls.at(-1).body.customer.phone, "+60123456789");
});

test("private links can be copied, reopened from browser storage and removed locally", async t => {
  const { page, open, select, review, button } = await fixture(t, { mobile: true });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async text => { window.copied = text; } }
  }));
  await open(); await select(); await review();
  await button("Confirm booking");
  await page.getByText(/Booking confirmed/).waitFor();
  const url = "https://example.invalid/manage/0";
  assert.equal(await page.innerText(".confirmation-url"), url);
  await button("Copy link");
  assert.equal(await page.evaluate(() => window.copied), url);
  await button("Done");
  const storageState = await page.context().storageState();
  assert.doesNotMatch(JSON.stringify(storageState), /mock-private|mock-quote/);
  const links = storageState.origins[0].localStorage.filter(entry => entry.name.includes("booking-link"));
  assert.doesNotMatch(JSON.stringify(links), /test@example.invalid|Test Person|6580000000/);
  const returning = await fixture(t, { mobile: true, storageState });
  await returning.page.goto(root);
  await returning.click("#intro");
  await returning.button("My Bookings");
  const entry = returning.page.locator(".library-row");
  if (!await entry.isVisible()) await returning.page.click("#tab-past");
  assert.match(await entry.innerText(), /Kitchener/);
  await entry.click();
  const link = returning.page.getByRole("link", { name: /Open in HyperScheduling/ });
  assert.equal(await link.getAttribute("href"), url);
  await returning.page.context().route("https://example.invalid/**", route => route.fulfill({body:"Management page"}));
  const popup = returning.page.context().waitForEvent("page");
  await link.click();
  const management = await popup;
  await management.waitForURL(url);
  await management.close();
  returning.page.once("dialog", d => d.accept());
  await returning.button("Remove from this browser");
  await returning.page.getByText(/No bookings saved/).waitFor();
  assert.equal(returning.calls.length, 0);
});

test("blocked storage and clipboard leave the private URL available for manual copy", async t => {
  const { page, open, select, review, button } = await fixture(t);
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage) throw new Error("Storage blocked");
      return setItem.call(this, key, value);
    };
    Object.defineProperty(navigator, "clipboard", {value: undefined});
  });
  await open(); await select(); await review(); await button("Confirm booking");
  await page.getByText(/couldn’t save every link/).waitFor();
  await button("Copy link");
  await page.getByText(/Link selected/).waitFor();
  assert.equal(await page.evaluate(() => getSelection().toString()), "https://example.invalid/manage/0");
});

test("the putt waits for the selected day first, then both neighbours, and opens on the selected date", async t => {
  const [previous, selected, next] = [1, 2, 3].map(dayAfter);
  const first = Promise.withResolvers(), last = Promise.withResolvers();
  const neighboursStarted = Promise.withResolvers();
  const { page, calls, open, click } = await fixture(t, {
    slotsPerDay: 1,
    waitForDay(day) {
      if (day === selected) return first.promise;
      if (day === next) { neighboursStarted.resolve(); return last.promise; }
    }
  });
  await open(selected);
  await page.waitForSelector(".loading-back");
  assert.deepEqual([...new Set(calls.map(call => call.date))], [selected]);
  first.resolve();
  await neighboursStarted.promise;
  await page.waitForTimeout(250);
  assert.equal(await page.isVisible("#schedule"), false);
  assert.equal(await page.isVisible(".loading-back"), true);
  last.resolve();
  await page.waitForSelector("#schedule");
  const snapshot = await page.locator("#timeline").evaluate(el => ({
    days: Array.from(el.children, s => s.dataset.date),
    ready: el.querySelectorAll("section[data-ready]").length,
    top: el.children[1].offsetTop - el.scrollTop, text: el.textContent
  }));
  assert.deepEqual(snapshot.days, [previous, selected, next]);
  assert.equal(snapshot.ready, 3);
  assert.ok(Math.abs(snapshot.top) < 2);
  assert.doesNotMatch(snapshot.text, /loading/i);
  assert.equal(calls.length, 9);
  const anchored = day => page.waitForFunction(expected => {
    const timeline = document.querySelector("#timeline");
    return Array.from(timeline.children).some(section => section.dataset.date === expected &&
      Math.abs(section.offsetTop - timeline.scrollTop) < 2);
  }, day);
  await click("#prev-day");
  await anchored(previous);
  await click("#next-day");
  await anchored(selected);
  await click("#next-day");
  await anchored(next);
  for (const day of snapshot.days) assert.equal(calls.filter(call => call.date === day).length, 3);
});

test("today skips the past and a failed neighbour can be retried independently", async t => {
  const scenario = { failedDay: dayAfter(1) };
  const { page, calls, open, click } = await fixture(t, scenario);
  await open();
  await page.waitForSelector(slot("12:00"));
  assert.equal(await page.isDisabled("#prev-day"), true);
  assert.equal(calls.filter(call => call.date < today).length, 0);
  assert.equal(await page.locator("#timeline .notice").count(), 1);
  scenario.failedDay = null;
  await click("#timeline .notice button");
  await page.waitForSelector("#timeline section:nth-child(2)[data-ready]");
  assert.equal(calls.filter(call => call.date === today).length, 3);
});

test("Bay 2 has a standalone description at both outlets and Range only at Kitchener", async t => {
  for (const katong of [false, true]) {
    const { page, open, click, button } = await fixture(t, { katong });
    await open();
    await click(slot("12:00"));
    await button("About Bay 2");
    const copy = await page.innerText("#about-2");
    assert.match(copy, /simulator/);
    assert.doesNotMatch(copy, /opposite|other end|other side|Bay 1/i);
    assert.equal(copy.includes("range"), !katong);
  }
});

test("submitted details return in a new browser session without old Suite notes or consent", async t => {
  const { page, open, click, review, button } = await fixture(t);
  await open();
  await click(slot("12:00"));
  await click('[data-bay="suite"]');
  await button("Movie");
  await click(".save-suite:enabled");
  await review();
  await click(".dial");
  await page.fill("#country-menu input", "Malaysia");
  await page.press("#country-menu input", "Enter");
  await page.fill("#phone-number", "012 345 6789");
  const notes = page.locator("[name=notes]");
  assert.match(await notes.inputValue(), /Suite · Movie/);
  await notes.fill(await notes.inputValue() + "\nPlease call on arrival.");
  await button("Confirm booking");
  await page.getByText(/Booking confirmed/).waitFor();
  await button("Done");
  const storageState = await page.context().storageState();
  const returning = await fixture(t, { storageState, mobile: true });
  await returning.open();
  await returning.select();
  await returning.click("#review");
  await returning.click("#picker .quote-sessions");
  const form = returning.page.locator("#checkout .customer");
  assert.equal(await form.locator("[name=name]").inputValue(), "Test Person");
  assert.equal(await form.locator("[name=email]").inputValue(), "test@example.invalid");
  assert.equal(await form.locator(".dial").innerText(), "+60");
  assert.equal(await form.locator("[name=phone]").inputValue(), "123456789");
  assert.equal(await form.locator("[name=notes]").inputValue(), "Please call on arrival.");
  assert.equal(await form.locator("[type=checkbox]").isChecked(), false);
  await returning.button("Clear saved details");
  assert.equal(await form.locator("[name=email]").inputValue(), "");
  assert.equal(await returning.page.evaluate(() => localStorage.getItem("anybirdie.customer.v1")), null);
});
