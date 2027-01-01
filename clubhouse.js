"use strict";

(() => {
  const pair = explore.querySelector(".outlet-pair");
  const cards = [...pair.children];
  let active;

  // Each location expands in place. The map and pin are local, and only the
  // directions link takes the visitor out of the site.
  for (const card of cards) {
    const key = card.dataset.outlet;
    const cover = card.querySelector(".outlet-cover");
    const details = card.querySelector(".outlet-details");
    const map = details.querySelector(".street-map");
    const name = labels[key];
    map.insertAdjacentHTML("beforeend", `
      <span class="map-marker" aria-hidden="true"><span>AnyBirdie · ${name}</span></span>
      <a class="map-credit" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      <button class="round close-map" type="button" aria-label="Close ${name} map">×</button>
      <div class="map-zoom">
        <button type="button" aria-label="Zoom in">+</button>
        <button type="button" aria-label="Zoom out" disabled>−</button>
      </div>`);
    details.insertAdjacentHTML("beforeend", `
      <div class="map-footer">
        <div><h3>${name}</h3><p>${addresses[key]}</p></div>
        <a class="solid" rel="noopener noreferrer" target="_blank">View on Google Maps ↗</a>
      </div>`);
    const link = details.querySelector(".map-footer a");
    link.href = "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent("AnyBirdie " + name + ", " + addresses[key]);
    const close = map.querySelector(".close-map");
    const [plus, minus] = map.querySelectorAll(".map-zoom button");
    let zoom = 0;
    function setZoom(level) {
      zoom = level;
      plus.disabled = zoom === 3;
      minus.disabled = zoom === 0;
      map.querySelector("img").style.transform = "scale(" + (1 + .3 * zoom) + ")";
    }
    plus.onclick = () => setZoom(zoom + 1);
    minus.onclick = () => setZoom(zoom - 1);
    cover.onclick = () => {
      if (active) return;
      active = card;
      cover.setAttribute("aria-expanded", "true");
      details.hidden = false;
      details.inert = false;
      setZoom(0);
      for (const other of cards) other.inert = other !== card;
      details.getBoundingClientRect();
      card.classList.add("expanded");
      pair.classList.add("show-map");
      close.focus({ preventScroll: true });
      cover.inert = true;
      const top = pair.getBoundingClientRect().top;
      if (top < 0 || top + Math.min(550, innerHeight * .8) > innerHeight) {
        explore.scrollBy({ top: top - 24, behavior: reduced.matches ? "instant" : "smooth" });
      }
    };
    close.onclick = async () => {
      if (active !== card) return;
      active = null;
      cover.inert = false;
      cover.setAttribute("aria-expanded", "false");
      cover.focus({ preventScroll: true });
      details.inert = true;
      for (const other of cards) other.inert = false;
      card.classList.remove("expanded");
      pair.classList.remove("show-map");
      await Promise.allSettled(details.getAnimations().map(anim => anim.finished));
      if (active !== card) details.hidden = true;
    };
  }
  explore.addEventListener("keydown", event => {
    if (event.key === "Escape" && active && !explore.querySelector("dialog[open]")) {
      event.stopPropagation();
      active.querySelector(".close-map").click();
    }
  });

  const amenities = [
    ["assets/discover/clubs.webp", "Clubs for everyone", "We provide men’s steel-shaft and graphite clubs, ladies’ graphite clubs and junior sets."],
    ["assets/discover/lounge.webp", "Arrive a little early", "Come in up to 15 minutes before your session and relax in the pantry. Both clubhouses have bathrooms."],
    ["assets/discover/ice.webp", "Just add ice", "Bring your favourite drinks, including whisky. Use the ice machine or fill up at the dispenser with hot, ambient or chilled water, all filtered and UV-sterilised."],
    ["assets/discover/fridge.webp", "The drinks fridge", "Pick a cold drink from the fridge and scan the QR code to pay for each one you take."],
    ["assets/discover/power.webp", "Stay connected", "Join the clubhouse Wi-Fi and top up your devices with fast-charging cables rated up to 100 W."],
    ["assets/discover/music.webp", "Choose the soundtrack", "Play your music through the speakers while you golf, or pick up a microphone for karaoke."],
    ["assets/discover/games.webp", "Board games", "Set up a board game at the table while your friends take their shots."],
    ["assets/discover/online.webp", "Play across outlets", "Tee off in Katong and play the same round online with friends at Kitchener."]
  ];
  const rail = explore.querySelector(".amenity-rail");
  for (const [image, heading, copy] of amenities) {
    const card = document.createElement("article");
    card.innerHTML = `<img src="${image}" loading="lazy" alt=""><h3>${heading}</h3><p>${copy}</p>`;
    rail.append(card);
  }

  const scenes = [
    ["Golf", "assets/discover/suite-golf.webp", "Play two courses at once, with back-to-back sofas in the middle and a screen at each end."],
    ["F1", "assets/discover/suite-race.webp", "Screen the Grand Prix on one bay while friends play a round in the other."],
    ["Karaoke", "assets/discover/suite-karaoke.webp", "Put the lyrics on both screens and sing together with the clubhouse karaoke system."],
    ["Premier League", "assets/discover/suite-football.webp", "Watch the match together from the sofas, with the action on both screens."],
    ["Countdowns", "assets/discover/suite-fireworks.webp", "Gather for the National Day celebrations or count down to the New Year on the big screens."],
    ["Team bonding", "assets/discover/suite-team.webp", "Share your team’s achievements in a slide show, then split into groups for a friendly golf challenge."],
    ["Birthdays", "assets/discover/suite-birthday.webp", "Project a birthday backdrop for cake and photos, with a bay free for golf."]
  ];
  const options = explore.querySelector(".suite-scenes");
  const caption = explore.querySelector(".suite-info p");
  const stage = explore.querySelector(".suite-stage");
  const layout = stage.getAttribute("aria-label");
  const view = stage.querySelector("img");
  let selected;
  for (const [title, src, copy] of scenes) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    options.append(button);
    button.setAttribute("aria-pressed", "false");
    button.onclick = async () => {
      if (selected === button && view.getAttribute("src") === src) return;
      selected?.setAttribute("aria-pressed", "false");
      selected = button;
      button.setAttribute("aria-pressed", "true");
      caption.textContent = copy;
      if (view.getAttribute("src") === src) return;
      const preview = new Image();
      preview.src = src;
      try { await preview.decode(); }
      catch { if (selected === button) caption.textContent += " Preview unavailable."; return; }
      if (selected !== button) return;
      view.src = src;
      stage.setAttribute("aria-label", title + " · " + layout);
      if (!reduced.matches) view.animate([{ opacity: .2 }, { opacity: 1 }], 320);
    };
  }
  options.firstElementChild.click();
})();
