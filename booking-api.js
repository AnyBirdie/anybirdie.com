"use strict";

// Keep capabilities and the exact in-flight request in this tab only.
// Replacing one record commits the response and clears its retry key together.
class BookingAPI {
  constructor(config) {
    this.config = config;
    this.session = "anybirdie.booking.v1";
    this.cooldown = 0;
    this.clockOffset = 0;
  }

  now() { return Date.now() + this.clockOffset; }

  read(key = this.session) {
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch {
      throw new Error("Enable browser storage to recover your booking safely.");
    }
  }

  write(value, key = this.session) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      throw new Error("We couldn’t save your progress. Check browser storage and retry in this tab.");
    }
  }

  async request(path, { method = "GET", body, key, token, signal } = {}, attempt = 0) {
    if (this.cooldown > Date.now()) throw this.throttled();
    const headers = { Accept: "application/json" };
    if (key) headers["Idempotency-Key"] = key;
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const timeout = AbortSignal.timeout(20000);
    let response, envelope;
    try {
      response = await fetch(this.config.baseUrl + path, {
        method, headers, body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error"
      });
      envelope = await response.json();
    } catch {
      throw new Error("We couldn’t reach the booking service. Check your connection and retry.");
    }
    if (response.status === 429 || envelope?.error === "RATE_LIMITED") {
      const delay = Number(envelope?.retry_after || response.headers.get("Retry-After")) || 60;
      this.cooldown = Date.now() + Math.max(1, delay) * 1000;
      throw this.throttled();
    }
    if (!response.ok || !envelope?.ok || !envelope.result) {
      const error = envelope?.error?.code || envelope?.error;
      const message = envelope?.error?.message || envelope?.message;
      // The bridge may briefly reject one of the parallel availability calls.
      // Only replay reads here. Checkout mutations need explicit reconciliation.
      if (response.status === 503 && (method === "GET" || path === "/availability/search") && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1) + Math.random() * 500));
        signal?.throwIfAborted();
        return this.request(path, { method, body, key, token, signal }, attempt + 1);
      }
      const definitive = response.status >= 400 && response.status < 500 && response.status !== 408;
      const explanation = error === "BRIDGE_REJECTED"
        ? "The booking service is temporarily busy. Please retry." : message;
      throw Object.assign(new Error(explanation || "Unexpected booking response. Please retry."), {
        code: error, definitive: definitive || error === "PAYMENTS_NOT_READY"
      });
    }
    const serverTime = Date.parse(envelope.result.server_time || envelope.result.as_of);
    if (Number.isFinite(serverTime)) this.clockOffset = serverTime - Date.now();
    return envelope.result;
  }

  throttled() {
    const seconds = Math.ceil((this.cooldown - Date.now()) / 1000);
    return Object.assign(new Error("Too many requests. Retry in " + seconds + " seconds."), { code: "RATE_LIMITED" });
  }

  async mutate(flow, path, data, commit, { token, signal, searchKey } = {}) {
    const method = data === undefined ? "DELETE" : "POST";
    const body = JSON.stringify(data);
    const op = flow.pending || { method, path, body, key: crypto.randomUUID() };
    if (op.path !== path || op.method !== method || op.body !== body) {
      throw new Error("Check the previous request before changing the booking.");
    }
    const save = changes => {
      const next = { ...flow, ...changes, pending: null };
      this.write(searchKey ? null : next, searchKey);
      Object.assign(flow, next);
    };
    this.write({ ...flow, pending: op }, searchKey);
    flow.pending = op;
    let result;
    try {
      result = await this.request(path, { ...op, token, signal });
    } catch (error) {
      if (error.definitive) save({});
      throw error;
    }
    save(commit(result));
    return result;
  }

  static items(lines) {
    return lines.map(({ service_id, start_time, end_time }) => ({ service_id, start_time, end_time }));
  }

  static conflicts(option, others) {
    return others.some(other => option.start_time < other.end_time && option.end_time > other.start_time &&
      option.resources.some(id => other.resources.includes(id)));
  }

  query(date, minutes) {
    const params = { date, time_zone: this.config.timeZone };
    if (minutes) params.duration_minutes = minutes;
    return "?" + new URLSearchParams(params);
  }

  // A resource response may also contain the Suite. Only its dedicated blocks
  // request supplies the Suite row. Never infer starts from gaps in the times.
  options(data, date, outlet, allowed) {
    const invalid = () => { throw new Error("Incomplete session data. Please retry."); };
    if (data.date !== date || (data.time_zone && data.time_zone !== this.config.timeZone) ||
        data.complete !== true || !Array.isArray(data.availability)) invalid();
    const options = [];
    for (const entry of data.availability) {
      const service = outlet.services.find(item => item.id === entry.service_id);
      if (!service || !allowed(service)) continue;
      const rules = entry.service;
      const resources = entry.resource_ids;
      const expected = service.bay === "suite" ? Object.values(outlet.bays) : [outlet.bays[service.bay]];
      if (!Array.isArray(resources) || !expected.every(id => resources.includes(id)) ||
          !Array.isArray(entry.slots) || !rules?.minimum_duration_minutes) invalid();
      for (const slot of entry.slots) {
        if (slot.remaining <= 0) continue;
        const start = Date.parse(slot.start), end = Date.parse(slot.end);
        if (!(start < end) || !Number.isInteger(slot.price_minor) || !/^[A-Z]{3}$/.test(slot.currency)) invalid();
        options.push({
          service_id: service.id, bay: service.bay, mode: service.mode, resources,
          start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(),
          minutes: (end - start) / 60000, min: rules.minimum_duration_minutes,
          step: rules.duration_step_minutes ?? entry.duration_step_minutes,
          max: slot.maximum_duration_minutes ?? rules.maximum_duration_minutes,
          price_minor: slot.price_minor, currency: slot.currency
        });
      }
    }
    return options;
  }

  async day(venue, date, signal) {
    const outlet = this.config.outlets[venue];
    const suite = outlet.services.find(item => item.bay === "suite");
    const query = this.query(date);
    const groups = await Promise.allSettled([1, 2, "suite"].map(async bay => {
      const path = bay === "suite" ? "/services/" + suite.id + "/blocks"
        : "/resources/" + outlet.bays[bay] + "/availability";
      const data = await this.request(path + query, { signal });
      return this.options(data, date, outlet, service => service.bay === bay);
    }));
    const failure = groups.find(group => group.status === "rejected");
    if (failure) throw failure.reason;
    return groups.flatMap(group => group.value).sort((a, b) => a.start_time.localeCompare(b.start_time));
  }

  async search(venue, date, others, signal, serviceId, minutes) {
    const outlet = this.config.outlets[venue];
    const ids = serviceId ? [serviceId] : outlet.services.map(item => item.id);
    const body = {
      date, time_zone: this.config.timeZone, filters: { service_ids: ids },
      view: minutes ? "duration" : "blocks", duration_minutes: minutes, items: BookingAPI.items(others)
    };
    // Independent read-only searches may be running in parallel. No private data in this key.
    const searchKey = this.session + ".search." + JSON.stringify(body);
    const data = await this.mutate(this.read(searchKey) || {}, "/availability/search", body, () => ({}), { signal, searchKey });
    return this.options(data, date, outlet, service => ids.includes(service.id))
      .filter(option => !BookingAPI.conflicts(option, others));
  }

  async duration(venue, date, option, minutes, others, signal) {
    const id = option.service_id;
    const [exact, checked] = await Promise.all([
      this.request("/services/" + id + "/availability" + this.query(date, minutes), { signal }),
      this.search(venue, date, others, signal, id, minutes)
    ]);
    const matches = item => item.start_time === option.start_time && item.minutes === minutes;
    const available = this.options(exact, date, this.config.outlets[venue], item => item.id === id).find(matches);
    const choice = checked.find(matches);
    if (!available || !choice) return null;
    if (available.price_minor !== choice.price_minor || available.currency !== choice.currency) {
      throw new Error("The price changed. Check this duration again.");
    }
    return choice;
  }

  quote(flow) {
    const body = { items: BookingAPI.items(flow.lines) };
    if (flow.voucher) body.voucher_code = flow.voucher;
    return this.mutate(flow, "/quotes", body, quote => {
      if (!quote.quote_id || !quote.quote_token || !Date.parse(quote.expires_at) ||
          typeof quote.payment_required !== "boolean" || !Array.isArray(quote.policies) ||
          !Number.isInteger(quote.total_minor) || !/^[A-Z]{3}$/.test(quote.currency) ||
          quote.items?.length !== flow.lines.length) throw new Error("Incomplete quote. Please retry.");
      return { quote, accepted: [], quotedVoucher: flow.voucher };
    });
  }

  startCheckout(flow) {
    const { quote_id, quote_token } = flow.quote;
    flow.callbacks ??= this.config.checkout;
    return this.mutate(flow, "/checkouts", {
      quote_id, quote_token, customer: flow.customer, accepted_policy_ids: flow.accepted, ...flow.callbacks
    }, result => ({
      ...this.checkoutChanges(flow, result),
      // Retain the accepted per-session prices through payment and reload.
      // A voucher or a fresh quote may have changed the initial calendar price.
      sessionPrices: flow.quote.items.map(({ service_id, start_time, end_time, price_minor, currency }) =>
        ({ service_id, start_time, end_time, price_minor, currency })),
      quote: null, voucher: null, quotedVoucher: null, accepted: []
    }));
  }

  privatePath(checkout) {
    if (!checkout?.checkout_token || !/^[\w-]{1,100}$/.test(checkout.checkout_id || "")) {
      throw new Error("Missing private checkout details. Contact AnyBirdie before starting another payment.");
    }
    return "/checkouts/" + checkout.checkout_id;
  }

  // Private status responses can omit the original token. Do not merge a stale
  // payment URL or booking list into a more recent checkout snapshot.
  checkoutChanges(flow, result) {
    const previous = flow.checkout;
    if (!/^[\w-]{1,100}$/.test(result.checkout_id || "") || !result.status ||
        (previous && result.checkout_id !== previous.checkout_id)) {
      throw new Error("We couldn’t verify this checkout. Check the same attempt again.");
    }
    const checkout = { ...result, checkout_token: result.checkout_token || previous?.checkout_token };
    return { checkout, customer: checkout.status === "confirmed" ? null : flow.customer };
  }

  async status(flow) {
    const { checkout } = flow;
    const result = await this.request(this.privatePath(checkout), { token: checkout.checkout_token });
    const changes = this.checkoutChanges(flow, result);
    // A pending read does not settle an interrupted resume or cancellation.
    if (result.status !== "pending" || result.payment_status?.startsWith("refund")) changes.pending = null;
    this.write({ ...flow, ...changes });
    Object.assign(flow, changes);
    return result;
  }

  resumeCheckout(flow) {
    const { checkout } = flow;
    return this.mutate(flow, this.privatePath(checkout) + "/resume", flow.callbacks || this.config.checkout,
      result => this.checkoutChanges(flow, result), { token: checkout.checkout_token });
  }

  cancelCheckout(flow) {
    const { checkout } = flow;
    return this.mutate(flow, this.privatePath(checkout), undefined,
      result => this.checkoutChanges(flow, result), { token: checkout.checkout_token });
  }
}

if (typeof module !== "undefined") module.exports = BookingAPI;
