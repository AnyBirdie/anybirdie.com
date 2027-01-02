// Serve the repository from a mock origin. Never transmit a test enquiry.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit } = require("playwright");
const root = "https://anybirdie.invalid/";
let browser;
before(async () => {
  browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
});
after(() => browser.close());

async function fixture(t, width, route = "#discover") {
  const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
  const errors = [];
  page.setDefaultTimeout(4500);
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const request = route.request();
    if (request.method() !== "GET" || !request.url().startsWith(root)) {
      errors.push("Unexpected request");
      return route.abort();
    }
    const file = new URL(request.url()).pathname.slice(1) || "index.html";
    return route.fulfill({ path: path.join(__dirname, "..", file) });
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(root + route);
  return page;
}

for (const width of [320, 1280]) {
  test("Discover maps expand, zoom and return to the outlet pair at " + width, async t => {
    const page = await fixture(t, width);
    await page.click('.shortcuts [data-jump="outlets"]');
    assert.deepEqual(await page.locator('#explore > section').evaluateAll(nodes => nodes.slice(0, 5).map(n => n.id)),
      ["outlets", "our-bays", "amenities", "private-suite", "year"]);
    const pair = page.locator(".outlet-pair");
    const cards = pair.locator(".outlet-card");
    const [left, right] = await Promise.all([cards.first().boundingBox(), cards.last().boundingBox()]);
    assert.ok(left.y === right.y && left.x + left.width < right.x);
    for (const [key, address] of [["kitchener", "147A Kitchener Road"], ["katong", "205A East Coast Road"]]) {
      const card = pair.locator('[data-outlet="' + key + '"]');
      const cover = card.locator(".outlet-cover");
      await cover.click();
      assert.equal(await cover.getAttribute("aria-expanded"), "true");
      assert.equal((await card.boundingBox()).width, (await pair.boundingBox()).width);
      const link = card.locator(".map-footer a");
      assert.equal(await link.getAttribute("target"), "_blank");
      const url = new URL(await link.getAttribute("href"));
      assert.equal(url.origin, "https://www.google.com");
      assert.ok(url.searchParams.get("query").includes(address));
      const map = card.locator(".street-map img");
      await map.evaluate(el => el.decode());
      const initial = (await map.boundingBox()).width;
      await card.getByLabel("Zoom in").click();
      assert.ok((await map.boundingBox()).width > initial);
      await card.getByLabel("Zoom out").click();
      if (key === "kitchener") await page.keyboard.press("Escape");
      else await card.locator(".close-map").click();
      await card.locator(".outlet-details").waitFor({ state: "hidden" });
      assert.equal(await cover.evaluate(el => el === document.activeElement), true);
      assert.equal((await card.boundingBox()).width, left.width);
    }
    assert.equal(page.url(), root + "#discover");
  });
}

test("amenities and all Suite previews are accessible on a small phone", async t => {
  const page = await fixture(t, 360);
  await page.click("#explore-theme");
  await page.click('[data-jump="amenities"]');
  const rail = page.locator(".amenity-rail");
  const cards = rail.locator("article");
  assert.equal(await cards.count(), 8);
  await page.waitForSelector("#amenities-prev:disabled");
  for (let index = 0; index < 8; index++) {
    if (index === 1) await rail.press("ArrowRight");
    if (index > 1) await page.click("#amenities-next");
    await page.waitForFunction(i => {
      const track = document.querySelector(".amenity-rail");
      const area = track.getBoundingClientRect();
      const card = track.children[i].getBoundingClientRect();
      return card.left >= area.left - 1 && card.right <= area.right + 1;
    }, index);
    await cards.nth(index).locator("img").evaluate(el => el.decode());
  }
  await page.waitForSelector("#amenities-next:disabled");
  await page.click("#amenities-prev");
  await page.waitForSelector("#amenities-next:enabled");
  await page.click('[data-jump="private-suite"]');
  const buttons = page.locator(".suite-scenes button");
  const modes = ["golf", "race", "karaoke", "football", "fireworks", "team", "birthday"];
  for (const [index, mode] of modes.entries()) {
    await buttons.nth(index).click();
    await page.waitForSelector('.suite-stage img[src$="suite-' + mode + '.webp"]');
    await page.locator(".suite-stage img").evaluate(el => el.decode());
    assert.equal(await page.locator('.suite-scenes [aria-pressed="true"]').count(), 1);
    assert.equal(await page.locator("#explore").evaluate(el => el.scrollWidth <= el.clientWidth), true);
  }
  await page.click("#private-suite [data-book]");
  await page.waitForSelector(".venues .venue");
});

test("gallery loads previews, filters by outlet and bay, and steps through only the matching photos", async t => {
  const page = await fixture(t, 375);
  await page.click('.shortcuts [data-jump="gallery"]');
  const tiles = page.locator(".masonry .tile:visible");
  const dialog = page.locator("#photo-view");
  const filter = name => page.locator(".filters").getByRole("button", { name, exact: true }).click();
  const photo = dialog.locator("img");
  assert.equal(await tiles.count(), 21);
  assert.equal(await tiles.locator('img[src*="/thumbs/"]').count(), 19);
  await tiles.locator("img").evaluateAll(images => Promise.all(images.map(img => {
    img.loading = "eager";
    return img.decode();
  })));
  await filter("Katong");
  assert.equal(await tiles.count(), 2);
  await filter("Bay 2");
  assert.equal(await tiles.filter({ hasText: "Katong · Bay 2" }).count(), 1);
  await filter("Kitchener");
  assert.equal(await tiles.filter({ hasText: "Katong" }).count(), 0);
  await filter("Events");
  assert.equal(await tiles.count(), 3);
  await tiles.first().click();
  await photo.evaluate(img => img.decode());
  assert.match(await photo.getAttribute("src"), /photos\/kitchener-team-night\.webp$/);
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.innerText("#photo-count"), "3 / 3");
  assert.match(await page.innerText("#photo-caption"), /Johor Bahru/);
  await page.click("#photo-next");
  assert.equal(await page.innerText("#photo-count"), "1 / 3");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await filter("Pantry");
  await tiles.first().click();
  assert.equal(await dialog.locator(".carousel-controls").isVisible(), false);
  await page.click("#photo-view .dismiss");
  await filter("All");
  assert.equal(await tiles.count(), 21);
});

const offers = [
  ["gift-cards", "Gift cards", "gift card"],
  ["packages", "Session packages", "session packages"],
  ["subscriptions", "Subscriptions", "subscriptions"],
  ["birthday-surprises", "Birthday surprises", "birthday surprise"],
  ["get-togethers", "Get-togethers", "get-together"]
];

test("coaching opens chat directly, posts once and returns to the coaching button", async t => {
  const page = await fixture(t, 360);
  await page.click('[data-jump="coaching"]');
  const coaching = page.getByRole("button", { name: "Enquire about coaching" });
  await coaching.click();
  await page.waitForSelector("#chat-log .mine");
  assert.equal(page.url(), root + "#support");
  assert.match(await page.innerText(".mine .chat-bubble"), /golf coaching.*prices and available times/);
  assert.match(await page.innerText("#chat-log"), /experience level/);
  await page.getByRole("button", { name: "Back to Coaching" }).click();
  await page.waitForSelector("#explore.visible");
  assert.equal(await coaching.evaluate(el => el === document.activeElement), true);
  const box = await coaching.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 800);
  await page.goForward();
  await page.waitForSelector("#chat.visible");
  assert.equal(await page.locator(".mine").count(), 1);
});

test("all shop cards open details and post exactly one relevant enquiry on explicit click", async t => {
  const page = await fixture(t, 1280);
  await page.locator('[data-jump="shop"]').first().click();
  for (const [index, [id, title, keyword]] of offers.entries()) {
    const card = page.locator("#" + id);
    await card.click();
    assert.equal(await page.innerText("#product-name"), title);
    assert.ok((await page.innerText("#product-description")).length > 45);
    assert.equal(await page.locator("#product img").getAttribute("src"), await card.locator("img").getAttribute("src"));
    assert.equal(await page.locator("#product input").count(), 0);
    assert.equal(await page.locator(".mine").count(), index);
    await page.locator("#product-chat").evaluate(button => { button.click(); button.click(); });
    await page.waitForSelector("#chat.visible");
    await page.waitForFunction(n => document.querySelectorAll("#chat-log a").length === n, index + 1);
    assert.equal(page.url(), root + "#support");
    assert.equal(await page.locator(".mine").count(), index + 1);
    const message = await page.locator(".mine .chat-bubble").last().innerText();
    assert.ok(message.toLowerCase().includes(keyword));
    assert.equal(await page.inputValue("#chat-input"), "");
    await page.click("#leave-chat");
    await page.waitForSelector("#explore.visible");
    assert.equal(page.url(), root + "#discover");
    assert.equal(await card.evaluate(element => element === document.activeElement), true);
    assert.equal(await page.isVisible("#product"), false);
    const box = await card.boundingBox();
    assert.ok(box.y < 800 && box.y + box.height > 0);
  }
});

test("shortcuts and chat history do not replay prompts, and an unsent draft stays private", async t => {
  const page = await fixture(t, 320, "");
  await page.click("#intro");
  await page.click('[data-route="support"]');
  await page.fill("#chat-input", "An unrelated draft");
  await page.click("#leave-chat");
  await page.click('[data-route="discover"]');
  await page.click('[data-offer="packages"]');
  await page.click("#product .dismiss");
  assert.equal(await page.locator(".mine").count(), 0);
  await page.click('[data-offer="gift-cards"]');
  assert.equal(await page.locator("#product").evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.click("#product-chat");
  await page.waitForSelector("#chat-log .mine");
  assert.equal(await page.inputValue("#chat-input"), "An unrelated draft");
  assert.doesNotMatch(await page.innerText("#chat-log"), /unrelated draft/);
  await page.goBack();
  await page.waitForSelector("#explore.visible");
  await page.goForward();
  await page.waitForSelector("#chat.visible");
  assert.equal(await page.locator(".mine").count(), 1);
  await page.fill("#chat-input", "S$100 next Friday");
  await page.click("#chat-form button");
  const email = new URL(await page.locator("#chat-log a").last().getAttribute("href"));
  assert.match(email.searchParams.get("body"), /gift card.*\n\nS\$100 next Friday/);
  assert.doesNotMatch(email.searchParams.get("body"), /unrelated draft/);
  await page.click("#new-chat");
  await page.click('#reset-chat [value="reset"]');
  await page.waitForSelector("#chat-welcome");
  await page.fill("#chat-input", "New enquiry");
  await page.click("#chat-form button");
  assert.equal(new URL(await page.locator("#chat-log a").last().getAttribute("href")).searchParams.get("body"), "New enquiry");
  await page.reload();
  assert.equal(await page.locator("#chat-log .mine").count(), 0);
});
