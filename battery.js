/**
 * Батареи: 12 В АКБ и высоковольтная. Модель, парсер источников,
 * симулятор и HTTP-мост. Без DOM — тестируется в Node.
 */

export const LV_MIN = 11.5;
export const LV_MAX = 13.5;
export const LV_LOW = 12.2;
export const LV_CRIT = 11.9;
export const HV_LOW = 20;
export const HV_CRIT = 10;

export function defaultBattery() {
  return {
    lv: 12.52,
    hv: 74,
    capacity: 42.3,
    remaining: 31.3,
    charging: false,
    ts: Date.now(),
    source: "sim",
  };
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Приводит ответ моста/плагина к внутреннему виду. Бросает Error на мусоре.
 * Поддерживает разные имена полей, чтобы мост было проще писать.
 */
export function parseBattery(raw, source = "http") {
  if (!raw || typeof raw !== "object") throw new Error("Пустой ответ источника батареи");
  const lvRaw = raw.lv ?? raw.lv_voltage ?? raw.voltage12v ?? raw.voltage_12v ?? raw.aux;
  const hvRaw = raw.hv ?? raw.soc ?? raw.hv_soc ?? raw.hv_percent ?? raw.level;
  const capRaw = raw.capacity ?? raw.capacity_kwh ?? raw.hv_capacity_kwh;
  const remRaw = raw.remaining ?? raw.remaining_kwh ?? raw.hv_remaining_kwh;

  const lv = num(lvRaw);
  const hv = num(hvRaw);
  const capacity = num(capRaw);
  const remaining = num(remRaw);

  if (lv === null && hv === null) throw new Error("В ответе нет ни 12 В, ни заряда ВВ");
  if (lv !== null && (lv < 0 || lv > 20)) throw new Error("Напряжение 12 В вне диапазона");
  if (hv !== null && (hv < 0 || hv > 100)) throw new Error("Заряд ВВ вне 0…100 %");

  let hvValue = hv;
  let cap = capacity && capacity > 0 && capacity < 200 ? capacity : null;
  let rem = remaining && remaining >= 0 ? remaining : null;
  if (hvValue === null && rem !== null && cap) hvValue = (rem / cap) * 100;
  if (rem === null && hvValue !== null && cap) rem = (hvValue / 100) * cap;
  if (hvValue !== null && rem !== null && cap && rem > cap) throw new Error("Остаток больше ёмкости");

  return {
    lv: lv === null ? null : Math.round(lv * 100) / 100,
    hv: hvValue === null ? null : Math.round(hvValue * 10) / 10,
    capacity: cap,
    remaining: rem === null ? null : Math.round(rem * 10) / 10,
    charging: Boolean(raw.charging ?? raw.is_charging),
    ts: Number(raw.ts) || Date.now(),
    source,
    error: null,
  };
}

export function batteryWarnings(b) {
  const out = [];
  if (!b) return out;
  if (b.lv !== null && b.lv < LV_CRIT) out.push({ level: "crit", text: `АКБ 12 В: ${b.lv.toFixed(2)} В — критично` });
  else if (b.lv !== null && b.lv < LV_LOW) out.push({ level: "warn", text: `АКБ 12 В: ${b.lv.toFixed(2)} В — низко` });
  if (b.hv !== null && b.hv < HV_CRIT) out.push({ level: "crit", text: `ВВ-батарея: ${Math.round(b.hv)}% — критично` });
  else if (b.hv !== null && b.hv < HV_LOW) out.push({ level: "warn", text: `ВВ-батарея: ${Math.round(b.hv)}% — низко` });
  return out;
}

export function batteryLine(b) {
  if (!b) return "";
  const lv = b.lv === null ? "—" : `${b.lv.toFixed(2)} В`;
  const hv = b.hv === null ? "—" : `${Math.round(b.hv)}%`;
  const rem = b.remaining !== null && b.capacity
    ? ` · ${b.remaining.toFixed(1)} из ${b.capacity.toFixed(1)} кВт·ч`
    : "";
  const charging = b.charging ? " · зарядка" : "";
  return `🔋 ВВ-батарея ${hv}${rem}${charging}\n🔌 АКБ 12 В: ${lv}`;
}

export function lvState(b) {
  if (!b || b.lv === null) return { text: "нет данных", tone: "muted" };
  if (b.lv < LV_CRIT) return { text: "критично", tone: "crit" };
  if (b.lv < LV_LOW) return { text: "низко", tone: "warn" };
  return { text: "норма", tone: "ok" };
}

export function hvState(b) {
  if (!b || b.hv === null) return { text: "нет данных", tone: "muted" };
  if (b.hv < HV_CRIT) return { text: "критично", tone: "crit" };
  if (b.hv < HV_LOW) return { text: "низко", tone: "warn" };
  return { text: b.remaining !== null && b.capacity ? `${b.remaining.toFixed(1)} / ${b.capacity.toFixed(1)} кВт·ч` : "норма", tone: "ok" };
}

/** Симулятор: ВВ разряжается от климата, 12 В следует за нагрузкой. */
export class BatterySimulator {
  constructor(seed = {}) {
    this.b = { ...defaultBattery(), ...seed };
    this.t = 0;
  }

  snapshot() {
    return { ...this.b, ts: Date.now(), source: "sim", error: null };
  }

  tick(dt, climate) {
    this.t += dt;
    const b = this.b;
    if (b.charging) {
      b.hv = Math.min(100, b.hv + dt * 0.0005);
      b.lv = 13.35;
    } else {
      const drain = climate && climate.power ? 0.00042 : 0.00006;
      b.hv = Math.max(0, b.hv - dt * drain);
      const base = climate && climate.power ? 13.02 : 12.56;
      b.lv = base + Math.sin(this.t * 0.35) * 0.03 + Math.sin(this.t * 1.7) * 0.008;
      if (b.hv < 8) b.lv = Math.min(b.lv, 11.78);
      b.lv = Math.max(10.9, Math.min(13.1, b.lv));
    }
    b.remaining = (b.hv / 100) * b.capacity;
    b.ts = Date.now();
    return this.snapshot();
  }
}

/** HTTP-мост: отдаёт JSON с CORS. */
export async function fetchHttpBattery(url, fetchImpl = fetch, timeoutMs = 6000) {
  const clean = String(url || "").trim();
  if (!clean) throw new Error("URL моста не задан");

  // В нативной оболочке CapacitorHttp обходит CORS и mixed content,
  // поэтому мост можно держать на http://127.0.0.1 или в локальной сети.
  const capHttp =
    typeof window !== "undefined" && window.Capacitor && window.Capacitor.Plugins
      ? window.Capacitor.Plugins.CapacitorHttp
      : null;
  if (capHttp && typeof capHttp.get === "function" && fetchImpl === fetch) {
    const res = await capHttp.get({ url: clean, connectTimeout: timeoutMs, readTimeout: timeoutMs });
    if (res.status && res.status >= 400) throw new Error(`Мост ответил ${res.status}`);
    const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
    return parseBattery(data, "http");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(clean, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`Мост ответил ${res.status}`);
    const data = await res.json();
    return parseBattery(data, "http");
  } finally {
    clearTimeout(timer);
  }
}

/** Нативный плагин Capacitor (если установлен). */
export async function readNativeBattery() {
  const plugin = typeof window !== "undefined" && window.Capacitor && window.Capacitor.Plugins
    ? window.Capacitor.Plugins.CarBattery
    : null;
  if (!plugin || typeof plugin.get !== "function") return null;
  const data = await plugin.get();
  return parseBattery(data, "native");
}
