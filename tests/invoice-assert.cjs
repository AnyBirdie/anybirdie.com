const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { PDFDocument, decodePDFRawStream } = require("../assets/vendor/pdf-lib.js");

// Read the actual downloaded page, including the text drawn in the standard PDF fonts.
module.exports = async function invoiceText(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download invoice" }).click()
  ]);
  assert.match(download.suggestedFilename(), /^AnyBirdie-invoice-[\w-]+\.pdf$/);
  const doc = await PDFDocument.load(await fs.readFile(await download.path()));
  assert.equal(doc.getPageCount(), 1);
  const stream = doc.getPages()[0].node.Contents().lookup(0);
  const raw = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  const text = [...raw.matchAll(/<([0-9A-F]+)> Tj/g)].map(m => Buffer.from(m[1], "hex").toString("latin1")).join("\n");
  assert.match(text, /Session invoice/);
  assert.doesNotMatch(text, /https:|lookup-secret|private-|mock-private|example.invalid|0042\nPIN/);
  return text;
};
