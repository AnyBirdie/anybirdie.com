const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const BookingAPI = require("../booking-api.js");
const config = require("../booking-config.js");
const api = new BookingAPI(config);
const outlet = config.outlets.kitchener;
const date = "2027-01-08";
const start = date + "T04:00:00.000Z";
const end = date + "T05:00:00.000Z";
const storage = new Map();

beforeEach(() => {
  storage.clear();
  api.cooldown = 0;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true, value: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    }
  });
  globalThis.fetch = async () => { throw new Error("No network in unit tests"); };
});

const ok = result => Response.json({ ok: true, result });
const data = availability => ({ date, complete: true, time_zone: config.timeZone, availability });
const entry = (item, minutes = 60, price_minor = 1000) => ({
  service_id: item.id,
  resource_ids: item.bay === "suite" ? Object.values(outlet.bays) : [outlet.bays[item.bay]],
  service: { minimum_duration_minutes: 60, maximum_duration_minutes: 240, duration_step_minutes: 30 },
  slots: [{ start, end: new Date(Date.parse(start) + minutes * 60000).toISOString(),
    remaining: 1, price_minor, currency: "SGD", maximum_duration_minutes: 150 }]
});
const line = { service_id: outlet.services[0].id, start_time: start, end_time: end, resources: [outlet.bays[1]] };
const hold = { hold_id: "mock", checkout_token: "private-mock", expires_at: end, status: "held" };

test("both resource queries and Suite blocks start together, resource Suite entries cannot supply Suite starts", async () => {
  const pending = [];
  globalThis.fetch = (url, init) => new Promise(resolve => pending.push({ url: new URL(url), init, resolve }));
  const promise = api.day("kitchener", date);
  assert.equal(pending.length, 3);
  for (const { url, init } of pending) {
    assert.equal(url.searchParams.get("date"), date);
    assert.equal(url.searchParams.get("time_zone"), "Asia/Singapore");
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
  }
  assert.ok(pending[0].url.pathname.endsWith("/resources/" + outlet.bays[1] + "/availability"));
  assert.ok(pending[1].url.pathname.endsWith("/resources/" + outlet.bays[2] + "/availability"));
  assert.ok(pending[2].url.pathname.endsWith("/services/" + outlet.services[3].id + "/blocks"));
  pending[2].resolve(ok(data([])));
  pending[1].resolve(ok(data([entry(outlet.services[1]), entry(outlet.services[3])])));
  pending[0].resolve(ok(data([entry(outlet.services[0]), entry(outlet.services[3])])));
  assert.deepEqual((await promise).map(item => item.bay), [1, 2]);
});

test("a failed or incomplete availability response is never an empty schedule", async () => {
  globalThis.fetch = async () => ok({ ...data([]), complete: false });
  await assert.rejects(api.day("kitchener", date), /Incomplete/);
  globalThis.fetch = async () => Response.json({ ok: false, error: "FORBIDDEN", message: "Origin rejected" }, { status: 403 });
  await assert.rejects(api.day("kitchener", date), /Origin rejected/);
});

test("duration uses an exact service price and a filtered search with proposed items", async () => {
  const choice = outlet.services[2];
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init]);
    return ok(data([entry(choice, 90, 1375)]));
  };
  const option = { service_id: choice.id, start_time: start };
  const exact = await api.duration("kitchener", date, option, 90, [line]);
  assert.equal(exact.price_minor, 1375);
  assert.equal(exact.max, 150);
  assert.equal(exact.step, 30);
  assert.match(calls[0][0], /duration_minutes=90/);
  assert.deepEqual(JSON.parse(calls[1][1].body), {
    date, time_zone: config.timeZone, filters: { service_ids: [choice.id] },
    view: "duration", duration_minutes: 90,
    items: [{ service_id: line.service_id, start_time: start, end_time: end }]
  });
  assert.equal(storage.size, 0);
});

test("any shared required resource conflicts, adjacent services and simultaneous independent bays do not", () => {
  const conflicts = option => BookingAPI.conflicts({ ...line, ...option }, [line]);
  assert.equal(conflicts({ resources: Object.values(outlet.bays) }), true);
  assert.equal(conflicts({ resources: [outlet.bays[2]] }), false);
  assert.equal(conflicts({ start_time: end, end_time: date + "T07:00:00.000Z" }), false);
});

test("quote, hold, checkout and release persist separate keys before transport, including after a lost response", async () => {
  let flow = { lines: [line], customer: { name: "Example", email: "user@example.invalid" } };
  const sent = [];
  const quote = { quote_id: "mock", quote_token: "test-only", items: [line], policies: [],
    currency: "SGD", total_minor: 1000, payment_required: false, expires_at: end };
  const checks = [];
  globalThis.fetch = async (url, init) => {
    const { pending } = api.read();
    const key = init.headers["Idempotency-Key"];
    checks.push([pending?.key, key, pending?.body, init.body, url, init.headers.Authorization]);
    sent.push(key);
    if (url.endsWith("/quotes")) return ok(quote);
    if (sent.length === 2) throw new Error("Response lost");
    if (init.method === "DELETE") return ok({ ...hold, status: "released" });
    return ok(hold);
  };
  await api.quote(flow);
  await assert.rejects(api.hold(flow));
  flow = api.read();
  await assert.rejects(api.hold({ ...flow, customer: { name: "Different" } }), /previous request/);
  await api.hold(flow);
  assert.deepEqual(api.read().hold, hold);
  await api.checkout(flow);
  await api.release(flow);
  assert.equal(api.read().hold.status, "released");
  assert.equal(api.read().pending, null);
  assert.equal(new Set(sent).size, 4);
  assert.equal(sent[1], sent[2]);
  assert.equal(checks[1][3], checks[2][3]);
  assert.deepEqual(JSON.parse(checks[3][3]), config.checkout);
  assert.equal(config.checkout.return_url, config.checkout.cancel_url);
  for (const [index, [expected, key, saved, body, url, authorization]] of checks.entries()) {
    assert.match(key, /^[a-f0-9-]{36}$/);
    assert.equal(key, expected);
    assert.equal(body, saved);
    assert.ok(!url.includes(hold.checkout_token));
    if (index >= 3) assert.equal(authorization, "Bearer " + hold.checkout_token);
  }
});

test("rate limits stop further requests and storage failure prevents unsafe mutations", async () => {
  let count = 0;
  globalThis.fetch = async () => {
    count++;
    return Response.json({ ok: false, error: "RATE_LIMITED", retry_after: 5 }, { status: 429 });
  };
  await assert.rejects(api.day("katong", date), /Retry in 5 seconds/);
  const previous = count;
  await assert.rejects(api.day("katong", date), /Retry in/);
  assert.equal(count, previous);
  sessionStorage.setItem = () => { throw new Error("storage full"); };
  await assert.rejects(api.quote({ lines: [line] }), /browser storage/);
  assert.equal(count, previous);
});
