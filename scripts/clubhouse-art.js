// Source for the clubhouse miniatures. This module runs at asset build time only.
// Use scripts/render-clubhouse.cjs with Three.js r170, esbuild, Playwright and Chrome.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const ink = 0x25282c,
  black = 0x11171b,
  warm = 0xfff0d6,
  sand = 0xe7ba7f,
  wood = 0xba7645;
const green = 0x207d63,
  leaf = 0x5fad74,
  gold = 0xd9a453,
  orange = 0xe9723d,
  red = 0xdf4844,
  blue = 0x5f9db7;
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
let world;
const matte = (color, props = {}) => new T.MeshStandardMaterial({ color, roughness: 0.68, ...props });
const gloss = (color, metalness = 0.24) => matte(color, { roughness: 0.29, metalness });
const lit = (color) => new T.MeshBasicMaterial({ color });
function put(parent, obj, x, y, z) {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
const group = (p, x = 0, y = 0, z = 0) => put(p, new T.Group(), x, y, z);
function shape(p, geo, c, x, y, z) {
  const obj = new T.Mesh(geo, c.isMaterial ? c : matte(c));
  obj.castShadow = obj.receiveShadow = !c.isMeshBasicMaterial;
  return put(p, obj, x, y, z);
}
function box(p, c, x, y, z, w, h, d, r = 0) {
  return shape(p, r ? new RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d), c, x, y, z);
}
function tube(p, c, x, y, z, r, h, b = r, n = 36) {
  return shape(p, new T.CylinderGeometry(r, b, h, n), c, x, y, z);
}
function orb(p, c, x, y, z, s, h = s, d = s) {
  const obj = shape(p, new T.SphereGeometry(1, 32, 20), c, x, y, z);
  obj.scale.set(s, h, d);
  return obj;
}
const ring = (p, c, x, y, z, r, b) => shape(p, new T.TorusGeometry(r, b, 12, 48), c, x, y, z);
function texture(paint, w = 960, h = 540) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  paint(ctx);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshBasicMaterial({ map, transparent: true });
}
const plane = (p, m, x, y, z, w, h) => shape(p, new T.PlaneGeometry(w, h), m, x, y, z);
const shadowMat = texture(
  (c) => {
    const g = c.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, "#120e0c9e");
    g.addColorStop(0.62, "#130f0b44");
    g.addColorStop(1, "#160f0700");
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  },
  256,
  256,
);
shadowMat.depthWrite = false;
function shadow(p, x, z, w, d, y = 0.003) {
  plane(p, shadowMat, x, y, z, w, d).rotation.x = -Math.PI / 2;
}
function line(p, c, coords, r = 0.03) {
  const path = new T.CatmullRomCurve3(coords.map((v) => new T.Vector3(...v)));
  return shape(p, new T.TubeGeometry(path, 60, r, 12, false), c, 0, 0, 0);
}

function sofa(p, x, z, seats, scale = 1) {
  const g = group(p, x, 0, z),
    w = seats * 1.24;
  g.scale.setScalar(scale);
  shadow(g, 0, 0, w * 1.7, 2.65);
  box(g, ink, 0, 0.12, 0, w + 0.2, 0.22, 1.1, 0.08);
  box(g, 0xbe9f7f, 0, 0.32, 0, w + 0.5, 0.4, 1.36, 0.16);
  for (let i = 0; i < seats; i++) {
    const px = 1.24 * (i - (seats - 1) * 0.5);
    box(g, 0xf3dcbc, px, 0.56, 0.12, 1.23, 0.36, 1.15, 0.15);
    box(g, 0xe5c9a5, px, 0.94, -0.47, 1.24, 1.09, 0.49, 0.18).rotation.x = -0.1;
  }
  for (const d of [-1, 1]) {
    box(g, 0xe4c39b, d * (w / 2 + 0.13), 0.74, 0, 0.31, 0.87, 1.41, 0.155);
    const cushion = box(g, d === 1 ? 0x517669 : 0x416056, d * (w / 2 - 0.35), 1.01, -0.01, 0.72, 0.7, 0.32, 0.155);
    cushion.rotation.set(-0.25, -d * 0.47, d * 0.24);
  }
  return g;
}
function table(p, x, z, r) {
  shadow(p, x, z, r * 3, r * 2.7);
  for (const a of [0, 2.094, 4.189])
    tube(p, ink, x + Math.cos(a) * r * 0.64, 0.32, z + Math.sin(a) * r * 0.64, 0.045, 0.6);
  tube(p, wood, x, 0.64, z, r, 0.1);
  tube(p, 0xe7a667, x, 0.695, z, r * 0.99, 0.018);
}
function cup(p, x, y, z) {
  tube(p, green, x, y + 0.18, z, 0.15, 0.36, 0.13);
  tube(p, 0x482912, x, y + 0.359, z, 0.14, 0.012);
  ring(p, green, x + 0.148, y + 0.19, z, 0.084, 0.026);
}
function plant(p, x, z, s = 1) {
  const g = group(p, x, 0, z);
  g.scale.setScalar(s);
  shadow(g, 0, 0, 1.8, 1.7);
  tube(g, 0xe1bd8c, 0, 0.4, 0, 0.42, 0.76, 0.35);
  tube(g, 0x5e3624, 0, 0.78, 0, 0.39, 0.01);
  for (let i = 0; i < 11; i++) {
    const g2 = group(g, 0, 0.8, 0);
    g2.rotation.y = i * 2.4;
    const l = orb(g2, [0x176347, 0x37895a, 0x76a652][i % 3], 0.34, 0.46 + i * 0.054, 0, 0.2, 0.67 + i * 0.03, 0.087);
    l.rotation.z = -0.66 + i * 0.05;
  }
}
function bag(p, x, z, s = 1) {
  const g = group(p, x, 0, z);
  g.scale.setScalar(s);
  shadow(g, 0, 0, 2.4, 1.9);
  const base = group(g);
  base.rotation.z = -0.13;
  tube(base, ink, 0, 0.14, 0, 0.51, 0.23);
  tube(base, green, 0, 1.03, 0, 0.55, 1.81, 0.46);
  tube(base, warm, 0, 1.6, 0, 0.56, 0.15);
  tube(base, black, 0, 2, 0, 0.58, 0.21);
  box(base, 0x145b4f, 0, 0.93, 0.38, 0.78, 1.19, 0.42, 0.18);
  box(base, gold, 0, 1.23, 0.598, 0.49, 0.04, 0.04, 0.02);
  for (let i = 0; i < 7; i++) {
    const c = group(base, Math.cos(i * 2.4) * 0.34, 2, Math.sin(i * 2.4) * 0.31);
    c.rotation.z = (i - 3) * 0.112;
    const len = 1 + (i % 3) * 0.23;
    tube(c, gloss(0xced1d3), 0, len / 2, 0, 0.025, len);
    c.rotation.y = i * 0.85;
    if (i === 3 || i === 5) orb(c, gloss(ink), 0.155, len, 0, 0.29, 0.16, 0.21);
    else box(c, gloss(0xd4d7d8), 0.13, len, 0, 0.36, 0.175, 0.118, 0.055).rotation.z = 0.25;
  }
  return g;
}
function fridge(p, x, z, s = 1) {
  const g = group(p, x, 0, z);
  g.scale.setScalar(s);
  shadow(g, 0, 0, 3.5, 2.8);
  box(g, ink, 0, 1.48, 0, 2.15, 2.94, 1.55, 0.13);
  box(g, 0x96b9bb, 0, 1.54, 0.56, 1.86, 2.5, 0.55, 0.04);
  for (let j = 0; j < 3; j++) {
    const y = 0.39 + j * 0.76;
    box(g, warm, 0, y, 0.92, 1.88, 0.07, 0.74, 0.02);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.435,
        c = [green, orange, 0x7dc4d8, red, 0xe6be5e][(i + j * 2) % 5];
      tube(g, gloss(c), x, y + 0.348, 0.99, 0.174, 0.548);
      for (const h of [0.088, 0.616]) tube(g, 0xe9ebe9, x, y + h, 0.99, 0.17, 0.033);
      tube(g, warm, x, y + 0.32, 0.99, 0.176, 0.131);
    }
  }
  box(g, ink, 0, 1.52, 0.8, 2.07, 2.59, 0.14, 0.04).position.z = 0.51;
  for (const i of [-1, 1]) box(g, black, i * 0.98, 1.53, 0.92, 0.128, 2.55, 0.54, 0.04);
  box(g, black, 0, 2.78, 0.9, 2.06, 0.22, 0.61, 0.06);
  for (let i = 0; i < 7; i++) box(g, black, (i - 3) * 0.19, 0.155, 0.79, 0.095, 0.13, 0.04, 0.015);
}

function picture(mode) {
  return texture((c) => {
    const rect = (x, y, w, h, color) => {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    };
    const circle = (x, y, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    };
    const title = (s, size, y, col = "#fff") => {
      c.fillStyle = col;
      c.textAlign = "center";
      c.font = "900 " + size + "px Arial,sans-serif";
      c.fillText(s, 480, y);
    };
    const curve = (d, color) => {
      c.fillStyle = color;
      c.fill(new Path2D(d));
    };
    if (mode === "golf") {
      const sky = c.createLinearGradient(0, 0, 0, 292);
      sky.addColorStop(0, "#59b5ef");
      sky.addColorStop(1, "#e1fbff");
      rect(0, 0, 960, 540, sky);
      circle(685, 105, 61, "#fff6bf");
      for (const [x, y] of [
        [153, 104],
        [810, 174],
        [275, 170],
      ])
        for (let i = -2; i <= 2; i++) circle(x + i * 35, y + Math.abs(i) * 9, 43 - Math.abs(i) * 9, "#ffffffbb");
      curve("M0 299L90 155 170 210 297 95 416 187 472 133 620 230 801 114 960 260V420H0Z", "#759eaa");
      curve("M210 173L297 95 371 152 309 136 278 161 271 140Z", "#f6f7ef");
      curve("M0 269Q190 180 371 249T750 225L960 185V540H0Z", "#488b72");
      rect(0, 290, 960, 250, "#80be49");
      for (let i = 0; i < 37; i++) {
        const x = i * 28,
          y = 290 + Math.sin(i) * 16,
          r = 28 + Math.cos(i * 6.75) * 17;
        circle(x, y - r, r, "#28694c");
        circle(x + 7, y - r - 12, r * 0.78, "#41874c");
      }
      curve("M0 540V358Q260 278 530 362Q713 330 960 288V540Z", "#6aa944");
      curve("M0 536Q89 430 356 411Q471 398 363 367Q462 322 674 350Q839 381 682 412Q646 460 922 540Z", "#a2d75f");
      curve("M0 431Q145 375 267 395Q77 407 43 507H0Z", "#65c3ee");
      curve("M699 448Q840 402 958 416Q866 466 699 448", "#ffdfa2");
      rect(546, 220, 6, 155, "#ffffff");
      curve("M551 217L642 244 551 260Z", "#ec493f");
    } else if (mode === "race") {
      rect(0, 0, 960, 540, "#1b1925");
      for (let i = 0; i < 10; i++) circle(130 + 100 * i, 520, 80, "#493343");
      curve("M0 0H200L56 470H0ZM255 0H280L140 540H87ZM750 0H960L797 540H590Z", "#f23c29");
      title("RACE DAY", 103, 134);
      rect(0, 403, 960, 40, "#eeeeee");
      curve("M62 371L110 310H245L385 237H480L533 301 785 334H905V380H276L166 393Z", "#d72119");
      rect(108, 222, 35, 133, "#fa3924");
      rect(85, 222, 125, 23, "#fa3924");
      curve("M290 308H602L557 344H266Z", "#ffb320");
      for (const x of [248, 746]) {
        circle(x, 370, 81, "#100e14");
        circle(x, 370, 52, "#555863");
        circle(x, 370, 19, "#151314");
      }
    } else if (mode === "football") {
      for (let i = 0; i < 10; i++) rect(i * 96, 0, 96, 540, i % 2 ? "#269563" : "#25895b");
      c.lineWidth = 9;
      c.strokeStyle = "#cee9b1";
      c.strokeRect(30, 25, 900, 490);
      c.strokeRect(28, 113, 132, 315);
      c.strokeRect(800, 113, 132, 315);
      rect(476, 30, 8, 484, "#cee9b1");
      circle(480, 270, 135, "#cee9b1");
      circle(480, 270, 125, "#25925d");
      rect(250, 157, 460, 211, "#191831");
      title("2 : 1", 153, 316);
      rect(250, 157, 46, 211, "#e13d47");
      rect(664, 157, 46, 211, "#5aaeee");
    } else if (mode === "team") {
      rect(0, 0, 960, 540, "#eee9db");
      rect(0, 0, 300, 540, "#246e60");
      for (let i = 0; i < 5; i++)
        rect(
          356 + i * 113,
          446 - [126, 194, 157, 252, 328][i],
          80,
          [126, 194, 157, 252, 328][i],
          i < 4 ? "#459b81" : "#f2ba5b",
        );
      for (const y of [280, 327, 375]) rect(53, y, y === 375 ? 112 : 203, 16, "#ffffff88");
      circle(125, 134, 70, "#f8dc9e");
      circle(125, 134, 38, "#246e60");
    } else {
      const bg = c.createLinearGradient(0, 0, 960, 540);
      bg.addColorStop(0, mode === "birthday" ? "#ba546e" : "#261754");
      bg.addColorStop(1, mode === "birthday" ? "#f09d64" : "#80398b");
      rect(0, 0, 960, 540, bg);
      for (let i = 0; i < 82; i++) circle((i * 331) % 960, (i * 517) % 540, (i % 5) + 1, "#ffd4a5bb");
      if (mode === "birthday") {
        title("HAPPY", 104, 250);
        title("BIRTHDAY", 117, 380);
        for (const x of [90, 870])
          for (let i = 0; i < 3; i++) circle(x + i * 41 - 28, 64 + i * 42, 50, ["#e78271", "#f9ca70", "#f9e3a9"][i]);
      } else if (mode === "fireworks") {
        for (const [x, y, r] of [
          [216, 162, 126],
          [722, 177, 143],
          [440, 106, 81],
        ])
          for (let i = 0; i < 22; i++) {
            c.save();
            c.translate(x, y);
            c.rotate(i * 0.286);
            rect(0, 18, 6, r * 0.67, i % 2 ? "#ffc265" : "#f185a9");
            circle(4, r, 6, "#ffffff");
            c.restore();
          }
        title("00:00", 134, 464);
      } else {
        for (let i = 0; i < 43; i++) {
          const h = 36 + 99 * Math.abs(Math.sin(i * 0.41) * Math.cos(i * 0.1));
          rect(40 + 21 * i, 488 - h, 12, h, "#ff82b3");
        }
        title("KARAOKE", 123, 287);
      }
    }
  });
}
function screen(p, x, z, mode) {
  const g = group(p, x, 0, z);
  box(g, ink, 0, 1.58, 0, 3.85, 2.42, 0.25, 0.12);
  plane(g, picture(mode), 0, 1.58, 0.131, 3.59, 2.14);
  box(g, ink, 0, 0.39, 0, 0.32, 0.7, 0.3, 0.04);
  box(g, ink, 0, 0.1, 0, 1.79, 0.16, 1, 0.075);
  return g;
}
function speaker(p, x, y, z, s = 1) {
  const g = group(p, x, y, z);
  g.scale.setScalar(s);
  box(g, ink, 0, 1, 0, 1.24, 2, 0.9, 0.13);
  for (const [h, r] of [
    [0.69, 0.48],
    [1.53, 0.28],
  ]) {
    tube(g, black, 0, h, 0.46, r, 0.09).rotation.x = Math.PI / 2;
    ring(g, 0x626269, 0, h, 0.528, r * 0.79, 0.054);
    orb(g, gold, 0, h, 0.53, r * 0.5, r * 0.5, 0.13);
  }
  return g;
}
function mic(p, x, y, z, s) {
  const g = group(p, x, y, z);
  g.scale.setScalar(s);
  tube(g, ink, 0, 0.64, 0, 0.205, 1.26, 0.135);
  tube(g, gold, 0, 1.24, 0, 0.209, 0.148);
  orb(g, gloss(0x82828a), 0, 1.62, 0, 0.422, 0.48, 0.422);
  for (let i = -2; i <= 2; i++)
    ring(g, 0x313339, 0, 1.62 + i * 0.103, 0, 0.415 - i * i * 0.01, 0.027).rotation.x = Math.PI / 2;
  return g;
}

function suite(mode, mark) {
  const g = group(world);
  shadow(g, 0, 0, 26, 14, -0.7);
  box(g, ink, 0, -0.39, 0, 18.65, 0.53, 8.35, 0.23);
  box(g, wood, 0, -0.13, 0, 18.41, 0.26, 8.21, 0.105);
  for (let i = 0; i < 31; i++)
    box(g, [0xb87c54, 0xca8d5d, 0xc78859][i % 3], (i - 15) * 0.58, 0.002, 0, 0.571, 0.035, 7.98, 0.014);
  box(g, 0x623925, 0, 2.28, -3.94, 18.32, 4.58, 0.28, 0.09);
  for (let i = 0; i < 106; i++) box(g, 0xbb764b, (i - 52.5) * 0.17, 2.26, -3.755, 0.124, 4.49, 0.12, 0.01);
  box(g, ink, 0, 4.48, -3.73, 18.25, 0.28, 0.58, 0.06);
  box(g, lit(0xffce92), 0, 4.26, -3.61, 17.5, 0.107, 0.1);
  box(g, 0x273938, 0, 3.31, -3.58, 4.1, 1.32, 0.16, 0.07);
  plane(
    g,
    texture((c) => c.drawImage(mark, 0, 0, 960, 247), 960, 247),
    0,
    3.31,
    -3.48,
    3.03,
    0.78,
  );
  const tint =
    { race: 0xfa6c41, fireworks: 0xcf95ff, karaoke: 0xff91d0, birthday: 0xffaf72, football: 0x85efad }[mode] ||
    0xffefcc;
  for (const side of [-1, 1]) {
    const bay = group(g);
    if (side === 1) bay.rotation.y = Math.PI;
    const chosen = side === 1 && ["birthday", "race", "team"].includes(mode) ? "golf" : mode;
    box(bay, black, -8.95, 2.27, 0, 0.42, 4.56, 8.23, 0.1);
    box(bay, ink, -8.71, 2.23, 0, 0.16, 4.2, 7.85, 0.08);
    const display = plane(bay, picture(chosen), -8.61, 2.25, 0, 7.44, 3.94);
    display.rotation.y = Math.PI / 2;
    box(bay, 0x215e45, -5.95, 0.055, 0, 5.79, 0.11, 7.86, 0.045);
    for (let i = 0; i < 9; i++) box(bay, i % 2 ? 0x408e53 : 0x3a864d, -5.91, 0.12, (i - 4) * 0.86, 5.65, 0.03, 0.86);
    box(bay, 0x233b2d, -4.92, 0.171, 0, 2.49, 0.075, 3.94, 0.045);
    box(bay, 0x61a14a, -4.92, 0.22, 0, 2.39, 0.038, 3.83, 0.03);
    box(bay, 0x437c3a, -4.92, 0.241, -0.86, 2.31, 0.02, 0.6);
    orb(bay, 0xffffff, -5.08, 0.336, -0.86, 0.106);
    for (let j = 0; j < 12; j++) box(bay, 0xffce75, -3.3, 0.15, (j - 5.5) * 0.6, 0.043, 0.02, 0.34);
    box(bay, ink, -4.8, 0.82, side * 3.18, 0.74, 1.46, 0.66, 0.086);
    const monitor = box(bay, black, -4.8, 1.61, side * 3.18, 0.99, 0.66, 0.11, 0.057);
    monitor.rotation.set(-side * 0.4, 0, 0);
    const blueFace = box(bay, lit(0x9ed9e1), -4.8, 1.63, side * 3.11, 0.89, 0.48, 0.035);
    blueFace.rotation.copy(monitor.rotation);
    const lounge = sofa(bay, -0.81, 0.36 * -side, side === -1 ? 3 : 2, 0.96);
    lounge.rotation.y = -Math.PI / 2;
    table(bay, -2.22, 0.36 * -side, 0.64);
    cup(bay, -2.25, 0.708, 0.36 * -side);
    if (mode === "karaoke") mic(bay, -2, 0.72, -side * 0.36, 0.64).rotation.z = -0.25;
    bag(bay, -3.43, -side * 3.02, 0.65).rotation.y = side === 1 ? Math.PI : 0;
    box(bay, ink, -6.42, 2.17, side * 3.76, 4.69, 4.33, 0.22, 0.06);
    for (let i = 0; i < 6; i++) box(bay, 0x343738, -8.34 + i * 0.76, 2.13, side * 3.57, 0.72, 4.06, 0.18, 0.08);
    box(bay, lit(tint), -6.42, 3.99, side * 3.43, 4.62, 0.09, 0.06);
    speaker(g, side * 3.04, 2.3, -3.37, 0.69);
    plant(g, side * 1.99, -2.95, 0.83);
    for (let i = 0; i < 2; i++) {
      const x = side * (2.4 + i * 1.67);
      tube(g, ink, x, 4.28, -3.5, 0.135, 0.29);
      tube(g, lit(0xffe4ba), x, 4.125, -3.5, 0.1, 0.02);
    }
    if (["birthday", "fireworks", "karaoke"].includes(mode))
      for (let i = 0; i < 6; i++) {
        const x = side * 3.55 + Math.sin(i * 7.29) * 0.51,
          h = 2.41 + 0.34 * i,
          z = -2.92 + Math.cos(i * 7.29) * 0.39;
        line(
          g,
          gold,
          [
            [side * 3.6, 0.1, -2.82],
            [x, 1.8, z],
            [x, h, z],
          ],
          0.012,
        );
        orb(g, gloss([gold, 0xf47989, warm, 0x319c89][i % 4]), x, h, z, 0.37, 0.46, 0.37);
      }
  }
  box(g, 0x81543a, 0, 0.69, -3.19, 2.61, 1.36, 1.09, 0.08);
  box(g, warm, 0, 1.38, -3.19, 2.69, 0.12, 1.16, 0.04);
  fridge(g, -0.64, -3.27, 0.417);
  for (let i = 0; i < 3; i++) cup(g, 0.22 + i * 0.31, 1.44, -3.07);
  for (let j = 0; j < 9; j++) box(g, wood, 0.055 + j * 0.134, 0.7, -2.62, 0.086, 1.17, 0.11, 0.02);
  if (mode === "birthday") {
    table(g, 0, 3, 0.95);
    tube(g, 0xf4a1a1, 0, 1, 3, 0.58, 0.62);
    tube(g, warm, 0, 1.33, 3, 0.6, 0.12);
    for (let i = 0; i < 6; i++) {
      const x = 0.4 * Math.cos(i * 1.05),
        z = 3 + 0.4 * Math.sin(i * 1.05);
      tube(g, red, x, 1.51, z, 0.04, 0.3);
      orb(g, lit(0xffbf59), x, 1.74, z, 0.06, 0.12, 0.06);
    }
  }
}
window.drawAsset = async function (name, source) {
  const wide = name.startsWith("suite-");
  const mark = new Image();
  mark.src = source;
  await mark.decode();
  world = new T.Scene();
  const camera = wide
    ? new T.PerspectiveCamera(37.5, 2.12, 0.1, 100)
    : new T.OrthographicCamera(-3.42, 3.42, 2.48, -2.48, 0.1, 60);
  if (wide) {
    camera.position.set(
      {
        "suite-golf": 1.6,
        "suite-team": 3.7,
        "suite-fireworks": -1.8,
        "suite-karaoke": -3.2,
        "suite-football": -0.2,
        "suite-race": 3.5,
        "suite-birthday": 2.76,
      }[name],
      11,
      16.75,
    );
    camera.lookAt(0, 1.74, 0);
    suite(name.slice(6), mark);
  } else {
    camera.position.set(5, 5.2, 10);
    camera.lookAt(0, 1.73, 0);
    amenity(name);
  }
  world.add(new T.HemisphereLight(0xfff8ed, 0xf9d6c0, 1.9));
  const sun = put(world, new T.DirectionalLight(0xfff5e8, 2.22), -5, 10, 6);
  sun.castShadow = true;
  const extent = wide ? 12 : 4;
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 0.1, far: 35 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.011;
  sun.shadow.bias = -0.00014;
  put(world, new T.DirectionalLight(0xddeaff, 1.27), 5, 4, -6);
  renderer.setSize(wide ? 2120 : 828, wide ? 1000 : 600);
  renderer.render(world, camera);
  const url = renderer.domElement.toDataURL("image/webp", 0.94);
  world.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.dispose();
      if (obj.material !== shadowMat) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    }
  });
  sun.shadow.dispose();
  return url;
};

function amenity(name) {
  const g = group(world);
  shadow(g, 0, 0, 6.7, 4.6, -0.07);
  if (name === "clubs") {
    bag(g, -0.66, 0, 0.98);
    const tee = group(g, 1.19, 0, 0.13);
    tube(tee, wood, 0, 0.42, 0, 0.162, 0.83, 0.09);
    tube(tee, wood, 0, 0.84, 0, 0.35, 0.2, 0.145);
    // Indent the surface around evenly distributed dimple centres.
    const ball = new T.SphereGeometry(0.691, 256, 160);
    const vertices = ball.attributes.position;
    const point = new T.Vector3();
    for (let i = 0; i < 320; i++) {
      const centre = new T.Vector3().setFromSphericalCoords(
        0.691,
        Math.acos(1 - (2 * i + 1) / 320),
        i * Math.PI * (3 - Math.sqrt(5)),
      );
      for (let j = 0; j < vertices.count; j++) {
        const offset = point.fromBufferAttribute(vertices, j).distanceToSquared(centre) / 0.056 ** 2;
        if (offset >= 1) continue;
        point.multiplyScalar(1 - 0.021 * (1 - offset) ** 2);
        vertices.setXYZ(j, point.x, point.y, point.z);
      }
    }
    ball.computeVertexNormals();
    shape(tee, ball, 0xfffdf2, 0, 1.54, 0);
  }
  if (name === "lounge") {
    sofa(g, -0.3, 0, 2, 1.12).rotation.y = 0.19;
    plant(g, 1.52, -1, 1.34);
    table(g, 1.05, 1.28, 0.77);
    cup(g, 1.12, 0.72, 1.19);
    g.position.y = 0.4;
  }
  if (name === "fridge") {
    fridge(g, -0.21, -0.22, 1.06);
    const q = group(g, 1.3, 0.02, 1.31);
    q.rotation.y = -0.26;
    box(q, green, 0, 0.156, 0, 1.33, 0.29, 0.52, 0.092);
    box(q, warm, 0, 0.931, 0, 1.17, 1.51, 0.18, 0.07);
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 7; j++) {
        if ((i * 5 + j * 3 + i * j) % 8 >= 4)
          box(q, ink, (i - 3) * 0.125, 0.95 + (j - 3) * 0.125, 0.091, 0.123, 0.123, 0.01);
      }
    for (const [a, b] of [
      [-1, 1],
      [1, 1],
      [-1, -1],
    ]) {
      box(q, ink, a * 0.25, 0.95 + b * 0.25, 0.103, 0.372, 0.372, 0.01);
      box(q, warm, a * 0.25, 0.95 + b * 0.25, 0.11, 0.24, 0.24, 0.01);
      box(q, ink, a * 0.25, 0.95 + b * 0.25, 0.121, 0.117, 0.117, 0.01);
    }
  }
  if (name === "games") {
    const board = group(g, 0, 0.83, 0);
    board.rotation.y = -0.19;
    box(board, wood, 0, 0, 0, 3.7, 0.3, 3.7, 0.139);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        box(board, (i + j) % 2 ? green : warm, (i - 3.5) * 0.422, 0.16, (j - 3.5) * 0.422, 0.42, 0.048, 0.42);
      }
    for (const [x, z, c] of [
      [-0.94, -0.8, red],
      [-0.21, 0.73, gold],
      [1.094, -0.17, green],
    ]) {
      tube(board, c, x, 0.304, z, 0.197, 0.219, 0.25);
      tube(board, c, x, 0.61, z, 0.08, 0.51, 0.18);
      orb(board, c, x, 0.86, z, 0.211);
    }
    const dice = group(g, 1.95, 2.07, 0.75);
    dice.rotation.set(0.056, -0.34, -0.27);
    box(dice, 0xffe7cc, 0, 0, 0, 1.23, 1.23, 1.23, 0.21);
    for (const [x, y] of [
      [-1, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [0, 0],
    ]) {
      orb(dice, ink, x * 0.31, y * 0.31, 0.613, 0.093, 0.093, 0.025);
    }
    for (const d of [-1, 1]) orb(dice, ink, 0.613, d * 0.27, d * 0.27, 0.026, 0.097, 0.097);
    orb(dice, ink, 0, 0.613, 0, 0.12, 0.024, 0.12);
  }
  if (name === "online") {
    for (const d of [-1, 1]) {
      const monitor = screen(g, d * 1.29, 0.05, "golf");
      monitor.scale.setScalar(0.69);
      monitor.rotation.y = -d * 0.56 + 0.32;
    }
    for (let i = 0; i < 3; i++) {
      const arc = shape(
        g,
        new T.TorusGeometry(0.43 + i * 0.35, 0.08, 12, 36, Math.PI * 0.58),
        i === 2 ? gold : leaf,
        0,
        2.19,
        0,
      );
      arc.rotation.set(0, 0.43, Math.PI * 0.21);
    }
    g.position.y = 0.33;
  }
  if (name === "music") {
    speaker(g, -0.64, 0, 0, 1.53).rotation.y = 0.16;
    const m = mic(g, 0.5, 0.24, 1.38, 1.39);
    m.rotation.z = -0.52;
    line(
      g,
      black,
      [
        [0.53, 0.27, 1.38],
        [0.1, 0.13, 1.79],
        [-0.6, 0.08, 1.92],
        [-1.45, 0.08, 1.32],
        [-1.63, 0.08, 0.32],
      ],
      0.058,
    );
    const note = group(g, 1.24, 2.9, -0.21);
    note.rotation.set(-0.1, 0.26, 0.19);
    orb(note, gold, -0.18, 0, 0, 0.285, 0.203, 0.15);
    box(note, gold, 0.039, 0.53, 0, 0.124, 1.115, 0.131, 0.055);
    box(note, gold, 0.289, 1.028, 0, 0.61, 0.221, 0.167, 0.055);
  }
  if (name === "power") {
    const hub = group(g, -0.52, 0, 0);
    box(hub, 0xf6eedc, 0, 0.721, 0, 3.26, 1.44, 1.61, 0.315);
    plane(
      hub,
      texture(
        (c) => {
          c.fillStyle = "#186455";
          c.font = "bold 130px Arial";
          c.fillText("100 W", 140, 205);
        },
        680,
        320,
      ),
      0,
      0.76,
      0.81,
      2.15,
      0.99,
    );
    for (const x of [-0.55, 0, 0.55]) box(hub, black, x, 1.44, 0, 0.41, 0.057, 0.157, 0.028);
    for (let i = 0; i < 3; i++) {
      const arc = shape(hub, new T.TorusGeometry(0.45 + i * 0.41, 0.108, 12, 42, Math.PI * 0.54), green, 0.1, 1.96, 0);
      arc.rotation.set(0, 0.421, Math.PI * 0.23);
    }
    orb(hub, gold, 0.1, 1.98, 0, 0.15);
    line(
      g,
      0xe6be83,
      [
        [-1.91, 0.6, 0],
        [-2.04, 0.36, 1.54],
        [-1.3, 0.13, 1.7],
        [1.65, 0.12, 1.55],
        [2.39, 0.38, 0.95],
        [2.21, 1.22, 0.65],
      ],
      0.084,
    );
    const plug = group(g, 2.21, 1.2, 0.65);
    plug.rotation.z = 0.25;
    box(plug, green, 0, 0.393, 0, 0.565, 0.865, 0.334, 0.111);
    box(plug, gloss(0xcfcfcf), 0, 0.953, 0, 0.36, 0.291, 0.159, 0.05);
  }
  if (name === "ice") {
    const cooler = group(g, -0.69, 0, -0.37);
    box(cooler, green, 0, 1.589, 0, 2.39, 3.21, 1.97, 0.28);
    box(cooler, 0x154438, 0, 1.32, 0.912, 1.99, 1.93, 0.34, 0.171);
    box(cooler, black, 0, 2.748, 0.991, 1.95, 0.58, 0.1, 0.12);
    for (let i = 0; i < 3; i++)
      box(cooler, lit([0xff8873, 0xfff8c8, 0x99dbff][i]), (i - 1) * 0.51, 2.77, 1.056, 0.282, 0.132, 0.024, 0.012);
    tube(cooler, ink, 0, 2.247, 1.388, 0.15, 0.34);
    box(cooler, gloss(0x7d9997), 0, 0.29, 1.243, 2.133, 0.235, 1.005, 0.1);
    cup(cooler, -0.32, 0.43, 1.18);
    const glass = group(g, 1.38, 0, 0.42);
    tube(glass, gloss(0xdbeaf0), 0, 0.097, 0, 0.79, 0.16);
    tube(glass, gloss(0xcf7325), 0, 0.716, 0, 0.8, 1.116, 0.769);
    for (let i = 0; i < 3; i++) {
      const obj = box(
        glass,
        gloss(0xcdebf6),
        0.41 * Math.cos(i * 2.1),
        1.344,
        0.4 * Math.sin(i * 2.1),
        0.644,
        0.632,
        0.592,
        0.105,
      );
      obj.rotation.set(0.3, i * 3, 0.28);
    }
    const side = tube(glass, gloss(0xd1e7ea), 0, 0.94, 0, 0.844, 1.816, 0.788);
    side.material.transparent = true;
    side.material.opacity = 0.212;
    side.castShadow = false;
    ring(glass, 0xdef0ef, 0, 1.853, 0, 0.84, 0.03).rotation.x = Math.PI / 2;
    for (const x of [-0.33, 0.23]) box(g, gloss(0xc6ecfa), x, 0.32, 1.98, 0.58, 0.58, 0.58, 0.11).rotation.y = x * 2;
  }
}
