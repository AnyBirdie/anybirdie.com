"use strict";

const myBookings = (() => {
  const library = createBookingLibrary(bookingConfig);
  const prefix = "anybirdie.booking-link.v1.";
  const dialog = get("#booking-history");
  const content = get("#library-content");
  const title = get("#history-title");
  const storage = get("#library-storage");
  let pending, clock, refreshList;
  let selectedTab = "upcoming", query = "", searchOpen = false;

  function add(parent, tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    parent.append(node);
    return node;
  }

  function button(parent, text, click, style = "library-link") {
    const node = add(parent, "button", text, style);
    node.type = "button";
    node.onclick = click;
    return node;
  }

  function stop() {
    pending?.abort();
    pending = null;
    clearTimeout(clock);
    refreshList = null;
    content.replaceChildren();
  }

  function screen(heading) {
    stop();
    const onList = heading === "My Bookings";
    title.textContent = heading;
    dialog.scrollTop = 0;
    title.focus({ preventScroll: true });
    storage.textContent = library.unsaved ? "Storage is unavailable. Changes are visible in this tab only." : "";
    if (!onList) button(content, "‹  My Bookings", () => render());
    if (!reduced.matches) content.animate([{ opacity: 0 }, { opacity: 1 }], 230);
  }

  function status(parent, message = "") {
    const note = add(parent, "p", message, "library-status");
    note.setAttribute("role", "status");
    return note;
  }

  function save(venue, line, booking, url, price, payment_status) {
    const { start_time, end_time, bay, mode, minutes, setup } = line;
    try {
      // A fresh status check updates the same entry, even after a page reload.
      localStorage.setItem(prefix + (booking.id || line.id),
        JSON.stringify({ venue, start_time, end_time, bay, mode, minutes, setup, url,
          booking_id: booking.id, price_minor: price?.price_minor, currency: price?.currency, payment_status }));
      return true;
    } catch {
      return false;
    }
  }

  function entries() {
    const saved = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const value = localStorage.getItem(key);
      try {
        const line = JSON.parse(value);
        const url = new URL(line.url);
        if (url.protocol !== "https:" || url.username || url.password || url.searchParams.has("checkout_token") ||
            !Object.hasOwn(labels, line.venue) || !(Date.parse(line.start_time) < Date.parse(line.end_time))) continue;
        saved.push({
          id: key.slice(prefix.length), status: "confirmed", service_name: labels[line.venue] + " · " + displaySetup(line),
          start_time: line.start_time, end_time: line.end_time, price_minor: line.price_minor, currency: line.currency,
          payment_status: line.payment_status, original: { key, url: url.href, bookingId: line.booking_id }
        });
      } catch { /* Ignore a malformed record without dropping other bookings. */ }
    }
    return saved;
  }

  function clearLinks() {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const name = localStorage.key(i);
      if (name?.startsWith(prefix)) localStorage.removeItem(name);
    }
  }

  function forget() {
    stop();
    resetFilters();
    let failed = false;
    try { library.forget(); clearLinks(); }
    catch { failed = true; }
    if (dialog.open) render(failed ? "Couldn’t clear browser storage. Clear this site’s data on this device." : "Saved bookings forgotten on this browser.");
  }

  function explain(error) {
    if (error.status === 429 || error.code === "RATE_LIMITED") return library.rateLimit(error);
    const messages = {
      PIN_NOT_RECOGNIZED: "That contact and PIN didn’t match. Check both and try again.",
      LOOKUP_EXPIRED: "Your search expired. Enter your PIN to search again.",
      LIST_CHANGED: "Your bookings changed during the search. Please start a new search.",
      STALE_EDIT: "This booking changed. Reload the latest details before confirming again."
    };
    if (Object.hasOwn(messages, error.code)) return messages[error.code];
    if (error.status === 403) return "Booking management is unavailable here. Use your original private link or contact AnyBirdie.";
    if (error.status === 409) return "That time may no longer be available. Check the latest booking and choose again.";
    if (error.status === 422 || error.status === 400) return "Check your details and try again.";
    return "We couldn’t reach the booking service or verify its response. Check your connection and retry.";
  }

  function lookupForm(hasBookings) {
    const root = add(content, hasBookings ? "details" : "section", "", "lookup");
    if (hasBookings) add(root, "summary", "Find bookings");
    const form = add(root, "form");
    form.autocomplete = "off";
    const modes = add(form, "div", "", "lookup-method");
    const email = button(modes, "Email", () => choose(false), "");
    const phone = button(modes, "Phone", () => choose(true), "");
    const contact = add(form, "div");
    let international;
    function choose(byPhone) {
      if (pending || contact.firstChild && !!international === byPhone) return;
      email.setAttribute("aria-pressed", !byPhone);
      phone.setAttribute("aria-pressed", byPhone);
      contact.replaceChildren();
      if (byPhone) international = phoneField(contact, null, null, true);
      else {
        international = null;
        const label = add(contact, "label", "Email address");
        const input = add(label, "input");
        input.type = "email";
        input.id = "lookup-email";
        input.required = true;
        input.autocomplete = "off";
        input.autocapitalize = "none";
      }
    }
    choose(false);
    const pin = add(add(form, "label", "Four-digit PIN"), "input");
    Object.assign(pin, { id: "lookup-pin", type: "password", inputMode: "numeric", required: true,
      minLength: 4, maxLength: 4, pattern: "[0-9]{4}", autocomplete: "off" });
    pin.oninput = () => { pin.value = pin.value.replace(/\D/g, "").slice(0, 4); };
    const note = status(form);
    const submit = add(form, "button", "Find my bookings", "solid");
    submit.type = "submit";
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending || !form.reportValidity()) return;
      const value = international ? international() : get("#lookup-email").value.trim();
      if (!value) { note.textContent = "Enter the contact used for your booking."; return; }
      const controller = pending = new AbortController();
      const credentials = { [international ? "phone" : "email"]: value, pin: pin.value };
      pin.value = "";
      note.textContent = "";
      submit.textContent = "Finding your bookings…";
      submit.classList.add("working");
      for (const el of form.elements) el.disabled = true;
      try {
        const matches = await library.lookup(credentials, controller.signal);
        if (controller.signal.aborted) return;
        if (matches) resetFilters();
        render(matches ? "" : "No bookings are linked to this PIN yet. Set a PIN through your original HyperScheduling link.");
      } catch (error) {
        if (controller.signal.aborted) return;
        pending = null;
        for (const el of form.elements) el.disabled = false;
        submit.textContent = "Find my bookings";
        submit.classList.remove("working");
        note.textContent = explain(error) + (hasBookings ? " Your saved bookings haven’t changed." : "");
        pin.focus();
      }
    };
  }

  function timeLabel(booking) {
    const day = pretty(lineKey(booking).slice(0, 10), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    return day + " · " + lineRange(booking);
  }

  function resetFilters() {
    selectedTab = "upcoming";
    query = "";
    searchOpen = false;
  }

  function icon(parent, name, path, click) {
    const control = button(parent, "", click, "library-icon");
    control.title = name;
    control.setAttribute("aria-label", name);
    control.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
    return control;
  }

  function sessionRow(parent, booking, live) {
    const { original } = booking;
    const item = add(parent, "div", "", original ? "library-item saved-session" : "library-item");
    const row = original ? add(item, "a", "", "library-row")
      : button(item, "", () => load(booking), "library-row");
    if (original) {
      row.href = original.url;
      row.rel = "noopener noreferrer";
      row.target = "_blank";
    }
    row.dataset.booking = booking.id;
    if (live) add(row, "small", "Happening now", "session-live");
    add(row, "strong", booking.service_name);
    add(row, "span", timeLabel(booking));
    if (booking.status === "cancelled") add(row, "small", "Cancelled");
    const action = icon(item, "Invoice for " + booking.service_name,
      "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5ZM14 3v5h5M9 12h6M9 16h4",
      () => original ? invoiceScreen(booking) : load(booking, true));
    action.title = "Invoice";
    if (original) icon(item, "Remove from this browser", "M7 7l10 10M7 17 17 7", () => {
      if (!confirm("Remove this private link from this browser? Your booking will stay active.")) return;
      try { localStorage.removeItem(original.key); render(); }
      catch { storage.textContent = "We couldn’t remove this link. Please check browser storage."; }
    });
  }

  function browse(links) {
    const root = add(content, "section", "", "library-groups");
    const bar = add(root, "div", "", "library-toolbar");
    const tabs = add(bar, "div", "", "library-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Booking dates");
    const toggle = icon(bar, "Search saved bookings", "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5", () => {
      searchOpen = !searchOpen;
      toggle.setAttribute("aria-expanded", searchOpen);
      input.hidden = !searchOpen;
      if (searchOpen) input.focus();
      else { input.value = query = ""; refresh(); }
    });
    toggle.setAttribute("aria-expanded", searchOpen);
    const input = add(root, "input");
    input.hidden = !searchOpen;
    input.type = "search";
    input.autocomplete = "off";
    input.placeholder = "Search venue, session or date";
    input.setAttribute("aria-label", "Filter saved bookings");
    input.value = query;
    input.oninput = () => { query = input.value; refresh(); };
    const panels = {};
    for (const name of ["upcoming", "past"]) {
      const tab = button(tabs, name === "past" ? "Past" : "Upcoming", () => select(name), "");
      tab.setAttribute("role", "tab");
      tab.id = "tab-" + name;
      const panel = panels[name] = add(root, "div", "", "library-panel");
      panel.id = "sessions-" + name;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      tab.setAttribute("aria-controls", panel.id);
      tab.onkeydown = event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "upcoming" : event.key === "End" ? "past" :
          selectedTab === "upcoming" ? "past" : "upcoming";
        select(next);
        get("#tab-" + next).focus();
      };
    }
    function select(name) {
      selectedTab = name;
      for (const [key, panel] of Object.entries(panels)) {
        const current = key === name;
        panel.hidden = !current;
        const tab = get("#tab-" + key);
        tab.setAttribute("aria-selected", current);
        tab.tabIndex = current ? 0 : -1;
      }
    }
    function refresh() {
      clearTimeout(clock);
      const focused = document.activeElement?.dataset.booking;
      const imported = library.data?.items || [];
      const ids = new Set(imported.map(row => row.id));
      const urls = new Set(imported.map(row => row.manage_url));
      const sessions = imported.concat(links.filter(row => !ids.has(row.id) && !urls.has(row.original.url)));
      const now = Date.now();
      const { current, upcoming, history } = HyperSchedulingBookings.groupBookings(sessions, now);
      const expanded = panels.past.querySelector("details")?.open;
      for (const panel of Object.values(panels)) panel.replaceChildren();
      const words = query.toLowerCase().trim().split(/\s+/);
      function matches(row) {
        if (!query) return true;
        const text = [row.service_name, row.id, row.status, timeLabel(row), localStamp(row.start_time),
          ...(row.places || []).map(place => place.name)].join(" ").toLowerCase();
        return words.every(word => text.includes(word));
      }
      for (const row of current.filter(matches)) sessionRow(panels.upcoming, row, true);
      for (const row of upcoming.filter(matches)) sessionRow(panels.upcoming, row);
      const cancelled = [];
      for (const row of history.filter(matches)) {
        if (row.status === "cancelled") cancelled.push(row);
        else sessionRow(panels.past, row);
      }
      if (cancelled.length) {
        const section = add(panels.past, "details");
        section.open = !!expanded || !!query;
        add(section, "summary", "Cancelled (" + cancelled.length + ")");
        for (const row of cancelled) sessionRow(section, row);
      }
      for (const [name, panel] of Object.entries(panels)) {
        if (!panel.children.length) add(panel, "p", query ? "No matching bookings." : "No " + name + " bookings.");
      }
      if (focused) [...root.querySelectorAll("[data-booking]")].find(el => el.dataset.booking === focused)?.focus({ preventScroll: true });
      let next = upcoming.length ? Date.parse(upcoming[0].start_time) : Infinity;
      for (const row of current) next = Math.min(next, Date.parse(row.end_time));
      if (Number.isFinite(next)) clock = setTimeout(refresh, Math.min(2147483647, Math.max(10, next - now + 5)));
    }
    select(selectedTab);
    refreshList = refresh;
    refresh();
  }

  function render(message) {
    screen("My Bookings");
    let links = [];
    try { links = entries(); }
    catch { storage.textContent = "Browser storage is unavailable. Keep your original confirmation links."; }
    const saved = library.data;
    if (message) status(content, message);
    if (saved) {
      const when = new Date(saved.saved_at).toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short", timeZone: bookingConfig.timeZone });
      add(content, "p", "Last imported " + when + " SGT", "library-small");
    } else if (!links.length && !message) add(content, "p", "No bookings saved here yet.");
    lookupForm(!!saved?.items.length || links.length > 0);
    if (saved?.items.length || links.length) browse(links);
    if (links.length || saved) button(content, "Forget saved bookings", () => {
      if (confirm("Remove private links and saved bookings from this browser? Your actual bookings won’t change.")) forget();
    }, "library-link forget-bookings");
  }

  async function request(booking, action, payload, done, target = content) {
    pending?.abort();
    const controller = pending = new AbortController();
    const loading = status(target, {
      read: "Checking your booking…", availability: "Finding available times…",
      cancel: "Cancelling your booking…", reschedule: "Updating your booking…"
    }[action]);
    loading.classList.add("working");
    try {
      const result = await library.manage(booking, action, payload, controller.signal);
      if (controller.signal.aborted) return;
      pending = null;
      loading.remove();
      done(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      pending = null;
      loading.remove();
      if (["NOT_FOUND", "ACCESS_REVOKED", "TOKEN_REVOKED", "INVALID_TOKEN"].includes(error.code) ||
          error.status === 401 || error.status === 404) {
        library.remove(booking);
        return render("This booking’s access has expired or changed. We removed the saved entry. Search again using your current PIN.");
      }
      status(target, explain(error));
      if (error.status === 409 || ["STALE_EDIT", "CONFLICT", "SLOT_UNAVAILABLE"].includes(error.code)) {
        button(target, "Reload booking", () => load(booking), "solid");
      } else if (action === "availability") {
        button(target, "Retry availability", () => {
          target.replaceChildren();
          request(booking, action, payload, done, target);
        });
      } else {
        if (action !== "read" && (!error.status || error.status >= 500 || error.status === 408)) {
          add(target, "p", "The result is uncertain. Check the booking or retry the same request.");
          button(target, "Retry same request", () => change(booking, action, payload), "solid");
        }
        button(target, "Reload booking", () => load(booking));
      }
    }
  }

  function load(booking, invoice = false) {
    screen(invoice ? "Session invoice" : "Booking details");
    request(booking, "read", null, invoice ? invoiceScreen : details);
  }

  function invoiceScreen(booking) {
    screen("Session invoice");
    summary(booking);
    invoiceControl(booking, "solid");
  }

  function invoiceControl(booking, style) {
    if (!sessionInvoice.hasAmount(booking)) {
      if (booking.original) add(content, "p", "Find this booking with your PIN to retrieve its price.");
      const request = add(content, "a", "Request invoice by email", "library-link");
      const reference = booking.original ? booking.original.bookingId : booking.id;
      const body = ["Please send me an invoice for this AnyBirdie session.", booking.service_name,
        timeLabel(booking) + " SGT", reference && "Booking " + reference].filter(Boolean).join("\n");
      request.href = "mailto:team@anybirdie.com?subject=Session%20invoice&body=" + encodeURIComponent(body);
      return;
    }
    const download = button(content, "Download invoice", async () => {
      if (download.disabled) return;
      download.disabled = true;
      download.textContent = "Preparing PDF…";
      download.classList.add("working");
      note.textContent = "";
      try {
        const file = await sessionInvoice.generate(booking);
        if (!download.isConnected || !dialog.open) return;
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = "AnyBirdie-invoice-" + booking.id.replace(/[^a-zA-Z0-9_-]/g, "") + ".pdf";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch {
        note.textContent = "Couldn’t prepare the invoice. Please try again.";
      } finally {
        download.disabled = false;
        download.textContent = "Download invoice";
        download.classList.remove("working");
      }
    }, style);
    const note = status(content);
  }

  function summary(booking) {
    const panel = add(content, "section", "", "booking-summary");
    add(panel, "h3", booking.service_name);
    add(panel, "p", timeLabel(booking) + " SGT");
    const place = booking.places?.map(item => item.name).filter(Boolean).join(" · ");
    if (place) add(panel, "p", place);
    const price = Number.isInteger(booking.price_minor) && /^[A-Z]{3}$/.test(booking.currency) ? priceLabel(booking) : "";
    add(panel, "p", [booking.status === "confirmed" ? "Confirmed" : "Cancelled", price,
      booking.payment_status === "pay_at_venue" ? "Payment at venue" : booking.payment_status?.replaceAll("_", " ")].filter(Boolean).join(" · "));
  }

  function details(booking) {
    screen("Booking details");
    summary(booking);
    invoiceControl(booking, "library-secondary");
    if (booking.status === "confirmed") {
      if (booking.rescheduling.allowed) button(content, "Reschedule", () => reschedule(booking), "solid");
      else add(content, "p", "Rescheduling unavailable" + reason(booking.rescheduling));
      if (booking.cancellation.allowed) button(content, "Cancel booking", () => confirmChange(booking), "library-secondary");
      else add(content, "p", "Cancellation unavailable" + reason(booking.cancellation));
    }
    let address = booking.manage_url;
    try {
      const saved = entries().find(row => row.id === booking.id);
      if (saved) address = saved.original.url;
    } catch { /* The booking response still supplies the private link. */ }
    try {
      const url = new URL(address);
      if (url.protocol !== "https:" || url.username || url.password || url.searchParams.has("checkout_token")) return;
      const link = add(content, "a", "Open in HyperScheduling ↗", "library-link");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } catch { /* A missing fallback URL does not prevent API management. */ }
  }

  function reason(rule) {
    return rule.reason ? " · " + String(rule.reason).replaceAll("_", " ") : ".";
  }

  function reschedule(booking, day = lineKey(booking).slice(0, 10)) {
    screen("Reschedule");
    summary(booking);
    const input = add(add(content, "label", "New date · Singapore time"), "input");
    input.type = "date";
    input.min = today();
    input.value = day < input.min ? input.min : day;
    const times = add(content, "div", "", "replacement-times");
    function showSlots(slots) {
      if (!slots.length) return status(times, "No replacement times on this date. Try another day.");
      const grid = add(times, "div", "", "replacement-grid");
      for (const slot of slots) {
        const range = lineRange({ start_time: slot.start, end_time: slot.end });
        button(grid, range, () => confirmChange(booking, slot), "");
      }
    }
    // WebKit can defer change until the date field loses focus. Invalidate the
    // previous slots on input so a tap can never choose a time from the old day.
    let requestedDay;
    input.oninput = input.onchange = () => {
      if (input.value === requestedDay) return;
      requestedDay = input.value;
      pending?.abort();
      pending = null;
      times.replaceChildren();
      if (!input.value || !input.validity.valid) return status(times, "Choose today or a later date.");
      request(booking, "availability", input.value, showSlots, times);
    };
    input.onchange();
  }

  function confirmChange(booking, slot) {
    screen(slot ? "Confirm new time" : "Cancel this booking?");
    summary(booking);
    if (slot) {
      add(content, "h3", "New time");
      add(content, "p", timeLabel({ start_time: slot.start, end_time: slot.end }) + " SGT");
      add(content, "p", "Your service, duration and price stay the same.");
    } else {
      add(content, "p", "This releases your session. If you paid online, contact AnyBirdie about a refund. Cancelling doesn’t automatically refund your payment.");
    }
    button(content, slot ? "Confirm new time" : "Confirm cancellation",
      () => change(booking, slot ? "reschedule" : "cancel", slot), "solid");
    button(content, slot ? "Choose another time" : "Keep booking",
      () => slot ? reschedule(booking, localStamp(slot.start).slice(0, 10)) : details(booking));
  }

  function change(booking, action, slot) {
    if (pending) return;
    screen("Booking details");
    request(booking, action, slot, updated => {
      if (action === "cancel" && updated.status === "cancelled") return render("Booking cancelled. See Past for details.");
      if (action === "reschedule" && updated.status === "confirmed" &&
          Date.parse(updated.start_time) === Date.parse(slot.start) && Date.parse(updated.end_time) === Date.parse(slot.end)) {
        return render("Booking rescheduled to " + timeLabel(updated) + " SGT.");
      }
      details(updated);
    });
  }

  function open() {
    if (dialog.open) return;
    resetFilters();
    library.read();
    dialog.showModal();
    render();
  }

  const route = "#my-bookings";
  get(".my-bookings").onclick = () => {
    history.pushState({ fromBookingButton: true }, "", route);
    open();
  };
  dialog.querySelector(".round").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    stop();
    if (location.hash !== route) return;
    if (history.state?.fromBookingButton) history.back();
    else history.replaceState(null, "", location.pathname + location.search);
  });
  window.addEventListener("popstate", () => {
    if (location.hash === route) open();
    else if (dialog.open) dialog.close();
  });
  window.addEventListener("storage", event => {
    if (event.key && event.key !== library.cacheKey && !event.key.startsWith(prefix)) return;
    library.reset();
    if (dialog.open) { library.read(); render(); }
  });
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", event => {
    if (event.persisted && dialog.open) { library.read(); render(); }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && dialog.open) refreshList?.();
  });
  window.addEventListener("anybirdie:signout", forget);
  if (location.hash === route) open();
  return { save, signOut: forget };
})();
