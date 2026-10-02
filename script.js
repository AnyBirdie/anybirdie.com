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
const services = ['Cross Game', 'Practice Range', 'Private Suite', 'Coaching', 'Packages', 'Gift Cards', 'Celebration'];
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
      if (selected === 'Packages' || selected === 'Gift Cards') {
        booking.step = 'details';
        addMessage(`Tell me a little more about the ${selected.toLowerCase()} you have in mind, and I’ll prepare an enquiry for the team.`);
        setSuggestions([]);
        break;
      }
      booking.step = 'location';
      addMessage(`${selected} sounds great. Which location works for you? Practice Range is offered at Kitchener Road.`);
      setSuggestions(['Kitchener Road', 'East Coast Road']);
      break;
    }
    case 'location':
      if (!/kitchener|east coast/i.test(value)) { addMessage('Please choose Kitchener Road or East Coast Road.'); return; }
      if (booking.data.service === 'Practice Range' && /east coast/i.test(value)) { addMessage('Practice Range with VIEW is offered at Kitchener Road. Would that work?'); setSuggestions(['Kitchener Road']); return; }
      booking.data.location = /kitchener/i.test(value) ? 'Kitchener Road' : 'East Coast Road';
      booking.step = 'date';
      addMessage('What date would you like? You can type something like “Friday, 25 September”.');
      setSuggestions([]);
      break;
    case 'details':
      booking.data.details = value;
      booking.step = 'name';
      addMessage('Thanks. What name should we put on the enquiry?');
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
      const isEnquiry = Boolean(data.details);
      const subject = `AnyBirdie ${isEnquiry ? 'enquiry' : 'booking request'} — ${data.service}`;
      const body = ['Hi AnyBirdie,', '', `I would like to ${isEnquiry ? 'enquire about' : 'request a session for'} ${data.service}.`, '', `Experience: ${data.service}`, ...(isEnquiry ? [`Details: ${data.details}`] : [`Location: ${data.location}`, `Preferred date: ${data.date}`, `Preferred time: ${data.time}`]), `Name: ${data.name}`, `Reply email: ${data.email}`, '', 'Please let me know what is available.', ''].join('\n');
      const mailto = `mailto:team@anybirdie.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      const summary = isEnquiry ? `Your ${data.service} enquiry is ready.` : `Your request is ready for ${data.service} at ${data.location} on ${data.date} around ${data.time}.`;
      addMessage(`Thanks, ${data.name}. ${summary} Open the email draft below and send it to the team. Any booking is only confirmed once they reply.`, 'assistant', mailto);
      booking = null;
      setSuggestions(['What can I book?', 'Where are you located?', 'Book another session ↗']);
      break;
    }
  }
}
function answerQuestion(text) {
  const q = text.toLowerCase();
  if (/what can i book|what.*offer|which.*service/i.test(q)) {
    addMessage('Explore Cross Game, Practice Range, Private Suite, Coaching, Packages, Gift Cards and Celebration. Practice Range with Uneekor VIEW is offered at Kitchener Road. Want to start a request?');
    setSuggestions(['Book a session ↗', 'Where are you located?']);
  } else if (/book|reserv|session|schedule|tee time/i.test(q)) { startBooking(); return; }
  else if (/where|location|address|kitchener|east coast/i.test(q)) {
    addMessage('We have locations at Kitchener Road and East Coast Road in Singapore. Both offer Cross Game and Private Suite; Practice Range with VIEW is at Kitchener Road.');
    setSuggestions(['What can I book?', 'Book a session ↗']);
  } else if (/hour|open|late|night|24|when/i.test(q)) {
    addMessage('AnyBirdie is open 24 hours, day or night, in all weather.');
    setSuggestions(['What can I book?', 'Book a session ↗']);
  } else if (/price|cost|rate|package|membership/i.test(q)) {
    addMessage('Packages are available. For current rates and details, email team@anybirdie.com or ask me to start an enquiry.');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/gift|present/i.test(q)) {
    addMessage('AnyBirdie Gift Cards make a great present for a golfer. I can prepare an enquiry for the team with what you have in mind.');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/celebrat|birthday|party|event/i.test(q)) {
    addMessage('Celebration brings golf and entertainment together in a private space. Tell me your preferred location and date and I can prepare a request.');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/gspro|gs pro|uneekor|view|practice/i.test(q)) {
    addMessage('Cross Game uses GSPro for 18-hole rounds on courses around the world. Practice Range uses Uneekor VIEW for a virtual range, shot data, ball-flight feedback and impact replay.');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/coach|lesson|learn|beginner/i.test(q)) {
    addMessage('Coaching is available with Syafiq Bin Rahiman, a local golf coach and member of the Singapore PGA. Want to start a coaching request?');
    setSuggestions(['Book a session ↗', 'What can I book?']);
  } else if (/service|offer|play|game|suite|range|golf|what can/i.test(q)) {
    addMessage('You can explore Cross Game, Practice Range, Private Suite, Coaching, Packages, Gift Cards and Celebration. Which one sounds like you?');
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

// A small parallax response for the illustrated cards and hero golf ball.
// Phone sensors are opt-in because iOS requires a user gesture for permission.
const motionButton = document.getElementById('enable-motion');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer = window.matchMedia('(pointer: coarse)');
const rootStyle = document.documentElement.style;
let motionEnabled = false;
function clamp(value, limit) { return Math.max(-limit, Math.min(limit, value)); }
function applyMotion(x, y) {
  rootStyle.setProperty('--motion-x', `${clamp(x, 16).toFixed(1)}px`);
  rootStyle.setProperty('--motion-y', `${clamp(y, 16).toFixed(1)}px`);
  rootStyle.setProperty('--motion-rot', `${(clamp(x, 16) / 8).toFixed(1)}deg`);
}
function onOrientation(event) {
  if (event.gamma === null || event.beta === null) return;
  applyMotion((clamp(event.gamma, 30) / 30) * 16, (clamp(event.beta - 45, 30) / 30) * 16);
}
if (!reducedMotion.matches) {
  if (coarsePointer.matches && 'DeviceOrientationEvent' in window) {
    motionButton.hidden = false;
    motionButton.addEventListener('click', async () => {
      if (motionEnabled) {
        window.removeEventListener('deviceorientation', onOrientation);
        motionEnabled = false;
        applyMotion(0, 0);
        motionButton.textContent = 'ENABLE MOTION ✳';
        return;
      }
      try {
        const permission = typeof DeviceOrientationEvent.requestPermission === 'function'
          ? await DeviceOrientationEvent.requestPermission() : 'granted';
        if (permission !== 'granted') throw new Error('Motion permission denied');
        window.addEventListener('deviceorientation', onOrientation, { passive: true });
        motionEnabled = true;
        motionButton.textContent = 'MOTION ON ✳';
      } catch {
        motionButton.textContent = 'MOTION UNAVAILABLE';
      }
    });
  } else if (!coarsePointer.matches) {
    window.addEventListener('pointermove', event => {
      applyMotion(((event.clientX / window.innerWidth) - .5) * 24, ((event.clientY / window.innerHeight) - .5) * 24);
    }, { passive: true });
  }
}
