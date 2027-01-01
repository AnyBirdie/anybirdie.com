"use strict";

// The lookup session lives inside importBookings. Only the SDK's booking projection
// is written to disk. Checkout and its credentials belong to a separate flow.
function createBookingLibrary(config) {
  const sdk = HyperSchedulingBookings;
  const scope = config.baseUrl;
  const cacheKey = sdk.key(scope);
  let data, unsaved = false, limitedUntil = 0;
  const retryKeys = new Map();
  const api = new sdk.HyperSchedulingPublic({
    baseUrl: scope,
    async fetchImpl(url, options) {
      if (Date.now() < limitedUntil) throw Object.assign(new Error(), { code: "RATE_LIMITED" });
      const timeout = AbortSignal.timeout(20000);
      const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
      return fetch(url, { ...options, redirect: "error", signal });
    }
  });

  function valid(booking, org) {
    return booking && /^[\w-]{1,100}$/.test(booking.id) && typeof booking.id === "string" &&
      booking.org_id === org && typeof booking.service_name === "string" &&
      Number.isInteger(booking.version) && booking.version > 0 &&
      typeof booking.manage_token === "string" && booking.manage_token.length > 0 &&
      ["confirmed", "cancelled"].includes(booking.status) &&
      Date.parse(booking.start_time) < Date.parse(booking.end_time) &&
      typeof booking.rescheduling?.allowed === "boolean" && typeof booking.cancellation?.allowed === "boolean";
  }

  function read() {
    if (!unsaved) {
      try { data = sdk.readBookingLibrary(scope); }
      catch { data = null; }
    }
    if (data && !data.items.every(row => valid(row, data.org_id))) data = null;
    return data;
  }

  function commit(result) {
    data = sdk.saveBookingLibrary(scope, result, {
      setItem(name, value) {
        try {
          localStorage.setItem(name, value);
          unsaved = false;
        } catch { unsaved = true; }
      }
    });
  }

  function update(previous, booking) {
    if (!data || !data.items.includes(previous)) throw new Error("Library changed");
    if (booking && (!valid(booking, data.org_id) || booking.id !== previous.id)) throw new Error("Invalid booking");
    const items = data.items.filter(item => item !== previous);
    if (booking) items.push(booking);
    // Retain the time of the complete import across individual edits.
    commit({ ...data, items });
    return data.items.find(item => item.id === previous.id);
  }

  // A manual retry of an uncertain POST gets the original key. Compare lookup
  // inputs in memory without retaining a second copy of the contact or PIN.
  async function post(operation, body, signal, send) {
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    const fingerprint = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).join(".");
    signal.throwIfAborted();
    const previous = retryKeys.get(operation);
    const key = previous?.fingerprint === fingerprint ? previous.key : crypto.randomUUID();
    retryKeys.set(operation, { fingerprint, key });
    try {
      const result = await send(key);
      signal.throwIfAborted();
      retryKeys.delete(operation);
      return result;
    } catch (error) {
      if (!signal.aborted && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) retryKeys.delete(operation);
      throw error;
    }
  }

  async function lookup(credentials, signal) {
    const result = await post("lookup", credentials, signal, async idempotencyKey => {
      const list = await api.importBookings(credentials, { signal, idempotencyKey });
      if (!list.items.every(row => valid(row, list.org_id)) ||
          new Set(list.items.map(row => row.id)).size !== list.items.length) throw new Error("Invalid booking list");
      return list;
    });
    signal.throwIfAborted();
    if (!result.items.length) return 0;
    // Merge only after validating every page. The booking ID is stable across
    // contact methods and PIN changes. Never index the cache by credentials.
    const saved = read();
    if (saved && saved.org_id !== result.org_id) throw new Error("Booking organization changed");
    const merged = new Map(saved?.items.map(row => [row.id, row]));
    for (const row of result.items) {
      const previous = merged.get(row.id);
      if (!previous || row.version >= previous.version) merged.set(row.id, row);
    }
    commit({ ...result, items: [...merged.values()] });
    return result.items.length;
  }

  async function manage(booking, action, payload, signal) {
    const { id, manage_token: token, version } = booking;
    let result;
    if (action === "read") {
      result = await api.booking(id, token, { signal });
    } else if (action === "availability") {
      const query = { date: payload, time_zone: booking.time_zone || config.timeZone };
      const response = await api.bookingAvailability(id, token, query, { signal });
      if (!Array.isArray(response.slots)) throw new Error("Invalid availability");
      return response.slots.filter(slot => slot.remaining > 0 && Date.parse(slot.start) !== Date.parse(booking.start_time) &&
        Date.parse(slot.end) - Date.parse(slot.start) === Date.parse(booking.end_time) - Date.parse(booking.start_time));
    } else {
      const cancel = action === "cancel";
      if (booking.status !== "confirmed" || !(cancel ? booking.cancellation : booking.rescheduling).allowed) {
        throw new Error("Change unavailable");
      }
      const body = cancel ? { version } : { version, start_time: payload.start, end_time: payload.end };
      result = await post(action + "/" + id, body, signal, async idempotencyKey => {
        const response = cancel
          ? await api.cancelBooking(id, token, version, { signal, idempotencyKey })
          : await api.rescheduleBooking(id, token, body, { signal, idempotencyKey });
        if (!valid(response, booking.org_id) || response.id !== id) throw new Error("Invalid booking response");
        return response;
      });
    }
    signal.throwIfAborted();
    if (!result) throw new Error("Missing booking");
    return update(booking, result);
  }

  function rateLimit(error) {
    const after = error.retryAfter;
    const delay = Number(after) * 1000 || Date.parse(after) - Date.now() || 60000;
    if (limitedUntil <= Date.now()) limitedUntil = Date.now() + Math.max(1000, delay);
    const seconds = Math.ceil((limitedUntil - Date.now()) / 1000);
    return "Too many requests. Try again in " + seconds + (seconds === 1 ? " second." : " seconds.");
  }

  function reset() {
    data = null;
    unsaved = false;
    retryKeys.clear();
  }
  return {
    lookup, manage, read, rateLimit, cacheKey, reset,
    get unsaved() { return unsaved; },
    get data() { return data; },
    remove(booking) { update(booking, null); },
    forget() { reset(); sdk.forgetBookingLibrary(scope); }
  };
}
