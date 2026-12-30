import { readFile } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import { join } from "node:path";
import { sessions } from "../availability-worker.js";

// The server has already validated the outlet and the ISO date.
parentPort.on("message", async ({ id, venue, date }) => {
  try {
    const path = join(workerData.root, venue, date + ".json");
    const records = JSON.parse(await readFile(path, "utf8"));
    parentPort.postMessage({ id, day: sessions(venue, date, records) });
  } catch {
    parentPort.postMessage({ id, error: true });
  }
});
