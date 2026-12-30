import { createServer } from "node:http";
import { Worker } from "node:worker_threads";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function availabilityServer(root, origin = "https://anybirdie.github.io") {
  if (!root) throw new Error("Set ANYBIRDIE_INVENTORY to the private schedule folder.");
  const worker = new Worker(new URL("./inventory.mjs", import.meta.url), {
    workerData: { root: resolve(root) }, execArgv: []
  });
  let sequence = 0;
  let running = true;
  const requests = new Map();
  worker.on("message", ({ id, day, error }) => {
    const respond = requests.get(id);
    if (respond) respond(error ? 503 : 200, day);
  });
  worker.on("error", () => { running = false; });
  worker.on("exit", () => {
    running = false;
    for (const respond of requests.values()) respond(503);
  });
  const server = createServer((req, res) => {
    const id = ++sequence;
    const timer = setTimeout(() => respond(504), 10000);
    const cleanup = () => { clearTimeout(timer); requests.delete(id); };
    res.on("close", cleanup);
    function respond(code, body = { error: "Availability unavailable" }) {
      cleanup();
      res.writeHead(code, {
        "Content-Type": "application/json", "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": origin
      });
      res.end(JSON.stringify(body));
    }

    if (req.method !== "GET") return respond(405);
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/api/availability") return respond(404);
    const venue = url.searchParams.get("venue");
    const date = url.searchParams.get("date");
    if (!["katong", "kitchener"].includes(venue) || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) {
      return respond(400, { error: "Invalid venue or date" });
    }
    if (!running || requests.size >= 100) return respond(503);
    requests.set(id, respond);
    worker.postMessage({ id, date, venue });
  });
  server.on("close", () => worker.terminate());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = availabilityServer(process.env.ANYBIRDIE_INVENTORY, process.env.ANYBIRDIE_ORIGIN);
  server.listen(Number(process.env.PORT || 8787), process.env.HOST || "127.0.0.1");
}
