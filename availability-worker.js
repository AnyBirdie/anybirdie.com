"use strict";

// One record per bay, as supplied by the new site's inventory. Explicitly
// project public fields so that internal records never reach the browser.
function sessions(venue, date, records) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const times = new Map();
  if (!Array.isArray(records)) throw new Error("Expected a day of inventory");
  for (const { start, end, bay, modes, available } of records) {
    if (available !== true) continue;
    if (!clock.test(start) || !clock.test(end) || start === end || ![1,2].includes(bay)) {
      throw new Error("Invalid inventory");
    }
    const games = ["course", "range"].filter(mode => Array.isArray(modes) && modes.includes(mode));
    if (!games.length) continue;
    if (!times.has(start)) times.set(start, { start, end, bays: {} });
    const slot = times.get(start);
    if (slot.end !== end || slot.bays[bay]) throw new Error("Conflicting inventory");
    slot.bays[bay] = games;
  }
  return { venue, date, slots: [...times.values()].sort((a,b) => a.start.localeCompare(b.start)) };
}

// Sample data is exclusive to the static preview. The server never falls
// back to these records on an error or an empty day.
if (typeof self !== "undefined") {
  self.onmessage = ({ data: { venue, date } }) => {
    const time = hour => String(hour % 24).padStart(2, "0") + ":00";
    const seed = Date.parse(date) / 86400000 + (venue === "katong" ? 3 : 0);
    const records = [];
    for (let hour = 0; hour < 24; hour++) {
      const index = seed + hour;
      for (const bay of [1, 2]) {
        records.push({
          start: time(hour), end: time(hour + 1), bay, modes: ["course", "range"],
          // Leave extended windows for trying a private Suite, including overnight.
          available: (hour >= 10 && hour < 16) || hour >= 22 || hour < 2 ||
            (index % 7 !== 0 && index % (bay === 1 ? 5 : 4) !== 0)
        });
      }
    }
    self.postMessage(sessions(venue, date, records));
  };
} else {
  module.exports = { sessions };
}
