// Package the same HTML used on GitHub Pages for offline viewing.
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const root = new URL("../", import.meta.url);
const source = path => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
const types = { ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
const licenses = ["quicksand", "dmsans"].map(font => source(`assets/fonts/${font}-LICENSE.txt`));

const html = source("index.html")
  .replace(/<link rel="stylesheet" href="styles\.css[^"]*">/, () =>
    `<style>\n${source("styles.css")}</style>`)
  .replace(/\s*<script src="script\.js[^"]*" defer><\/script>/, "")
  .replace(/"assets\/[^"]+"/g, quoted => {
    const path = quoted.slice(1, -1);
    const mime = types[extname(path)];
    if (!mime) throw new Error("Unknown asset type " + path);
    const data = readFileSync(new URL(path, root)).toString("base64");
    return `"data:${mime};base64,${data}"`;
  })
  .replace("</body>", () =>
    `<script>\n${source("script.js")}</script>\n<!--\n${licenses.join("\n")}-->\n</body>`);

writeFileSync(new URL("AnyBirdie.html", root), html);
console.log(`Wrote AnyBirdie.html (${Buffer.byteLength(html)} bytes)`);
