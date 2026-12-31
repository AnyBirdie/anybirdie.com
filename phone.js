"use strict";

// Country data and number parsing are bundled locally, including in the HTML export.
function phoneField(form, flow, saveDraft, lookup = false) {
  const phone = window.libphonenumber;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const simplify = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const countries = phone.getCountries().map(iso => {
    const name = names.of(iso);
    const code = "+" + phone.getCountryCallingCode(iso);
    const aliases = { GB: "uk britain", US: "usa america", AE: "uae" };
    return { iso, name, code, search: simplify(name + " " + iso + " " + (aliases[iso] || "")) };
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));

  const field = document.createElement("div");
  field.className = "phone-field";
  field.innerHTML = '<label for="phone-number">Phone (optional)</label>' +
    '<div class="phone-line"><button type="button" class="dial" aria-expanded="false" aria-controls="country-menu"></button>' +
    '<input id="phone-number" name="phone" type="tel" autocomplete="tel-national" maxlength="30"></div>' +
    '<div id="country-menu" hidden><input type="search" role="combobox" aria-label="Search country or code" ' +
    'placeholder="Search country or code" aria-expanded="true" aria-autocomplete="list" aria-controls="country-list" autocomplete="off">' +
    '<div id="country-list" role="listbox" aria-label="Country codes"></div><p hidden>No matching countries</p></div>';
  form.append(field);
  const dial = field.querySelector(".dial");
  const number = field.querySelector("input[type=tel]");
  const menu = field.querySelector("#country-menu");
  const search = field.querySelector("input[type=search]");
  const list = field.querySelector("#country-list");
  if (lookup) {
    const label = field.querySelector("label");
    label.textContent = "Phone";
    label.htmlFor = number.id = "lookup-phone";
    number.required = true;
    number.autocomplete = "off";
    dial.setAttribute("aria-controls", menu.id = "lookup-country-menu");
    search.setAttribute("aria-controls", list.id = "lookup-country-list");
  }
  menu.className = "country-menu";
  list.className = "country-list";
  let country = countries.find(item => item.iso === (flow?.phoneCountry || "SG"));
  let matches, active;
  number.value = flow?.customer.phone || "";

  function parse() {
    return phone.parsePhoneNumberFromString(number.value.trim(), { defaultCountry: country.iso, extract: false });
  }

  function international() {
    if (!number.value.trim()) return "";
    const parsed = parse();
    return parsed && !parsed.ext && /^\+[1-9]\d{6,14}$/.test(parsed.number) ? parsed.number : null;
  }

  function update() {
    // Accept a complete international number from paste or autofill without doubling its prefix.
    if (number.value.trim().startsWith("+")) {
      const parsed = parse();
      const detected = countries.find(item => item.iso === parsed?.country);
      if (detected && !parsed.ext && parsed.isPossible()) {
        country = detected;
        number.value = parsed.nationalNumber;
      }
    }
    dial.textContent = country.code;
    dial.setAttribute("aria-label", "Country code, " + country.name + " " + country.code);
    number.setCustomValidity(international() === null ? (lookup ? "Enter a valid phone number." : "Enter a phone number with its country code or leave it blank.") : "");
  }

  function remember() {
    update();
    if (lookup) return;
    flow.phoneCountry = country.iso;
    flow.customer.phone = international() ?? number.value;
    saveDraft();
  }

  function closeMenu() {
    dial.setAttribute("aria-expanded", "false");
    menu.hidden = true;
    list.replaceChildren();
  }

  function choose(item) {
    country = item;
    closeMenu();
    remember();
    number.focus();
  }

  function highlight(index) {
    list.children[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = list.children[active];
    if (!option) return search.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    search.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }

  function filter() {
    const query = simplify(search.value);
    const digits = query.replace(/[\s+-]/g, "");
    const byCode = /^\d+$/.test(digits);
    matches = countries.filter(item => !query || query === "+" || (byCode
      ? item.code.slice(1).startsWith(digits) : item.search.includes(query)));
    if (query && !byCode) {
      const rank = item => item.iso.toLowerCase() === query ? 0 : item.search.startsWith(query) ? 1 : 2;
      matches.sort((a, b) => rank(a) - rank(b));
    }
    const fragment = document.createDocumentFragment();
    for (const item of matches) {
      const option = document.createElement("div");
      option.id = (lookup ? "lookup-dial-" : "dial-") + item.iso;
      option.setAttribute("role", "option");
      option.textContent = item.name;
      const code = document.createElement("span");
      code.textContent = item.code;
      option.append(code);
      option.onmousedown = event => event.preventDefault();
      option.onclick = () => choose(item);
      fragment.append(option);
    }
    list.replaceChildren(fragment);
    menu.querySelector("p").hidden = matches.length > 0;
    highlight(query ? 0 : matches.indexOf(country));
  }

  number.oninput = remember;
  dial.onclick = () => {
    if (!menu.hidden) return closeMenu();
    menu.hidden = false;
    dial.setAttribute("aria-expanded", "true");
    search.value = "";
    search.focus({ preventScroll: true });
    filter();
    menu.scrollIntoView({ block: "nearest" });
  };
  search.oninput = filter;
  search.onkeydown = event => {
    if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Escape") {
      closeMenu();
      dial.focus();
    } else if (event.key === "Enter") {
      if (matches[active]) choose(matches[active]);
    } else if (matches.length) {
      const delta = event.key === "ArrowDown" ? 1 : -1;
      highlight((active + delta + matches.length) % matches.length);
    }
  };
  field.onfocusout = event => {
    if (!field.contains(event.relatedTarget) && event.relatedTarget) closeMenu();
  };
  form.onpointerdown = event => {
    if (!menu.contains(event.target) && !dial.contains(event.target)) closeMenu();
  };
  update();
  return international;
}
