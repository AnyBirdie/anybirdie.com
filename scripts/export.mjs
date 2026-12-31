// Package the same HTML used on GitHub Pages for offline viewing.
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const root = new URL("../", import.meta.url);
const source = path => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
const types = { ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
const license = source("assets/fonts/quicksand-LICENSE.txt");

function inlineAssets(text) {
  return text.replace(/"assets\/[^"]+"/g, quoted => {
    const path = quoted.slice(1, -1);
    const mime = types[extname(path)];
    if (!mime) throw new Error("Unknown asset type " + path);
    const data = readFileSync(new URL(path, root)).toString("base64");
    return `"data:${mime};base64,${data}"`;
  });
}

const scripts = [];
const html = inlineAssets(source("index.html")
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace(/<link rel="stylesheet" href="([\w-]+\.css)[^"]*">/g, (_, file) =>
    `<style>\n${source(file)}</style>`)
  .replace(/\s*<script src="([\w-]+\.js)[^"]*" defer><\/script>/g, (_, file) => {
    const script = source(file).replace(/"availability-worker\.js\?v=[\w-]+"/, () =>
      JSON.stringify("data:text/javascript;base64," + Buffer.from(source("availability-worker.js")).toString("base64")));
    scripts.push(`<script>\n${inlineAssets(script)}</script>`);
    return "";
  })
  .replace(/data-walk="walkthrough\.html(?:\?v=[\w-]+)?"/, () =>
    'data-embedded="' + Buffer.from(inlineAssets(source("walkthrough.html"))).toString("base64") + '"'))
  .replace("</body>", () =>
    `${scripts.join("\n")}\n<!--\n${license}-->\n</body>`);

writeFileSync(new URL("AnyBirdie.html", root), html);
console.log(`Wrote AnyBirdie.html (${Buffer.byteLength(html)} bytes)`);
