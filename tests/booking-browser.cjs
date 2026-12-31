// Run with Playwright installed. Every URL is intercepted. There is no live checkout path.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit } = require("playwright");
const config = require("../booking-config.js");
const root = new URL("../", config.checkout.return_url).href;
const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const outlet = config.outlets.kitchener;
const slot = time => '.row[data-key="' + today + "/" + time + '"]';
const later = () => new Date(Date.now() + 300000).toISOString();
let browser;
before(async () => {
  browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
});
after(() => browser.close());

async function fixture(t, scenario = {}) {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: scenario.mobile ? 360 : 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  const calls = [], errors = [];
  let items, status = "held";
  const details = () => ({
    hold_id: "mock-hold", status, expires_at: later(), server_time: new Date().toISOString(),
    currency: "SGD", total_minor: 4500, payment_status: scenario.online ? "unpaid" : "pay_at_venue",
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
    calls.push({ endpoint, body, method, key: headers["idempotency-key"] });
    if (method !== "GET" && !headers["idempotency-key"]) errors.push("Missing request key");
    if (endpoint.startsWith("/holds/") && headers.authorization !== "Bearer mock-private") errors.push("Missing bearer");
    if (url.href.includes("mock-private")) errors.push("Token in URL");
    const ok = result => route.fulfill({ json: { ok: true, result } });
    const reject = (error, message) => route.fulfill({ status: 409, json: { ok: false, error, message } });
    if (endpoint === "/quotes") {
      items = body.items;
      return ok({ quote_id: "q", quote_token: "mock-quote", expires_at: scenario.expiredQuote ? new Date(Date.now() - 5000).toISOString() : later(),
        held: false, payment_required: !!scenario.online,
        currency: "SGD", total_minor: 4500, items: items.map(item => ({ ...item, price_minor: 4500, currency: "SGD" })),
        policies: [{ name: "House rules", content: "Review before confirming.", id: "required", required: true }] });
    }
    if (endpoint === "/holds") {
      if (scenario.holdError) return reject(scenario.holdError, "Review your selection.");
      if (scenario.lostHold) {
        scenario.lostHold = false;
        return route.abort();
      }
      return ok({ ...details(), checkout_token: "mock-private" });
    }
    if (endpoint.endsWith("/checkout")) {
      if (scenario.redirect) return ok({ ...details(), checkout_url: "https://payment.invalid/session" });
      if (scenario.online) return reject("PAYMENTS_NOT_READY", "Online payments are not configured.");
      status = "confirmed";
      if (scenario.lostCheckout) return route.abort();
      return ok(details());
    }
    if (endpoint === "/holds/mock-hold") {
      if (method === "DELETE") status = "released";
      if (scenario.expiredHold) status = "expired";
      return ok(details());
    }
    if (scenario.delay && endpoint.includes(outlet.bays[1])) await scenario.delay;
    if (scenario.failBay && endpoint.includes(outlet.bays[1])) return reject("FORBIDDEN", "Try this date again.");
    const date = body?.date || url.searchParams.get("date");
    const services = outlet.services.filter(s => body ? body.filters.service_ids.includes(s.id) :
      endpoint.includes(s.id) || endpoint.includes(outlet.bays[s.bay]));
    const availability = services.map(service => {
      const suite = service.bay === "suite", range = service.mode === "range";
      const min = suite ? 180 : range ? 30 : 60;
      const minutes = body?.duration_minutes || Number(url.searchParams.get("duration_minutes")) || min;
      const ids = suite ? Object.values(outlet.bays) : [outlet.bays[service.bay]];
      const slots = Array.from({ length: 16 }, (_, i) => {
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
  const open = async () => {
    await page.goto(root);
    await click("#intro");
    await click(".booking");
    await click("[data-venue=kitchener]");
    await click('[data-day="' + today + '"]');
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

test("mobile cart, simultaneous bays, edit exclusion, policy, double submit, lost hold response and refresh", async t => {
  const { page, calls, click, button, open, select, review } = await fixture(t, { mobile: true, lostHold: true });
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
  await click("#checkout form button");
  assert.equal(calls.filter(c => c.endpoint === "/holds").length, 0);
  await page.check("#checkout [type=checkbox]");
  await page.locator("#checkout form button").evaluate(button => { button.click(); button.click(); });
  await page.getByText("Request interrupted").waitFor();
  await page.reload();
  await button("Retry");
  await page.getByText("Booking confirmed — payment at venue").waitFor();
  const holds = calls.filter(c => c.endpoint === "/holds");
  assert.equal(holds.length, 2);
  assert.deepEqual(holds[0], holds[1]);
  assert.deepEqual(holds[0].body.accepted_policy_ids, ["required"]);
  assert.equal(calls.filter(c => c.endpoint.endsWith("/checkout")).length, 1);
  assert.equal(await page.getByText("Manage booking").count(), 3);
  await page.reload();
  await page.getByText("Booking confirmed — payment at venue").waitFor();
  assert.equal(calls.at(-1).method, "GET");
  await button("Done");
});

test("required online payment error stays unconfirmed, Suite extension, authenticated release", async t => {
  const { page, calls, click, button, open, review } = await fixture(t, { online: true });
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
  await button("Release hold");
  await page.getByText("Hold released").waitFor();
  assert.equal(calls.at(-1).method, "DELETE");
  assert.deepEqual(calls.find(c => c.endpoint.endsWith("/checkout")).body, config.checkout);
});

test("status recovers a lost confirmation without creating a second checkout", async t => {
  const { page, calls, open, select, review, button } = await fixture(t, { lostCheckout: true });
  await open(); await select(); await review(); await button("Confirm booking");
  await page.getByText("Booking pending").waitFor();
  await page.reload();
  await page.getByText("Booking confirmed — payment at venue").waitFor();
  assert.equal(calls.at(-1).method, "GET");
  assert.equal(calls.filter(c => c.endpoint.endsWith("/checkout")).length, 1);
});

test("checkout redirect and bogus success parameters do not prove payment", async t => {
  const { page, open, select, review, button } = await fixture(t, { online: true, redirect: true });
  await open(); await select(); await review(); await button("Continue to payment");
  await page.waitForURL("https://payment.invalid/session");
  await page.goto(config.checkout.return_url + "?status=confirmed&paid=true");
  await page.getByText("Booking pending").waitFor();
  assert.equal(await page.getByText(/Booking confirmed/).count(), 0);
  await button("Release hold");
  await page.getByText("Hold released").waitFor();
  await button("Close");
  await page.goto(config.checkout.return_url + "?status=confirmed");
  await page.getByText(/no private booking details/).waitFor();
});

test("availability error and changed quote are recoverable with details preserved and new consent", async t => {
  const scenario = { failBay: true, holdError: "QUOTE_CHANGED" };
  const { page, click, button, open, select, review } = await fixture(t, scenario);
  await open();
  await page.waitForSelector("#retry-day");
  scenario.failBay = false;
  await click("#retry-day");
  await select();
  await review();
  await button("Confirm booking");
  await button("Refresh quote");
  await page.waitForSelector("#checkout form");
  assert.equal(await page.inputValue("#checkout [name=email]"), "test@example.invalid");
  assert.equal(await page.isChecked("#checkout [type=checkbox]"), false);
});

test("expired hold restores sessions and contact details without submitting a new booking", async t => {
  const scenario = { online: true };
  const { page, calls, open, select, review, button, click } = await fixture(t, scenario);
  await open(); await select(); await review(); await button("Continue to payment");
  await page.getByText("Online payments are not configured.").waitFor();
  scenario.expiredHold = true;
  await button("Check booking status");
  await page.getByText("Your hold expired").waitFor();
  await button("Review sessions");
  await click("#basket .quote-sessions");
  await page.waitForSelector("#checkout form");
  assert.equal(await page.inputValue("#checkout [name=email]"), "test@example.invalid");
  assert.equal(calls.filter(c => c.endpoint === "/holds").length, 1);
});

test("expired quote requires fresh review, slot conflict goes back to updated availability", async t => {
  const scenario = { expiredQuote: true, holdError: "SLOT_UNAVAILABLE" };
  const { page, calls, open, select, review, button } = await fixture(t, scenario);
  await open(); await select(); await review();
  scenario.expiredQuote = false;
  await button("Refresh quote");
  await page.waitForSelector("#checkout form");
  assert.equal(calls.filter(c => c.endpoint === "/holds").length, 0);
  await page.check("#checkout [type=checkbox]");
  await button("Confirm booking");
  await page.getByText("Session unavailable", { exact: true }).waitFor();
  await button("Back to sessions");
  await page.waitForSelector(slot("12:00"));
  assert.equal(calls.filter(c => c.endpoint.endsWith("/checkout")).length, 0);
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
