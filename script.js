const track = document.getElementById('carousel-track');
const viewport = document.getElementById('carousel-viewport');
const originalCards = [...track.children];
const total = originalCards.length;
const firstClone = originalCards[0].cloneNode(true);
const lastClone = originalCards[total - 1].cloneNode(true);
firstClone.setAttribute('aria-hidden', 'true');
lastClone.setAttribute('aria-hidden', 'true');
[firstClone, lastClone].forEach(card => card.querySelectorAll('a, button').forEach(control => { control.tabIndex = -1; }));
track.prepend(lastClone);
track.append(firstClone);
let carouselIndex = 1;
let carouselLocked = false;
let dragStartX = null;

function cardStep() {
  const card = track.querySelector('.service-card');
  return card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).gap || 0);
}
function positionCarousel(animate = true) {
  track.style.transition = animate ? '' : 'none';
  track.style.transform = `translateX(-${carouselIndex * cardStep()}px)`;
  const visible = ((carouselIndex - 1 + total) % total) + 1;
  document.getElementById('carousel-current').textContent = String(visible).padStart(2, '0');
  if (!animate) requestAnimationFrame(() => { track.style.transition = ''; });
}
function moveCarousel(direction) {
  if (carouselLocked) return;
  carouselLocked = true;
  carouselIndex += direction;
  positionCarousel();
}
document.getElementById('prev-service').addEventListener('click', () => moveCarousel(-1));
document.getElementById('next-service').addEventListener('click', () => moveCarousel(1));
track.addEventListener('transitionend', event => {
  if (event.target !== track || event.propertyName !== 'transform') return;
  if (carouselIndex === 0) { carouselIndex = total; positionCarousel(false); }
  if (carouselIndex === total + 1) { carouselIndex = 1; positionCarousel(false); }
  carouselLocked = false;
});
viewport.addEventListener('pointerdown', event => { if (event.target.closest('a')) return; dragStartX = event.clientX; });
viewport.addEventListener('pointerup', event => {
  if (dragStartX === null) return;
  const distance = event.clientX - dragStartX;
  if (Math.abs(distance) > 45) moveCarousel(distance < 0 ? 1 : -1);
  dragStartX = null;
});
viewport.addEventListener('pointercancel', () => { dragStartX = null; });
window.addEventListener('resize', () => positionCarousel(false));
positionCarousel(false);
document.querySelectorAll('[data-placeholder-link]').forEach(link => link.addEventListener('click', event => event.preventDefault()));
document.getElementById('year').textContent = new Date().getFullYear();

const messages = document.getElementById('chat-messages');
const form = document.getElementById('chat-form');
const input = document.getElementById('chat-input');
const suggestions = document.getElementById('chat-suggestions');
const services = ['Course Games', 'Private Suites', 'Performance Range', 'Coaching', 'Memberships & Packages'];
let booking = null;

function addMessage(text, sender = 'assistant', link = null) {
  const item = document.createElement('div');
  item.className = `message message--${sender}`;
  const label = document.createElement('span');
  label.className = 'message__label';
  label.textContent = sender === 'assistant' ? 'ANYBIRDIE' : 'YOU';
  const bubble = document.createElement('p');
  bubble.textContent = text;
  if (link) {
    const anchor = document.createElement('a');
    anchor.href = link;
    anchor.textContent = 'Open email draft ↗';
    anchor.style.cssText = 'display:block;margin-top:10px;font-weight:700;text-decoration:underline;color:#345c2b';
    bubble.append(document.createElement('br'), anchor);
  }
  item.append(label, bubble);
  messages.append(item);
  messages.scrollTop = messages.scrollHeight;
}
function setSuggestions(items) {
  suggestions.replaceChildren();
  items.forEach(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.prompt = item;
    button.textContent = item;
    suggestions.append(button);
  });
}
function startBooking() {
  booking = { step: 'service', data: {} };
  addMessage('Happy to help start a booking request. Which experience are you interested in?');
  setSuggestions(services);
}
function handleBooking(text) {
  if (/^(cancel|stop|start over)$/i.test(text.trim())) {
    booking = null;
    addMessage('No problem. What else can I help with?');
    setSuggestions(['What can I book?', 'Where are you located?', 'Book a session ↗']);
    return;
  }
  const value = text.trim();
  switch (booking.step) {
    case 'service': {
      const selected = services.find(service => service.toLowerCase() === value.toLowerCase()) || services.find(service => value.toLowerCase().includes(service.toLowerCase()));
      if (!selected) { addMessage('Please choose one of the experiences below, or type “cancel”.'); return; }
      booking.data.service = selected;
      booking.step = 'location';
      addMessage(`${selected} sounds great. Which location works for you? Performance Range is offered at Kitchener Road.`);
      setSuggestions(['Kitchener Road', 'East Coast Road']);
      break;
    }
    case 'location':
      if (!/kitchener|east coast/i.test(value)) { addMessage('Please choose Kitchener Road or East Coast Road.'); return; }
      if (booking.data.service === 'Performance Range' && /east coast/i.test(value)) { addMessage('The Performance Range is offered at Kitchener Road. Would that work?'); setSuggestions(['Kitchener Road']); return; }
      booking.data.location = /kitchener/i.test(value) ? 'Kitchener Road' : 'East Coast Road';
      booking.step = 'date';
      addMessage('What date would you like? You can type something like “Friday, 25 September”.');
      setSuggestions([]);
      break;
    case 'date':
      booking.data.date = value;
      booking.step = 'time';
      addMessage('What time would you prefer? AnyBirdie is open 24 hours.');
      break;
    case 'time':
      booking.data.time = value;
      booking.step = 'name';
      addMessage('Great. What name should we put on the request?');
      break;
    case 'name':
      booking.data.name = value;
      booking.step = 'email';
      addMessage('And what email address can the team reply to?');
      break;
    case 'email': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { addMessage('That email address doesn’t look quite right. Please try again.'); return; }
      booking.data.email = value;
      const data = booking.data;
      const subject = `AnyBirdie booking request — ${data.service}`;
      const body = `Hi AnyBirdie,\n\nI would like to request a session.\n\nExperience: ${data.service}\nLocation: ${data.location}\nPreferred date: ${data.date}\nPreferred time: ${data.time}\nName: ${data.name}\nReply email: ${data.email}\n\nPlease let me know what is available.\n`;
      const mailto = `mailto:team@anybirdie.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      addMessage(`Thanks, ${data.name}. Your request is ready for ${data.service} at ${data.location} on ${data.date} around ${data.time}. Open the email draft below and send it to the team. Your session is only confirmed once they reply.`, 'assistant', mailto);
      booking = null;
      setSuggestions(['What can I book?', 'Where are you located?', 'Book another session ↗']);
      break;
    }
  }
}
function answerQuestion(text) {
  const q = text.toLowerCase();
  if (/what can i book|what.*offer|which.*service/i.test(q)) {
    addMessage('You can book Course Games, Private Suites, the Performance Range at Kitchener Road, or Coaching. Memberships & Packages are also available. Want to start a request?');
    setSuggestions(['Book a session ↗', 'Where are you located?']);
  } else if (/book|reserv|session|schedule|tee time/i.test(q)) { startBooking(); return; }
  else if (/where|location|address|kitchener|east coast/i.test(q)) {
    addMessage('We have locations at Kitchener Road and East Coast Road in Singapore. Both offer Course Games and Private Suites; the Performance Range is at Kitchener Road.');
    setSuggestions(['What can I book?', 'Book a session ↗']);
  } else if (/hour|open|late|night|24|when/i.test(q)) {
    addMessage('AnyBirdie is open 24 hours, day or night, in all weather.');
    setSuggestions(['What can I book?', 'Book a session ↗']);
  } else if (/price|cost|rate|package|membership/i.test(q)) {
    addMessage('Memberships and packages are available. For current rates and availability, email team@anybirdie.com or ask me to start a booking request.');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/coach|lesson|learn|beginner/i.test(q)) {
    addMessage('Coaching is available with Syafiq Bin Rahiman, a local golf coach and member of the Singapore PGA. Want to start a coaching request?');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/service|offer|play|game|suite|range|golf|what can/i.test(q)) {
    addMessage('You can explore Course Games, Private Suites, the Performance Range at Kitchener Road, Coaching, and Memberships & Packages. Which one sounds like you?');
    setSuggestions(['Book a session ↗', 'Where are you located?']);
  } else if (/contact|phone|email|support/i.test(q)) {
    addMessage('You can reach the team at team@anybirdie.com. Our 24 hour support numbers are +65 8772 7362 and +65 8772 7364.');
  } else {
    addMessage('I can help with experiences, locations, opening hours and booking requests. For anything else, the team can help at team@anybirdie.com. What would you like to know?');
    setSuggestions(['What can I book?', 'Where are you located?', 'Book a session ↗']);
  }
}
function send(text) {
  const clean = text.trim();
  if (!clean) return;
  addMessage(clean, 'user');
  if (booking) handleBooking(clean); else answerQuestion(clean);
}
form.addEventListener('submit', event => {
  event.preventDefault();
  send(input.value);
  input.value = '';
  input.focus();
});
suggestions.addEventListener('click', event => {
  const button = event.target.closest('[data-prompt]');
  if (button) send(button.dataset.prompt);
});
