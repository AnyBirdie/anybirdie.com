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
const checkout = { checkout_id: "mock", checkout_token: "private-mock", expires_at: end, status: "pending",
  payment_status: "unpaid", total_minor: 1000, currency: "SGD", reserved: false };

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

test("quote, checkout, resume and cancellation persist distinct keys and replay unchanged requests after interruption", async () => {
  let flow = { lines: [line], voucher: "test-code", customer: { name: "Example", email: "user@example.invalid" } };
  const sent = [];
  const quote = { quote_id: "mock", quote_token: "test-only", items: [line], policies: [],
    currency: "SGD", total_minor: 1000, payment_required: true, expires_at: end };
  globalThis.fetch = async (url, init) => {
    sent.push({ url: url.slice(config.baseUrl.length), pending: api.read().pending, key: init.headers["Idempotency-Key"],
      authorization: init.headers.Authorization, body: init.body, method: init.method });
    if (url.endsWith("/quotes")) return ok(quote);
    if (sent.length % 2 === 0) throw new Error("Response lost");
    if (init.method === "DELETE") return ok({ ...checkout, checkout_token: undefined, status: "cancelled" });
    return ok(checkout);
  };
  await api.quote(flow);
  for (const operation of ["startCheckout", "resumeCheckout", "cancelCheckout"]) {
    await assert.rejects(api[operation](flow));
    flow = api.read();
    if (operation === "startCheckout") {
      await assert.rejects(api.startCheckout({ ...flow, customer: { name: "Different" } }), /previous request/);
    }
    await api[operation](flow);
    assert.equal(api.read().checkout.checkout_token, checkout.checkout_token);
    assert.equal(api.read().pending, null);
  }
  assert.equal(api.read().checkout.status, "cancelled");
  assert.equal(new Set(sent.map(c => c.key)).size, 4);
  assert.equal(JSON.parse(sent[0].body).voucher_code, "test-code");
  assert.deepEqual(JSON.parse(sent[1].body), {
    quote_id: "mock", quote_token: "test-only", accepted_policy_ids: [],
    customer: flow.customer, ...config.checkout
  });
  assert.deepEqual(JSON.parse(sent[3].body), config.checkout);
  assert.equal(sent[3].url, "/checkouts/mock/resume");
  assert.equal(sent[5].url, "/checkouts/mock");
  assert.equal(sent[5].method, "DELETE");
  for (const [i, call] of sent.entries()) {
    assert.match(call.key, /^[a-f0-9-]{36}$/);
    assert.equal(call.key, call.pending.key);
    assert.equal(call.body, call.pending.body);
    assert.ok(!call.url.includes(checkout.checkout_token));
    if (i >= 3) assert.equal(call.authorization, "Bearer " + checkout.checkout_token);
    if (i > 0 && i % 2 === 0) assert.deepEqual(call, sent[i - 1]);
  }
});

test("status keeps the private token, refuses a different ID and never reuses a stale payment URL", async () => {
  const flow = { checkout: { ...checkout, checkout_url: "https://payment.invalid/" } };
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return ok({ ...checkout, checkout_token: undefined, checkout_id: calls.length === 1 ? "other" : "mock",
      status: "failed", payment_status: "refund_pending" });
  };
  await assert.rejects(api.status(flow), /verify/);
  await api.status(flow);
  assert.equal(flow.checkout.checkout_url, undefined);
  assert.equal(flow.checkout.checkout_token, checkout.checkout_token);
  assert.equal(flow.checkout.payment_status, "refund_pending");
  assert.ok(calls.every(({url, init}) => url.endsWith("/checkouts/mock") && init.method === "GET" &&
    init.headers.Authorization === "Bearer " + checkout.checkout_token));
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
