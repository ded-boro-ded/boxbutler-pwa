/**
 * Синяя светящаяся визуализация обдува: ленты + частицы.
 * Рисуется поверх фотографии салона на canvas; без кадровой анимации,
 * поэтому не мерцает. Координаты потоков — в долях фотографии.
 */

const TAU = Math.PI * 2;

const STREAMS = {
  face: [
    { from: [0.47, 0.455], to: [0.34, 0.575], bend: -0.085, sway: 0.020, phase: 0.0, seed: 11 },
    { from: [0.53, 0.455], to: [0.66, 0.575], bend: 0.085, sway: 0.020, phase: 1.7, seed: 23 },
    { from: [0.105, 0.425], to: [0.245, 0.545], bend: -0.050, sway: 0.017, phase: 3.2, seed: 37 },
    { from: [0.895, 0.425], to: [0.755, 0.545], bend: 0.050, sway: 0.017, phase: 4.6, seed: 41 },
  ],
  feet: [
    { from: [0.405, 0.505], to: [0.285, 0.675], bend: -0.105, sway: 0.024, phase: 0.6, seed: 53 },
    { from: [0.595, 0.505], to: [0.715, 0.675], bend: 0.105, sway: 0.024, phase: 2.3, seed: 67 },
  ],
  glass: [
    { from: [0.500, 0.410], to: [0.500, 0.345], bend: 0.010, sway: 0.010, phase: 1.1, seed: 71, volume: 1.75 },
    { from: [0.380, 0.410], to: [0.290, 0.350], bend: -0.040, sway: 0.014, phase: 2.7, seed: 83, volume: 1.75 },
    { from: [0.620, 0.410], to: [0.710, 0.350], bend: 0.040, sway: 0.014, phase: 4.0, seed: 97, volume: 1.75 },
  ],
};

const MODE_STREAMS = {
  face: ["face"],
  feet: ["feet"],
  glass: ["glass"],
  face_feet: ["face", "feet"],
  feet_glass: ["feet", "glass"],
};

const OFFICIAL = {
  face: Array.from({ length: 100 }, (_, i) => {
    const img = new Image();
    img.src = `assets/official/face/${String(i).padStart(3, "0")}.jpg`;
    return img;
  }),
  feet: Array.from({ length: 100 }, (_, i) => {
    const img = new Image();
    img.src = `assets/official/feet/${String(i).padStart(3, "0")}.jpg`;
    return img;
  }),
};

function rnd(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function pointOnStream(stream, s, t, offset) {
  const [fx, fy] = stream.from;
  const [tx, ty] = stream.to;
  const dx = tx - fx;
  const dy = ty - fy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const wave = Math.sin(s * Math.PI)
    * Math.sin(t * 0.95 + stream.phase + offset * 180)
    * stream.sway;
  const ripple = Math.sin(s * Math.PI * 2 + t * 1.3 + stream.phase) * stream.sway * 0.28;
  const bend = stream.bend + wave + ripple;
  const cx = (fx + tx) / 2 + nx * bend;
  const cy = (fy + ty) / 2 + ny * bend;
  const u = 1 - s;
  const x = u * u * fx + 2 * u * s * cx + s * s * tx + nx * offset;
  const y = u * u * fy + 2 * u * s * cy + s * s * ty + ny * offset;
  return [x, y];
}

function gradient(ctx, x1, y1, x2, y2, stops) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

function drawRibbon(ctx, W, H, stream, t, lane, intensity) {
  const offset = lane * 0.0065;
  const at = (s) => pointOnStream(stream, s, t, offset);

  const makePath = () => {
    ctx.beginPath();
    for (let i = 0; i <= 30; i += 1) {
      const [x, y] = at(i / 30);
      if (i === 0) ctx.moveTo(x * W, y * H);
      else ctx.lineTo(x * W, y * H);
    }
  };

  const volume = stream.volume || 1;
  const a = Math.min(1, 0.55 + 0.45 * intensity);
  const fx = stream.from[0] * W;
  const fy = stream.from[1] * H;
  const tx = stream.to[0] * W;
  const ty = stream.to[1] * H;

  const cyan = gradient(ctx, fx, fy, tx, ty, [
    [0, "rgba(30,170,255,0)"],
    [0.1, `rgba(36,190,255,${0.50 * a})`],
    [0.52, `rgba(95,230,255,${0.92 * a})`],
    [0.88, `rgba(36,190,255,${0.42 * a})`],
    [1, "rgba(30,170,255,0)"],
  ]);
  const white = gradient(ctx, fx, fy, tx, ty, [
    [0, "rgba(225,252,255,0)"],
    [0.12, `rgba(225,252,255,${0.40 * a})`],
    [0.5, `rgba(245,254,255,${0.75 * a})`],
    [0.88, `rgba(225,252,255,${0.35 * a})`],
    [1, "rgba(225,252,255,0)"],
  ]);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  makePath();
  ctx.lineWidth = W * 0.031 * volume;
  ctx.strokeStyle = cyan;
  ctx.globalAlpha = 0.28;
  ctx.stroke();

  makePath();
  ctx.lineWidth = W * 0.0125 * volume;
  ctx.strokeStyle = cyan;
  ctx.globalAlpha = 0.70;
  ctx.stroke();

  makePath();
  ctx.lineWidth = W * 0.0042 * volume;
  ctx.strokeStyle = white;
  ctx.globalAlpha = 0.86;
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, W, H, stream, t, intensity, fan) {
  const count = 12;
  const speed = 0.13 + fan * 0.018;
  for (let i = 0; i < count; i += 1) {
    const seed = stream.seed * 31 + i * 7.3;
    const u = ((t * speed + rnd(seed)) % 1 + 1) % 1;
    const offset = (rnd(seed + 2) - 0.5) * 0.030;
    const [x, y] = pointOnStream(stream, u, t, offset);
    const pulse = 0.58 + 0.20 * Math.sin(t * 2.2 + seed);
    const r = (1.2 + rnd(seed + 5) * 2.0) * (W / 719) * (0.75 + 0.55 * fan);
    const alpha = Math.max(0, Math.min(1, pulse * intensity));

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = alpha * 0.30;
    ctx.fillStyle = "#3ccfff";
    ctx.beginPath();
    ctx.arc(x * W, y * H, r * 3.4, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#e9fbff";
    ctx.beginPath();
    ctx.arc(x * W, y * H, r, 0, TAU);
    ctx.fill();
  }
}

/**
 * Отрисовать визуализацию. state: { power, fan, mode }.
 * now — performance.now() в миллисекундах.
 */
export function drawAirGlow(ctx, canvas, state, now) {
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!state || !state.power || !(Number(state.fan) > 0)) return;

  const mode = state.mode === "face_glass" ? "feet_glass" : (state.mode || "face_feet");
  const frame = ((Math.floor(now / 50) % 100) + 100) % 100;
  const needFace = mode === "face" || mode === "face_feet";
  const needFeet = mode === "feet" || mode === "face_feet" || mode === "feet_glass";
  const needGlass = mode === "glass" || mode === "feet_glass";

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 1;

  // Потоки «лицо + боковые» и «ноги» — реальные синие кадры из GIF.
  const drawOfficial = (set) => {
    const img = OFFICIAL[set][frame];
    if (!img || !img.complete || !img.naturalWidth) return;
    // Лицо поднимаем к торпедо/лицу, ноги опускаем чуть ниже.
    const dest = set === "face"
      ? { y: 0.4424, h: 0.1516 }
      : { y: 0.2853, h: 0.4424 };
    ctx.save();
    // Центральный планшет не перекрываем: вырез в области экрана.
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(W * 0.39, H * 0.39, W * 0.27, H * 0.11);
    ctx.clip("evenodd");
    ctx.drawImage(img, 0, H * dest.y, W, H * dest.h);
    ctx.restore();
  };
  if (needFace) drawOfficial("face");
  if (needFeet) drawOfficial("feet");

  // Стекло собираем из тех же кадров, что и «Ноги», но разворачиваем вверх:
  // поток идёт от дефлекторов вверх по лобовому стеклу.
  const drawGlassOfficial = () => {
    const img = OFFICIAL.feet[frame];
    if (!img || !img.complete || !img.naturalWidth) return false;
    const sx = img.naturalWidth * 0.04;
    const sy = img.naturalHeight * 0.70;
    const sw = img.naturalWidth * 0.92;
    const sh = img.naturalHeight * 0.28;
    const dx = W * 0.12;
    const dy = H * 0.330;
    const dw = W * 0.76;
    const dh = H * 0.085;
    ctx.save();
    ctx.beginPath();
    ctx.rect(dx, dy, dw, dh);
    ctx.clip();
    ctx.translate(0, dy + dh);
    ctx.scale(1, -1);
    // На светлом стекле кадры «Ног» бледные — усиливаем их.
    ctx.filter = "brightness(1.8) contrast(1.2) saturate(1.15)";
    // Левую и правую половины сдвигаем к центру, оставляя зазор между ними.
    const shift = W * 0.06;
    ctx.drawImage(img, sx, sy, sw / 2, sh, dx + shift, 0, dw / 2, dh);
    ctx.drawImage(img, sx + sw / 2, sy, sw / 2, sh, dx + dw / 2 - shift, 0, dw / 2, dh);
    ctx.drawImage(img, sx, sy, sw / 2, sh, dx + shift, 0, dw / 2, dh);
    ctx.drawImage(img, sx + sw / 2, sy, sw / 2, sh, dx + dw / 2 - shift, 0, dw / 2, dh);
    ctx.restore();
    return true;
  };

  // Запасной вариант, если официальные кадры ещё не загрузились.
  if (needGlass) {
    if (!drawGlassOfficial()) {
      const fan = Math.max(0, Math.min(1, Number(state.fan) / 8));
      const intensity = 0.70 + 0.30 * fan;
      const t = now / 1000;
      for (const stream of STREAMS.glass) {
        const lanes = stream.volume ? [-1, 0, 1] : [-1, 1];
        for (const lane of lanes) drawRibbon(ctx, W, H, stream, t, lane, intensity);
        drawParticles(ctx, W, H, stream, t, intensity, fan);
      }
    }
  }
  ctx.restore();
}
