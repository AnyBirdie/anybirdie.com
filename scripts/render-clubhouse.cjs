// Local art build only. The site serves the rendered WebPs directly.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { build } = require("esbuild");

const assets = path.resolve(__dirname, "../assets");
const names = [
  "clubs", "lounge", "ice", "fridge", "power", "music", "games", "online",
  "suite-golf", "suite-race", "suite-football", "suite-fireworks", "suite-team", "suite-karaoke", "suite-birthday"
];

async function render(selection) {
  for (const name of selection) {
    if (!names.includes(name)) throw new Error("Unknown illustration " + name);
  }
  const { outputFiles } = await build({
    entryPoints: [path.join(__dirname, "clubhouse-art.js")],
    bundle: true,
    format: "iife",
    nodePaths: process.env.NODE_PATH?.split(path.delimiter),
    write: false
  });
  const mark = "data:image/svg+xml;base64," + fs.readFileSync(path.join(assets, "entrance/logotype-short.svg"), "base64");
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: outputFiles[0].text });
    for (const name of selection) {
      const src = await page.evaluate(([id, logo]) => window.drawAsset(id, logo), [name, mark]);
      if (!src.startsWith("data:image/webp;base64,")) throw new Error("Could not render " + name);
      fs.writeFileSync(path.join(assets, "discover", name + ".webp"), src.split(",")[1], "base64");
      console.log("Rendered", name);
    }
  } finally {
    await browser.close();
  }
}

render(process.argv.length > 2 ? process.argv.slice(2) : names).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
