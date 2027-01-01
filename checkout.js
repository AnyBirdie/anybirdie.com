"use strict";

const bookingCheckout = (() => {
  const dialog = get("#checkout");
  const api = bookingApi;
  let flow, draft, busy = false, pollTimer, expiryTimer;
  const detailsKey = "anybirdie.customer.v1";

  // Remember only customer-entered fields. Suite setup lines belong to this cart.
  function enteredDetails(current) {
    const { name, email, phone, notes = "" } = current.customer;
    const generated = new Set(current.setupNotes?.split("\n"));
    const personal = notes.split("\n").filter(line => !generated.has(line.trim())).join("\n").trim();
    return { name, email, phone, notes: personal, country: current.phoneCountry };
  }

  function savedDetails() {
    try {
      const saved = JSON.parse(localStorage.getItem(detailsKey));
      if (!saved || !["name", "email", "notes"].every(key => typeof saved[key] === "string")) return null;
      if (saved.phone && typeof saved.phone !== "string") return null;
      if (saved.country && !libphonenumber.isSupportedCountry(saved.country)) return null;
      return saved;
    } catch { return null; }
  }

  const paymentWarning = "Your time is not reserved while you pay. We’ll check availability again after payment. If your sessions cannot be confirmed, your payment will be refunded.";
  const pollDelays = [1000, 2000, 4000, 8000, 16000];
  const refundStates = {
    refund_pending: ["Full refund pending", "No booking was confirmed. Your full payment is being refunded."],
    refunded: ["Refund issued", "No booking was confirmed. Bank posting time varies."],
    refund_failed: ["Refund failed", "No booking was confirmed. Contact AnyBirdie with the checkout reference below."]
  };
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
    if (edit && previous?.customer) draft = enteredDetails(previous);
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
      if (previous.checkout?.status === "confirmed") selections.clear();
      renderSelections();
      refreshRows();
      if (previous.checkout || previous.conflict) {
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
      const token = flow.checkout.checkout_token;
      if (url.protocol !== "https:" || url.username || url.password || url.searchParams.has("checkout_token") ||
          (token && (url.href.includes(token) || url.href.includes(encodeURIComponent(token))))) return null;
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

  function voucherForm() {
    const details = add("details", "", dialog, "voucher");
    add("summary", flow.quotedVoucher ? "Voucher applied" : "Add a voucher", details);
    const form = add("form", "", details);
    const input = add("input", "", form);
    input.setAttribute("aria-label", "Voucher code");
    input.placeholder = "Voucher code";
    input.autocomplete = "off";
    input.required = true;
    input.value = flow.quotedVoucher || "";
    const apply = add("button", "Apply", form);
    apply.type = "submit";
    function update(code) {
      if (busy) return;
      flow.voucher = code;
      run("quote");
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (input.value.trim()) update(input.value.trim());
    };
    if (flow.quotedVoucher) {
      const remove = add("button", "Remove", form);
      remove.type = "button";
      remove.onclick = () => update("");
    }
    return input;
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
    const expiry = add("p", "");
    expiry.hidden = true;
    const voucher = voucherForm();
    const form = add("form", "", dialog, "customer");
    const customer = flow.customer;
    function saveDraft() {
      try { api.write(flow); }
      catch (error) { expiry.hidden = false; expiry.textContent = error.message; }
    }
    if (savedDetails()) {
      const clear = add("button", "Clear saved details", form, "clear-details");
      clear.type = "button";
      clear.onclick = () => {
        try { localStorage.removeItem(detailsKey); }
        catch {
          expiry.hidden = false;
          expiry.textContent = "Couldn’t clear saved details. Check browser storage.";
          return;
        }
        draft = null;
        flow.customer = { notes: flow.setupNotes || "" };
        flow.phoneCountry = "SG";
        saveDraft();
        showQuote();
        dialog.querySelector("[name=name]").focus();
      };
    }
    let phone;
    for (const [name, label, type, length] of [
      ["name", "Full name", "text", 120], ["email", "Email", "email", 254],
      ["notes", "Notes (optional)", "textarea", 2000]
    ]) {
      if (name === "notes") phone = phoneField(form, flow, saveDraft);
      const field = add("label", label, form);
      const input = add(type === "textarea" ? type : "input", "", field);
      if (type !== "textarea") input.type = type;
      input.name = name;
      input.required = name === "name" || name === "email";
      input.autocomplete = name === "notes" ? "off" : name;
      input.maxLength = length;
      if (name === "name") input.pattern = ".*\\S.*";
      input.value = customer[name] || "";
      input.oninput = () => {
        customer[name] = input.value;
        saveDraft();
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
    if (quote.payment_required) add("p", paymentWarning, form, "payment-warning");
    const submit = add("button", quote.payment_required ? "Continue to payment" : "Confirm booking", form, "solid");
    submit.type = "submit";
    const expired = () => api.now() >= Date.parse(quote.expires_at);
    function expire() {
      expiry.hidden = false;
      expiry.textContent = "This quote has expired. Refresh the price and review the policies again.";
      submit.textContent = "Refresh quote";
      submit.formNoValidate = true;
    }
    if (expired()) expire();
    else expiryTimer = setTimeout(expire, Date.parse(quote.expires_at) - api.now() + 10);
    form.onsubmit = event => {
      event.preventDefault();
      if (busy) return;
      if (voucher.value.trim() !== (flow.quotedVoucher || "")) {
        flow.voucher = voucher.value.trim();
        return run("quote");
      }
      if (expired()) return run("quote");
      for (const name of ["name", "email", "notes"]) customer[name] = form.elements[name].value.trim();
      const international = phone();
      if (international === null) return form.elements.phone.reportValidity();
      if (international) customer.phone = international;
      else delete customer.phone;
      flow.accepted = checks.filter(check => check.checked).map(check => check.value);
      try { localStorage.setItem(detailsKey, JSON.stringify(enteredDetails(flow))); }
      catch { /* Checkout can still run using the private tab session. */ }
      run("start");
    };
    action("Back to sessions", () => leave(true));
  }

  function privateLink(item, url) {
    const actions = add("div", "", item, "link-actions");
    const link = add("a", "Manage booking", actions);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const copy = add("button", "Copy link", actions);
    const address = add("span", url, item, "confirmation-url");
    const status = add("span", "", item, "copy-status");
    status.setAttribute("role", "status");
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = "Copied";
        status.textContent = "Link copied.";
        setTimeout(() => { copy.textContent = "Copy link"; status.textContent = ""; }, 2200);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(address);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = "Link selected. Use your device’s Copy command.";
      }
    };
  }

  function showConfirmation(checkout) {
    draft = null;
    const atVenue = checkout.payment_status === "pay_at_venue";
    screen(atVenue ? "Booking confirmed — payment at venue" : "Booking confirmed",
      labels[flow.venue] + " · " + priceLabel({ currency: checkout.currency, price_minor: checkout.total_minor }));
    add("p", "Keep your private link safe. Open it in HyperScheduling to add the booking to your IAM account or set a four-digit PIN. Use the same PIN on each booking to find them together in My Bookings.");
    const bookings = [...(checkout.bookings || [])];
    let saved = 0, linked = 0;
    for (const line of flow.lines) {
      const item = sessionSummary(line, null, dialog);
      const index = bookings.findIndex(record => record.service_id === line.service_id &&
        Date.parse(record.start_time) === Date.parse(line.start_time) && Date.parse(record.end_time) === Date.parse(line.end_time));
      if (index < 0) continue;
      const booking = bookings.splice(index, 1)[0];
      const url = safeURL(booking.manage_url);
      if (!url) continue;
      privateLink(item, url);
      linked++;
      const price = flow.sessionPrices?.find(item => item.service_id === booking.service_id &&
        Date.parse(item.start_time) === Date.parse(booking.start_time) && Date.parse(item.end_time) === Date.parse(booking.end_time));
      if (myBookings.save(flow.venue, line, booking, url, price, checkout.payment_status)) saved++;
    }
    if (saved) add("p", "Saved to My Bookings in this browser. Anyone using this browser can open the links.");
    if (saved < linked) add("p", "We couldn’t save every link in this browser. Copy your links before closing.");
    if (linked < flow.lines.length) {
      add("p", "Some management links aren’t available yet.");
      if (checkout.checkout_token) action("Check booking status", () => run("status"));
    }
    action("Done", () => leave(), true);
  }

  function reference() {
    add("p", "Checkout reference · " + flow.checkout.checkout_id, dialog, "reference");
  }

  function contact() {
    const link = add("a", "Contact AnyBirdie", dialog, "checkout-help");
    link.href = "mailto:team@anybirdie.com";
  }

  function noAccess() {
    screen("Check your booking", "This tab has no private booking details. Open your original checkout tab or contact AnyBirdie before paying again.");
    if (flow?.checkout) reference();
    contact();
    action("Return home", () => leave(), true);
  }

  function poll(attempt) {
    action("Check booking status", () => run("status"));
    if (attempt < pollDelays.length) {
      pollTimer = setTimeout(() => run("status", attempt + 1), pollDelays[attempt]);
    } else {
      add("p", "Automatic checks have paused. Check again here for an update.");
    }
  }

  function showStatus(attempt) {
    const { checkout } = flow;
    const { status, payment_status: payment, message } = checkout;
    // A failed or cancelled cart can still have a payment being refunded.
    const refund = Object.hasOwn(refundStates, payment) ? payment : status;
    if (Object.hasOwn(refundStates, refund)) {
      screen(...refundStates[refund]);
      reference();
      if (refund === "refund_pending" && checkout.checkout_token) {
        poll(attempt);
        add("p", "Keep your checkout reference before closing. Closing ends automatic refund checks.");
        action("Close", () => leave());
      } else {
        if (refund === "refund_failed" || !checkout.checkout_token) contact();
        action("Done", () => leave(), true);
      }
      return;
    }
    if (status === "confirmed") return showConfirmation(checkout);
    if (["failed", "expired", "cancelled", "released"].includes(status)) {
      const title = status === "failed" ? "Checkout failed" : status === "expired" ? "Checkout expired" : "Checkout cancelled";
      screen(title, "No booking was confirmed.");
      if (message || checkout.failure_code) add("p", message || checkout.failure_code);
      reference();
      action("Review sessions", () => leave(true), true);
      action("Close", () => leave());
      return;
    }
    if (!checkout.checkout_token) return noAccess();
    if (status !== "pending") throw new Error("Unexpected checkout status. Please check again.");

    screen("Checking payment", payment === "unpaid" ? paymentWarning :
      "Your time is not reserved. Keep this tab open while we check your booking.");
    reference();
    const cancelling = flow.pending?.method === "DELETE";
    if (!cancelling && payment === "unpaid") {
      action(flow.pending ? "Retry resume" : "Resume payment", () => run("resume"), true);
    }
    poll(attempt);
    action(cancelling ? "Retry cancellation" : "Cancel checkout", () => {
      // Cancelling deliberately supersedes an interrupted resume, never its key.
      if (!cancelling) flow.pending = null;
      run("cancel");
    });
  }

  function showError(error, operation) {
    if (flow.checkout) {
      screen("Unable to verify checkout", error.message);
      reference();
      action("Check booking status", () => run("status"), true);
      if (flow.pending?.method === "DELETE") action("Retry cancellation", () => run("cancel"));
      if (flow.pending?.method === "POST") action("Retry resume", () => run("resume"));
      contact();
      action("Close", close); // Keep the original attempt for recovery.
      return;
    }
    const stale = ["QUOTE_CHANGED", "QUOTE_EXPIRED"].includes(error.code);
    const conflict = error.code === "SLOT_UNAVAILABLE";
    if (conflict) flow.conflict = true;
    screen(conflict ? "Session unavailable" : stale ? "Review a new quote" :
      flow.pending ? "Request interrupted" : "Check your booking", error.message);
    if (flow.pending) {
      add("p", "Retry in this tab to recover the same request.");
      action("Retry", () => run(operation), true);
    } else if (!conflict) {
      if (operation === "quote" && flow.voucher && flow.quote) {
        action("Review voucher", () => {
          flow.voucher = flow.quotedVoucher;
          showQuote();
          dialog.querySelector(".voucher").open = true;
        }, true);
      } else if (operation === "start" && !stale && flow.quote) {
        action("Review details", showQuote, true);
      } else action(stale ? "Refresh quote" : "Retry quote", () => run("quote"), true);
    }
    if (flow.pending?.path !== "/checkouts") action("Back to sessions", () => leave(true));
  }

  async function run(operation, attempt = 0) {
    if (busy) return;
    busy = true;
    const labels = { quote: "Checking prices", start: "Starting checkout", resume: "Resuming payment",
      status: "Checking your booking", cancel: "Cancelling checkout" };
    screen(labels[operation], "Please keep this tab open.");
    dialog.querySelector("p").className = "working";
    try {
      if (operation === "quote") {
        await api.quote(flow);
        return showQuote();
      }
      if (operation === "start") await api.startCheckout(flow);
      else if (operation === "resume") await api.resumeCheckout(flow);
      else if (operation === "cancel") await api.cancelCheckout(flow);
      else await api.status(flow);

      // Only an explicit start or resume can navigate to the provider. Status
      // reads (including a browser return) never create or redirect a payment.
      const { checkout } = flow;
      if ((operation === "start" || operation === "resume") && checkout.status === "pending" &&
          checkout.payment_status === "unpaid" && checkout.checkout_url) {
        if (!checkout.checkout_token) return noAccess();
        const url = safeURL(checkout.checkout_url);
        if (!url) throw new Error("Unable to open checkout safely. Check your booking status.");
        // The API committed the checkout ID and token together before resolving.
        screen("Opening checkout", paymentWarning);
        action("Check booking status", () => run("status"));
        location.assign(url);
        return;
      }
      showStatus(attempt);
    } catch (error) {
      showError(error, operation);
    } finally {
      busy = false;
    }
  }

  function recover(saved) {
    flow = saved;
    if (!flow) return noAccess();
    // A tab open during the 3.0 upgrade may still contain the previous ID alias.
    // Verify that attempt through 3.1, never replay a deprecated operation.
    if (flow.hold) {
      const { hold_id, checkout_token } = flow.hold;
      flow.checkout = { checkout_id: hold_id, checkout_token };
      delete flow.hold;
      flow.pending = null;
      api.write(flow);
    }
    if (flow.checkout) {
      if (!flow.checkout.checkout_token) return noAccess();
      return run("status");
    }
    if (flow.pending) {
      if (!["/quotes", "/checkouts"].includes(flow.pending.path)) return noAccess();
      return showError(new Error("Check the previous request before continuing."),
        flow.pending.path === "/checkouts" ? "start" : "quote");
    }
    if (flow.quote) showQuote();
    else run("quote");
  }

  function start(venue, lines) {
    if (busy || dialog.open) return;
    try {
      const saved = api.read();
      if (saved) return recover(saved);
      const setupNotes = lines.filter(line => line.bay === "suite")
        .map(line => localStamp(line.start_time).replace("T", " ") + " Suite · " + line.setup).join("\n");
      const details = draft || savedDetails();
      const notes = [setupNotes, details?.notes].filter(Boolean).join("\n");
      flow = { venue, lines, setupNotes, phoneCountry: details?.country,
        customer: { name: details?.name, email: details?.email, phone: details?.phone, notes } };
      run("quote");
    } catch (error) {
      screen("Checkout unavailable", error.message);
      action("Close", close);
    }
  }

  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!busy && !flow?.checkout && flow?.pending?.path !== "/checkouts") leave(true);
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
