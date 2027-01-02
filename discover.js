"use strict";

(() => {
  const find = selector => explore.querySelector(selector);
  const all = selector => explore.querySelectorAll(selector);
  const smooth = () => reduced.matches ? "instant" : "smooth";
  const focusSection = (target, behavior = smooth()) => {
    const top = target === explore ? 0 : target.getBoundingClientRect().top + explore.scrollTop - 30;
    explore.scrollTo({ top, behavior });
  };

  for (const button of all("[data-book]")) button.onclick = async () => {
    if (explore.inert) return;
    const fromEntrance = history.state?.fromEntrance;
    history.replaceState(fromEntrance ? { booking: "venues" } : null, "", location.pathname + location.search);
    await showHome();
    enterVenues(!fromEntrance);
  };
  for (const button of all("[data-jump]")) button.onclick = () => {
    const target = document.getElementById(button.dataset.jump);
    if (target.id === "shop") rail.scrollLeft = 0;
    focusSection(target);
    if (target.id === "gallery") return target.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    if (target !== explore) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };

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

  async function openEnquiry(item, section) {
    if (explore.inert || explore.hidden) return;
    const discoverReturn = { top: explore.scrollTop, button: item.id };
    history.replaceState({ ...history.state, discoverReturn }, "");
    // Only a deliberate click sends the prompt. Back, Forward and refresh just navigate.
    const opened = await navigate(home.querySelector('[data-route="support"]'), { fromDiscover: section });
    if (opened) supportChat.enquire(item);
  }

  find("#coaching-chat").onclick = () => openEnquiry({
    id: "coaching-chat", name: "Coaching",
    question: "Hi, I’m interested in golf coaching at AnyBirdie. Could you share the lesson options, prices and available times?",
    reply: "What would you like to work on? Share your experience level, preferred outlet and a few days or times that suit you."
  }, "Coaching");

  const products = [
    {
      id: "gift-cards", name: "Gift cards", src: "assets/discover/gift-card-metal.webp",
      description: "Give someone time on the green. An AnyBirdie gift card lets them plan a round or a practice session.",
      question: "Hi, I’d like to buy an AnyBirdie gift card. What values are available and how can I send one as a gift?",
      reply: "What gift value do you have in mind, and when would you like it delivered? The team can confirm the available amounts and delivery options."
    },
    {
      id: "packages", name: "Session packages", src: "assets/discover/packages.webp",
      description: "Plan a series of practice sessions or rounds with friends. Find a package that fits how often you play.",
      question: "Hi, could you tell me about your session packages, including prices, how many sessions are included and when they expire?",
      reply: "How many sessions are you looking for, and would you prefer Katong or Kitchener? Include both details so the team can suggest a package."
    },
    {
      id: "subscriptions", name: "Subscriptions", src: "assets/discover/tee-box.webp",
      description: "Make golf part of your weekly routine. Explore subscription options for regular practice and course play.",
      question: "Hi, I’m interested in AnyBirdie subscriptions. What plans are available, how much do they cost and what’s included?",
      reply: "How often would you like to play each week? Your preferred outlet and usual playing times will help the team suggest a plan."
    },
    {
      id: "birthday-surprises", name: "Birthday surprises", src: "assets/discover/birthday.webp",
      description: "Plan a birthday round in a private Suite. Tell us who’s coming and what kind of surprise you have in mind.",
      question: "Hi, I’d like to plan a birthday surprise at AnyBirdie. Could you share the celebration options and pricing?",
      reply: "What date are you planning for and how many guests will be joining? Include any surprises you have in mind so the team can check what’s possible."
    },
    {
      id: "get-togethers", name: "Get-togethers", src: "assets/discover/get-together.webp",
      description: "Bring friends or colleagues together for a private golf session. A Suite gives your group both bays and the lounge.",
      question: "Hi, I’m planning a get-together at AnyBirdie. Could you share your group packages, capacity and pricing?",
      reply: "How many people are coming, and do you have a date and outlet in mind? Those details will help the team check space and pricing."
    }
  ];
  const rail = find(".offers");
  const product = find("#product");
  const productImage = product.querySelector("img");
  const enquire = find("#product-chat");
  function openProduct(item) {
    find("#product-name").textContent = item.name;
    productImage.src = item.src;
    find("#product-description").textContent = item.description;
    enquire.onclick = () => {
      if (!product.open || explore.inert) return;
      product.close();
      openEnquiry(item, "Shop");
    };
    product.showModal();
    product.scrollTop = 0;
    enquire.focus({ preventScroll: true });
  }
  for (const item of products) {
    const card = document.createElement("button");
    card.className = "offer";
    card.id = item.id;
    card.setAttribute("aria-haspopup", "dialog");
    card.setAttribute("aria-controls", "product");
    card.innerHTML = '<img loading="lazy" alt="" src="' + item.src + '"><span>' + item.name + '<i aria-hidden="true">+</i></span>';
    card.onclick = () => openProduct(item);
    rail.append(card);
  }
  for (const button of all("[data-offer]")) button.onclick = () => {
    const card = find("#" + button.dataset.offer);
    // Return to this card in the shop when the visitor dismisses its details.
    focusSection(find("#shop"), "instant");
    rail.scrollLeft = card.offsetLeft - rail.firstElementChild.offsetLeft;
    card.focus({ preventScroll: true });
    card.click();
  };
  function carousel(track, name) {
    const prev = find("#" + name + "-prev");
    const next = find("#" + name + "-next");
    function syncRail() {
      prev.disabled = track.scrollLeft < 2;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    }
    function move(delta) {
      const step = track.children[1].offsetLeft - track.children[0].offsetLeft;
      track.scrollBy({ left: delta * step, behavior: smooth() });
    }
    prev.onclick = () => move(-1);
    next.onclick = () => move(1);
    track.onkeydown = event => {
      if (event.target !== track || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    };
    track.addEventListener("scroll", syncRail, { passive: true });
    new ResizeObserver(syncRail).observe(track);
  }
  carousel(rail, "shop");
  carousel(find(".amenity-rail"), "amenities");

  const photos = [
    { src: "assets/gallery/photos/friends-on-the-course.webp", width: 1086, height: 1448, tags: ["Kitchener", "Bay 1"],
      caption: "Kitchener · A round with friends", alt: "Three friends watch a golfer finish a swing in Bay 1 at Kitchener." },
    { src: "assets/gallery/photos/bay-one-sofa-view.webp", width: 1672, height: 940, tags: ["Kitchener", "Bay 1"],
      caption: "Kitchener · Bay 1", alt: "The Bay 1 screen and hitting mat seen from the sofa." },
    { src: "assets/gallery/photos/ready-to-putt.webp", width: 1280, height: 1280, tags: [],
      caption: "Ready to putt", alt: "A putter beside a ball on the turf, with the launch monitor behind it." },
    { src: "assets/gallery/photos/kitchener-team-night.webp", width: 1122, height: 1402, tags: ["Kitchener", "Events"],
      caption: "Kitchener · Team night", alt: "Colleagues pose on the simulator mat after a team event." },
    { src: "assets/gallery/photos/lounge-between-bays.webp", width: 1600, height: 901, tags: ["Kitchener", "Bay 1", "Bay 2"],
      caption: "Kitchener · Between the bays", alt: "The seating area between Bay 1 and Bay 2, seen from beside the turf." },
    { src: "assets/gallery/photos/bay-two-fairway.webp", width: 1200, height: 1600, tags: ["Kitchener", "Bay 2"],
      caption: "Kitchener · Bay 2", alt: "A projected fairway framed by fluted timber panels and clubs." },
    { src: "assets/gallery/katong-exterior.jpg", width: 640, height: 360, tags: ["Katong"],
      caption: "Katong · East Coast Road", alt: "The Katong clubhouse in a row of shophouses on East Coast Road." },
    { src: "assets/gallery/photos/katong-follow-through.webp", width: 854, height: 1280, tags: ["Katong", "Bay 1", "Bay 2"],
      caption: "Katong · Bay 2", alt: "A golfer completes a swing in Bay 2 beyond the sofa in Bay 1." },
    { src: "assets/gallery/photos/kitchener-clubhouse.webp", width: 1448, height: 1086, tags: ["Kitchener", "Bay 1", "Bay 2"],
      caption: "Kitchener · The clubhouse", alt: "Looking from Bay 1 across the central lounge towards the Bay 2 screen." },
    { src: "assets/gallery/photos/dual-monitors.webp", width: 1360, height: 766, tags: ["Kitchener", "Bay 2"],
      caption: "Kitchener · Shot data", alt: "The two Bay 2 monitors show shot statistics and the course." },
    { src: "assets/gallery/photos/kitchener-corporate-event.webp", width: 1254, height: 1254, tags: ["Kitchener", "Events"],
      caption: "Kitchener · Corporate gathering", alt: "A group of colleagues gathers in front of the Kitchener impact screen." },
    { src: "assets/gallery/photos/bay-two-lounge.webp", width: 1200, height: 1600, tags: ["Kitchener", "Bay 2"],
      caption: "Kitchener · Bay 2 lounge", alt: "Blue cushions, a coffee table and the leather bench in front of Bay 1." },
    { src: "assets/gallery/photos/bay-one-corner.webp", width: 1672, height: 941, tags: ["Kitchener", "Bay 1"],
      caption: "Kitchener · From the screen", alt: "A wide view across the hitting mat from the corner of Bay 1." },
    { src: "assets/gallery/photos/between-rounds.webp", width: 1672, height: 941, tags: [],
      caption: "Between rounds", alt: "A golfer relaxes on the sofa beside two bags of clubs." },
    { src: "assets/gallery/photos/clubs-at-bay-one.webp", width: 1086, height: 1448, tags: ["Kitchener", "Bay 1", "Bay 2"],
      caption: "Kitchener · Clubs at Bay 1", alt: "The lounge and Bay 2 screen seen past a bag of clubs at Bay 1." },
    { src: "assets/gallery/kitchener-exterior.jpg", width: 1500, height: 939, tags: ["Kitchener"],
      caption: "Kitchener · Kitchener Road", alt: "The Kitchener Road shophouse entrance." },
    { src: "assets/gallery/photos/pantry-seating.webp", width: 1672, height: 941, tags: ["Kitchener", "Pantry", "Bay 1"],
      caption: "Kitchener · Pantry seating", alt: "A view across the seating area towards Bay 1 from the kitchenette." },
    { src: "assets/gallery/photos/bay-two-seating.webp", width: 1200, height: 1600, tags: ["Kitchener", "Bay 2"],
      caption: "Kitchener · A seat by the green", alt: "The sofa in Bay 2 with the leather bench and clubs in the background." },
    { src: "assets/gallery/photos/members-johor-bahru.webp", width: 1448, height: 1086, tags: ["Events"],
      caption: "Members’ trip · Johor Bahru", alt: "Six golfers pose beside the Horizon Hills Golf and Country Club sign." },
    { src: "assets/gallery/photos/bay-one-club-rack.webp", width: 1200, height: 1600, tags: ["Kitchener", "Bay 1", "Bay 2"],
      caption: "Kitchener · The club rack", alt: "A close view past the Bay 1 clubs and sofa towards Bay 2." },
    { src: "assets/gallery/photos/bay-one-hitting-mat.webp", width: 1448, height: 1086, tags: ["Kitchener", "Bay 1", "Bay 2"],
      caption: "Kitchener · On the mat", alt: "The Bay 1 hitting mat, club rack and lounge with Bay 2 in the distance." }
  ];
  const viewer = find("#photo-view");
  const full = viewer.querySelector("img");
  const grid = find(".masonry");
  let visiblePhotos = photos;
  let currentPhoto;
  function showPhoto(photo) {
    currentPhoto = photo;
    const { src, width, height, caption, alt } = photo;
    viewer.style.setProperty("--photo-ratio", width / height);
    full.alt = alt;
    full.src = src;
    find("#photo-caption").textContent = caption;
    find("#photo-count").textContent = (visiblePhotos.indexOf(photo) + 1) + " / " + visiblePhotos.length;
    viewer.querySelector(".carousel-controls").hidden = visiblePhotos.length === 1;
    if (!viewer.open) viewer.showModal();
    else if (!reduced.matches) full.animate([{ opacity: .3 }, { opacity: 1 }], 220);
  }
  function stepPhoto(direction) {
    const total = visiblePhotos.length;
    if (total < 2) return;
    const index = visiblePhotos.indexOf(currentPhoto);
    showPhoto(visiblePhotos[(index + direction + total) % total]);
  }
  find("#photo-prev").onclick = () => stepPhoto(-1);
  find("#photo-next").onclick = () => stepPhoto(1);
  viewer.onkeydown = event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    stepPhoto(event.key === "ArrowRight" ? 1 : -1);
  };
  let swipeStart;
  full.ontouchstart = event => { swipeStart = event.touches.length === 1 ? event.touches[0] : null; };
  full.ontouchend = event => {
    if (!swipeStart) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - swipeStart.clientX;
    const dy = end.clientY - swipeStart.clientY;
    swipeStart = null;
    if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) stepPhoto(dx < 0 ? 1 : -1);
  };
  const tiles = photos.map(photo => {
    const { src, width, height, caption } = photo;
    const tile = document.createElement("button");
    tile.className = "tile";
    tile.setAttribute("aria-haspopup", "dialog");
    const preview = new Image(width, height);
    preview.alt = "";
    preview.loading = "lazy";
    // The standalone HTML already contains the full photo as a data URL.
    preview.src = src.startsWith("data:") ? src : src.replace("/photos/", "/thumbs/");
    const label = document.createElement("span");
    label.textContent = caption;
    tile.append(preview, label);
    tile.onclick = () => showPhoto(photo);
    grid.append(tile);
    return tile;
  });
  for (const filter of all(".filters button")) filter.onclick = () => {
    for (const other of all(".filters button")) other.setAttribute("aria-pressed", filter === other);
    const tag = filter.textContent;
    visiblePhotos = photos.filter(photo => tag === "All" || photo.tags.includes(tag));
    grid.classList.toggle("single", visiblePhotos.length === 1);
    tiles.forEach((tile, index) => { tile.hidden = !visiblePhotos.includes(photos[index]); });
    if (!reduced.matches) grid.animate([{ opacity: .15 }, { opacity: 1 }], { duration: 260 });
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
