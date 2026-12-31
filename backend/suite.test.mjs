import test from "node:test";
import assert from "node:assert/strict";
import suite from "../suite.js";

const start = "2027-12-31/22:00";
const at = offset => suite.advance(start, offset);
const slot = offset => ({
  start: at(offset).slice(11),
  end: at(offset + 1).slice(11),
  bays: { 1: ["course"], 2: ["range"] }
});

function schedule() {
  const inventory = new Map([0, 1, 2, 3, 4].map(n => [at(n), slot(n)]));
  const days = new Set(["2027-12-31", "2028-01-01"]);
  const selections = new Map();
  const check = (hours, edit) => suite.check(start, hours, inventory, days, selections, edit);
  return { inventory, days, selections, check };
}

test("Suite takes at least three whole hours and extends across midnight", () => {
  const { check } = schedule();
  for (const n of [0, 1, 2, 3.5]) assert.equal(check(n).reason, "minimum");
  assert.equal(check(3).end, "2028-01-01/01:00");
  assert.equal(check(4).end, "2028-01-01/02:00");
  assert.equal(check(5).end, "2028-01-01/03:00");
  assert.equal(check(6).reason, "unavailable");
});

test("both bays are required every hour, including the extra hour", () => {
  for (const bay of [1, 2]) {
    for (const hour of [0, 1, 2, 3]) {
      const { inventory, check } = schedule();
      delete inventory.get(at(hour)).bays[bay];
      if (hour === 3) assert.ok(check(3).end);
      assert.deepEqual(check(4), { reason: "unavailable", key: at(hour) });
    }
  }
});

test("stale, missing and partial hours cannot fill a Suite", () => {
  const { inventory, days, check } = schedule();
  days.delete("2028-01-01");
  assert.deepEqual(check(3), { reason: "missing", day: "2028-01-01" });
  days.add("2028-01-01");
  inventory.get(at(2)).end = "00:30";
  assert.equal(check(3).reason, "unavailable");
  inventory.delete(at(1));
  assert.equal(check(3).key, at(1));
});

test("editing a Suite allows its own hours and preserves neighbouring sessions", () => {
  const { selections, check } = schedule();
  selections.set(start, { slot: slot(0), hours: 3, setup: "Karaoke" });
  assert.equal(suite.overlap(at(2), at(3), selections), start);
  assert.equal(suite.overlap(at(3), at(4), selections), undefined);
  assert.equal(check(3).reason, "conflict");
  assert.ok(check(4, start).end);
  selections.set(at(3), { slot: slot(3), bay: 2, mode: "range" });
  assert.ok(check(3, start).end);
  assert.equal(check(4, start).reason, "conflict");
  selections.delete(start);
  selections.set(at(1), { slot: slot(1), hours: 3 });
  assert.equal(check(3).reason, "conflict");
});
