"use strict";

(() => {
  const find = selector => explore.querySelector(selector);
  const all = selector => explore.querySelectorAll(selector);
  const smooth = () => reduced.matches ? "instant" : "smooth";
  const focusSection = target => {
    const top = target === explore ? 0 : target.getBoundingClientRect().top + explore.scrollTop - 30;
    explore.scrollTo({ top, behavior: smooth() });
  };

  find("#leave-discover").onclick = () => {
    if (history.state?.fromEntrance) return history.back();
    history.replaceState(null, "", location.pathname + location.search);
    showHome();
  };
  for (const button of all("[data-book]")) button.onclick = async () => {
    if (explore.inert) return;
    const fromEntrance = history.state?.fromEntrance;
    history.replaceState(fromEntrance ? { booking: "venues" } : null, "", location.pathname + location.search);
    await showHome();
    enterVenues(!fromEntrance);
  };
  for (const button of all("[data-jump]")) button.onclick = () => focusSection(document.getElementById(button.dataset.jump));

  // The parent owns the only scrollbar. Send just the local progress through the pinned scene.
  const frame = find("#walk");
  const story = find(".walk-scroll");
  let started = false;
  let tick = 0;
  function syncStory() {
    tick = 0;
    if (!started || explore.hidden || reduced.matches) return;
    const rect = story.getBoundingClientRect();
    const distance = Math.max(1, rect.height - frame.clientHeight);
    const progress = Math.min(1, Math.max(0, -rect.top / distance));
    frame.contentWindow?.postMessage({ anybirdieScroll: progress }, "*");
  }
  function queueStory() {
    if (started && !tick) tick = requestAnimationFrame(syncStory);
  }
  frame.onload = syncStory;
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting) || started || reduced.matches) return;
    started = true;
    if (frame.dataset.embedded) {
      const bytes = Uint8Array.from(atob(frame.dataset.embedded), ch => ch.charCodeAt(0));
      frame.srcdoc = new TextDecoder().decode(bytes);
    } else frame.src = frame.dataset.walk;
  }, { root: explore, rootMargin: "90% 0px" });
  observer.observe(story);
  explore.addEventListener("scroll", queueStory, { passive: true });
  window.addEventListener("resize", queueStory);

  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (!reduced.matches) entry.target.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "ease-out" });
      reveal.unobserve(entry.target);
    }
  }, { root: explore, threshold: .08 });
  for (const section of all(".block")) reveal.observe(section);

  function composeEmail(form, subject, message) {
    const url = "mailto:team@anybirdie.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message);
    const notice = form.querySelector(".mail-help");
    notice.hidden = false;
    notice.textContent = "Send the draft in your email app to finish. If it didn’t open, email team@anybirdie.com.";
    location.href = url;
  }

  const suggestion = find("#suggestion");
  const proposal = find("#proposal");
  for (const tab of all("[data-kind]")) tab.onclick = () => {
    for (const option of all("[data-kind]")) option.setAttribute("aria-pressed", option === tab);
    proposal.hidden = tab.dataset.kind !== "franchise";
    suggestion.querySelector(".mail-help").hidden = true;
  };
  suggestion.onsubmit = event => {
    event.preventDefault();
    const area = find("#area").value.trim();
    if (!area) return;
    const title = proposal.hidden ? "Location suggestion" : "Franchise proposal";
    const content = proposal.hidden ? "I’d love to see AnyBirdie in " + area + ", Singapore." :
      "I’m interested in opening an AnyBirdie in " + area + ", Singapore.\n\n" + proposal.querySelector("textarea").value.trim();
    composeEmail(suggestion, title + " · " + area, content);
  };

  const products = [
    ["Gift cards", "assets/discover/gift-card-metal.webp", "Give someone time on the green. Tell us your preferred value and we’ll confirm the available options. The metal finish is a design concept.", "Preferred gift value", "e.g. S$100"],
    ["Session packages", "assets/discover/packages.webp", "Plan a series of rounds or practice sessions. Ask about packages for your preferred outlet and how often you’d like to play.", "Sessions and location", "e.g. Five visits to Katong"],
    ["Subscriptions", "assets/discover/tee-box.webp", "Make golf part of your weekly routine. Ask our team for current subscription options and pricing.", "How often would you play?", "e.g. Twice a week"],
    ["Birthday surprises", "assets/discover/birthday.webp", "Plan a private birthday round. Share your date and the surprise you have in mind so the team can confirm what’s possible.", "Date and celebration plans", "e.g. 18 April, four guests"],
    ["Get-togethers", "assets/discover/get-together.webp", "Bring friends or colleagues together for a session in a private suite. Ask about a group package for your date.", "Date and group size", "e.g. 3 May, six guests"]
  ];
  const rail = find(".offers");
  const product = find("#product");
  const designs = find("#card-designs");
  const productImage = product.querySelector("img");
  function showDesign(original) {
    productImage.src = original ? "assets/discover/gift-card-original.png" : products[0][1];
    productImage.classList.toggle("artwork", original);
    productImage.alt = original ? "Original green AnyBirdie gift card for Kitchener Clubhouse" : "Brushed metal gift card concept";
    designs.firstElementChild.setAttribute("aria-pressed", !original);
    designs.lastElementChild.setAttribute("aria-pressed", original);
  }
  designs.firstElementChild.onclick = () => showDesign(false);
  designs.lastElementChild.onclick = () => showDesign(true);
  function openProduct([name, src, description, label, hint]) {
    const form = product.querySelector("form");
    const input = form.querySelector("input");
    form.reset();
    find("#product-name").textContent = name;
    designs.hidden = src !== products[0][1];
    if (designs.hidden) {
      productImage.src = src;
      productImage.alt = "";
      productImage.classList.remove("artwork");
    } else showDesign(false);
    find("#product .description").textContent = description;
    find("#product .mail-help").hidden = true;
    find("#order-label span").textContent = label + " (optional)";
    input.placeholder = hint;
    form.onsubmit = event => {
      event.preventDefault();
      composeEmail(form, "AnyBirdie · " + name, "Hello AnyBirdie,\n\nI’d like to order " + name.toLowerCase() +
        ". Please confirm options, pricing and how to pay." + (input.value.trim() ? "\n\n" + label + " — " + input.value.trim() : ""));
    };
    product.showModal();
    product.scrollTop = 0;
    product.querySelector(".dismiss").focus({ preventScroll: true });
  }
  for (const item of products) {
    const card = document.createElement("button");
    card.className = "offer";
    card.innerHTML = '<img loading="lazy" alt="" src="' + item[1] + '"><span>' + item[0] + '<i aria-hidden="true">+</i></span>';
    card.onclick = () => openProduct(item);
    rail.append(card);
  }
  const prev = find("#shop-prev");
  const next = find("#shop-next");
  function syncRail() {
    prev.disabled = rail.scrollLeft < 2;
    next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
  }
  for (const [button, delta] of [[prev, -1], [next, 1]]) button.onclick = () => {
    const step = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
    rail.scrollBy({ left: delta * step, behavior: smooth() });
  };
  rail.addEventListener("scroll", syncRail, { passive: true });
  new ResizeObserver(syncRail).observe(rail);

  const photos = [
    ["assets/gallery/katong-exterior.jpg", "Katong", "East Coast Road", 640, 360],
    ["assets/gallery/private-suite.jpg", "Lounge", "Clubhouse lounge", 1500, 2000],
    ["assets/discover/course-room.webp", "Bay 1", "Bay 1 · Example layout", 1209, 680],
    ["assets/discover/pantry.webp", "Pantry", "Pantry · Concept image", 900, 1125],
    ["assets/gallery/kitchener-exterior.jpg", "Kitchener", "Kitchener Road", 1500, 939],
    ["assets/gallery/simulator-lounge.jpg", "Bay 2", "Bay 2 · Example layout", 1500, 2000],
    ["assets/discover/tee-box.webp", "Bay 1", "Bay 1 · Example session", 1300, 1948],
    ["assets/discover/membership.webp", "Bay 2", "Bay 2 · Concept image", 900, 1125]
  ];
  const viewer = find("#photo-view");
  for (const [src, tag, name, width, height] of photos) {
    const tile = document.createElement("button");
    tile.className = "tile";
    tile.dataset.tag = tag;
    tile.innerHTML = `<img loading="lazy" width="${width}" height="${height}" src="${src}" alt=""><span>${name}</span>`;
    tile.onclick = () => {
      viewer.querySelector("img").src = src;
      viewer.querySelector("img").alt = name;
      viewer.querySelector("p").textContent = name;
      viewer.showModal();
    };
    find(".masonry").append(tile);
  }
  for (const filter of all(".filters button")) filter.onclick = () => {
    for (const other of all(".filters button")) other.setAttribute("aria-pressed", filter === other);
    for (const tile of all(".tile")) tile.hidden = filter.textContent !== "All" && filter.textContent !== tile.dataset.tag;
    if (!reduced.matches) find(".masonry").animate([{ opacity: .15 }, { opacity: 1 }], { duration: 260 });
  };
  for (const dialog of all("dialog")) {
    dialog.querySelector(".dismiss").onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
  }
})();
