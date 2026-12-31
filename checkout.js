"use strict";

const bookingCheckout = (() => {
  const dialog = get("#checkout");
  const api = bookingApi;
  let flow, draft, busy = false, pollTimer, expiryTimer;
  const terminal = status => ["confirmed", "expired", "released"].includes(status);
  const clock = iso => new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: bookingConfig.timeZone
  }) + " SGT";

  // Only local markup is static. All server, policy and customer strings use textContent.
  function add(tag, text, parent = dialog, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function action(label, handler, primary = false) {
    const button = add("button", label, dialog, primary ? "solid" : "secondary");
    button.onclick = () => { if (!busy) handler(); };
    return button;
  }

  function screen(title, message) {
    clearTimeout(pollTimer);
    clearTimeout(expiryTimer);
    dialog.replaceChildren();
    add("h2", title).id = "checkout-heading";
    if (message) add("p", message).setAttribute("role", "status");
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector("h2").tabIndex = -1;
    dialog.querySelector("h2").focus({ preventScroll: true });
  }

  function close() {
    clearTimeout(pollTimer);
    clearTimeout(expiryTimer);
    dialog.close();
    dialog.replaceChildren();
    if (location.hash === "#confirmation") history.replaceState(null, "", location.pathname);
  }

  function leave(edit = false) {
    const previous = flow;
    if (previous) api.write(null);
    if (edit && previous?.customer) {
      draft = { ...previous.customer };
      if (previous.setupNotes && draft.notes?.startsWith(previous.setupNotes)) {
        draft.notes = draft.notes.slice(previous.setupNotes.length).trimStart();
      }
    }
    flow = null;
    close();
    if (!previous) return;
    if (edit && page !== "times") {
      enterVenues();
      const day = lineKey(previous.lines[0]).slice(0, 10);
      openCalendar(previous.venue, day);
      remember("calendar");
      for (const line of previous.lines) selections.set(line.id, line);
      if (date) submitDay();
    } else if (page === "times") {
      if (previous.hold?.status === "confirmed") selections.clear();
      renderSelections();
      refreshRows();
      if (previous.hold || previous.conflict) {
        // Invalidate stale inventory without moving the customer to another outlet.
        const day = focusedDay;
        schedule.hidden = true;
        home.classList.remove("show-times");
        openCalendar(venue, day);
        history.replaceState({ booking: "calendar", venue, date }, "");
        if (date && edit) submitDay();
      }
    }
  }

  function safeURL(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password ||
          url.href.includes(flow.hold.checkout_token) || url.href.includes(encodeURIComponent(flow.hold.checkout_token))) return null;
      return url.href;
    } catch { return null; }
  }

  function sessionSummary(line, price, parent) {
    const item = add("div", "", parent, "summary-item");
    add("strong", dayTitle(lineKey(line).slice(0,10)) + " · " + lineRange(line), item);
    add("small", displaySetup(line), item);
    if (price) add("span", priceLabel(price), item);
    return item;
  }

  function showQuote() {
    const { quote, lines } = flow;
    const items = [...quote.items];
    const matched = lines.map(line => {
      const index = items.findIndex(item => item.service_id === line.service_id &&
        Date.parse(item.start_time) === Date.parse(line.start_time) && Date.parse(item.end_time) === Date.parse(line.end_time));
      if (index < 0 || items[index].currency !== quote.currency || !Number.isInteger(items[index].price_minor)) {
        throw new Error("The quoted sessions changed. Check the cart and request a new quote.");
      }
      return items.splice(index, 1)[0];
    });
    screen("Review your booking", labels[flow.venue] + " · Singapore time");
    const summary = add("div", "", dialog, "quote-lines");
    lines.forEach((line, index) => sessionSummary(line, matched[index], summary));
    const total = add("div", "Total", dialog, "summary-head");
    add("strong", priceLabel({ currency: quote.currency, price_minor: quote.total_minor }), total);
    add("p", quote.payment_required ? "Online payment required." :
      quote.total_minor ? "Payment at venue. No online payment required." : "No payment required.");
    if (lines.some((line, i) => matched[i].price_minor !== line.price_minor || matched[i].currency !== line.currency)) {
      add("p", "The price has changed. Review the new total before continuing.", dialog, "attention");
    }
    const expiry = add("p", "Quote valid until " + clock(quote.expires_at) + ". Sessions are not held yet.");
    const form = add("form", "");
    const customer = flow.customer;
    for (const [name, label, type, length] of [
      ["name", "Full name", "text", 120], ["email", "Email", "email", 254],
      ["phone", "Phone with country code (optional)", "tel", 16], ["notes", "Notes (optional)", "textarea", 2000]
    ]) {
      const field = add("label", label, form);
      const input = add(type === "textarea" ? type : "input", "", field);
      if (type !== "textarea") input.type = type;
      input.name = name;
      input.required = name === "name" || name === "email";
      input.autocomplete = name === "phone" ? "tel" : name === "notes" ? "off" : name;
      input.maxLength = length;
      if (name === "name") input.pattern = ".*\\S.*";
      if (name === "phone") {
        input.pattern = "\\+[1-9][0-9]{6,14}";
        input.placeholder = "+65…";
      }
      input.value = customer[name] || "";
      input.oninput = () => {
        customer[name] = input.value;
        try { api.write(flow); } catch (error) { expiry.textContent = error.message; }
      };
    }
    const checks = [];
    for (const policy of quote.policies) {
      const block = add("section", "", form, "policy");
      add("strong", policy.name || policy.type, block);
      add("p", policy.content, block);
      const label = add("label", "", block);
      const check = add("input", "", label);
      check.type = "checkbox";
      check.required = Boolean(policy.required);
      check.value = policy.id;
      label.append("I agree" + (policy.required ? " (required)" : " (optional)"));
      checks.push(check);
    }
    const submit = add("button", quote.payment_required ? "Continue to payment" : "Confirm booking", form, "solid");
    submit.type = "submit";
    const expired = () => api.now() >= Date.parse(quote.expires_at);
    function expire() {
      expiry.textContent = "This quote has expired. Refresh the price and review the policies again.";
      submit.textContent = "Refresh quote";
      submit.formNoValidate = true;
    }
    if (expired()) expire();
    else expiryTimer = setTimeout(expire, Date.parse(quote.expires_at) - api.now() + 10);
    form.onsubmit = event => {
      event.preventDefault();
      if (busy) return;
      if (expired()) return run("quote");
      for (const name of ["name", "email", "phone", "notes"]) customer[name] = form.elements[name].value.trim();
      if (!customer.phone) delete customer.phone;
      flow.accepted = checks.filter(check => check.checked).map(check => check.value);
      run("hold");
    };
    action("Back to sessions", () => leave(true));
  }

  function showStatus(message, poll = 0, verified = false) {
    const hold = flow.hold;
    if (hold.status === "confirmed") {
      draft = null;
      const atVenue = hold.payment_status === "pay_at_venue";
      screen(atVenue ? "Booking confirmed — payment at venue" : "Booking confirmed",
        labels[flow.venue] + " · " + priceLabel({ currency: hold.currency, price_minor: hold.total_minor }));
      const bookings = [...(hold.bookings || [])];
      for (const line of flow.lines) {
        const item = sessionSummary(line, null, dialog);
        const index = bookings.findIndex(record => record.service_id === line.service_id &&
          Date.parse(record.start_time) === Date.parse(line.start_time));
        const booking = index >= 0 && bookings.splice(index, 1)[0];
        const url = safeURL(booking?.manage_url);
        if (url) {
          const link = add("a", "Manage booking", item);
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
      }
      if (dialog.querySelector("a")) add("p", "Keep your private management links before closing.");
      else {
        add("p", "Management links aren’t available yet.");
        action("Check booking status", () => run("status"));
      }
      action("Done", () => leave(), true);
      return;
    }
    if (hold.status === "expired" || hold.status === "released") {
      screen(hold.status === "expired" ? "Your hold expired" : "Hold released",
        "The sessions are no longer held." + (hold.payment_status.startsWith("refund") ?
          " Refund status · " + hold.payment_status.replaceAll("_", " ") : ""));
      action("Review sessions", () => leave(true), true);
      action("Close", () => leave());
      return;
    }

    screen("Booking pending", message || "Your booking hasn’t been confirmed.");
    add("p", "Hold expires at " + clock(hold.expires_at) + ". Keep this tab open.");
    const releasing = flow.pending?.method === "DELETE";
    if (poll && poll <= 4) {
      add("p", "Checking your booking…", dialog, "working");
      pollTimer = setTimeout(() => run("status", poll + 1), 1000 * 2 ** (poll - 1));
    } else if (!releasing && api.now() < Date.parse(hold.expires_at)) {
      const resume = safeURL(hold.checkout_url);
      if (resume && !flow.pending) action("Resume payment", () => redirect(resume), true);
      else action(flow.pending ? "Retry checkout" : flow.paymentRequired ? "Continue to payment" : "Confirm booking",
        () => run("checkout"), true);
    }
    action("Check booking status", () => run("status"));
    if (!flow.pending || releasing || verified) {
      action(releasing ? "Retry release" : "Release hold", () => {
        // A private status check still found an open hold. A deliberate release
        // supersedes any uncertain checkout. Never reuse its POST key for DELETE.
        if (verified && !releasing) flow.pending = null;
        run("release");
      });
    }
  }

  function redirect(url) {
    api.write(flow);
    screen("Opening checkout", "Keep this tab open to return to your booking.");
    action("Check booking status", () => run("status"));
    location.assign(url);
  }

  function showError(error, operation) {
    const message = error.message;
    if (flow.hold) {
      if (operation === "status" || error.code === "HOLD_EXPIRED") {
        screen(error.code === "HOLD_EXPIRED" ? "Your hold expired" : "Unable to verify booking", message);
        action("Check booking status", () => run("status"), true);
        return;
      }
      return showStatus(message, error.code === "PAYMENT_PROCESSING" ? 1 : 0);
    }
    const stale = ["QUOTE_CHANGED", "QUOTE_EXPIRED"].includes(error.code);
    const conflict = error.code === "SLOT_UNAVAILABLE";
    if (conflict) flow.conflict = true;
    screen(conflict ? "Session unavailable" : stale ? "Review a new quote" :
      flow.pending ? "Request interrupted" : "Check your booking", message);
    if (flow.pending) {
      add("p", "Retry in this tab to recover the same request.");
      action("Retry", () => run(operation), true);
    } else if (!conflict) {
      if (operation === "hold" && !stale && flow.quote) action("Review details", showQuote, true);
      else action(stale ? "Refresh quote" : "Retry quote", () => run("quote"), true);
    }
    if (flow.pending?.path !== "/holds") action("Back to sessions", () => leave(true));
  }

  async function run(operation, poll = 0) {
    if (busy) return;
    busy = true;
    const labels = { quote: "Checking prices", hold: "Holding sessions", checkout: "Completing checkout",
      status: "Checking your booking", release: "Releasing sessions" };
    screen(labels[operation], "Please keep this tab open.");
    dialog.querySelector("p").className = "working";
    try {
      if (operation === "quote") {
        await api.quote(flow);
        return showQuote();
      }
      if (operation === "hold") {
        await api.hold(flow);
        if (flow.hold.status !== "held") return showStatus();
        operation = "checkout";
      }
      if (operation === "checkout") {
        await api.checkout(flow);
        if (flow.hold.status === "held" && flow.hold.checkout_url) {
          const url = safeURL(flow.hold.checkout_url);
          if (!url) throw new Error("Unable to open this checkout safely. Check your booking status.");
          return redirect(url);
        }
        poll = 1;
      } else if (operation === "release") {
        await api.release(flow);
      } else {
        const result = await api.status(flow.hold);
        flow.hold = api.merge(flow.hold, result);
        if (terminal(result.status)) flow.pending = null;
        if (result.status === "confirmed") flow.customer = null;
        api.write(flow);
      }
      showStatus(null, poll, operation === "status" && flow.hold.status === "held");
    } catch (error) {
      showError(error, operation);
    } finally {
      busy = false;
    }
  }

  function recover(saved) {
    flow = saved;
    if (!flow) {
      screen("Check your booking", "Open the original checkout tab to check your reservation. This tab has no private booking details.");
      action("Return home", () => leave(), true);
    } else if (flow.hold) run("status", 1);
    else if (flow.pending) showError(new Error("Check the previous request before continuing."),
      flow.pending.path === "/holds" ? "hold" : "quote");
    else if (flow.quote) showQuote();
    else run("quote");
  }

  function start(venue, lines) {
    if (busy || dialog.open) return;
    try {
      const saved = api.read();
      if (saved) return recover(saved);
      const setupNotes = lines.filter(line => line.bay === "suite")
        .map(line => localStamp(line.start_time).replace("T", " ") + " Suite · " + line.setup).join("\n");
      const notes = [setupNotes, draft?.notes].filter(Boolean).join("\n");
      flow = { venue, lines, setupNotes, customer: { ...draft, notes } };
      run("quote");
    } catch (error) {
      screen("Checkout unavailable", error.message);
      action("Close", close);
    }
  }

  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!busy && !flow?.hold && flow?.pending?.path !== "/holds") leave(true);
  });

  async function resume() {
    if (busy) return;
    const callback = location.hash === "#confirmation";
    let saved;
    try { saved = api.read(); } catch { if (!callback) return; }
    if (!callback && !saved) return;
    await showHome();
    recover(saved);
  }
  window.addEventListener("pageshow", event => { if (event.persisted) resume(); });
  resume();
  return { start };
})();
