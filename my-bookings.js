"use strict";

const myBookings = (() => {
  const library = createBookingLibrary(bookingConfig);
  const prefix = "anybirdie.booking-link.v1.";
  const dialog = get("#booking-history");
  const content = get("#library-content");
  const title = get("#history-title");
  const storage = get("#library-storage");
  let pending, clock, onList = false;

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
    content.replaceChildren();
  }

  function screen(heading) {
    stop();
    onList = heading === "My Bookings";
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

  function save(venue, line, booking, url) {
    const { start_time, end_time, bay, mode, minutes, setup } = line;
    try {
      // A fresh status check updates the same entry, even after a page reload.
      localStorage.setItem(prefix + (booking.id || line.id),
        JSON.stringify({ venue, start_time, end_time, bay, mode, minutes, setup, url }));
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
        saved.push({ key, line });
      } catch { /* Ignore a malformed record without dropping other bookings. */ }
    }
    const now = Date.now();
    return saved.sort((a, b) => {
      const pastA = Date.parse(a.line.end_time) < now, pastB = Date.parse(b.line.end_time) < now;
      if (pastA !== pastB) return pastA ? 1 : -1;
      const delta = Date.parse(a.line.start_time) - Date.parse(b.line.start_time);
      return pastA ? -delta : delta;
    });
  }

  function confirmations(saved) {
    const list = add(content, "section", "", "original-links");
    add(list, "h3", "Private confirmations");
    add(list, "p", "Open each original link in HyperScheduling to set or reset your PIN. Keep a copy somewhere safe.");
    for (const { key, line } of saved) {
      const item = document.createElement("div");
      item.className = "saved-session";
      const link = document.createElement("a");
      link.href = line.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const date = pretty(lineKey(line).slice(0, 10), { day: "numeric", month: "short", year: "numeric" });
      const heading = document.createElement("strong");
      heading.textContent = labels[line.venue] + " · " + date;
      const setup = document.createElement("span");
      setup.textContent = displaySetup(line);
      const time = document.createElement("span");
      time.textContent = lineRange(line) + " SGT";
      link.append(heading, setup, time);
      const remove = document.createElement("button");
      remove.textContent = "Remove from this browser";
      remove.onclick = () => {
        if (!confirm("Remove this private link from this browser? Your booking will stay active.")) return;
        try { localStorage.removeItem(key); render(); }
        catch { storage.textContent = "We couldn’t remove this link. Please check browser storage."; }
      };
      item.append(link, remove);
      list.append(item);
    }
  }

  function clearLinks() {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const name = localStorage.key(i);
      if (name?.startsWith(prefix)) localStorage.removeItem(name);
    }
  }

  function forget() {
    stop();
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
    add(root, "p", "Only bookings linked to this PIN will appear. For older bookings, set the same PIN through each original HyperScheduling link.");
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
    if (hasBookings) add(form, "p", "A successful search replaces the saved list and private links on this browser.", "library-small");
    const note = status(form);
    const submit = add(form, "button", "Find my bookings", "solid");
    submit.type = "submit";
    add(form, "p", "Anyone using this browser can manage saved bookings for 30 days.", "library-small");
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
        await library.lookup(credentials, controller.signal);
        if (controller.signal.aborted) return;
        if (!library.unsaved) {
          try { clearLinks(); }
          catch { return render("Imported bookings. We couldn’t remove older private links from this browser."); }
        }
        render(library.data.items.length ? "" : "No bookings are linked to this PIN yet.");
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

  function groups(list) {
    clearTimeout(clock);
    const open = list.querySelector("details")?.open;
    const focused = document.activeElement?.dataset.booking;
    const { current, upcoming, history } = HyperSchedulingBookings.groupBookings(library.data.items);
    list.replaceChildren();
    for (const [label, rows] of [["Happening now", current], ["Upcoming bookings", upcoming], ["History", history]]) {
      if (!rows.length) continue;
      const past = rows === history;
      const section = add(list, past ? "details" : "section");
      if (past) section.open = !!open;
      const heading = add(section, past ? "summary" : "h3", label);
      add(heading, "span", rows.length.toString(), "library-count");
      for (const booking of rows) {
        const row = button(section, "", () => load(booking), "library-row");
        row.dataset.booking = booking.id;
        add(row, "strong", booking.service_name);
        add(row, "span", timeLabel(booking));
        if (booking.status === "cancelled") add(row, "small", "Cancelled");
        if (row.dataset.booking === focused) row.focus({ preventScroll: true });
      }
    }
    const now = Date.now();
    let next = library.data.saved_at + 30 * 86400000;
    for (const row of current) next = Math.min(next, Date.parse(row.end_time));
    if (upcoming.length) next = Math.min(next, Date.parse(upcoming[0].start_time));
    clock = setTimeout(() => {
      if (Date.now() >= library.data.saved_at + 30 * 86400000) { library.read(); render(); }
      else groups(list);
    }, Math.min(2147483647, Math.max(10, next - now + 5)));
  }

  function render(message) {
    screen("My Bookings");
    let links = [];
    try { if (!library.unsaved) links = entries(); }
    catch { storage.textContent = "Browser storage is unavailable. Keep your original confirmation links."; }
    const saved = library.data;
    if (message) status(content, message);
    if (saved) {
      const when = new Date(saved.saved_at).toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short", timeZone: bookingConfig.timeZone });
      add(content, "p", "Last imported " + when + " SGT", "library-small");
    } else if (!links.length && !message) add(content, "p", "No bookings saved here yet.");
    lookupForm(!!saved?.items.length || links.length > 0);
    if (saved) groups(add(content, "div", "", "library-groups"));
    if (links.length) confirmations(links);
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

  function load(booking) {
    screen("Booking details");
    request(booking, "read", null, details);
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
    if (booking.status === "confirmed") {
      if (booking.rescheduling.allowed) button(content, "Reschedule", () => reschedule(booking), "solid");
      else add(content, "p", "Rescheduling unavailable" + reason(booking.rescheduling));
      if (booking.cancellation.allowed) button(content, "Cancel booking", () => confirmChange(booking), "library-secondary");
      else add(content, "p", "Cancellation unavailable" + reason(booking.cancellation));
    }
    try {
      const url = new URL(booking.manage_url);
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
      if (action === "cancel" && updated.status === "cancelled") return render("Booking cancelled. You’ll find it in History.");
      if (action === "reschedule" && updated.status === "confirmed" &&
          Date.parse(updated.start_time) === Date.parse(slot.start) && Date.parse(updated.end_time) === Date.parse(slot.end)) {
        return render("Booking rescheduled to " + timeLabel(updated) + " SGT.");
      }
      details(updated);
    });
  }

  function open() {
    if (dialog.open) return;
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
    if (!document.hidden && dialog.open && onList && library.data) {
      const list = content.querySelector(".library-groups");
      if (list) groups(list);
    }
  });
  window.addEventListener("anybirdie:signout", forget);
  if (location.hash === route) open();
  return { save, signOut: forget };
})();
