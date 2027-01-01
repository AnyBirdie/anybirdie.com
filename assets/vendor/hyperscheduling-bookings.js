"use strict";

// HyperScheduling 3.3.0, customer management subset for classic scripts and the single-file export.
// https://hyperscheduling.com/hyperscheduling-public.mjs + hyperscheduling-bookings.mjs
// Preserve the SDK cache projection. Pass an explicit lookup retry key and validate pagination.
const HyperSchedulingBookings = (() => {
const PREFIX = 'hyperscheduling-booking-library:';
const fields = ['id', 'org_id', 'organization_name', 'version', 'service_id', 'service_name', 'resource_ids', 'place_ids', 'resources', 'places', 'start_time', 'end_time', 'time_zone', 'price_minor', 'currency', 'status', 'payment_status', 'manage_token', 'manage_url', 'cancellation', 'rescheduling'];
const key = scope => PREFIX + encodeURIComponent(scope);
function groupBookings(items, now = Date.now()) {
  const result = { current: [], upcoming: [], history: [] };
  for (const b of items) result[b.status !== 'confirmed' || Date.parse(b.end_time) <= now ? 'history' : Date.parse(b.start_time) <= now ? 'current' : 'upcoming'].push(b);
  for (const [group, rows] of Object.entries(result)) rows.sort((a, b) => (group === 'history' ? -1 : 1) * (Date.parse(a.start_time) - Date.parse(b.start_time)) || a.id.localeCompare(b.id));
  return result;
}
function saveBookingLibrary(scope, result, storage = globalThis.localStorage) {
  const value = { version: 1, saved_at: result.saved_at ?? Date.now(), org_id: result.org_id, organization_name: result.organization_name, items: result.items.map(b => Object.fromEntries(fields.filter(k => k in b).map(k => [k, b[k]]))) };
  storage.setItem(key(scope), JSON.stringify(value)); return value;
}
function readBookingLibrary(scope, storage = globalThis.localStorage) {
  // AnyBirdie keeps the SDK format, with no age limit on the local copy.
  try {
    const value = JSON.parse(storage.getItem(key(scope)));
    if (value?.version === 1 && Number.isFinite(value.saved_at) && Array.isArray(value.items) &&
        value.items.every(b => typeof b.id === 'string' && typeof b.start_time === 'string' &&
          typeof b.end_time === 'string' && typeof b.manage_token === 'string')) return value;
  } catch { /* Unavailable/corrupt storage does not block online access. */ }
  try { storage.removeItem(key(scope)); } catch {} return null;
}
function forgetBookingLibrary(scope, storage = globalThis.localStorage) { storage.removeItem(key(scope)); }

class HyperSchedulingPublic {
  constructor({ baseUrl, fetchImpl = globalThis.fetch }) { this.baseUrl = baseUrl.replace(/\/$/, ''); this.fetch = fetchImpl; }
  async request(path, { method = 'GET', body, token, clientToken, idempotencyKey, signal } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['Idempotency-Key'] = idempotencyKey || crypto.randomUUID();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (clientToken) headers['X-HyperScheduling-Client'] = clientToken;
    const response = await this.fetch(this.baseUrl + path, { method, headers, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', body: body === undefined ? undefined : JSON.stringify(body), signal });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok) throw Object.assign(new Error('Booking request failed.'), {
      code: result?.error, status: response.status, retryAfter: result?.retry_after ?? response.headers.get('Retry-After')
    });
    return result.result;
  }
  lookupBookings(credentials, options) { return this.request('/bookings/lookup', { ...options, method: 'POST', body: credentials }); }
  retrievedBookings(token, query = {}, options) { return this.request('/bookings?' + new URLSearchParams(query), { ...options, token }); }
  booking(bookingId, token, options) { return this.request(`/bookings/${encodeURIComponent(bookingId)}`, { ...options, token }); }
  bookingAvailability(bookingId, token, query, options) { return this.request(`/bookings/${encodeURIComponent(bookingId)}/availability?${new URLSearchParams(query)}`, { ...options, token }); }
  cancelBooking(bookingId, token, version, options) { return this.request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, { ...options, method: 'POST', token, body: { version } }); }
  rescheduleBooking(bookingId, token, body, options) { return this.request(`/bookings/${encodeURIComponent(bookingId)}/reschedule`, { ...options, method: 'POST', token, body }); }

  async importBookings(credentials, { signal, idempotencyKey } = {}) {
    const options = { signal };
    const first = await this.lookupBookings(credentials, { signal, idempotencyKey });
    const items = [], cursors = new Set();
    let page = first;
    while (true) {
      if (!Array.isArray(page.items) || !first.org_id || first.org_id !== page.org_id ||
          first.total !== page.total || !first.lookup_token) throw new Error('Incomplete booking list');
      items.push(...page.items);
      const cursor = page.next_cursor;
      if (cursor === null) break;
      if (!cursor || cursors.has(cursor) || items.length >= first.total) throw new Error('Invalid booking cursor');
      cursors.add(cursor);
      page = await this.retrievedBookings(first.lookup_token, { cursor }, options);
    }
    if (items.length !== first.total) throw new Error('Incomplete booking list');
    // The caller validates the complete set before committing it to storage.
    return { org_id: first.org_id, organization_name: first.organization_name, as_of: first.as_of, total: items.length, items };
  }
}
return { HyperSchedulingPublic, groupBookings, readBookingLibrary, saveBookingLibrary, forgetBookingLibrary, key };
})();
