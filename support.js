"use strict";

(() => {
  const find = selector => chat.querySelector(selector);
  const thread = find(".chat-scroll");
  const welcome = find("#chat-welcome");
  const log = find("#chat-log");
  const topics = find("#chat-topics");
  const more = find("#more-topics");
  const form = find("#chat-form");
  const input = find("#chat-input");
  const send = form.querySelector("button");
  const reset = find("#new-chat");
  const confirmation = find("#reset-chat");
  const address = find("#email-team").href;

  // Local help only. Never transmit or persist the visitor's conversation.
  const guide = {
    booking: [
      "How do I book a session?",
      "Choose Make a Booking, then Katong or Kitchener. Pick a date and a time. The left light shows Bay 1 and the right shows Bay 2. Green means available. Choose Suite for both bays together for at least 3 hours."
    ],
    access: [
      "How do I unlock the door?",
      "Tap the link we sent you or open the door link on your booking page. The lights, air conditioning and simulator turn on automatically before you arrive."
    ],
    simulator: [
      "I need help with the simulator.",
      "The simulator should be on when you arrive. If the screen is blank or a shot isn’t registering, email us with your outlet, bay number and what you see on the screen."
    ],
    gifts: [
      "How do I get a gift card?",
      "Open Discover AnyBirdie and choose Gift cards. Enter the value you have in mind and tap Request by email. Send the draft in your email app so the team can follow up."
    ]
  };

  function scrollToLatest() {
    thread.scrollTop = thread.scrollHeight;
  }

  function updateComposer() {
    input.style.height = "auto";
    input.style.height = input.scrollHeight + "px";
    send.disabled = !input.value.trim();
    reset.hidden = !log.childElementCount && !input.value;
  }

  function appendMessage(mine, text) {
    const entry = document.createElement("div");
    entry.className = mine ? "chat-entry mine" : "chat-entry";
    const byline = document.createElement("small");
    const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    byline.textContent = (mine ? "You" : "Quick guide") + " · " + time;
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";
    bubble.textContent = text;
    entry.append(byline, bubble);
    log.append(entry);
    return bubble;
  }

  async function addTurn(message, answer) {
    welcome.hidden = topics.hidden = more.hidden = true;
    more.setAttribute("aria-expanded", "false");
    more.textContent = "Browse topics";
    reset.hidden = false;
    appendMessage(true, message);
    const reply = appendMessage(false, "");
    if (!reduced.matches) {
      reply.innerHTML = '<span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      scrollToLatest();
      await pause(550);
      if (!reply.isConnected) return;
    }
    reply.textContent = answer || "This chat is a preview. To reach the support team, open an email draft with your message and send it in your email app.";
    const link = document.createElement("a");
    link.textContent = answer ? "Ask the team by email" : "Open email draft";
    link.href = address + "&body=" + encodeURIComponent(message);
    reply.append(link);
    more.hidden = false;
    scrollToLatest();
  }

  for (const topic of topics.children) topic.onclick = () => addTurn(...guide[topic.dataset.topic]);
  more.onclick = () => {
    topics.hidden = !topics.hidden;
    more.setAttribute("aria-expanded", !topics.hidden);
    more.textContent = topics.hidden ? "Browse topics" : "Hide topics";
    scrollToLatest();
  };
  input.addEventListener("input", updateComposer);
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!send.disabled) form.requestSubmit();
  });
  form.onsubmit = event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    addTurn(message);
    updateComposer();
    input.focus({ preventScroll: true });
  };
  reset.onclick = () => confirmation.showModal();
  confirmation.onclose = () => {
    if (confirmation.returnValue !== "reset") return;
    confirmation.returnValue = "";
    log.replaceChildren();
    welcome.hidden = topics.hidden = false;
    more.hidden = true;
    thread.scrollTop = 0;
    input.value = "";
    updateComposer();
    chat.focus({ preventScroll: true });
  };

  // Mobile keyboards can shrink the visual viewport without changing 100dvh.
  function fitViewport() {
    if (!window.visualViewport) return;
    const { height, offsetTop } = window.visualViewport;
    chat.style.setProperty("--chat-height", height + "px");
    chat.style.setProperty("--viewport-top", offsetTop + "px");
    chat.style.setProperty("--input-height", height * .21 + "px");
    chat.classList.toggle("compact", height < 480);
    if (document.activeElement === input) scrollToLatest();
  }
  window.visualViewport?.addEventListener("resize", fitViewport);
  window.visualViewport?.addEventListener("scroll", fitViewport);
  fitViewport();
})();
