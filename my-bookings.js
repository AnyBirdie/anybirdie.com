"use strict";

// The manage URL is private. Keep only that link and enough information to
// identify the session on this browser. Checkout recovery stays in sessionStorage.
const myBookings = (() => {
  const prefix = "anybirdie.booking-link.v1.";
  const dialog = get("#booking-history");
  const list = get("#saved-sessions");
  const note = get("#history-note");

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

  function render() {
    list.replaceChildren();
    let saved;
    try { saved = entries(); }
    catch {
      note.textContent = "Browser storage is unavailable. Use the private link from your confirmation.";
      return;
    }
    note.textContent = saved.length
      ? "These private links are saved in this browser. Open a booking in HyperScheduling to see its current status."
      : "No bookings saved here yet. Your next confirmed booking will appear on this browser.";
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
        catch { note.textContent = "We couldn’t remove this link. Please check browser storage."; }
      };
      item.append(link, remove);
      list.append(item);
    }
  }

  get(".my-bookings").onclick = () => {
    render();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  dialog.querySelector(".round").onclick = () => dialog.close();
  dialog.addEventListener("close", () => list.replaceChildren());
  window.addEventListener("storage", event => {
    if (dialog.open && (!event.key || event.key.startsWith(prefix))) render();
  });
  return { save };
})();
