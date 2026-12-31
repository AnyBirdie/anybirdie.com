"use strict";

// Keys are Singapore wall times. UTC arithmetic here keeps them independent of
// the visitor's browser time zone, including when a session spans two dates.
const suiteRules = (() => {
  const minimum = 3;
  const advance = (key, hours) => new Date(Date.parse(key.replace("/", "T") + ":00Z") + hours * 3600000)
    .toISOString().slice(0, 16).replace("T", "/");

  function endKey(key, choice) {
    if (choice.hours) return advance(key, choice.hours);
    const { start, end } = choice.slot;
    return (end < start ? advance(key, 24) : key).slice(0, 11) + end;
  }

  function overlap(start, end, selections, editing) {
    for (const [key, choice] of selections) {
      if (key !== editing && key < end && endKey(key, choice) > start) return key;
    }
  }

  function bothBays(key, slot) {
    return Boolean(slot && slot.end === advance(key, 1).slice(11) &&
      [1, 2].every(bay => Array.isArray(slot.bays[bay]) &&
        slot.bays[bay].some(mode => mode === "course" || mode === "range")));
  }

  function check(start, hours, inventory, loadedDays, selections, editing) {
    if (!Number.isInteger(hours) || hours < minimum) return { reason: "minimum" };
    const end = advance(start, hours);
    if (overlap(start, end, selections, editing)) return { reason: "conflict" };
    for (let key = start; key < end; key = advance(key, 1)) {
      const day = key.slice(0, 10);
      if (!loadedDays.has(day)) return { reason: "missing", day };
      if (!bothBays(key, inventory.get(key))) return { reason: "unavailable", key };
    }
    return { end };
  }
  return { minimum, advance, endKey, overlap, bothBays, check };
})();

if (typeof module !== "undefined") module.exports = suiteRules;
