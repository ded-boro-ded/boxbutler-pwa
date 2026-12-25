/**
 * Профили автомобилей и отрисовка салона видом сверху.
 * Геометрия задана в системе 400×520, проценты хотспотов считаются от неё.
 */

export const VIEW_W = 400;
export const VIEW_H = 520;

import { boxCabin } from "./box_car.js";

export const CARS = [
  {
    id: "dongfeng_box",
    name: "Dongfeng Box",
    short: "Box",
    spec: "5 мест · 12,8″ экран",
    note: "Климат и подогрев — в центральном экране. Дефлекторная полоса под ним.",
    photo: "assets/box-cabin-portrait-off.webp",
    photoOff: "assets/box-cabin-portrait-off.webp",
    photoLight: "assets/box-cabin-portrait-light-off.webp",
    photoLightOff: "assets/box-cabin-portrait-light-off.webp",
    palette: {
      light: {
        body: "#a9cbd8",
        bodyHi: "#d9ebf2",
        bodyLow: "#7fa4b4",
        floor: "#24252a",
        roof: "#f2ece2",
        dash: "#fbf7ef",
        dash2: "#20242a",
        door: "#f6f1e8",
        console: "#fcf9f3",
        console2: "#e6ddd0",
        seat: "#2d2b2e",
        seatHead: "#f5f0e7",
        wheel: "#f3ede2",
        wheelHub: "#242426",
        glassA: "#cfe4f6",
        glassB: "#eef6fc",
        screen: "#0a0c10",
        ink: "#1c1c1e",
        accent: "#0a7cff",
        line: "#33414a",
        red: "#d8412f",
        silver: "#c9d2d6",
      },
      dark: {
        body: "#7c9ba8",
        bodyHi: "#a8c6d1",
        bodyLow: "#587582",
        floor: "#15161a",
        roof: "#cfc7ba",
        dash: "#cfc7ba",
        dash2: "#16181d",
        door: "#c8c0b3",
        console: "#d6cec1",
        console2: "#b0a79a",
        seat: "#1b1b1d",
        seatHead: "#cfc6b8",
        wheel: "#d2cabd",
        wheelHub: "#151516",
        glassA: "#0b1520",
        glassB: "#1c2c3d",
        screen: "#05070a",
        ink: "#f2f2f7",
        accent: "#3d9bff",
        line: "#0d1418",
        red: "#b33a2b",
        silver: "#8c969b",
      },
    },
    hotspots: {
      screen: { x: 35, y: 8, w: 29, h: 16 },
      heat: { x: 18.5, y: 57.9 },
      vent: { x: 31.5, y: 57.9 },
    },
  },
  {
    id: "generic",
    name: "Седан",
    short: "Седан",
    spec: "5 мест · блок климата",
    note: "Классическая компоновка: три шайбы климата под экраном, кнопки на торпедо.",
    palette: {
      light: {
        body: "#dfe3e8",
        floor: "#eef1f5",
        dash: "#2b2e33",
        dash2: "#212429",
        door: "#2b2e33",
        console: "#25282d",
        console2: "#1c1f23",
        seat: "#3c3f45",
        seatHead: "#4a4e55",
        wheel: "#1d1f23",
        wheelHub: "#101114",
        glassA: "#cfe4f6",
        glassB: "#eef6fc",
        screen: "#0a0c10",
        ink: "#1c1c1e",
        accent: "#0a7cff",
      },
      dark: {
        body: "#191a1e",
        floor: "#101115",
        dash: "#21242a",
        dash2: "#181a1f",
        door: "#1f2227",
        console: "#1a1c21",
        console2: "#14161a",
        seat: "#25272c",
        seatHead: "#2e3036",
        wheel: "#111216",
        wheelHub: "#08090b",
        glassA: "#0b1520",
        glassB: "#1c2c3d",
        screen: "#05070a",
        ink: "#f2f2f7",
        accent: "#3d9bff",
      },
    },
    hotspots: {
      screen: { x: 33, y: 19, w: 34, h: 10.5 },
      heat: { x: 31, y: 39.4 },
      vent: { x: 39.5, y: 39.4 },
    },
  },
];

export function getCar(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function getPalette(carId, scheme) {
  const car = getCar(carId);
  return car.palette[scheme] || car.palette.light;
}

function paletteVars(p) {
  return Object.entries(p)
    .map(([k, v]) => `--${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}:${v}`)
    .join(";");
}

function defs() {
  return `
  <defs>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--glass-a)"/>
      <stop offset="1" stop-color="var(--glass-b)"/>
    </linearGradient>
    <linearGradient id="bodyShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--body)" stop-opacity=".95"/>
      <stop offset="1" stop-color="var(--body)" stop-opacity=".75"/>
    </linearGradient>
    <pattern id="quilt" width="20" height="20" patternUnits="userSpaceOnUse">
      <path d="M0 10 L10 0 L20 10 L10 20 Z" fill="none" stroke="#000" stroke-opacity=".055" stroke-width="1"/>
      <circle cx="10" cy="10" r="1.1" fill="#000" fill-opacity=".05"/>
    </pattern>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="6"/>
    </filter>
  </defs>`;
}

function body() {
  return `
    <path d="M200 6 C286 6 342 22 348 72 L354 408 C354 476 314 512 200 514 C86 512 46 476 46 408 L52 72 C58 22 114 6 200 6 Z"
          fill="url(#bodyShade)" stroke="#000" stroke-opacity=".18" stroke-width="1.2"/>
    <path d="M200 18 C276 18 328 32 334 78 L340 404 C340 466 302 500 200 502 C98 500 60 466 60 404 L66 78 C72 32 124 18 200 18 Z"
          fill="var(--floor)" stroke="#000" stroke-opacity=".10"/>
    <rect x="40" y="76" width="18" height="12" rx="5" fill="var(--wheel)" stroke="#000" stroke-opacity=".2"/>
    <rect x="342" y="76" width="18" height="12" rx="5" fill="var(--wheel)" stroke="#000" stroke-opacity=".2"/>`;
}

function windshield() {
  return `
    <path d="M86 60 Q200 42 314 60 L302 100 Q200 86 98 100 Z" fill="url(#glass)" stroke="#000" stroke-opacity=".22"/>
    <path d="M96 70 Q200 56 304 70" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>
    <path d="M100 466 Q200 454 300 466 L290 500 Q200 510 110 500 Z" fill="url(#glass)" stroke="#000" stroke-opacity=".2"/>`;
}

function dashBox() {
  return `
    <rect x="62" y="100" width="276" height="50" rx="16" fill="var(--dash)" stroke="#000" stroke-opacity=".12"/>
    <rect x="62" y="100" width="276" height="13" rx="6" fill="var(--dash2)"/>
    <rect x="62" y="100" width="276" height="50" rx="16" fill="url(#quilt)"/>
    <rect x="76" y="110" width="46" height="22" rx="6" fill="#07090c" stroke="#fff" stroke-opacity=".16"/>
    <text x="99" y="126" text-anchor="middle" font-size="11" font-weight="600" fill="#e9f1fb">23.5</text>

    <g id="screen">
      <rect x="132" y="106" width="136" height="40" rx="7" fill="var(--screen)" stroke="#fff" stroke-opacity=".18"/>
      <rect x="135" y="109" width="130" height="34" rx="5" fill="none" stroke="#fff" stroke-opacity=".05"/>
      <text class="screen-temp" x="200" y="129" text-anchor="middle" font-size="17" font-weight="700" fill="#f3f7fc">23.5°</text>
      <g opacity=".85">
        <circle cx="160" cy="138" r="2.4" fill="#8ea0b6"/>
        <circle cx="174" cy="138" r="2.4" fill="#8ea0b6"/>
        <circle cx="188" cy="138" r="2.4" fill="#8ea0b6"/>
        <circle cx="212" cy="138" r="2.4" fill="#8ea0b6"/>
        <circle cx="226" cy="138" r="2.4" fill="#8ea0b6"/>
        <circle cx="240" cy="138" r="2.4" fill="#8ea0b6"/>
      </g>
      <circle class="screen-dot" cx="260" cy="112" r="2.6" fill="var(--accent)"/>
    </g>

    <circle cx="86" cy="164" r="30" fill="none" stroke="var(--wheel)" stroke-width="9"/>
    <circle cx="86" cy="164" r="29" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="1"/>
    <line x1="57" y1="164" x2="115" y2="164" stroke="var(--wheel)" stroke-width="7"/>
    <line x1="57" y1="164" x2="115" y2="164" stroke="#000" stroke-opacity=".10" stroke-width="1"/>
    <circle cx="86" cy="164" r="9" fill="var(--wheelHub)"/>
    <circle cx="86" cy="164" r="3.2" fill="var(--wheel)" fill-opacity=".7"/>

    <rect x="105" y="146" width="190" height="11" rx="5.5" fill="#0d0f13" stroke="#000" stroke-opacity=".3"/>
    <rect x="160" y="148" width="14" height="7" rx="3" fill="#c3c8d0"/>
    <rect x="226" y="148" width="14" height="7" rx="3" fill="#c3c8d0"/>`;
}

function consoleBox() {
  return `
    <path d="M168 158 L232 158 Q238 204 234 300 L166 300 Q162 204 168 158 Z" fill="var(--console)" stroke="#000" stroke-opacity=".12"/>
    <rect x="176" y="210" width="48" height="46" rx="9" fill="#0b0d11" stroke="#fff" stroke-opacity=".10"/>
    <rect x="188" y="218" width="24" height="30" rx="4" fill="#1b1f26" stroke="#fff" stroke-opacity=".12"/>
    <rect x="172" y="272" width="56" height="24" rx="10" fill="var(--console2)"/>
    <rect x="184" y="276" width="32" height="4" rx="2" fill="#000" fill-opacity=".18"/>`;
}

function seats() {
  return `
    <g id="seat-driver">
      <rect x="92" y="172" width="56" height="68" rx="14" fill="var(--seat)" class="seat-soft"/>
      <rect x="90" y="238" width="60" height="72" rx="16" fill="var(--seat)" class="seat-soft"/>
      <rect x="94" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".12"/>
      <rect x="137" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".12"/>
      <path d="M92 238 H148" stroke="#000" stroke-opacity=".14" stroke-width="1.2"/>
      <path d="M120 244 L120 304" stroke="#fff" stroke-opacity=".12" stroke-dasharray="3 5"/>
      <rect x="105" y="306" width="30" height="22" rx="8" fill="var(--seat-head)" class="seat-head"/>
    </g>
    <g id="seat-passenger">
      <rect x="252" y="172" width="56" height="68" rx="14" fill="var(--seat)" class="seat-soft"/>
      <rect x="250" y="238" width="60" height="72" rx="16" fill="var(--seat)" class="seat-soft"/>
      <rect x="254" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".12"/>
      <rect x="297" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".12"/>
      <path d="M252 238 H308" stroke="#000" stroke-opacity=".14" stroke-width="1.2"/>
      <path d="M280 244 L280 304" stroke="#fff" stroke-opacity=".12" stroke-dasharray="3 5"/>
      <rect x="265" y="306" width="30" height="22" rx="8" fill="var(--seat-head)" class="seat-head"/>
    </g>

    <rect x="88" y="362" width="224" height="62" rx="16" fill="var(--seat)"/>
    <rect x="86" y="418" width="228" height="34" rx="12" fill="var(--seat)"/>
    <rect x="104" y="446" width="40" height="22" rx="8" fill="var(--seat-head)"/>
    <rect x="256" y="446" width="40" height="22" rx="8" fill="var(--seat-head)"/>
    <path d="M148 366 L148 426" stroke="#fff" stroke-opacity=".08" stroke-width="1"/>
    <path d="M252 366 L252 426" stroke="#fff" stroke-opacity=".08" stroke-width="1"/>`;
}

function doors() {
  return `
    <rect x="48" y="158" width="26" height="266" rx="13" fill="var(--door)" stroke="#000" stroke-opacity=".12"/>
    <rect x="326" y="158" width="26" height="266" rx="13" fill="var(--door)" stroke="#000" stroke-opacity=".12"/>
    <rect x="48" y="158" width="26" height="266" rx="13" fill="url(#quilt)"/>
    <rect x="326" y="158" width="26" height="266" rx="13" fill="url(#quilt)"/>
    <rect x="52" y="300" width="18" height="46" rx="6" fill="var(--console2)"/>
    <rect x="330" y="300" width="18" height="46" rx="6" fill="var(--console2)"/>
    <circle cx="61" cy="382" r="8" fill="#0d0f13" stroke="#fff" stroke-opacity=".15"/>
    <circle cx="339" cy="382" r="8" fill="#0d0f13" stroke="#fff" stroke-opacity=".15"/>
    <circle cx="61" cy="382" r="2.4" fill="#9aa3af" fill-opacity=".5"/>
    <circle cx="339" cy="382" r="2.4" fill="#9aa3af" fill-opacity=".5"/>`;
}

function airLayer() {
  const path = (d, cls) =>
    `<path class="air-path ${cls}" d="${d}" fill="none" stroke="var(--air)" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 10"/>`;
  return `
    <g id="air-layer">
      ${path("M200 150 Q148 236 120 300", "air-face")}
      ${path("M200 150 Q252 236 280 300", "air-face")}
      ${path("M200 150 Q160 166 124 174", "air-feet")}
      ${path("M200 150 Q240 166 276 174", "air-feet")}
      ${path("M190 148 Q160 110 122 92", "air-glass")}
      ${path("M200 148 L200 64", "air-glass")}
      ${path("M210 148 Q240 110 278 92", "air-glass")}
    </g>`;
}

function ambient() {
  return `
    <path id="ambient" d="M66 152 Q200 144 334 152" fill="none" stroke="var(--air)" stroke-width="2" stroke-opacity=".75"/>
    <path id="ambient-glow" d="M66 152 Q200 144 334 152" fill="none" stroke="var(--air)" stroke-width="8" stroke-opacity=".15" filter="url(#glow)"/>`;
}


function parseCubic(d) {
  const m = d.match(/M\s*([-\d.]+)\s+([-\d.]+)\s+C\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/);
  if (!m) return null;
  const [, x0, y0, c1x, c1y, c2x, c2y, x1, y1] = m.map(Number);
  return { x0, y0, c1x, c1y, c2x, c2y, x1, y1 };
}

function wiggle(d, ax, ay, bx, by) {
  const p = parseCubic(d);
  if (!p) return d;
  return `M${p.x0} ${p.y0} C${p.c1x + ax} ${p.c1y + ay} ${p.c2x + bx} ${p.c2y + by} ${p.x1} ${p.y1}`;
}

function ribbonPath(d, width) {
  const p = parseCubic(d);
  if (!p) return "";
  const { x0, y0, c1x, c1y, c2x, c2y, x1, y1 } = p;
  const N = 26;
  const left = [];
  const right = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const mt = 1 - t;
    const x = mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x1;
    const y = mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y1;
    const dx = 3 * mt * mt * (c1x - x0) + 6 * mt * t * (c2x - c1x) + 3 * t * t * (x1 - c2x);
    const dy = 3 * mt * mt * (c1y - y0) + 6 * mt * t * (c2y - c1y) + 3 * t * t * (y1 - c2y);
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w = (width / 2) * Math.pow(Math.sin(Math.PI * t), 0.72);
    left.push([x + nx * w, y + ny * w]);
    right.push([x - nx * w, y - ny * w]);
  }
  const pts = left.concat(right.reverse());
  return "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L") + " Z";
}

function plume(d, id, ex, ey, haloRx, grad, sx = 500, sy = 356, width = 112, clean = false) {
  const midX = (sx + ex) / 2;
  const midY = (sy + ey) / 2;
  return `
    <path class="air-ribbon outer" d="${ribbonPath(d, width)}" fill="url(#${grad})"/>
    <path class="air-ribbon body" d="${ribbonPath(d, width * 0.57)}" fill="url(#${grad})"/>
    <path class="air-ribbon core" d="${ribbonPath(d, width * 0.25)}" fill="url(#${grad})"/>
    <path class="air-ribbon wisp" d="${ribbonPath(wiggle(d, -34, -30, -18, 26), width * 0.21)}" fill="url(#${grad})"/>
    <path class="air-ribbon wisp" d="${ribbonPath(wiggle(d, 34, 24, -26, -30), width * 0.17)}" fill="url(#${grad})"/>
    <path class="air-ribbon wisp" d="${ribbonPath(wiggle(d, 10, -40, 36, 12), width * 0.12)}" fill="url(#${grad})"/>
    ${clean ? "" : `<ellipse class="air-mist-puff" cx="${sx}" cy="${sy}" rx="52" ry="14"/>`}
    <ellipse class="air-mist-puff mid" cx="${midX}" cy="${midY}" rx="40" ry="22"/>
    <ellipse class="air-halo" cx="${ex}" cy="${ey}" rx="${haloRx}" ry="18"/>
  `;
}

function photoCabin(car) {
  return `
  <div class="photo-cabin">
    <img class="cabin-fill" src="${car.photo}" alt="" aria-hidden="true" draggable="false" decoding="async">
    <img class="cabin-photo" src="${car.photo}" alt="Салон ${car.name}" draggable="false" decoding="async">
    <div class="photo-vignette" aria-hidden="true"></div>
    <svg class="photo-air" viewBox="0 0 1000 1250" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <filter id="airMist" x="-50%" y="-50%" width="200%" height="200%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="6" result="noise"/>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="28" xChannelSelector="R" yChannelSelector="G"/>
          <feGaussianBlur stdDeviation="6"/>
        </filter>
        <filter id="airSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
        <filter id="airBlur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="6"/></filter>
        <filter id="airParticle" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="1"/></filter>

        <linearGradient id="gFaceL" gradientUnits="userSpaceOnUse" x1="500" y1="362" x2="330" y2="548">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gFaceR" gradientUnits="userSpaceOnUse" x1="500" y1="362" x2="670" y2="548">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gFeetL" gradientUnits="userSpaceOnUse" x1="280" y1="500" x2="370" y2="880">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gFeetR" gradientUnits="userSpaceOnUse" x1="720" y1="500" x2="630" y2="880">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gGlassL" gradientUnits="userSpaceOnUse" x1="220" y1="60" x2="390" y2="330">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gGlassC" gradientUnits="userSpaceOnUse" x1="500" y1="50" x2="500" y2="340">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gGlassR" gradientUnits="userSpaceOnUse" x1="780" y1="60" x2="610" y2="330">
          <stop offset="0" stop-color="var(--air)" stop-opacity="0"/>
          <stop offset=".16" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset=".82" stop-color="var(--air)" stop-opacity=".9"/>
          <stop offset="1" stop-color="var(--air)" stop-opacity="0"/>
        </linearGradient>

        <path id="airFaceL" d="M500 362 C450 430 390 490 330 548"/>
        <path id="airFaceR" d="M500 362 C550 430 610 490 670 548"/>
        <path id="airFeetL" d="M280 500 C300 650 330 780 370 880"/>
        <path id="airFeetR" d="M720 500 C700 650 670 780 630 880"/>
        <path id="airGlassL" d="M220 60 C270 145 330 240 390 330"/>
        <path id="airGlassC" d="M500 50 C500 150 500 250 500 340"/>
        <path id="airGlassR" d="M780 60 C730 145 670 240 610 330"/>
      </defs>
      <g class="air-path air-face">
        ${plume("M500 362 C450 430 390 490 330 548", "airFaceL", 330, 548, 30, "gFaceL")}
        ${plume("M500 362 C550 430 610 490 670 548", "airFaceR", 670, 548, 30, "gFaceR")}
      </g>
      <g class="air-path air-feet">
        ${plume("M280 500 C300 650 330 780 370 880", "airFeetL", 370, 880, 38, "gFeetL", 280, 500)}
        ${plume("M720 500 C700 650 670 780 630 880", "airFeetR", 630, 880, 38, "gFeetR", 720, 500)}
      </g>
      <g class="air-path air-glass">
        ${plume("M220 60 C270 145 330 240 390 330", "airGlassL", 390, 330, 40, "gGlassL", 220, 60, 160)}
        ${plume("M500 50 C500 150 500 250 500 340", "airGlassC", 500, 340, 50, "gGlassC", 500, 50, 160)}
        ${plume("M780 60 C730 145 670 240 610 330", "airGlassR", 610, 330, 40, "gGlassR", 780, 60, 160)}
      </g>
    </svg>
    <canvas class="air-canvas" id="airCanvas" aria-hidden="true"></canvas>
    <div class="air-icons" id="airIcons" aria-hidden="true"></div>
    <div class="photo-screen" aria-hidden="true">
      <img class="screen-app" alt="" draggable="false" decoding="async">
    </div>
    <div class="cluster-screen" aria-hidden="true">
      <img class="cluster-app" src="./assets/display.png" alt="" draggable="false" decoding="async">
    </div>
    <div class="seat-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24"><use href="#i-flame"/></svg>
    </div>
  </div>`;
}

export function buildCabin(carId, scheme = "light") {
  const car = getCar(carId);
  const pal = car.palette[scheme] || car.palette.light;
  if (car.photo) return photoCabin(car);
  if (car.id === "dongfeng_box") return boxCabin(pal);
  const generic = car.id === "generic";
  const dash = generic ? dashGeneric() : dashBox();
  return `
  <svg class="cabin-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMidYMid meet"
       style="${paletteVars(pal)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${defs()}
    ${body()}
    ${windshield()}
    ${dash}
    ${consoleBox()}
    ${seats()}
    ${doors()}
    ${ambient()}
    ${airLayer()}
  </svg>`;
}

function dashGeneric() {
  return `
    <rect x="62" y="100" width="276" height="50" rx="14" fill="var(--dash)" stroke="#000" stroke-opacity=".2"/>
    <rect x="62" y="100" width="276" height="12" rx="6" fill="var(--dash2)"/>
    <g id="screen">
      <rect x="132" y="106" width="136" height="40" rx="6" fill="var(--screen)" stroke="#fff" stroke-opacity=".16"/>
      <text class="screen-temp" x="200" y="130" text-anchor="middle" font-size="17" font-weight="700" fill="#f3f7fc">23.5°</text>
      <circle class="screen-dot" cx="260" cy="112" r="2.6" fill="var(--accent)"/>
    </g>
    <circle cx="86" cy="164" r="29" fill="none" stroke="var(--wheel)" stroke-width="8"/>
    <line x1="57" y1="164" x2="115" y2="164" stroke="var(--wheel)" stroke-width="6"/>
    <circle cx="86" cy="164" r="8" fill="var(--wheelHub)"/>
    <g id="physical-climate">
      <rect x="108" y="150" width="184" height="16" rx="8" fill="#111318" stroke="#fff" stroke-opacity=".10"/>
      <circle cx="140" cy="158" r="5" fill="#3b4048" stroke="#fff" stroke-opacity=".25"/>
      <circle cx="180" cy="158" r="5" fill="#3b4048" stroke="#fff" stroke-opacity=".25"/>
      <circle cx="220" cy="158" r="5" fill="#3b4048" stroke="#fff" stroke-opacity=".25"/>
      <rect x="246" y="153" width="12" height="10" rx="3" fill="#3b4048"/>
      <rect x="264" y="153" width="12" height="10" rx="3" fill="#3b4048"/>
    </g>`;
}

export function carNote(carId) {
  return getCar(carId).note;
}
