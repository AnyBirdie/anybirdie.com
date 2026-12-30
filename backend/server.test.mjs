import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { availabilityServer } from "./server.mjs";

test("new-site availability server and inventory worker", async t => {
  const root = await mkdtemp(join(tmpdir(), "anybirdie-inventory-"));
  const server = availabilityServer(root);
  t.after(async () => {
    server.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const endpoint = "http://127.0.0.1:" + server.address().port + "/api/availability";
  const day = "2027-01-03";
  const api = (venue, date = day) => fetch(endpoint + "?" + new URLSearchParams({ venue, date }));
  const write = async (venue, records) => {
    await mkdir(join(root, venue), { recursive: true });
    await writeFile(join(root, venue, day + ".json"), JSON.stringify(records));
  };
  const first = { start: "10:00", end: "11:00", bay: 1, modes: ["course"], available: true };
  await write("katong", [
    { ...first, start: "20:00", end: "21:00", bay: 2, modes: ["range"], internal: "never public" },
    { ...first, start: "20:00", end: "21:00", available: false },
    first, { ...first, bay: 2, modes: ["course", "range"] },
    { ...first, start:"21:00", end:"22:00", available: false }
  ]);
  await write("kitchener", []);
  const [katong, kitchener] = await Promise.all([api("katong"), api("kitchener")]);
  assert.equal(katong.status, 200);
  assert.equal(katong.headers.get("access-control-allow-origin"), "https://anybirdie.github.io");
  assert.deepEqual(await katong.json(), {
    venue: "katong", date: day, slots: [
      { start: "10:00", end: "11:00", bays: { 1: ["course"], 2: ["course","range"] } },
      { start: "20:00", end: "21:00", bays: { 2: ["range"] } }
    ]
  });
  assert.deepEqual((await kitchener.json()).slots, []);
  assert.equal((await api("katong", "2027-01-04")).status, 503);
  assert.equal((await api("katong", "2027-02-30")).status, 400);
  assert.equal((await api("unknown")).status, 400);
  assert.equal((await fetch(endpoint,{ method: "POST" })).status, 405);
  await write("katong", [first,first]);
  assert.equal((await api("katong")).status, 503);
});
