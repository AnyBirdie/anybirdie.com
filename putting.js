"use strict";

(() => {
  const orientation = window.DeviceOrientationEvent;
  if (!orientation || !navigator.maxTouchPoints || !matchMedia("(pointer: coarse) and (hover: none)").matches) return;

  const green = document.querySelector(".putt");
  const edge = document.querySelector("#island");
  const ball = green.querySelector(".putt-ball");
  const dimples = green.querySelector(".putt-texture");
  const shadow = green.querySelector(".putt-shadow");
  const enable = document.querySelector(".enable-tilt");
  const radians = Math.PI / 180;
  const position = (x, y) => `translate(${x}px,${y}px)`;
  let x = 192, y = 250, vx = 0, vy = 0, spin = 0;
  let slopeX = 0, slopeY = 0, neutral, angle;
  let frame, lastTime, inView = false, playing = false, falling = false;

  // Ignore small hand tremors, then increase speed smoothly with the tilt.
  function slope(value) {
    return Math.sign(value) * Math.min(1, Math.max(0, Math.abs(value) - .025) / .3);
  }

  function steer({ beta, gamma }) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
    const rotation = (screen.orientation?.angle ?? window.orientation ?? 0) * radians;
    const right = Math.sin(gamma * radians) * Math.cos(beta * radians);
    const down = Math.sin(beta * radians);
    const pitch = down * Math.cos(rotation) - right * Math.sin(rotation);
    if (angle !== rotation) {
      // Use the phone's resting pitch as level, including after rotation.
      neutral = pitch;
      angle = rotation;
    }
    slopeX = slope(right * Math.cos(rotation) + down * Math.sin(rotation));
    slopeY = slope(pitch - neutral);
    if (!playing) {
      playing = true;
      enable.hidden = true;
      green.classList.add("playing");
      ball.animate([{ opacity: 0 }, { opacity: 1 }], 200);
    }
    if (!frame && !falling && (slopeX || slopeY)) {
      lastTime = performance.now();
      frame = requestAnimationFrame(roll);
    }
  }

  function roll(time) {
    frame = null;
    const dt = Math.max(0, Math.min(.05, (time - lastTime) / 1000));
    lastTime = time;
    // Damped velocity in SVG units. The green is foreshortened vertically.
    const friction = 1 - Math.exp(-5 * dt);
    vx += (280 * slopeX - vx) * friction;
    vy += (135 * slopeY - vy) * friction;
    x += vx * dt;
    y += vy * dt;
    spin += (vx + vy) * dt / 16 / radians;
    ball.style.transform = position(x, y);
    dimples.style.transform = `rotate(${spin}deg)`;

    // Test the ball's contact point against the cup and the painted outline.
    if (Math.hypot(x - 383, (y + 15 - 218) / .46) < 19) return drop(true);
    if (!edge.isPointInFill(new DOMPoint(x, y + 15))) return drop(false);
    if (slopeX || slopeY || Math.hypot(vx, vy) > .6) frame = requestAnimationFrame(roll);
  }

  async function drop(inCup) {
    falling = true;
    green.classList.toggle("sinking", inCup);
    shadow.style.opacity = "0";
    const fall = ball.animate([
      { transform: position(x, y), opacity: 1 },
      { transform: inCup ? position(383, 216) : position(x + vx * .14, y + vy * .14 + 6), opacity: 1, offset: .36 },
      { transform: inCup ? position(383, 250) : position(x + vx * .36, y + vy * .36 + 90), opacity: 0 }
    ], { duration: inCup ? 250 : 380, fill: "forwards" });
    await fall.finished;
    await pause(350);
    x = 192;
    y = 250;
    vx = vy = 0;
    ball.style.transform = position(x, y);
    shadow.style.opacity = "";
    green.classList.remove("sinking");
    fall.cancel();
    ball.animate([{ opacity: 0 }, { opacity: 1 }], 250);
    falling = false;
    if (inView && !document.hidden) {
      lastTime = performance.now();
      frame = requestAnimationFrame(roll);
    }
  }

  function listen() {
    if (inView && !document.hidden) {
      window.addEventListener("deviceorientation", steer);
    } else {
      window.removeEventListener("deviceorientation", steer);
      cancelAnimationFrame(frame);
      frame = angle = null;
      slopeX = slopeY = vx = vy = 0;
    }
  }

  // Leave the CSS demo running until the first full putt and a real reading.
  function afterPutt(event) {
    if (event.animationName !== "putt") return;
    ball.removeEventListener("animationiteration", afterPutt);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      listen();
    }).observe(green);
    document.addEventListener("visibilitychange", listen);
    if (typeof orientation.requestPermission === "function") enable.hidden = false;
  }
  ball.addEventListener("animationiteration", afterPutt);

  enable.onclick = async () => {
    enable.hidden = true;
    try {
      if (await orientation.requestPermission() === "granted") return listen();
    } catch { /* Keep the automatic putt when motion access is blocked. */ }
    statusText.textContent = "Tilt is unavailable. The automatic putt will continue.";
  };
})();
