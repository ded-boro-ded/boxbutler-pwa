import {
  AIRFLOWS,
  AIRFLOW_LABEL,
  MAX_FAN,
  MAX_TARGET,
  MIN_TARGET,
  applyCommand,
  defaultState,
  fmtTemp,
  airFlowTone,
  quickModeFlags,
  remainingAutoOff,
  stepState,
} from "./climate.js";
import {
  RELAY_BOT_INVALID,
  RELAY_CHARGES_COMMAND,
  RELAY_CHAT_EMPTY,
  RELAY_CHAT_INVALID,
  RELAY_SCREEN_COMMAND,
  RELAY_START_COMMAND,
  RELAY_STATUS_COMMAND,
  RELAY_STOP_COMMAND,
  RELAY_TRIPS_COMMAND,
  RELAY_TARGET_EMPTY_HINT,
  RELAY_THREAD_INVALID,
  RELAY_TOKEN_EMPTY,
  RELAY_TOKEN_INVALID,
  classifyRelayCommandReply,
  normalizeBotUsername,
  normalizeRelayChat,
  normalizeRelayThread,
  looksLikeRelayChargesText,
  parseRelayChargesText,
  parseRelayStatusText,
  parseRelayTempText,
  parseRelayTripsText,
  relayChannelCommand,
  relayCommandsFor,
  relayIsSettingCommand,
  relayOnMinutes,
  relayStatusConfirms,
  relayTargetLabel,
  relayTokenLooksValid,
  relayVerifyFields,
  tgrelayFindTargets,
  tgrelayDeleteMessage,
  tgrelayDownloadFile,
  tgrelayPollUpdates,
  tgrelaySendMessage,
  telegramMessageTime,
  withBotMention,
} from "./tgrelay.js";
import { RelayOutbox, RelayStatusRetry, isTransientStatusError } from "./relay-queue.js";
import { createLocalRevision, createStatusSettleGate, statusReplyMatchesRequest } from "./state-revision.js";
import { statusFreshness } from "./status-freshness.js";
import { BOT_LOG_LIMIT, appendBotLog, formatBotLogTime, parseBotLog } from "./bot-log.js";
import { CARS, buildCabin, getCar, getPalette } from "./cars.js";
import { drawAirGlow } from "./airglow.js";
import { APP_VERSION, BUILD_CODE, BUILD_DATE, VERSION_HISTORY } from "./version.js";
import {
  BatterySimulator,
  batteryWarnings,
  defaultBattery,
  fetchHttpBattery,
  hvState,
  lvState,
  readNativeBattery,
} from "./battery.js";
import {
  CHARGE_DEFAULT_CAPACITY_KWH,
  CHARGE_DEFAULT_LOSS_PCT,
  chargeEnergyEstimate,
  chargeFactForSave,
  chargeGridEnergyEstimate,
  chargeHistory,
  chargeLearnedLossPct,
  chargeLossPctEstimate,
  normalizeChargeBook,
  observeCharge,
} from "./charging.js";
import {
  STATION_SEARCH_RADIUS_M,
  autoOperatorPlan,
  chargeMinuteCost,
  chargeSessionDurationMs,
  formatChargeDuration,
  nearbyStations,
  normalizeStation,
  normalizeStationCatalog,
  pickAutoStation,
  stationTariffAdvice,
} from "./charging-stations.js";
import { TelegramBot, createNativeFetch, maskToken, normalizeBotName, verifyBot } from "./bot.js";
import {
  LINK_CHECK_MIN_DFBOX_APP,
  LINK_CHECK_MIN_FIRMWARE,
  buildLinkCheck,
  linkClockText,
  looksLikeIpReply,
  parseFirmwareVersion,
} from "./link-check.js";
import {
  ALARM_DEFAULT_ARRIVAL,
  ALARM_DEFAULT_TRAVEL_MIN,
  ALARM_REQUEST_TIMEOUT_MS,
  alarmArrivalInfo,
  alarmCommandText,
  alarmErrorText,
  alarmHeatingText,
  alarmStartPreview,
  alarmSummaryText,
  buildAlarmDelete,
  buildAlarmToggle,
  buildAlarmUpsert,
  daysForMask,
  formatAlarmTime,
  maskDaysText,
  normalizeAlarm,
  normalizeAlarmList,
  normalizeAlarmStore,
  parseAlarmsReply,
  reconcileAlarmStore,
  retireLegacySchedules as retireLegacyScheduleList,
} from "./dfbox-alarms.js";
import "./quick-actions.js";

/* ------------------------------------------------------------------ helpers */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

const K = {
  car: "butler.car",
  theme: "butler.theme",
  token: "butler.token",
  botName: "butler.botName",
  remember: "butler.remember",
  chats: "butler.chats",
  climate: "butler.climate",
  hint: "butler.hint.seen",
  batSource: "butler.bat.source",
  autoOff: "butler.autoOff",
  remind: "butler.remind",
  batUrl: "butler.bat.url",
  deviceStart: "butler.device.start",
  deviceStop: "butler.device.stop",
  deviceStatus: "butler.device.status",
  deviceUser: "butler.device.user",
  devicePass: "butler.device.pass",
  tgRelayEnabled: "butler.tgrelay.enabled",
  tgRelayToken: "butler.tgrelay.token",
  tgRelayChat: "butler.tgrelay.chat",
  tgRelayThread: "butler.tgrelay.thread",
  tgRelayBot: "butler.tgrelay.bot",
  relayOffset: "butler.relay.offset",
  relayObservedAt: "butler.relay.observedAt",
  guScreen: "butler.guScreen",
  guScreenAt: "butler.guScreenAt",
  guScreenAuto: "butler.guScreen.auto",
  alarms: "butler.dfbox.alarms",
  onboarding: "butler.onboarding",
  schedules: "butler.schedules",
  calib: "butler.calib",
  cluster: "butler.cluster",
  seat: "butler.seat",
  comfortHeat: "butler.comfort.heat",
  comfortCool: "butler.comfort.cool",
  comfortAuto: "butler.comfort.auto",
  comfortAlert: "butler.comfort.alert",
  targetNotify: "butler.targetNotify",
  airStyle: "butler.airStyle",
  location: "butler.location",
  trips: "butler.relay.trips",
  tripsArchive: "butler.relay.trips.archive",
  charges: "butler.charges",
  chargesServer: "butler.charges.server",
  chargesClearedAt: "butler.charges.clearedAt",
  chargeCostEnabled: "butler.chargeCost.enabled",
  chargeCostPrice: "butler.chargeCost.price",
  chargeTariffs: "butler.chargeCost.tariffs",
  chargeFacts: "butler.chargeFacts",
  chargePlaces: "butler.chargePlaces",
  chargeTotalsPeriod: "butler.chargeTotalsPeriod",
  botLog: "butler.botlog",
};

// Калибровка экрана приборки (машинка на маленьком экране), перенесённая из
// рабочего Butler пользователя: заводская ставила экран уже и левее.
const DEFAULT_CLUSTER_CALIB = {
  left: 22.25,
  top: 43.7,
  width: 9.371614111988663,
  height: 3.4027884573292155,
};

const HEAT = ["#ffd8b0", "#ffae63", "#f07a1a"];
const FLOW_SHORT = { face: "Лицо", feet: "Ноги", glass: "Стекло", feet_glass: "Ноги+стекло", face_feet: "Лицо+ноги" };
const VENT = ["#cde9ff", "#7fc3ff", "#2e86e0"];
const DEMO = new URLSearchParams(location.search).has("demo");
const nativeFetch = createNativeFetch();

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* приватный режим */
  }
}

function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function chargePriceValue(raw) {
  const text = String(raw === null || raw === undefined ? "" : raw).trim().replace(",", ".");
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function normalizeChargeTariffs(raw) {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").trim().slice(0, 120);
    const name = String(item.name || "").trim().slice(0, 80);
    const price = chargePriceValue(item.price);
    if (!id || !name || price === null || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, price, unit: item.unit === "min" ? "min" : "kwh" });
  }
  return out;
}

function newChargeTariffId(used) {
  let id = "";
  do {
    id = `tariff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  } while (used.has(id));
  return id;
}

function normalizeChargeFacts(raw) {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    const startedAt = Number(key);
    if (!Number.isSafeInteger(startedAt) || startedAt <= 0) continue;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const fact = {};
    const tariffId = String(item.tariffId || "").trim().slice(0, 120);
    if (tariffId) fact.tariffId = tariffId;
    const kwhText = String(item.kwh === null || item.kwh === undefined ? "" : item.kwh).trim();
    const kwh = Number(kwhText.replace(",", "."));
    if (kwhText !== "" && Number.isFinite(kwh) && kwh > 0) fact.kwh = kwh;
    const amountText = String(item.amount === null || item.amount === undefined ? "" : item.amount).trim();
    const amount = Number(amountText.replace(",", "."));
    if (amountText !== "" && Number.isFinite(amount) && amount >= 0) fact.amount = amount;
    if (fact.tariffId && item.auto === true) fact.auto = true;
    if (Object.keys(fact).length) out[String(startedAt)] = fact;
  }
  return out;
}

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  const big = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
  return [parseInt(big.slice(0, 2), 16), parseInt(big.slice(2, 4), 16), parseInt(big.slice(4, 6), 16)];
}

function mix(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const to = (v) => Math.round(v).toString(16).padStart(2, "0");
  return `#${to(r1 + (r2 - r1) * k)}${to(g1 + (g2 - g1) * k)}${to(b1 + (b2 - b1) * k)}`;
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function randomCode() {
  const buf = new Uint32Array(1);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
  else buf[0] = Math.floor(Math.random() * 1e9);
  return String(buf[0] % 1000000).padStart(6, "0");
}


/* ------------------------------------------------------------------ storage */
const tokenStore = {
  get() {
    return localStorage.getItem(K.token) || sessionStorage.getItem(K.token) || "";
  },
  isRemembered() {
    return Boolean(localStorage.getItem(K.token));
  },
  set(value, remember) {
    this.clear();
    (remember ? localStorage : sessionStorage).setItem(K.token, value);
    safeSet(K.remember, remember ? "1" : "0");
  },
  clear() {
    safeRemove(K.token);
    try {
      sessionStorage.removeItem(K.token);
    } catch {
      /* ignore */
    }
  },
};

const settings = {
  carId: safeGet(K.car) || "dongfeng_box",
  theme: safeGet(K.theme) || "auto",
  botName: safeGet(K.botName) || "",
  remember: tokenStore.isRemembered(),
  chats: (() => {
    try {
      const parsed = JSON.parse(safeGet(K.chats) || "[]");
      return Array.isArray(parsed) ? parsed.filter((c) => c && c.id) : [];
    } catch {
      return [];
    }
  })(),
  autoOffMin: (() => {
    const raw = safeGet(K.autoOff);
    if (raw === null) return 30;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 0 ? Math.min(60, Math.round(v)) : 30;
  })(),
  guScreenAuto: safeGet(K.guScreenAuto) !== "0",
  remind: safeGet(K.remind) !== "0",
  device: {
    start: safeGet(K.deviceStart) || "",
    stop: safeGet(K.deviceStop) || "",
    status: safeGet(K.deviceStatus) || "",
    user: safeGet(K.deviceUser) || "",
    pass: safeGet(K.devicePass) || "",
  },
  tgRelay: {
    enabled: safeGet(K.tgRelayEnabled) === "1",
    token: safeGet(K.tgRelayToken) || "",
    chat: safeGet(K.tgRelayChat) || "",
    thread: safeGet(K.tgRelayThread) || "",
    bot: (() => {
      const raw = safeGet(K.tgRelayBot);
      if (raw === null) return "";
      return normalizeBotUsername(raw) || raw.trim().replace(/^@+/, "");
    })(),
  },
  calib: (() => {
    try {
      const parsed = JSON.parse(safeGet(K.calib) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  })(),
  cluster: (() => {
    const def = { ...DEFAULT_CLUSTER_CALIB };
    try {
      const parsed = JSON.parse(safeGet(K.cluster) || "null");
      if (!parsed || typeof parsed !== "object") return { ...def };
      return {
        left: Number(parsed.left) || def.left,
        top: Number(parsed.top) || def.top,
        width: Number(parsed.width) || def.width,
        height: Number(parsed.height) || def.height,
      };
    } catch {
      return { ...def };
    }
  })(),
  seat: (() => {
    const def = { left: 14, top: 79.5, width: 5.4, height: 3.1 };
    try {
      const parsed = JSON.parse(safeGet(K.seat) || "null");
      if (!parsed || typeof parsed !== "object") return { ...def };
      // старый дефолт (огромная область) -> новый дефолт по сиденью
      if (parsed.left === 0.5 && parsed.top === 37 && parsed.width === 40 && parsed.height === 48) {
        return { ...def };
      }
      if (parsed.left === 3 && parsed.top === 73 && parsed.width === 33 && parsed.height === 19) {
        return { ...def };
      }
      if (parsed.left === 4 && parsed.top === 74 && parsed.width === 30 && parsed.height === 17) {
        return { ...def };
      }
      if (parsed.left === 10 && parsed.top === 77 && parsed.width === 18 && parsed.height === 9) {
        return { ...def };
      }
      if (parsed.left === 8 && parsed.top === 78 && parsed.width === 24 && parsed.height === 7) {
        return { ...def };
      }
      if (parsed.left === 8 && parsed.top === 76.5 && parsed.width === 24 && parsed.height === 7) {
        return { ...def };
      }
      return {
        left: Number(parsed.left) || def.left,
        top: Number(parsed.top) || def.top,
        width: Number(parsed.width) || def.width,
        height: Number(parsed.height) || def.height,
      };
    } catch {
      return { ...def };
    }
  })(),
  schedules: (() => {
    const defaults = () =>
      Array.from({ length: 5 }, () => ({ on: false, time: "07:00", days: [1, 2, 3, 4, 5], mode: "heat", last: "" }));
    try {
      const parsed = JSON.parse(safeGet(K.schedules) || "[]");
      if (!Array.isArray(parsed) || parsed.length !== 5) return defaults();
      return parsed.map((s) => ({
        on: Boolean(s && s.on),
        time: /^\d{2}:\d{2}$/.test(s && s.time) ? s.time : "07:00",
        days: Array.isArray(s && s.days) ? s.days.filter((d) => d >= 1 && d <= 7) : [1, 2, 3, 4, 5],
        mode: ["heat", "cool", "start"].includes(s && s.mode) ? s.mode : "heat",
        last: s && typeof s.last === "string" ? s.last : "",
      }));
    } catch {
      return defaults();
    }
  })(),
  comfort: {
    heat: (() => {
      const raw = safeGet(K.comfortHeat);
      if (raw === null) return 12;
      const v = Number(raw);
      return Number.isFinite(v) && v >= -20 && v <= 30 ? v : 12;
    })(),
    cool: (() => {
      const raw = safeGet(K.comfortCool);
      if (raw === null) return 33;
      const v = Number(raw);
      return Number.isFinite(v) && v >= 15 && v <= 50 ? v : 33;
    })(),
    auto: safeGet(K.comfortAuto) === "1",
    alert: safeGet(K.comfortAlert) !== "0",
  },
  targetNotify: (() => {
    const v = safeGet(K.targetNotify);
    return ["app", "telegram", "both", "off"].includes(v) ? v : "app";
  })(),
  // Выбор «Значки» убран из настроек: обдув всегда показывается визуализацией.
  // Старое сохранённое значение (в т.ч. "icons") больше не действует.
  airStyle: "visual",
  chargeCost: (() => {
    const enabled = safeGet(K.chargeCostEnabled) === "1";
    const storedTariffs = safeGet(K.chargeTariffs);
    let tariffs = storedTariffs === null ? [] : normalizeChargeTariffs(storedTariffs);
    if (storedTariffs === null) {
      // 1.36.79 хранил одну цену. Переносим её в первый тариф, чтобы старая
      // стоимость не исчезла после появления списка тарифов.
      const legacyPrice = chargePriceValue(safeGet(K.chargeCostPrice));
      if (legacyPrice !== null) {
        tariffs = [{ id: "tariff-legacy", name: "Мой тариф", price: legacyPrice, unit: "kwh" }];
        safeSet(K.chargeTariffs, JSON.stringify(tariffs));
        safeRemove(K.chargeCostPrice);
      }
    }
    return { enabled, tariffs };
  })(),
};
// Чистим старый выбор «Значки», чтобы после обновления не оставался мёртвый ключ.
safeRemove(K.airStyle);

// разовые миграции настроек
const CALIB_EPOCH = 3;
if (Number(safeGet("butler.calibEpoch") || 0) !== CALIB_EPOCH) {
  settings.calib = {};
  safeSet(K.calib, "{}");
  safeSet("butler.calibEpoch", String(CALIB_EPOCH));
}

function saveSettings() {
  safeSet(K.car, settings.carId);
  safeSet(K.theme, settings.theme);
  safeSet(K.botName, settings.botName);
  safeSet(K.remember, settings.remember ? "1" : "0");
  safeSet(K.chats, JSON.stringify(settings.chats));
  safeSet(K.autoOff, String(settings.autoOffMin));
  safeSet(K.guScreenAuto, settings.guScreenAuto ? "1" : "0");
  safeSet(K.remind, settings.remind ? "1" : "0");
  safeSet(K.deviceStart, settings.device.start);
  safeSet(K.deviceStop, settings.device.stop);
  safeSet(K.deviceStatus, settings.device.status);
  safeSet(K.deviceUser, settings.device.user);
  safeSet(K.devicePass, settings.device.pass);
  safeSet(K.tgRelayEnabled, settings.tgRelay.enabled ? "1" : "0");
  safeSet(K.tgRelayToken, settings.tgRelay.token);
  safeSet(K.tgRelayChat, settings.tgRelay.chat);
  safeSet(K.tgRelayThread, settings.tgRelay.thread);
  safeSet(K.tgRelayBot, settings.tgRelay.bot);
  safeSet(K.chargeCostEnabled, settings.chargeCost.enabled ? "1" : "0");
  safeSet(K.chargeTariffs, JSON.stringify(settings.chargeCost.tariffs));
  safeSet(K.schedules, JSON.stringify(settings.schedules));
  safeSet(K.comfortHeat, String(settings.comfort.heat));
  safeSet(K.comfortCool, String(settings.comfort.cool));
  safeSet(K.comfortAuto, settings.comfort.auto ? "1" : "0");
  safeSet(K.comfortAlert, settings.comfort.alert ? "1" : "0");
  safeSet(K.targetNotify, settings.targetNotify);
}

/* ------------------------------------------------------------------- state */
let token = tokenStore.get();
let bot = null;
let botNotifyTimer = null;
let botNoteTimer = null;
let pendingBotNote = null;
let botNotifyHead = "";
const NOTE_ICONS = {
  set_fan: "🌀",
  set_target: "🌡",
  set_airflow: "💨",
  set_autooff: "⏳",
  set_auto: "🤖",
};
let botState = "off";
let botDetail = "";
let pairing = { code: null, expires: 0, attempts: 0 };
let pairingOpen = false;
let demoChat = null;
let scheme = "light";
let settingsOpen = false;
let tripsOpen = false;
let linkCheckOpen = false;
let aboutOpen = false;
let alarmsOpen = false;
let quickOpen = null;
let carPickerOpen = false;
let settingsTab = "main";
let reminderAt = 0;
let seatNotifyTimer = null;
let seatNotifyPending = null;
let toastTimer = null;
let persistTimer = null;

function restoreClimate() {
  if (DEMO) {
    return defaultState({
      power: true,
      target: 23.5,
      cabin: 21.4,
      fan: 3,
      seat: 2,
      vent: 0,
      airflow: "face_feet",
      autoOffAt: Date.now() + 30 * 60 * 1000,
    });
  }
  try {
    const raw = JSON.parse(safeGet(K.climate) || "null");
    if (!raw || typeof raw !== "object") return defaultState();
    const rawFlow = raw.airflow === "face_glass" ? "feet_glass" : raw.airflow;
    return {
      ...defaultState(),
      ...raw,
      power: Boolean(raw.power),
      auto: Boolean(raw.auto),
      target: Number(raw.target) || 22,
      cabin: Number(raw.cabin) || 18.4,
      // Старые версии хранили 8 °C как дефолт. Показываем наружную
      // температуру только если она пришла из реального источника.
      outside: raw.outsideSource && Number.isFinite(Number(raw.outside))
        ? Number(raw.outside) : null,
      outsideSource: raw.outsideSource || null,
      fan: Number(raw.fan) || 0,
      seat: Number(raw.seat) || 0,
      vent: Number(raw.vent) || 0,
      ac: raw.ac !== false,
      recirc: Boolean(raw.recirc),
      airflow: AIRFLOW_LABEL[rawFlow] ? rawFlow : "face_feet",
      autoOffAt: raw.autoOffAt || null,
    };
  } catch {
    return defaultState();
  }
}

let climate = restoreClimate();
const climateRevision = createLocalRevision();
// В режиме Telegram-релея минуты уходят модулю командой /on <мин>.
if (settings.tgRelay.enabled) climate.autoOffAt = null;

const batterySim = new BatterySimulator();
let battery = defaultBattery();
let batterySource = {
  type: safeGet(K.batSource) === "http" ? "http" : "sim",
  url: safeGet(K.batUrl) || "",
};
let batteryError = "";
let batteryHasData = false;
let batteryTimer = null;
let batteryUpdated = Date.now();
let activeWarnings = new Set();

if (DEMO) {
  demoChat = { id: 482913776, title: "Алексей · iPhone", date: Date.now() - 3600_000 };
  settings.chats = [demoChat];
  botState = "demo";
}

/* ------------------------------------------------------------------- engine */
const engine = {
  getState: () => climate,
  apply(kind, value, { silent = false } = {}) {
    const before = climate;
    const result = applyCommand(climate, kind, value);
    climate = result.state;
    climateRevision.markLocalChange();
    if (!before.power && climate.power) {
      climate.autoOffAt =
        !tgRelayEnabled() && settings.autoOffMin > 0 ? Date.now() + settings.autoOffMin * 60000 : null;
      targetReached = false;
    } else if (!climate.power) {
      climate.autoOffAt = null;
      targetReached = false;
    }
    schedulePersist();
    updateUI();
    if (!silent) {
      if (kind === "set_seat" || kind === "set_vent") scheduleSeatNotify(result.state, kind);
      else if (kind === "power_on" || kind === "power_off" || kind === "power_off_car") scheduleBotNotify(result.state, before);
      else scheduleBotNote(kind, result.note);
    }
    if (tgRelayEnabled()) {
      let commands = [];
      if (kind === "set_outside") commands = [];
      else if (kind === "power_on" && !before.power) {
        commands = relayCommandsFor("power_on", { state: climate, autoOffMin: settings.autoOffMin });
      } else if (kind === "power_off_car" && before.power) {
        commands = [RELAY_STOP_COMMAND];
      } else if (kind === "power_off" && before.power) {
        commands = relayCommandsFor("power_off");
      } else if (climate.power) {
        commands = relayCommandsFor(kind, { state: climate, value, autoOffMin: settings.autoOffMin });
      }
      if (commands.length) {
        const problem = tgRelayConfigProblem();
        if (problem) relayReportError(problem);
        else result.relayAdded = relayEnqueueCommands(commands, { kind, expected: climate });
      }
    }
    return result;
  },
};

function scheduleSeatNotify(state, kind) {
  if (!bot) return;
  seatNotifyPending = { state, kind };
  clearTimeout(seatNotifyTimer);
  seatNotifyTimer = setTimeout(sendSeatNotify, 1200);
}

function sendSeatNotify() {
  clearTimeout(seatNotifyTimer);
  seatNotifyTimer = null;
  const pending = seatNotifyPending;
  seatNotifyPending = null;
  if (!pending || !bot) return;
  const { state, kind } = pending;
  const heat = kind === "set_seat";
  const level = heat ? state.seat : state.vent;
  let text;
  if (!state.power) text = "🚗 Климат выключен в приложении.";
  else if (heat) text = level > 0 ? `🪑 Подогрев сиденья: ${level}/3.` : "🪑 Подогрев сиденья: выключено.";
  else text = level > 0 ? `❄️ Вентиляция сиденья: ${level}/3.` : "❄️ Вентиляция сиденья: выключено.";
  // Telegram — первым: если локальное уведомление упадёт, сообщение всё равно уйдёт.
  bot.notify(text);
  notifyApp(text, { toast: false });
}

// Если пользователь уходит из приложения, не ждём таймеры: отправляем сразу,
// иначе Android/WebView приостановит таймеры в фоне и сообщение потеряется.
function flushPendingNotifications() {
  if (seatNotifyPending) sendSeatNotify();
  if (pendingBotNote) flushBotNote();
  if (botNotifyTimer) flushBotNotify();
  bot?.flushQueue?.();
  flushRelayQueue();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    flushPendingNotifications();
    // Вернувшись из фона (в том числе из недавних), просим свежий экран ГУ
    // один раз: флаг сброшен здесь, а relayMaybeRequestScreen снова его ставит.
    if (!relayScreenSending) relayScreenRequested = false;
  } else {
    relayStatusLastRequestAt = 0;
    // Старый /status мог остаться pending до фона. Не ждём его 25-секундного
    // таймаута: после возврата нужен новый запрос сразу. Поздний старый ответ
    // отсеется по времени запроса (statusReplyMatchesRequest).
    void clearRelayStatusRequests();
    awaitFreshStatusOnResume();
    relayRequestTripsOnOpen();
    if (!relayScreenSending) relayScreenRequested = false;
    renderLinkCheck();
    void relayPollTick().catch(() => {});
  }
});
window.addEventListener("pagehide", () => {
  if (!relayScreenSending) relayScreenRequested = false;
  flushPendingNotifications();
});
window.addEventListener("pageshow", (event) => {
  // Возврат из кэша страниц (bfcache) тоже считается возвратом в приложение.
  if (!event.persisted) return;
  relayStatusLastRequestAt = 0;
  void clearRelayStatusRequests();
  awaitFreshStatusOnResume();
  relayRequestTripsOnOpen();
  if (!relayScreenSending) relayScreenRequested = false;
  void relayPollTick().catch(() => {});
});

function flushBotNote() {
  clearTimeout(botNoteTimer);
  botNoteTimer = null;
  if (!bot || !pendingBotNote) return;
  const icon = NOTE_ICONS[pendingBotNote.kind] || "⚙️";
  bot.notify(`${icon} ${pendingBotNote.note}`);
  pendingBotNote = null;
}

function flushBotNotify() {
  clearTimeout(botNotifyTimer);
  botNotifyTimer = null;
  if (!bot) return;
  if (!climate.power) {
    bot.notify("🚗 Климат выключен в приложении.");
    botNotifyHead = "";
    return;
  }
  const head = botNotifyHead || "🌡 Настройки изменены в приложении";
  botNotifyHead = "";
  bot.notify(`${head}
${bot.fullStatus(climate)}`);
}

function scheduleBotNote(kind, note) {
  if (!bot || botState !== "online" || !note) return;
  pendingBotNote = { kind, note };
  clearTimeout(botNoteTimer);
  botNoteTimer = setTimeout(() => {
    botNoteTimer = null;
    if (!bot || botState !== "online" || !pendingBotNote) return;
    const icon = NOTE_ICONS[pendingBotNote.kind] || "⚙️";
    bot.notify(`${icon} ${pendingBotNote.note}`);
    pendingBotNote = null;
  }, 700);
}

function scheduleBotNotify(state, before) {
  if (!bot || botState !== "online") return;
  const poweredOn = state.power && !before.power;
  clearTimeout(botNotifyTimer);
  botNotifyTimer = setTimeout(() => {
    botNotifyTimer = null;
    if (!bot || botState !== "online") return;
    if (!climate.power) {
      bot.notify("🚗 Климат выключен в приложении.");
      return;
    }
    const head = poweredOn
      ? "🚗 Климат включён в приложении"
      : "🌡 Настройки изменены в приложении";
    bot.notify(`${head}\n${bot.fullStatus(climate)}`);
  }, 1300);
}

/* ----------------------------------------------------------- device module */
async function deviceRequest(url) {
  if (!url) throw new Error("URL модуля не задан");
  const headers = {};
  if (settings.device.user || settings.device.pass) {
    headers.Authorization = "Basic " + btoa(`${settings.device.user}:${settings.device.pass}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await (nativeFetch || fetch)(url, { method: "GET", headers, signal: controller.signal });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* html */
    }
    return { ok: res.ok, status: res.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

async function deviceStart({ silent = false } = {}) {
  if (remoteLocked) {
    if (!silent) toast("🔒 Удалённое управление отключено: машина в движении");
    return false;
  }
  if (tgRelayEnabled()) return tgRelayModuleCommand("start", { silent });
  if (!settings.device.start) {
    if (!silent) toast("Модуль запуска не настроен");
    return false;
  }
  try {
    const r = await deviceRequest(settings.device.start);
    if (!silent) toast(r.ok ? "🚗 Модуль: команда запуска отправлена" : `Модуль ответил ${r.status}`);
    bot?.notify(r.ok ? "🚗 Модуль: команда запуска отправлена." : `⚠️ Модуль: ошибка запуска (${r.status}).`);
    return r.ok;
  } catch (err) {
    if (!silent) toast(`Модуль недоступен: ${err.message}`);
    bot?.notify(`⚠️ Модуль недоступен: ${err.message}`);
    return false;
  }
}

async function deviceStop({ silent = false } = {}) {
  if (remoteLocked) {
    if (!silent) toast("🔒 Удалённое управление отключено: машина в движении");
    return false;
  }
  if (tgRelayEnabled()) return tgRelayModuleCommand("stop", { silent });
  if (!settings.device.stop) {
    if (!silent) toast("Модуль остановки не настроен");
    return false;
  }
  try {
    const r = await deviceRequest(settings.device.stop);
    if (!silent) toast(r.ok ? "🛑 Модуль: команда остановки отправлена" : `Модуль ответил ${r.status}`);
    bot?.notify(r.ok ? "🛑 Модуль: команда остановки отправлена." : `⚠️ Модуль: ошибка остановки (${r.status}).`);
    return r.ok;
  } catch (err) {
    if (!silent) toast(`Модуль недоступен: ${err.message}`);
    bot?.notify(`⚠️ Модуль недоступен: ${err.message}`);
    return false;
  }
}

async function deviceStatus() {
  if (tgRelayEnabled()) {
    return {
      ok: false,
      status: 0,
      error: "В режиме Telegram-релея статус модуля не читается — показано последнее известное состояние.",
    };
  }
  if (!settings.device.status) return null;
  try {
    return await deviceRequest(settings.device.status);
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  }
}

function renderRemoteLock() {
  const devStart = $("#deviceStartBtn");
  if (devStart) devStart.disabled = remoteLocked;
  const devStop = $("#deviceStopBtn");
  if (devStop) devStop.disabled = remoteLocked;
  const note = $("#deviceLock");
  if (note) {
    note.hidden = !remoteLocked;
    note.textContent = remoteLocked
      ? `🔒 Удалённое управление отключено: ${remoteLockReason}. Включится после следующего запуска.`
      : "";
  }
}

function updateRemoteLock(data) {
  if (!data) return;
  const gear = String(data.gear || data.drive || "").toUpperCase();
  const driving = gear === "D" || gear === "R" || data.driving === true;
  const carOn = data.car !== false && data.engine !== false && data.ignition !== false;
  const doorOpen = data.doors === true || data.door === true || data.doors === "open" || data.door === "open";
  if (driving && (doorOpen || carOn)) {
    remoteLocked = true;
    remoteLockReason = `машина в движении (${gear === "R" ? "R" : "D"})`;
  } else if (remoteLocked && !carOn) {
    remoteLocked = false;
    remoteLockReason = "";
  }
  renderRemoteLock();
}

async function pollDeviceStatus() {
  // В режиме Telegram-релея телефон может быть вне сети модуля — состояние остаётся последним известным.
  if (tgRelayEnabled()) return;
  if (!settings.device.status) return;
  const r = await deviceStatus();
  if (r && r.ok) updateRemoteLock(r.data || {});
}

function applyAutoOffHint() {
  const hint = $("#autoOffHint");
  if (hint) {
    hint.textContent = tgRelayEnabled()
      ? `Telegram-релей: автоотключение ведёт модуль машины — команда /on получает минуты (${relayOnMinutes(
          settings.autoOffMin
        )} мин; бот принимает 5…60, 0 — 60 мин), локальный таймер не запускается. Новое значение применится при следующем включении климата.`
      : "Страховка: климат выключится сам через выбранное время после включения. Шаг — 1 минута, максимум 60.";
  }
  const zero = $("#autoOffZeroHint");
  if (zero) {
    zero.textContent = tgRelayEnabled() ? "0 — 60 мин (бот принимает 5…60)" : "0 — выключено";
  }
}

function autoOffValueText() {
  if (settings.autoOffMin) return `${settings.autoOffMin} мин`;
  if (tgRelayEnabled()) return `${relayOnMinutes(0)} мин`;
  return "выкл";
}

function chargeToggleStatus(message = "", kind = "") {
  const status = $("#chargeTariffStatus");
  if (!status) return;
  status.textContent = message;
  status.classList.remove("error", "ok");
  if (kind) status.classList.add(kind);
}

function renderChargeTariffSettings() {
  const list = $("#chargeTariffList");
  if (!list) return;
  list.replaceChildren();
  const tariffs = settings.chargeCost.tariffs;
  for (const tariff of tariffs) {
    const row = document.createElement("div");
    row.className = "charge-tariff-row";
    row.dataset.tariffId = tariff.id;
    row.setAttribute("role", "listitem");
    const info = document.createElement("div");
    info.className = "charge-tariff-info";
    const nameRow = document.createElement("div");
    nameRow.className = "charge-tariff-name-row";
    const name = document.createElement("strong");
    name.className = "charge-tariff-name";
    name.textContent = tariff.name;
    nameRow.append(name);
    const price = document.createElement("span");
    price.className = "charge-tariff-price";
    appendChargeTariffPrice(price, tariff.price, chargeTariffUnitShort(tariff));
    const learned = chargeLearnedLossForTariff(tariff.id);
    const loss = document.createElement("small");
    loss.className = "charge-tariff-loss";
    loss.textContent = learned.count > 0
      ? `Потери: ${chargeNumberLabel(learned.pct, 1)}% · правок: ${learned.count}`
      : `Потери: ${chargeNumberLabel(learned.pct, 1)}% · стартовые`;
    info.append(nameRow, price, loss);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "charge-tariff-remove";
    remove.dataset.tariffDelete = tariff.id;
    remove.setAttribute("aria-label", `Удалить тариф ${tariff.name}`);
    remove.textContent = "×";
    row.append(info, remove);
    list.append(row);
  }
  const empty = $("#chargeTariffEmpty");
  if (empty) empty.hidden = tariffs.length > 0;
}

function applyChargeCostSettingsUI() {
  const enabled = Boolean(settings.chargeCost.enabled);
  const toggle = $("#chargeCostEnabled");
  if (toggle) toggle.checked = enabled;
  const field = $("#chargeCostField");
  if (field) field.hidden = !enabled;
  renderChargeTariffSettings();
  chargeToggleStatus();
}

/* ------------------------------------------------------- Telegram-релей */
const RELAY_DEBOUNCE_MS = 250;
const RELAY_GAP_MS = 350;
const RELAY_DUPLICATE_WINDOW_MS = 1200;

let relayError = "";
let relayErrorAt = 0;
let relayLastError = "";
let relayLastErrorAt = 0;
let relayNotice = "";
let relayBusy = "";
let relayFinding = false;
let relayFoundTargets = [];
let relayPollBusy = false;
let relayUpdatesOffset = Number(safeGet(K.relayOffset)) || 0;
const GU_SCREEN_CAPTION = "Экран ГУ · BoxButler";
const DEFAULT_GU_SCREEN_SRC = "./assets/gu-screen-default.webp";
let relayScreenRequested = false;
let relayScreenRequestAt = 0;
let relayScreenError = "";
let relayScreenErrorAt = 0;
let relayScreenSending = false;
let guScreenAt = Number(safeGet(K.guScreenAt)) || 0;
const RELAY_FIRMWARE_COMMAND = "/ip";
const RELAY_FIRMWARE_INTERVAL_MS = 10 * 60 * 1000;
let relayFirmwareVersion = "";
let relayFirmwareVersionAt = 0;
let relayFirmwareError = "";
let relayFirmwareErrorAt = 0;
let relayFirmwareLastRequestAt = 0;
let relayFirmwareRequestIds = [];
let relayFirmwareBusy = false;
let relayStatusLastRequestAt = 0;
let relayStatusRequestIds = [];
let relayLastStatusAt = 0;
let relayObservedAt = Number(safeGet(K.relayObservedAt)) || 0;
let statusGateStartedAt = Date.now();
let relayLastStatusReplyAt = 0;
let relayLastStatusReplyKind = "";
let relayLastStatusError = "";
let relayLastStatusErrorAt = 0;
let relayLastPollOkAt = 0;
/* Будильники DF Box preheat: локальные прибытие/запас по id + список из DF Box. */
let alarmStore = loadAlarmStore();
let alarmList = [];
let alarmListLoaded = false;
let alarmListAt = 0;
let alarmMeta = { count: 0, active: 0, next: 0 };
let alarmBusy = "";
let alarmError = "";
let alarmNotice = "";
let alarmPending = null;
let alarmRequestTimer = 0;
let alarmEditingId = 0;
let relayBattery = null;
let relayBatt12 = null;
let relayAsleep = false;
let relayNoLinkAt = 0;
let relayLastKnownTarget = null;
let relayEspTemp = null;
let relayEspTempAt = 0;
let relayLocation = null;
let relayLocationAt = 0;
let relayTempLastRequestAt = 0;
let relayTempRequestIds = [];
let relayOdo = null;
let relayTrips = null;
let relayTripsRequestIds = [];
let relayTripsLastRequestAt = 0;
let relayTripsBusy = false;
let relayTripsReconnectTimer = 0;
let relayChargesReconnectTimer = 0;
let relayTripsError = "";
let relayTripsArchive = {};
let tripsView = "current";
let tripsArchiveMonth = "";
let chargingBook = normalizeChargeBook(null);
let chargeFacts = {};
let chargePlaces = {};
let chargingCatalog = null;
let chargingCatalogStatus = "idle";
let chargingCatalogError = "";
let chargingCatalogPromise = null;
let chargeStationDialogSession = null;
let chargeStationDialogPoint = null;
let chargeStationDialogPointAt = 0;
let chargeStationDialogCandidates = [];
let chargePlacesReconciling = false;
let chargeTotalsPeriod = "all";
let chargesOpen = false;
let relayChargesRequestIds = [];
let relayChargesSyncing = false;
let relayChargesError = "";
let relayChargesNotice = "";
let relayChargesPending = null;
let relayChargesAttempt = 0;
let relayChargesTimer = 0;
let chargesServer = { since: 0, syncedAt: 0 };
let chargesClearedAt = 0;
const openTripWeeks = new Set();

const RELAY_STATUS_INTERVAL_MS = 15000;
const RELAY_STATUS_SETTLE_MS = 5000;
// ГУ применяет climate.set последовательно (~2,5 с на команду). Выбор «Стекло»
// шлёт сразу 5 команд (auto off + flow ×2 + fan 8): 5 секунд после последней
// отправки недостаточно — старый /status успевал вернуть fan 3 поверх
// оптимистичных 8. Доп. пауза растёт с числом команд серии (не больше 10 с).
const RELAY_COMMAND_SETTLE_MS = 2500;
const RELAY_COMMAND_SETTLE_MAX_MS = 10000;
const RELAY_TEMP_INTERVAL_MS = 120000;
const RELAY_TRIPS_INTERVAL_MS = 60 * 60 * 1000;
const RELAY_CHARGES_TIMEOUT_MS = 25000;
const RELAY_CHARGES_MAX_PAGES = 999;
const relayStatusSettleGate = createStatusSettleGate(RELAY_STATUS_SETTLE_MS, {
  perCommandMs: RELAY_COMMAND_SETTLE_MS,
  maxExtraMs: RELAY_COMMAND_SETTLE_MAX_MS,
});
let relayCommandBurst = 0;
// Ускоренный повтор /status после сетевой ошибки: 2/4/8/12 с, окно 90 с,
// затем снова обычный интервал 15 с.
const relayStatusRetry = new RelayStatusRetry();
const RELAY_RECEIPT_TIMEOUT_MS = 25000;
const RELAY_RECEIPT_HIDE_MS = 3000;
let relayReceipt = null;
let relayReceiptSeq = 0;
let relayReceiptTimer = 0;
let relayReceiptHideTimer = 0;

const relayOutbox = new RelayOutbox({
  send: ({ text }) => {
    const problem = tgRelayConfigProblem();
    if (problem) return { ok: false, status: 0, kind: "config", error: problem };
    return tgrelaySendMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      thread: settings.tgRelay.thread,
      text,
      fetchImpl: nativeFetch || fetch,
    });
  },
  gapMs: RELAY_GAP_MS,
  debounceMs: RELAY_DEBOUNCE_MS,
  // Две попытки с паузой (backoff/retry_after), только внутри окна 90 с.
  // Новый enqueue, свежий /status или подтверждение отменяют ожидающий повтор.
  onSent: (job) => {
    // Новый подтверждённый транспортный шаг тоже инвалидирует старые
    // /status-ответы, начатые до его отправки.
    climateRevision.markLocalChange();
    // Не спрашиваем новый /status сразу после команды: машине нужно время
    // применить её, иначе свежий по ревизии ответ всё равно покажет старое.
    relayStatusLastRequestAt = Date.now();
    relayCommandBurst += 1;
    relayStatusSettleGate.noteCommandSent(Date.now(), relayCommandBurst);
    relayReceiptOnSent(job);
    relayError = "";
    relayNotice = `Команда отправлена: ${job.text}`;
    renderTgRelayStatus();
  },
  onRetry: (job, _result, attempt, delayMs) => {
    relayReceiptOnRetry(job, delayMs);
    relayNotice = `Telegram временно недоступен; повторяю через ${Math.max(
      1,
      Math.ceil(delayMs / 1000)
    )} с (попытка ${attempt + 1}): ${job.text}`;
    renderTgRelayStatus();
  },
  onFailed: (job, result, attempts) => {
    const message = (result && result.error) || "Telegram не принял команду";
    relayReceiptOnFailed(job, message);
    relayReportError(attempts > 1 ? `${message} (попыток: ${attempts})` : message);
  },
});

function setRelayLinkPill(state) {
  const pill = $("#botPill");
  const label = $("#botLabel");
  if (!pill || !label) return;
  pill.classList.remove("online", "connecting", "error", "demo", "off");
  if (state === "live") {
    pill.classList.add("online");
    label.textContent = "Релей";
  } else if (state === "no-link") {
    pill.classList.add("off");
    label.textContent = "ГУ не в сети";
  } else if (state === "error") {
    pill.classList.add("error");
    label.textContent = "Релей: ошибка";
  } else if (state === "idle") {
    pill.classList.add("off");
    label.textContent = "Релей: выкл";
  } else {
    pill.classList.add("connecting");
    label.textContent = "Релей";
  }
}

function recordRelayLocation(location, observedAt = Date.now()) {
  if (!location) return;
  const lat = Number(location.lat);
  const lon = Number(location.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
  // 0,0 — не место автомобиля, а пустой/служебный ответ.
  if (lat === 0 && lon === 0) return;
  relayLocation = { lat, lon };
  relayLocationAt = Number(observedAt) > 0 ? Number(observedAt) : Date.now();
  try {
    safeSet(K.location, JSON.stringify({ ...relayLocation, at: relayLocationAt }));
  } catch {
  }
}

/** Последнее место переживает перезапуск приложения. */
function restoreRelayLocation() {
  if (relayLocation) return;
  try {
    const saved = JSON.parse(safeGet(K.location) || "null");
    if (!saved || typeof saved !== "object") return;
    const lat = Number(saved.lat);
    const lon = Number(saved.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    if (lat === 0 && lon === 0) return;
    relayLocation = { lat, lon };
    relayLocationAt = Number(saved.at) || 0;
  } catch {
  }
}

let carMap = null;

function disposeCarMap() {
  if (!carMap) return;
  try {
    carMap.remove();
  } catch {
  }
  carMap = null;
}

/** Карта без встроенных ссылок и подписей: только тайлы и метка машины. */
function initCarMap() {
  disposeCarMap();
  const el = $("#carMap");
  if (!el || !window.L || !relayLocation) return;
  const lat = Number(relayLocation.lat);
  const lon = Number(relayLocation.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  try {
    const map = L.map(el, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
    }).setView([lat, lon], 15);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
    }).addTo(map);
    L.marker([lat, lon]).addTo(map);
    carMap = map;
  } catch {
    disposeCarMap();
  }
}

/** Ответ /status без связи с ГУ: машина может спать. Данные — последние известные. */
function applyRelayNoLink(status, observedAt) {
  if (!status || status.kind !== "no-link") return;
  const at = Number(observedAt) > 0 ? Number(observedAt) : Date.now();
  relayStatusRetry.reset();
  relayOutbox.cancelPendingRetry("status");
  relayAsleep = true;
  relayNoLinkAt = at;
  rememberStatusObservation(at);
  relayLastStatusReplyAt = at;
  relayLastStatusReplyKind = "no-link";
  relayLastStatusError = "";
  relayLastStatusErrorAt = 0;
  if (status.battery !== null && status.battery !== undefined) relayBattery = status.battery;
  if (status.batt12 !== null && status.batt12 !== undefined) relayBatt12 = status.batt12;
  if (status.odo !== null && status.odo !== undefined) relayOdo = status.odo;
  if (status.target !== null && status.target !== undefined) relayLastKnownTarget = status.target;
  if (status.location) recordRelayLocation(status.location, at);
  // ГУ/машина спит: не показываем старое «климат включён». Это только
  // локальное отображение, команды машине не отправляются.
  if (climate.power || climate.fan || climate.seat || climate.vent) {
    climate = {
      ...climate,
      power: false,
      fan: 0,
      seat: 0,
      vent: 0,
      autoOffAt: null,
      updatedAt: Date.now(),
    };
    targetReached = false;
    schedulePersist();
    updateUI();
  }
  syncCabinTag();
  setRelayLinkPill("no-link");
  renderLinkCheck();
  if (quickOpen === "state") updateQuick();
}

/** Ответ /temp: ESP отдаёт температуру своего датчика, даже когда ГУ спит. */
function applyEspTemp(info, observedAt) {
  if (!info || info.kind !== "esp-temp") return;
  const at = Number(observedAt) > 0 ? Number(observedAt) : Date.now();
  if (info.temperature !== null && info.temperature !== undefined) {
    relayEspTemp = info.temperature;
    relayEspTempAt = at;
  }
  if (info.target !== null && info.target !== undefined) relayLastKnownTarget = info.target;
  // /status — источник истины про связь с ГУ. Ответ /temp мог быть собран до
  // возвращения машины в сеть и не должен перебивать более свежий /status.
  if (info.noLink && relayAsleep) relayNoLinkAt = at;
  syncCabinTag();
  if (quickOpen === "state") updateQuick();
}

/** Обновить климат из ответа /status бота машины. Команды не отправляются. */
function applyRelayStatus(status, observedAt) {
  if (!status || status.kind !== "status") return;
  const at = Number(observedAt) > 0 ? Number(observedAt) : Date.now();
  const wasAsleep = relayAsleep;
  relayStatusRetry.reset();
  relayOutbox.cancelPendingRetry("status");
  relayLastStatusAt = at;
  rememberStatusObservation(at);
  relayLastStatusReplyAt = at;
  relayLastStatusReplyKind = "status";
  relayLastStatusError = "";
  relayLastStatusErrorAt = 0;
  relayAsleep = false;
  relayNoLinkAt = 0;
  syncCabinTag();
  if (status.battery !== null && status.battery !== undefined) {
    relayBattery = status.battery;
  }
  // Необязательные строки /status не означают «значение стало неизвестно»:
  // без АКБ 12 В/пробега в очередном ответе сохраняем последнее известное.
  if (status.batt12 !== null && status.batt12 !== undefined) relayBatt12 = status.batt12;
  if (Number.isInteger(status.odo) && status.odo >= 0) relayOdo = status.odo;
  if (
    status.battery !== null &&
    status.battery !== undefined &&
    status.parked === true &&
    chargesServer.since <= 0
  ) {
    const observed = observeCharge(chargingBook, {
      soc: status.battery,
      odo: relayOdo,
      at,
    });
    if (observed.changed) {
      chargingBook = observed.book;
      safeSet(K.charges, JSON.stringify(chargingBook));
      if (chargesOpen) renderChargeHistory();
    }
  }
  if (status.target !== null && status.target !== undefined) {
    relayLastKnownTarget = status.target;
  }
  if (status.location) recordRelayLocation(status.location, at);
  reconcileChargePlaces();
  const next = { ...climate };
  let changed = false;
  const set = (key, value) => {
    if (value === null || value === undefined) return;
    if (next[key] === value) return;
    next[key] = value;
    changed = true;
  };

  set("power", status.power);
  set("cabin", status.cabin);
  if (status.outside !== null && status.outside !== undefined) {
    set("outside", status.outside);
    if (next.outsideSource !== "car") {
      next.outsideSource = "car";
      changed = true;
    }
  } else if (next.outsideSource === "car") {
    next.outside = null;
    next.outsideSource = null;
    changed = true;
  }
  set("target", status.target);
  set("fan", status.fan);
  set("airflow", status.airflow);
  set("seat", status.seat);
  set("vent", status.vent);
  set("auto", status.auto);

  if (!next.power) {
    for (const key of ["fan", "seat", "vent"]) {
      if (next[key] !== 0) {
        next[key] = 0;
        changed = true;
      }
    }
  }
  if (next.autoOffAt !== null) {
    next.autoOffAt = null;
    changed = true;
  }
  if (!changed) {
    setRelayLinkPill("live");
    renderLinkCheck();
    // Даже если климат не изменился, открытый лист должен показать новое
    // время статуса, связь с ГУ и свежие заряд/напряжение АКБ.
    if (quickOpen === "state") updateQuick();
    relayReceiptOnStatus(status);
    if (wasAsleep) {
      void relayRefreshTripsAfterReconnect();
      relayRefreshChargesAfterReconnect();
    }
    return;
  }

  climate = { ...next, updatedAt: Date.now() };
  if (!climate.power) targetReached = false;
  schedulePersist();
  updateUI();
  setRelayLinkPill("live");
  renderLinkCheck();
  relayReceiptOnStatus(status);
  if (wasAsleep) {
    void relayRefreshTripsAfterReconnect();
    relayRefreshChargesAfterReconnect();
  }
}

async function deleteRelayServiceMessage(messageId) {
  if (!messageId) return;
  try {
    await tgrelayDeleteMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      messageId,
      fetchImpl: nativeFetch || fetch,
    });
  } catch {
    /* служебное сообщение просто останется в чате */
  }
}

async function clearRelayStatusRequests() {
  const pending = relayStatusRequestIds;
  relayStatusRequestIds = [];
  for (const item of pending) await deleteRelayServiceMessage(item.id);
}

async function cleanupRelayStatusRequests() {
  const now = Date.now();
  const pending = [];
  for (const item of relayStatusRequestIds) {
    if (now - item.at > 25000) {
      await deleteRelayServiceMessage(item.id);
      relayLastStatusError = "ГУ не ответило на /status за 25 с.";
      relayLastStatusErrorAt = now;
      renderLinkCheck();
    } else pending.push(item);
  }
  relayStatusRequestIds = pending;
}

async function clearRelayFirmwareRequests() {
  const pending = relayFirmwareRequestIds;
  relayFirmwareRequestIds = [];
  for (const item of pending) await deleteRelayServiceMessage(item.id);
}

async function cleanupRelayFirmwareRequests() {
  const now = Date.now();
  const pending = [];
  for (const item of relayFirmwareRequestIds) {
    if (now - item.at > 25000) {
      await deleteRelayServiceMessage(item.id);
      relayFirmwareError =
        "Модуль не ответил на /ip за 25 с: он не в сети или прошивка не поддерживает команду.";
      relayFirmwareErrorAt = now;
      renderLinkCheck();
    } else pending.push(item);
  }
  relayFirmwareRequestIds = pending;
}

async function cleanupRelayTempRequests() {
  const now = Date.now();
  const pending = [];
  for (const item of relayTempRequestIds) {
    if (now - item.at > 25000) await deleteRelayServiceMessage(item.id);
    else pending.push(item);
  }
  relayTempRequestIds = pending;
}

async function clearRelayTempRequests() {
  const pending = relayTempRequestIds;
  relayTempRequestIds = [];
  for (const item of pending) await deleteRelayServiceMessage(item.id);
}

/* Месячная статистика поездок из Kitty через ГУ и Telegram-релей. */
function currentTripMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function currentTripMonthLabel() {
  try {
    return new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(new Date());
  } catch {
    return currentTripMonthKey();
  }
}

function tripKmText(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(1).replace(".", ",") : "—";
}

function tripTimeText(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "0 мин";
  const total = Math.max(1, Math.round(n));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (!hours) return `${minutes} мин`;
  return `${hours} ч${minutes ? ` ${minutes} мин` : ""}`;
}

function tripClockParts(value) {
  const n = Number(value);
  const total = Number.isFinite(n) && n > 0 ? Math.max(1, Math.round(n)) : 0;
  return {
    hours: String(Math.floor(total / 60)),
    minutes: String(total % 60).padStart(2, "0"),
  };
}

function tripWhenText(ms) {
  const d = new Date(Number(ms));
  if (!Number.isFinite(d.getTime())) return "неизвестно";
  const now = new Date();
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return time;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()} ${time}`;
}

function tripMonthName(date) {
  try {
    const parts = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" })
      .formatToParts(date);
    return parts.find((part) => part.type === "month")?.value || "";
  } catch {
    return "";
  }
}

function tripWeekLabel(year, monthIndex, start, end) {
  const month = tripMonthName(new Date(year, monthIndex, end));
  const range = start === end ? String(start) : `${start}–${end}`;
  return `${range} ${month}`.trim();
}

/* Локальный архив месячных отчётов поездок. Он пополняется только из уже
   полученных BoxButler месячных отчётов (без сети): месяцы, по которым
   отчётов не было, восстановить нельзя. */
function tripMonthInfo(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ""));
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  if (!Number.isInteger(year) || year < 2000 || year > 2999 || monthIndex < 0 || monthIndex > 11) return null;
  return { year, monthIndex };
}

function tripMonthOrder(monthKey) {
  const info = tripMonthInfo(monthKey);
  return info ? info.year * 12 + info.monthIndex : -1;
}

function tripMonthTitle(monthKey) {
  const info = tripMonthInfo(monthKey);
  if (!info) return monthKey || "";
  try {
    const month = new Intl.DateTimeFormat("ru-RU", { month: "long" })
      .format(new Date(info.year, info.monthIndex, 1));
    return `${month} ${info.year}`;
  } catch {
    return monthKey;
  }
}

/** Проверяет и приводит к одному виду месячный отчёт (для кэша и архива). */
function normalizeTripReport(raw) {
  if (!raw || typeof raw !== "object" || raw.kind !== "trips") return null;
  const info = tripMonthInfo(raw.monthKey);
  if (!info) return null;
  const monthKey = raw.monthKey;
  const daysInMonth = new Date(info.year, info.monthIndex + 1, 0).getDate();
  const days = [];
  const seen = new Set();
  if (Array.isArray(raw.days)) {
    for (const item of raw.days) {
      if (!item || typeof item !== "object") continue;
      const day = Number(item.day);
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth || seen.has(day)) continue;
      const km = Number(item.km);
      const minutes = Number(item.minutes);
      const trips = Number(item.trips);
      if (![km, minutes, trips].every((n) => Number.isFinite(n) && n >= 0)) continue;
      seen.add(day);
      days.push({
        date: `${monthKey}-${String(day).padStart(2, "0")}`,
        day,
        km,
        minutes,
        trips,
      });
    }
  }
  days.sort((a, b) => a.day - b.day);
  const km = Number(raw.km);
  const minutes = Number(raw.minutes);
  const trips = Number(raw.trips);
  if (![km, minutes, trips].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return {
    kind: "trips",
    monthKey,
    monthLabel: typeof raw.monthLabel === "string" && raw.monthLabel.trim()
      ? raw.monthLabel
      : tripMonthTitle(monthKey),
    km,
    minutes,
    trips,
    days,
    sourceAt: Number(raw.sourceAt) || 0,
    at: Number(raw.at) || Number(raw.sourceAt) || 0,
    fetchedAt: Number(raw.fetchedAt) || 0,
    stale: Boolean(raw.stale),
  };
}

/** Сохранённые месяцы, новые сверху. */
function tripArchiveMonths() {
  return Object.keys(relayTripsArchive).sort((a, b) => tripMonthOrder(b) - tripMonthOrder(a));
}

function normalizeTripsArchive(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const currentMonthOrder = tripMonthOrder(currentTripMonthKey());
  for (const [key, value] of Object.entries(raw)) {
    const report = normalizeTripReport(value);
    if (!report || report.monthKey !== key) continue;
    // Текущий (и тем более будущий) месяц в архиве не храним.
    if (tripMonthOrder(report.monthKey) >= currentMonthOrder) continue;
    out[report.monthKey] = report;
  }
  return out;
}

function persistTripsArchive() {
  if (Object.keys(relayTripsArchive).length) safeSet(K.tripsArchive, JSON.stringify(relayTripsArchive));
  else safeRemove(K.tripsArchive);
}

function restoreTripsArchive() {
  let raw = null;
  try {
    raw = JSON.parse(safeGet(K.tripsArchive) || "null");
  } catch {
    raw = null;
  }
  relayTripsArchive = normalizeTripsArchive(raw);
  const total = raw && typeof raw === "object" && !Array.isArray(raw) ? Object.keys(raw).length : 0;
  if (total !== Object.keys(relayTripsArchive).length) persistTripsArchive();
}

/** Переносит залежавшийся отчёт прошлого месяца в архив и чистит текущий кэш. */
function archiveStaleRelayTrips() {
  if (!relayTrips) return false;
  const currentMonthOrder = tripMonthOrder(currentTripMonthKey());
  const monthOrder = tripMonthOrder(relayTrips.monthKey);
  if (monthOrder < 0 || monthOrder >= currentMonthOrder) return false;
  const report = normalizeTripReport(relayTrips);
  if (!report) return false;
  relayTripsArchive[report.monthKey] = report;
  persistTripsArchive();
  relayTrips = null;
  safeRemove(K.trips);
  if (!tripsArchiveMonth || !relayTripsArchive[tripsArchiveMonth]) {
    tripsArchiveMonth = tripArchiveMonths()[0] || "";
  }
  return true;
}

function restoreRelayTrips() {
  restoreTripsArchive();
  let raw = null;
  try {
    raw = JSON.parse(safeGet(K.trips) || "null");
  } catch {
    raw = null;
  }
  relayTrips = normalizeTripReport(raw);
  archiveStaleRelayTrips();
}

function applyRelayTrips(info) {
  if (!info) return;
  if (info.kind === "trips-error") {
    relayTripsError = info.message || "Статистика поездок недоступна.";
    renderRelayTrips();
    return;
  }
  if (info.kind !== "trips") return;
  // Перед приходом нового отчёта убираем в архив отчёт прошлого месяца.
  archiveStaleRelayTrips();
  const report = normalizeTripReport(info);
  if (!report) return;
  report.at = Number(info.sourceAt) || Date.now();
  report.fetchedAt = Date.now();
  relayTrips = report;
  relayTripsError = "";
  safeSet(K.trips, JSON.stringify(relayTrips));
  renderRelayTrips();
}

function renderTripsArchiveChips(months, selected) {
  const host = $("#tripsArchiveMonths");
  if (!host) return;
  const signature = months.join(",");
  if (host.dataset.months !== signature) {
    host.dataset.months = signature;
    host.replaceChildren();
    for (const monthKey of months) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "trips-archive-chip";
      button.dataset.month = monthKey;
      button.textContent = tripMonthTitle(monthKey);
      button.addEventListener("click", () => {
        if (tripsArchiveMonth === monthKey) return;
        tripsArchiveMonth = monthKey;
        renderRelayTrips();
      });
      host.append(button);
    }
  }
  for (const button of host.querySelectorAll(".trips-archive-chip")) {
    const active = button.dataset.month === selected;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

function renderRelayTrips() {
  const weeksHost = $("#tripsWeeks");
  if (!weeksHost) return;
  archiveStaleRelayTrips();
  const now = new Date();
  const currentMonth = currentTripMonthKey(now);
  const isArchive = tripsView === "archive";
  const archivedMonths = tripArchiveMonths();
  if (isArchive && (!tripsArchiveMonth || !relayTripsArchive[tripsArchiveMonth])) {
    tripsArchiveMonth = archivedMonths[0] || "";
  }

  const tabCurrent = $("#tripsTabCurrent");
  const tabArchive = $("#tripsTabArchive");
  if (tabCurrent && tabArchive) {
    tabCurrent.classList.toggle("is-active", !isArchive);
    tabArchive.classList.toggle("is-active", isArchive);
    tabCurrent.setAttribute("aria-selected", String(!isArchive));
    tabArchive.setAttribute("aria-selected", String(isArchive));
    tabCurrent.tabIndex = isArchive ? -1 : 0;
    tabArchive.tabIndex = isArchive ? 0 : -1;
  }
  const card = $("#tripsCard");
  if (card) card.setAttribute("aria-labelledby", isArchive ? "tripsTabArchive" : "tripsTabCurrent");

  const archiveMonthsHost = $("#tripsArchiveMonths");
  if (archiveMonthsHost) {
    archiveMonthsHost.hidden = !isArchive || archivedMonths.length === 0;
    renderTripsArchiveChips(archivedMonths, tripsArchiveMonth);
  }
  const archiveEmpty = $("#tripsArchiveEmpty");
  if (archiveEmpty) archiveEmpty.hidden = !isArchive || archivedMonths.length > 0;
  const archiveFoot = $("#tripsArchiveFoot");
  if (archiveFoot) archiveFoot.hidden = !isArchive;
  const clearArchive = $("#tripsArchiveClear");
  if (clearArchive) clearArchive.disabled = archivedMonths.length === 0;
  const reportHost = $("#tripsReport");
  if (reportHost) reportHost.hidden = isArchive && !relayTripsArchive[tripsArchiveMonth];

  const current = !isArchive && relayTrips && relayTrips.monthKey === currentMonth ? relayTrips : null;
  const report = isArchive ? relayTripsArchive[tripsArchiveMonth] || null : current;
  const info = report ? tripMonthInfo(report.monthKey) : null;

  const month = $("#tripsMonth");
  if (month) month.textContent = report ? tripMonthTitle(report.monthKey) : currentTripMonthLabel();

  const refresh = $("#tripsRefresh");
  if (refresh) {
    refresh.hidden = isArchive;
    refresh.disabled = relayTripsBusy;
    refresh.textContent = relayTripsBusy ? "Запрос…" : "Обновить";
  }

  const km = $("#tripsKm");
  const hours = $("#tripsHours");
  const minutes = $("#tripsMinutes");
  const timeTile = $("#tripsTimeTile");
  const count = $("#tripsCount");
  if (km) km.textContent = report ? tripKmText(report.km) : "—";
  if (hours && minutes) {
    const parts = report ? tripClockParts(report.minutes) : null;
    hours.textContent = parts ? parts.hours : "—";
    minutes.textContent = parts ? parts.minutes : "—";
    if (timeTile) {
      timeTile.setAttribute("aria-label", report ? `Время в пути: ${tripTimeText(report.minutes)}` : "Время в пути: нет данных");
    }
  }
  if (count) count.textContent = report ? String(Number(report.trips) || 0) : "—";

  const byDay = new Map();
  if (report && Array.isArray(report.days)) {
    for (const day of report.days) {
      const n = Number(day.day);
      if (Number.isFinite(n)) byDay.set(n, day);
    }
  }
  const daysInMonth = info ? new Date(info.year, info.monthIndex + 1, 0).getDate() : 0;
  let maxKm = 1;
  for (const day of byDay.values()) {
    maxKm = Math.max(maxKm, Number(day.km) || 0);
  }
  weeksHost.replaceChildren();
  weeksHost.hidden = !report;
  if (report && info) {
    const isCurrentMonth = report.monthKey === currentMonth;
    const lastDay = isCurrentMonth ? Math.min(now.getDate(), daysInMonth) : daysInMonth;
    // Недели — календарные, с понедельника по воскресенье. Первый слот
    // всегда понедельник; дни до начала месяца и после доступного конца —
    // пустые клетки. Иначе 21-е (понедельник) встаёт на седьмой слот.
    const firstWeekday = (new Date(info.year, info.monthIndex, 1).getDay() + 6) % 7;
    for (let weekStart = 1 - firstWeekday; weekStart <= lastDay; weekStart += 7) {
      const start = Math.max(1, weekStart);
      const end = Math.min(weekStart + 6, lastDay);
      const weekKey = `${report.monthKey}-${start}`;
      const isOpen = openTripWeeks.has(weekKey);
      const label = tripWeekLabel(info.year, info.monthIndex, start, end);
      let weekKm = 0;
      for (let dayNumber = start; dayNumber <= end; dayNumber += 1) {
        weekKm += Number(byDay.get(dayNumber)?.km) || 0;
      }

      const block = document.createElement("div");
      block.className = "week-block";
      if (weekKm > 0) block.classList.add("has-trips");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "week-toggle";
      toggle.setAttribute("aria-expanded", String(isOpen));

      const head = document.createElement("span");
      head.className = "week-head";
      const range = document.createElement("span");
      range.className = "week-range";
      range.textContent = label;
      const sum = document.createElement("span");
      sum.className = "week-sum";
      sum.textContent = `${tripKmText(weekKm)} км`;
      const chev = document.createElement("span");
      chev.className = "week-chev";
      chev.setAttribute("aria-hidden", "true");
      chev.textContent = "›";
      head.append(range, sum, chev);

      const bars = document.createElement("span");
      bars.className = "week-bars";
      for (let slot = 0; slot < 7; slot += 1) {
        const dayNumber = weekStart + slot;
        const cell = document.createElement("span");
        cell.className = "week-day";
        const barWrap = document.createElement("span");
        barWrap.className = "week-bar-wrap";
        const fill = document.createElement("i");
        const dayLabel = document.createElement("span");
        dayLabel.className = "week-day-label";
        if (dayNumber < 1 || dayNumber > end) {
          cell.classList.add("blank");
        } else {
          const day = byDay.get(dayNumber);
          if (day) {
            const value = Number(day.km) || 0;
            if (value <= 0) cell.classList.add("zero");
            fill.style.height = `${value > 0 ? Math.max(6, Math.round((value / maxKm) * 100)) : 2}%`;
          } else {
            cell.classList.add("zero");
            fill.style.height = "2px";
          }
          if (isCurrentMonth && dayNumber === now.getDate()) cell.classList.add("today");
          dayLabel.textContent = String(dayNumber).padStart(2, "0");
          const dateLabel = `${String(dayNumber).padStart(2, "0")}.${String(info.monthIndex + 1).padStart(2, "0")}`;
          cell.title = day
            ? `${dateLabel}: ${tripKmText(day.km)} км · ${tripTimeText(day.minutes)} · ${Number(day.trips) || 0}`
            : `${dateLabel}: без поездок`;
        }
        barWrap.append(fill);
        cell.append(barWrap, dayLabel);
        bars.append(cell);
      }
      toggle.append(head, bars);

      const details = document.createElement("div");
      details.className = "week-details";
      details.id = `trip-week-${report.monthKey}-${start}`;
      details.hidden = !isOpen;
      toggle.setAttribute("aria-controls", details.id);
      const headRow = document.createElement("div");
      headRow.className = "week-day-head";
      const heads = [
        ["Дата", "week-col-date"],
        ["Пробег", "week-col-km"],
        ["За рулём", "week-col-time"],
        ["Поездки", "week-col-trips"],
      ];
      for (const [label, cls] of heads) {
        const cell = document.createElement("span");
        cell.className = cls;
        cell.textContent = label;
        headRow.append(cell);
      }
      details.append(headRow);
      for (let dayNumber = start; dayNumber <= end; dayNumber += 1) {
        const day = byDay.get(dayNumber);
        const row = document.createElement("div");
        row.className = "week-day-row";
        if (day && ((Number(day.km) || 0) > 0 || (Number(day.trips) || 0) > 0)) {
          row.classList.add("has-trip");
        }
        const date = document.createElement("span");
        date.className = "week-col-date";
        date.textContent = `${String(dayNumber).padStart(2, "0")}.${String(info.monthIndex + 1).padStart(2, "0")}`;
        const kmCell = document.createElement("span");
        kmCell.className = "week-col-km";
        kmCell.textContent = day ? `${tripKmText(day.km)} км` : "—";
        const timeCell = document.createElement("span");
        timeCell.className = "week-col-time";
        timeCell.textContent = day ? tripTimeText(day.minutes) : "—";
        const tripsCell = document.createElement("span");
        tripsCell.className = "week-col-trips";
        tripsCell.textContent = day ? String(Number(day.trips) || 0) : "0";
        row.append(date, kmCell, timeCell, tripsCell);
        details.append(row);
      }
      toggle.addEventListener("click", () => {
        const next = !openTripWeeks.has(weekKey);
        if (next) openTripWeeks.add(weekKey);
        else openTripWeeks.delete(weekKey);
        details.hidden = !next;
        toggle.setAttribute("aria-expanded", String(next));
      });
      block.append(toggle, details);
      weeksHost.append(block);
    }
  }

  const note = $("#tripsNote");
  if (note) {
    let text = "";
    let error = false;
    let stale = false;
    if (isArchive) {
      if (report) {
        if (report.stale) {
          text = `ГУ не был в сети · данные на ${tripWhenText(report.at)}`;
          stale = true;
        } else if (report.at) {
          text = `Сохранённый отчёт · данные на ${tripWhenText(report.at)}`;
        } else {
          text = "Сохранённый отчёт за прошлый месяц.";
        }
      }
    } else if (relayTripsError) {
      text = relayTripsError;
      error = true;
    } else if (relayTripsBusy) {
      text = "Запрашиваю поездки с ГУ…";
    } else if (relayTripsRequestIds.length) {
      text = "Жду ответ ГУ…";
    } else if (current) {
      const age = current.at ? statusAgeText(Date.now() - current.at) : "только что";
      if (current.stale) {
        text = `ГУ не в сети · данные на ${tripWhenText(current.at)}`;
        stale = true;
      } else {
        text = `Данные с ГУ · обновлено ${age}`;
      }
    } else if (!tgRelayEnabled()) {
      text = "Telegram-релей не настроен — статистика недоступна.";
    } else {
      text = "Данные за текущий месяц ещё не получены.";
    }
    note.textContent = text;
    note.classList.toggle("error", error);
    note.classList.toggle("stale", stale);
  }
}

/** Переключатель «Текущий месяц» / «Архив». Архив — только локальные данные. */
function setTripsView(view) {
  const next = view === "archive" ? "archive" : "current";
  if (tripsView === next) {
    renderRelayTrips();
    return;
  }
  tripsView = next;
  if (next === "archive" && (!tripsArchiveMonth || !relayTripsArchive[tripsArchiveMonth])) {
    tripsArchiveMonth = tripArchiveMonths()[0] || "";
  }
  renderRelayTrips();
}

function clearTripsArchive() {
  // Если месяц сменился, пока страница была открыта, сначала уводим
  // залежавшийся отчёт в архив, чтобы render не вернул его после очистки.
  archiveStaleRelayTrips();
  if (!tripArchiveMonths().length) return;
  if (!confirm("Очистить архив поездок? Текущий месяц останется, сохранённые прошлые месяцы будут удалены. Отменить это действие нельзя.")) return;
  relayTripsArchive = {};
  tripsArchiveMonth = "";
  safeRemove(K.tripsArchive);
  renderRelayTrips();
  toast("Архив поездок очищен");
}

const CHARGE_MONTHS = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

function chargeCountLabel(count) {
  const n = Math.max(0, Number(count) || 0);
  const mod10 = n % 10;
  const mod100 = n % 100;
  let word = "зарядок";
  if (mod10 === 1 && mod100 !== 11) word = "зарядка";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "зарядки";
  return `${n} ${word}`;
}

function chargeDateLabel(at) {
  const date = new Date(Number(at));
  if (!Number.isFinite(date.getTime())) return "дата неизвестна";
  return `${date.getDate()} ${CHARGE_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function chargeTimeLabel(at) {
  const date = new Date(Number(at));
  if (!Number.isFinite(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function chargeOdoLabel(odo) {
  if (odo === null || odo === undefined) return "нет данных";
  const km = Number(odo);
  if (!Number.isFinite(km) || km < 0) return "нет данных";
  return `${Math.round(km).toLocaleString("ru-RU")} км`;
}

function chargeSocCell(caption, value) {
  const cell = document.createElement("div");
  cell.className = "charge-cell";
  const cap = document.createElement("span");
  cap.className = "charge-caption";
  cap.textContent = caption;
  const big = document.createElement("strong");
  big.className = "charge-percent";
  big.append(String(Number.isFinite(Number(value)) ? Number(value) : "—"));
  const pct = document.createElement("small");
  pct.textContent = "%";
  big.append(pct);
  cell.append(cap, big);
  return cell;
}

function chargeTimePoint(caption, text, at) {
  const point = document.createElement("span");
  point.className = "charge-time-point";
  const cap = document.createElement("span");
  cap.className = "charge-caption";
  cap.textContent = caption;
  const value = document.createElement("time");
  value.className = "charge-time";
  value.textContent = text;
  if (at !== null && at !== undefined) {
    const when = Number(at);
    if (Number.isFinite(when)) value.dateTime = new Date(when).toISOString();
  }
  point.append(cap, value);
  return point;
}

function chargeEndTimeText(session, active) {
  if (active) return "сейчас";
  return chargeTimeLabel(session.endedAt) || "—";
}

function chargeNumberLabel(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("ru-RU", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function chargeCurrencySign() {
  const sign = document.createElement("span");
  sign.className = "byn-sign";
  sign.setAttribute("role", "img");
  sign.setAttribute("aria-label", "белорусский рубль");
  return sign;
}

function appendChargeMoney(target, value, approx = false) {
  target.replaceChildren();
  if (approx) target.append("≈ ");
  target.append(`${chargeNumberLabel(value)} `, chargeCurrencySign());
}

function chargeCapacityKwh() {
  const current = Number(battery && battery.capacity);
  return Number.isFinite(current) && current > 0 ? current : CHARGE_DEFAULT_CAPACITY_KWH;
}

function chargeTariffById(id) {
  const wanted = String(id || "");
  if (!wanted) return null;
  return settings.chargeCost.tariffs.find((tariff) => tariff.id === wanted) || null;
}

/** Всплывающее окно выбора тарифа: карточки с названием и ценой, прокрутка при длинном списке. */
function openChargeTariffDialog(tariffs, selectedId, onPick) {
  const dialog = $("#chargeTariffDialog");
  const list = $("#chargeTariffDialogList");
  if (!dialog || !list) return;
  list.replaceChildren();
  for (const tariff of tariffs) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "charge-tariff-option";
    option.classList.toggle("on", tariff.id === selectedId);
    option.setAttribute("aria-pressed", String(tariff.id === selectedId));
    option.dataset.tariffId = tariff.id;
    const optionName = document.createElement("span");
    optionName.className = "charge-tariff-option-name";
    optionName.textContent = tariff.name;
    const optionPrice = document.createElement("span");
    optionPrice.className = "charge-tariff-option-price";
    appendChargeTariffPrice(optionPrice, tariff.price, chargeTariffUnitShort(tariff));
    option.append(optionName, optionPrice);
    option.addEventListener("click", () => {
      onPick(tariff);
      dialog.close();
    });
    list.append(option);
  }
  if (!dialog.open) dialog.showModal();
  const selected = list.querySelector(".charge-tariff-option.on") || list.querySelector(".charge-tariff-option");
  selected?.focus();
}

function chargeDefaultTariff() {
  return settings.chargeCost.tariffs[0] || null;
}

function chargeFactForSession(session) {
  return chargeFacts[String(session.startedAt)] || null;
}

function chargeTariffForSession(session) {
  const fact = chargeFactForSession(session);
  return (fact && chargeTariffById(fact.tariffId)) || chargeDefaultTariff();
}

function chargeLearningSamples(tariffId) {
  const sessions = [];
  if (chargingBook.active) sessions.push(chargingBook.active);
  sessions.push(...chargingBook.sessions);
  const samples = [];
  for (const session of sessions) {
    const fact = chargeFactForSession(session);
    if (!fact || !Number.isFinite(Number(fact.kwh)) || Number(fact.kwh) <= 0) continue;
    const tariff = chargeTariffForSession(session);
    if (!tariff || tariff.id !== tariffId) continue;
    const loss = chargeLossPctEstimate(session, fact.kwh, chargeCapacityKwh());
    if (loss === null) continue;
    samples.push({ startedAt: Number(session.startedAt), loss });
  }
  samples.sort((a, b) => b.startedAt - a.startedAt);
  return samples.map((sample) => sample.loss);
}

function chargeLearnedLossForTariff(tariffId) {
  const samples = chargeLearningSamples(tariffId);
  return { pct: chargeLearnedLossPct(samples), count: samples.length };
}

/* ------------------------------------------- место, станция и оператор */

function chargeSessionEntries() {
  const entries = chargingBook.sessions.slice();
  if (chargingBook.active) entries.unshift(chargingBook.active);
  return entries;
}

function chargePlaceKey(session) {
  const at = Number(session && session.startedAt);
  return Number.isSafeInteger(at) && at > 0 ? String(at) : "";
}

function chargePlaceForSession(session) {
  const key = chargePlaceKey(session);
  return key && chargePlaces[key] ? chargePlaces[key] : null;
}

function normalizeStoredChargeStation(raw) {
  const station = normalizeStation(raw);
  if (!station) return null;
  const distance = Number(raw && raw.distanceM);
  station.distanceM = Number.isFinite(distance) && distance >= 0 ? Math.round(distance) : null;
  station.how = raw && raw.how === "auto" ? "auto" : "manual";
  return station;
}

function normalizeChargePlaces(raw) {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    const startedAt = Number(key);
    if (!Number.isSafeInteger(startedAt) || startedAt <= 0) continue;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
    const at = Number(item.at);
    const odo = Number(item.odo);
    out[String(startedAt)] = {
      lat,
      lon,
      at: Number.isFinite(at) && at > 0 ? Math.trunc(at) : startedAt,
      odo: Number.isInteger(odo) && odo >= 0 ? odo : null,
      source: item.source === "manual" ? "manual" : "gu-odo",
      noAuto: item.noAuto === true,
      station: normalizeStoredChargeStation(item.station),
    };
  }
  return out;
}

function restoreChargePlaces() {
  chargePlaces = normalizeChargePlaces(safeGet(K.chargePlaces));
}

function persistChargePlaces() {
  if (Object.keys(chargePlaces).length) safeSet(K.chargePlaces, JSON.stringify(chargePlaces));
  else safeRemove(K.chargePlaces);
}

function captureChargePlaceForSession(session) {
  const key = chargePlaceKey(session);
  if (!key || chargePlaces[key] || !relayLocation) return false;
  // Привязываем координаты, только если одометр совпадает с пробегом на старте
  // зарядки: машина не двигалась, значит последняя точка ГУ — то же место.
  const startOdo = Number(session.odo);
  if (!Number.isInteger(startOdo) || startOdo < 0) return false;
  if (!Number.isInteger(Number(relayOdo)) || Number(relayOdo) !== startOdo) return false;
  const lat = Number(relayLocation.lat);
  const lon = Number(relayLocation.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return false;
  chargePlaces[key] = {
    lat,
    lon,
    at: relayLocationAt > 0 ? relayLocationAt : Date.now(),
    odo: startOdo,
    source: "gu-odo",
    noAuto: false,
    station: null,
  };
  return true;
}

function chargeDistanceText(distanceM) {
  const meters = Number(distanceM);
  if (!Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) return `${Math.round(meters)} м`;
  return `${chargeNumberLabel(meters / 1000, 1)} км`;
}

function chargeStationConnectorsText(station) {
  const parts = [];
  for (const connector of Array.isArray(station && station.connectors) ? station.connectors : []) {
    const count = Number(connector.count);
    parts.push(Number.isFinite(count) && count > 1 ? `${connector.label} ×${count}` : connector.label);
  }
  if (station && Number(station.maxPowerKw) > 0) parts.push(`до ${chargeNumberLabel(station.maxPowerKw, 0)} кВт`);
  return parts.length ? parts.join(" · ") : "Разъёмы не указаны в OSM";
}

function chargeTariffUnitShort(tariff) {
  return tariff && tariff.unit === "min" ? "мин" : "кВт·ч";
}

function appendChargeTariffPrice(target, price, unit, withUnit = true) {
  target.append(`${chargeNumberLabel(price)} `, chargeCurrencySign());
  if (withUnit) target.append(`/${unit === "min" || unit === "мин" ? "мин" : "кВт·ч"}`);
}

function loadChargingCatalog() {
  if (chargingCatalogStatus === "ready" && chargingCatalog) return Promise.resolve(chargingCatalog);
  if (chargingCatalogPromise) return chargingCatalogPromise;
  chargingCatalogStatus = "loading";
  chargingCatalogError = "";
  renderChargeStationDialog();
  chargingCatalogPromise = fetch("./charging-stations-by.json")
    .then((response) => {
      if (!response.ok) throw new Error(`каталог станций: HTTP ${response.status}`);
      return response.json();
    })
    .then((raw) => {
      const catalog = normalizeStationCatalog(raw);
      if (!catalog || !catalog.stations.length) throw new Error("каталог станций пуст");
      chargingCatalog = catalog;
      chargingCatalogStatus = "ready";
      chargingCatalogError = "";
      chargingCatalogPromise = null;
      reconcileChargePlaces();
      renderChargeStationDialog();
      if (chargesOpen) renderChargeHistory();
      return catalog;
    })
    .catch((error) => {
      chargingCatalogStatus = "error";
      chargingCatalogError = String(error && error.message ? error.message : error);
      chargingCatalogPromise = null;
      renderChargeStationDialog();
      renderChargeHistory();
      return null;
    });
  return chargingCatalogPromise;
}

function clearAutoChargeTariff(session) {
  const key = chargePlaceKey(session);
  const fact = chargeFacts[key];
  if (!fact || fact.auto !== true) return false;
  const next = { ...fact };
  delete next.tariffId;
  delete next.auto;
  if (Object.keys(next).length) chargeFacts[key] = next;
  else delete chargeFacts[key];
  safeSet(K.chargeFacts, JSON.stringify(chargeFacts));
  return true;
}

function applyOperatorChargeTariff(session, plan, { silent = false } = {}) {
  if (!session || !plan || !Number.isFinite(Number(plan.price)) || Number(plan.price) < 0) return false;
  const unit = plan.unit === "min" ? "min" : "kwh";
  const name = String(plan.name || "").trim().slice(0, 80);
  if (!name) return false;
  let tariff = settings.chargeCost.tariffs.find(
    (item) => item.name === name && item.unit === unit && Number(item.price) === Number(plan.price)
  );
  if (!tariff) {
    const used = new Set(settings.chargeCost.tariffs.map((item) => item.id));
    tariff = { id: newChargeTariffId(used), name, price: Number(plan.price), unit };
    settings.chargeCost.tariffs.push(tariff);
    saveSettings();
    applyChargeCostSettingsUI();
  }
  const key = chargePlaceKey(session);
  if (!key) return false;
  chargeFacts[key] = { ...(chargeFacts[key] || {}), tariffId: tariff.id, auto: true };
  safeSet(K.chargeFacts, JSON.stringify(chargeFacts));
  renderChargeHistory();
  renderChargeTariffSettings();
  if (!silent) toast(`Сумма рассчитана по тарифу «${tariff.name}» — справочно`);
  return true;
}

function maybeApplyOperatorChargeTariff(session) {
  if (!settings.chargeCost.enabled) return false;
  const place = chargePlaceForSession(session);
  const planStation = place && place.station;
  if (!planStation) return false;
  const plan = autoOperatorPlan(planStation);
  if (!plan) return false;
  const key = chargePlaceKey(session);
  const fact = chargeFacts[key];
  if (fact && fact.tariffId && fact.auto !== true) return false;
  const current = fact && fact.tariffId ? chargeTariffById(fact.tariffId) : null;
  if (fact && fact.auto === true && !current) return false;
  if (
    fact && fact.auto === true && current
    && current.name === plan.name
    && current.unit === plan.unit
    && Number(current.price) === Number(plan.price)
  ) return false;
  return applyOperatorChargeTariff(session, plan, { silent: true });
}

function reconcileChargePlaces() {
  if (chargePlacesReconciling) return;
  chargePlacesReconciling = true;
  let placesChanged = false;
  let factsChanged = false;
  try {
    const liveKeys = new Set(chargeSessionEntries().map(chargePlaceKey).filter(Boolean));
    for (const key of Object.keys(chargePlaces)) {
      if (!liveKeys.has(key)) {
        delete chargePlaces[key];
        placesChanged = true;
      }
    }
    for (const session of chargeSessionEntries()) {
      const key = chargePlaceKey(session);
      if (!key) continue;
      if (!chargePlaces[key] && captureChargePlaceForSession(session)) placesChanged = true;
      const place = chargePlaces[key];
      if (!place) continue;
      if (!place.station && !place.noAuto && chargingCatalogStatus === "ready" && chargingCatalog) {
        const match = pickAutoStation(chargingCatalog.stations, place);
        if (match) {
          place.station = normalizeStoredChargeStation({ ...match, how: "auto" });
          placesChanged = true;
        }
      }
      if (place.station && maybeApplyOperatorChargeTariff(session)) factsChanged = true;
    }
    if (placesChanged) persistChargePlaces();
  } finally {
    chargePlacesReconciling = false;
  }
  if (factsChanged) renderChargeTariffSettings();
  if ((placesChanged || factsChanged) && chargesOpen) renderChargeHistory();
}

function chargeStationDialogWhereText() {
  if (!chargeStationDialogPoint) return "Координаты авто ещё не получены с ГУ.";
  const lat = Number(chargeStationDialogPoint.lat);
  const lon = Number(chargeStationDialogPoint.lon);
  const when = chargeStationDialogPointAt > 0 ? chargeSyncTimeLabel(chargeStationDialogPointAt) : "";
  return `Координаты ГУ: ${lat.toFixed(5)}, ${lon.toFixed(5)}${when ? ` · ${when}` : ""}`;
}

function renderChargeStationDialog() {
  const dialog = $("#chargeStationDialog");
  if (!dialog) return;
  const where = $("#chargeStationDialogWhere");
  if (where) where.textContent = chargeStationDialogWhereText();
  const note = $("#chargeStationDialogNote");
  if (note) {
    if (!chargeStationDialogPoint) {
      note.textContent = "Откройте «Состояние авто», когда ГУ на связи: координаты придут в /status. Пока можно открыть карту 2Chargers в браузере.";
    } else if (
      chargeStationDialogSession
      && chargePlaceForSession(chargeStationDialogSession)
      && chargePlaceForSession(chargeStationDialogSession).source === "gu-odo"
    ) {
      note.textContent = "Место зарядки определено по координатам ГУ: одометр на старте совпал с последним пробегом авто.";
    } else {
      note.textContent = "Для этой зарядки координаты выбраны вручную или по последнему месту авто. Проверьте, что станция та самая.";
    }
  }
  const status = $("#chargeStationDialogStatus");
  const list = $("#chargeStationDialogList");
  if (!status || !list) return;
  list.replaceChildren();
  chargeStationDialogCandidates = [];
  const selectedId = chargeStationDialogSession
    ? (chargePlaceForSession(chargeStationDialogSession)?.station?.id || "")
    : "";
  const clearButton = $("#chargeStationDialogClear");
  if (clearButton) clearButton.hidden = !selectedId;
  if (!chargeStationDialogPoint) {
    status.textContent = "Нет координат для поиска станций.";
    status.className = "charge-station-dialog-status";
    return;
  }
  if (chargingCatalogStatus === "loading" || chargingCatalogStatus === "idle") {
    status.textContent = "Загружаю каталог станций…";
    status.className = "charge-station-dialog-status busy";
    return;
  }
  if (chargingCatalogStatus === "error" || !chargingCatalog) {
    status.textContent = "Не удалось загрузить каталог станций. Можно открыть карту 2Chargers в браузере.";
    status.className = "charge-station-dialog-status error";
    return;
  }
  const found = nearbyStations(chargingCatalog.stations, chargeStationDialogPoint, {
    radiusM: STATION_SEARCH_RADIUS_M,
    limit: 8,
  });
  let candidates = found;
  if (!candidates.length) {
    candidates = nearbyStations(chargingCatalog.stations, chargeStationDialogPoint, { radiusM: 0, limit: 4 });
  }
  chargeStationDialogCandidates = candidates;
  if (!candidates.length) {
    status.textContent = "В каталоге нет станций с координатами.";
    status.className = "charge-station-dialog-status";
    return;
  }
  status.textContent = found.length
    ? `Рядом найдено ${candidates.length}. Выберите станцию, где заряжается авто.`
    : "В радиусе 1 км станций не найдено. Показаны ближайшие — проверьте расстояние.";
  status.className = "charge-station-dialog-status";
  for (const station of candidates) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "charge-station-option";
    option.dataset.stationId = station.id;
    const selected = station.id === selectedId;
    option.classList.toggle("on", selected);
    option.setAttribute("aria-pressed", String(selected));
    const top = document.createElement("span");
    top.className = "charge-station-option-top";
    const name = document.createElement("strong");
    name.textContent = station.name;
    const distance = document.createElement("span");
    distance.className = "charge-station-option-distance";
    distance.textContent = chargeDistanceText(station.distanceM);
    top.append(name, distance);
    const meta = document.createElement("span");
    meta.className = "charge-station-option-meta";
    meta.textContent = `${station.operator || "Оператор не указан"} · ${chargeStationConnectorsText(station)}`;
    option.append(top, meta);
    if (station.address) {
      const address = document.createElement("span");
      address.className = "charge-station-option-address";
      address.textContent = station.address;
      option.append(address);
    }
    list.append(option);
  }
}

function openChargeStationDialog(session) {
  const dialog = $("#chargeStationDialog");
  if (!dialog || !session) return;
  const place = chargePlaceForSession(session);
  chargeStationDialogSession = session;
  if (place) {
    chargeStationDialogPoint = { lat: place.lat, lon: place.lon };
    chargeStationDialogPointAt = place.at;
  } else if (relayLocation) {
    chargeStationDialogPoint = { lat: Number(relayLocation.lat), lon: Number(relayLocation.lon) };
    chargeStationDialogPointAt = relayLocationAt > 0 ? relayLocationAt : Date.now();
  } else {
    chargeStationDialogPoint = null;
    chargeStationDialogPointAt = 0;
  }
  renderChargeStationDialog();
  if (!dialog.open) dialog.showModal();
  if (chargeStationDialogPoint) loadChargingCatalog();
}

function closeChargeStationDialog() {
  const dialog = $("#chargeStationDialog");
  if (dialog && dialog.open) dialog.close();
  chargeStationDialogSession = null;
  chargeStationDialogCandidates = [];
}

function selectChargeStationForSession(station) {
  const session = chargeStationDialogSession;
  if (!session || !chargeStationDialogPoint) return;
  const normalized = normalizeStation(station);
  if (!normalized) return;
  const key = chargePlaceKey(session);
  if (!key) return;
  let place = chargePlaces[key];
  const previousStationId = place && place.station ? place.station.id : "";
  if (!place) {
    const startOdo = Number(session.odo);
    place = {
      lat: Number(chargeStationDialogPoint.lat),
      lon: Number(chargeStationDialogPoint.lon),
      at: chargeStationDialogPointAt || Date.now(),
      odo: Number.isInteger(startOdo) && startOdo >= 0 ? startOdo : null,
      source: "manual",
      noAuto: false,
      station: null,
    };
    chargePlaces[key] = place;
  }
  const distance = Number(station.distanceM);
  place.station = normalizeStoredChargeStation({
    ...normalized,
    distanceM: Number.isFinite(distance) ? distance : normalized.distanceM,
    how: "manual",
  });
  place.noAuto = false;
  // Повторный выбор той же станции не должен сбрасывать уже выбранный
  // операторский тариф (например, DC при двух вариантах AC/DC).
  if (normalized.id !== previousStationId) clearAutoChargeTariff(session);
  persistChargePlaces();
  maybeApplyOperatorChargeTariff(session);
  renderChargeHistory();
  closeChargeStationDialog();
  toast("Станция выбрана");
}

function clearChargeStationForSession() {
  const session = chargeStationDialogSession;
  const place = session ? chargePlaceForSession(session) : null;
  if (!session || !place) return;
  place.station = null;
  place.noAuto = true;
  clearAutoChargeTariff(session);
  persistChargePlaces();
  renderChargeHistory();
  closeChargeStationDialog();
  toast("Станция убрана — автоподбор для этой зарядки отключён");
}

function stationBlockForSession(session) {
  const place = chargePlaceForSession(session);
  const station = place && place.station;
  const block = document.createElement("div");
  block.className = "charge-place";
  const head = document.createElement("div");
  head.className = "charge-place-head";
  const label = document.createElement("span");
  label.className = "charge-place-label";
  label.textContent = "Станция зарядки";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "charge-place-edit";
  edit.textContent = station ? "Изменить" : "Выбрать";
  edit.setAttribute("aria-label", station ? "Изменить станцию зарядки" : "Выбрать станцию зарядки");
  head.append(label, edit);
  block.append(head);

  if (!station) {
    const text = document.createElement("p");
    text.className = "charge-place-empty";
    if (place) {
      text.textContent = chargingCatalogStatus === "loading"
        ? "Ищу станции рядом с местом зарядки…"
        : place.noAuto
          ? "Станция не выбрана. Автоподбор для этой зарядки отключён."
          : "Рядом нет единственной очевидной станции. Выберите её из списка.";
    } else {
      text.textContent = relayLocation
        ? "Место зарядки не определено: пробег авто изменился или координат на старте не было. Можно посмотреть станции у последнего места."
        : "Координаты авто ещё не получены с ГУ — станция пока неизвестна.";
    }
    block.append(text);
  } else {
    const nameRow = document.createElement("div");
    nameRow.className = "charge-place-name-row";
    const name = document.createElement("strong");
    name.className = "charge-place-name";
    name.textContent = station.name;
    const distance = document.createElement("span");
    distance.className = "charge-place-distance";
    distance.textContent = chargeDistanceText(station.distanceM) || (station.how === "auto" ? "по геолокации" : "");
    nameRow.append(name, distance);
    block.append(nameRow);
    const meta = document.createElement("p");
    meta.className = "charge-place-meta";
    meta.textContent = `Оператор: ${station.operator || "не указан"} · ${chargeStationConnectorsText(station)}`;
    block.append(meta);
    if (station.address) {
      const address = document.createElement("p");
      address.className = "charge-place-address";
      address.textContent = station.address;
      block.append(address);
    }
    const origin = document.createElement("p");
    origin.className = "charge-place-origin";
    origin.textContent = station.how === "auto"
      ? "Определено по координатам ГУ и пробегу"
      : "Выбрано вручную";
    block.append(origin);

    if (settings.chargeCost.enabled) {
      const advice = stationTariffAdvice(station);
      if (advice) {
        const box = document.createElement("div");
        box.className = "charge-operator-tariff";
        const title = document.createElement("div");
        title.className = "charge-operator-tariff-title";
        title.textContent = `Тариф оператора · справочно на ${advice.checkedAt}`;
        box.append(title);
        const currentFact = chargeFactForSession(session);
        const currentTariff = chargeFactForSession(session) ? chargeTariffForSession(session) : null;
        if (advice.plans.length) {
          const planRow = document.createElement("div");
          planRow.className = "charge-operator-tariff-plans";
          for (const plan of advice.plans) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "charge-operator-tariff-plan";
            button.dataset.operatorPlan = plan.id;
            const chosen = Boolean(
              currentFact && currentFact.auto === true && currentTariff
              && currentTariff.name === plan.name && currentTariff.unit === plan.unit
              && Number(currentTariff.price) === Number(plan.price)
            );
            button.classList.toggle("on", chosen);
            button.setAttribute("aria-pressed", String(chosen));
            button.append(`${plan.label} · `);
            appendChargeTariffPrice(button, plan.price, plan.unit);
            planRow.append(button);
          }
          box.append(planRow);
        }
        for (const range of advice.ranges) {
          const line = document.createElement("p");
          line.className = "charge-operator-tariff-range";
          line.append(`${range.label}: ${chargeNumberLabel(range.min)}–${chargeNumberLabel(range.max)} `, chargeCurrencySign(), "/кВт·ч");
          box.append(line);
        }
        if (advice.plans.length > 1) {
          const hint = document.createElement("p");
          hint.className = "charge-operator-tariff-hint";
          hint.textContent = "Выберите разъём, которым заряжались: тариф зависит от AC/DC.";
          box.append(hint);
        } else if (advice.plans.length === 1 && advice.ranges.length) {
          const hint = document.createElement("p");
          hint.className = "charge-operator-tariff-hint";
          hint.textContent = hintTextForRanges(advice.ranges);
          box.append(hint);
        } else if (!advice.plans.length && advice.ranges.length) {
          const hint = document.createElement("p");
          hint.className = "charge-operator-tariff-hint";
          hint.textContent = "Точная цена зависит от станции или времени. Укажите свой тариф в редакторе зарядки.";
          box.append(hint);
        }
        for (const noteText of advice.notes) {
          const note = document.createElement("p");
          note.className = "charge-operator-tariff-note";
          note.textContent = noteText;
          box.append(note);
        }
        const source = document.createElement("a");
        source.className = "charge-operator-tariff-source";
        source.href = advice.sourceUrl;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        source.textContent = "Сайт оператора ↗";
        box.append(source);
        box.addEventListener("click", (event) => event.stopPropagation());
        box.addEventListener("click", (event) => {
          const button = event.target.closest("button[data-operator-plan]");
          if (!button) return;
          const plan = advice.plans.find((item) => item.id === button.dataset.operatorPlan);
          if (plan) applyOperatorChargeTariff(session, plan);
        });
        block.append(box);
      } else {
        const noTariff = document.createElement("p");
        noTariff.className = "charge-place-empty";
        noTariff.textContent = station.operator
          ? "Тариф этого оператора в справочнике не указан — выберите свой тариф в редакторе."
          : "Оператор не указан в OSM — тариф нужно выбрать в редакторе.";
        block.append(noTariff);
      }
    }
  }
  block.addEventListener("click", (event) => event.stopPropagation());
  edit.addEventListener("click", (event) => {
    event.stopPropagation();
    openChargeStationDialog(session);
  });
  return block;
}

function hintTextForRanges(ranges) {
  const labels = ranges.map((range) => range.label).join(", ");
  return `Для ${labels} точная цена зависит от станции или времени — укажите свой тариф в редакторе.`;
}

function chargeCostBreakdown(session) {
  if (!settings.chargeCost.enabled) return null;
  const tariff = chargeTariffForSession(session);
  if (!tariff) return null;
  const unit = tariff.unit === "min" ? "min" : "kwh";
  const fact = chargeFactForSession(session) || {};
  const capacityKwh = chargeCapacityKwh();
  const learned = chargeLearnedLossForTariff(tariff.id);
  const automaticEnergy = chargeGridEnergyEstimate(session, capacityKwh, learned.pct);
  const manualKwh = Number(fact.kwh);
  const manualAmount = Number(fact.amount);
  const hasManualKwh = Number.isFinite(manualKwh) && manualKwh > 0;
  const hasManualAmount = Number.isFinite(manualAmount) && manualAmount >= 0;
  let energy = null;
  let sum = null;
  let durationMs = null;
  let minutes = null;
  if (unit === "min") {
    durationMs = chargeSessionDurationMs(session);
    if (durationMs === null) return null;
    minutes = durationMs / 60000;
    energy = hasManualKwh ? manualKwh : (automaticEnergy === null ? 0 : automaticEnergy);
    sum = hasManualAmount ? manualAmount : chargeMinuteCost(durationMs, tariff.price);
  } else {
    if (automaticEnergy === null) return null;
    energy = hasManualKwh
      ? manualKwh
      : hasManualAmount && tariff.price > 0
        ? manualAmount / tariff.price
        : automaticEnergy;
    sum = hasManualAmount ? manualAmount : energy * tariff.price;
  }
  if (!Number.isFinite(energy) || !Number.isFinite(sum)) return null;
  return {
    tariff,
    unit,
    energy,
    sum,
    price: tariff.price,
    durationMs,
    minutes,
    lossPct: learned.pct,
    samples: learned.count,
    manual: hasManualKwh || hasManualAmount,
    manualKwh: hasManualKwh,
    manualAmount: hasManualAmount,
  };
}

function chargeInputValue(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(2).replace(".", ",");
}

function chargeLossHint(tariffId) {
  const learned = chargeLearnedLossForTariff(tariffId);
  return learned.count > 0
    ? `Потери тарифа: ${chargeNumberLabel(learned.pct, 1)}% · правок: ${learned.count}`
    : `Потери тарифа: ${chargeNumberLabel(learned.pct, 1)}% · стартовые`;
}

function setChargeEditorOpen(item, editor, toggle, open) {
  if (!item || !editor) return;
  editor.hidden = !open;
  item.classList.toggle("editing", open);
  if (toggle) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.hidden = open;
  }
}

function createChargeEditor(session, cost) {
  const editor = document.createElement("div");
  editor.className = "charge-edit";
  editor.hidden = true;

  const head = document.createElement("div");
  head.className = "charge-edit-head";
  const title = document.createElement("strong");
  title.textContent = "Тариф и фактические данные";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "charge-edit-close";
  close.setAttribute("aria-label", "Закрыть редактирование");
  close.innerHTML = '<svg class="ic"><use href="#i-close"/></svg>';
  head.append(title, close);

  const tariffField = document.createElement("div");
  tariffField.className = "field charge-tariff-field";
  const tariffCap = document.createElement("span");
  tariffCap.textContent = "Тариф";
  const chosenTariff = (cost && cost.tariff) || chargeDefaultTariff();
  let selectedTariff = chosenTariff || null;
  const tariffButton = document.createElement("button");
  tariffButton.type = "button";
  tariffButton.className = "charge-tariff-current";
  tariffButton.setAttribute("aria-haspopup", "dialog");
  tariffButton.setAttribute("aria-controls", "chargeTariffDialog");
  tariffButton.innerHTML = '<span class="charge-tariff-current-name"></span>'
    + '<span class="charge-tariff-current-price"></span>'
    + '<svg class="ic"><use href="#i-chev"/></svg>';
  const tariffButtonName = tariffButton.querySelector(".charge-tariff-current-name");
  const tariffButtonPrice = tariffButton.querySelector(".charge-tariff-current-price");
  const renderTariffButton = () => {
    tariffButtonName.textContent = selectedTariff ? selectedTariff.name : "Выберите тариф";
    tariffButtonPrice.replaceChildren();
    if (selectedTariff) {
      appendChargeTariffPrice(tariffButtonPrice, selectedTariff.price, chargeTariffUnitShort(selectedTariff));
    }
    tariffButton.setAttribute(
      "aria-label",
      selectedTariff
        ? `Тариф: ${selectedTariff.name}, ${chargeNumberLabel(selectedTariff.price)} белорусских рублей за ${chargeTariffUnitShort(selectedTariff)}. Изменить`
        : "Выбрать тариф"
    );
  };
  renderTariffButton();
  tariffField.append(tariffCap, tariffButton);

  const numbers = document.createElement("div");
  numbers.className = "charge-edit-numbers";
  const kwhField = document.createElement("label");
  kwhField.className = "field";
  const kwhCap = document.createElement("span");
  kwhCap.textContent = "кВт·ч из сети";
  const kwhInput = document.createElement("input");
  kwhInput.type = "text";
  kwhInput.inputMode = "decimal";
  kwhInput.autocomplete = "off";
  kwhInput.spellcheck = false;
  kwhInput.className = "charge-edit-kwh";
  kwhField.append(kwhCap, kwhInput);
  const amountField = document.createElement("label");
  amountField.className = "field";
  const amountCap = document.createElement("span");
  amountCap.textContent = "Сумма, ";
  amountCap.append(chargeCurrencySign());
  const amountInput = document.createElement("input");
  amountInput.type = "text";
  amountInput.inputMode = "decimal";
  amountInput.autocomplete = "off";
  amountInput.spellcheck = false;
  amountInput.className = "charge-edit-amount";
  amountField.append(amountCap, amountInput);
  numbers.append(kwhField, amountField);

  const help = document.createElement("p");
  help.className = "charge-edit-help";
  const helpText = (tariff) => {
    const manualSaved = Boolean(cost && (cost.manualKwh || cost.manualAmount));
    const tail = tariff && tariff.unit === "min"
      ? "Сумма считается по длительности зарядки; кВт·ч нужны для обучения потерям."
      : "Исправленные кВт·ч обучают этот тариф.";
    return `${manualSaved ? "Сохранено вручную. " : ""}`
      + `${chargeLossHint(tariff ? tariff.id : "")}. ${tail}`;
  };
  help.textContent = helpText(chosenTariff);
  const status = document.createElement("p");
  status.className = "form-status charge-edit-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const actions = document.createElement("div");
  actions.className = "charge-edit-actions";
  const save = document.createElement("button");
  save.type = "button";
  save.className = "wide primary charge-edit-save";
  save.textContent = "Сохранить";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "wide ghost charge-edit-reset";
  reset.textContent = "Сбросить к расчёту";
  actions.append(save, reset);
  editor.append(head, tariffField, numbers, help, status, actions);

  if (cost) {
    kwhInput.value = chargeInputValue(cost.energy);
    amountInput.value = chargeInputValue(cost.sum);
  }
  let manualKwh = Boolean(cost && cost.manualKwh);
  let manualAmount = Boolean(cost && cost.manualAmount);

  const priceOfTariff = () => {
    return selectedTariff ? selectedTariff.price : 0;
  };
  const inputNumber = (input) => Number(String(input.value || "").trim().replace(",", "."));
  const clearStatus = () => {
    status.textContent = "";
    status.classList.remove("error", "ok");
  };

  const chooseTariff = (tariff) => {
    if (!tariff || (selectedTariff && tariff.id === selectedTariff.id)) return;
    selectedTariff = tariff;
    renderTariffButton();
    const price = priceOfTariff();
    if (!manualKwh) {
      const auto = chargeGridEnergyEstimate(
        session,
        chargeCapacityKwh(),
        chargeLearnedLossForTariff(selectedTariff.id).pct
      );
      if (auto !== null) {
        kwhInput.value = chargeInputValue(auto);
      }
    }
    if (!manualAmount) {
      if (tariff.unit === "min") {
        const duration = chargeSessionDurationMs(session);
        const sum = chargeMinuteCost(duration, price);
        if (sum !== null) amountInput.value = chargeInputValue(sum);
      } else {
        const kwh = inputNumber(kwhInput);
        if (Number.isFinite(kwh) && kwh > 0 && price > 0) {
          amountInput.value = chargeInputValue(kwh * price);
        }
      }
    } else if (tariff.unit !== "min") {
      const kwh = inputNumber(kwhInput);
      if (Number.isFinite(kwh) && kwh > 0 && price > 0) {
        amountInput.value = chargeInputValue(kwh * price);
      }
    }
    help.textContent = helpText(selectedTariff);
    clearStatus();
  };
  tariffButton.addEventListener("click", () => {
    openChargeTariffDialog(settings.chargeCost.tariffs, selectedTariff ? selectedTariff.id : "", chooseTariff);
  });
  kwhInput.addEventListener("input", () => {
    manualKwh = true;
    kwhInput.removeAttribute("aria-invalid");
    clearStatus();
    const kwh = inputNumber(kwhInput);
    const price = priceOfTariff();
    if ((!selectedTariff || selectedTariff.unit !== "min") && Number.isFinite(kwh) && kwh > 0 && price > 0) {
      amountInput.value = chargeInputValue(kwh * price);
    }
  });
  amountInput.addEventListener("input", () => {
    manualAmount = true;
    amountInput.removeAttribute("aria-invalid");
    clearStatus();
    const amount = inputNumber(amountInput);
    const price = priceOfTariff();
    if ((!selectedTariff || selectedTariff.unit !== "min") && Number.isFinite(amount) && amount >= 0 && price > 0) {
      if (amount > 0) manualKwh = true;
      kwhInput.value = chargeInputValue(amount / price);
    }
  });
  close.addEventListener("click", () => {
    const item = editor.closest(".charge-item");
    setChargeEditorOpen(item, editor, item && item.querySelector(".charge-edit-toggle"), false);
  });
  save.addEventListener("click", () => {
    const tariff = selectedTariff;
    const kwh = inputNumber(kwhInput);
    const amount = inputNumber(amountInput);
    if (!tariff) {
      status.textContent = "Выберите тариф.";
      status.classList.add("error");
      return;
    }
    const unitMin = tariff.unit === "min";
    if (!unitMin && !manualAmount && (!Number.isFinite(kwh) || kwh <= 0)) {
      kwhInput.setAttribute("aria-invalid", "true");
      status.textContent = "Введите фактические кВт·ч числом больше 0.";
      status.classList.add("error");
      return;
    }
    kwhInput.removeAttribute("aria-invalid");
    if (!Number.isFinite(amount) || amount < 0) {
      amountInput.setAttribute("aria-invalid", "true");
      status.textContent = "Введите сумму числом, например 29,33.";
      status.classList.add("error");
      return;
    }
    // Если числа не редактировали, сохраняем только тариф: иначе
    // автоматически посчитанные кВт·ч замораживались бы на моменте нажатия
    // «Сохранить» (особенно опасно во время ещё идущей зарядки — после её
    // окончания сумма/кВт·ч оставались прежними и весь заряд считался неверно).
    chargeFacts[String(session.startedAt)] = chargeFactForSave({
      tariffId: tariff.id,
      manualKwh,
      manualAmount,
      kwh: Math.round(kwh * 100) / 100,
      amount: Math.round(amount * 100) / 100,
    });
    safeSet(K.chargeFacts, JSON.stringify(chargeFacts));
    renderChargeHistory();
    renderChargeTariffSettings();
    toast(manualKwh || manualAmount
      ? "Зарядка уточнена — потери тарифа обновлены"
      : "Тариф зарядки изменён");
  });
  reset.addEventListener("click", () => {
    const key = String(session.startedAt);
    const tariff = selectedTariff;
    if (!tariff) {
      toast("Выберите тариф");
      return;
    }
    if (chargeDefaultTariff() && tariff.id === chargeDefaultTariff().id) chargeFacts[key] = {};
    else chargeFacts[key] = { tariffId: tariff.id };
    if (!chargeFacts[key].tariffId) delete chargeFacts[key];
    safeSet(K.chargeFacts, JSON.stringify(chargeFacts));
    renderChargeHistory();
    renderChargeTariffSettings();
    toast("Возвращён расчёт по тарифу");
  });

  return editor;
}

function createChargeItem(session, active) {
  const startSoc = Number(session.startSoc);
  const endSoc = Number(session.endSoc);
  const odoText = chargeOdoLabel(session.odo);
  const date = new Date(Number(session.startedAt));
  const dateText = chargeDateLabel(session.startedAt);
  const startTimeText = chargeTimeLabel(session.startedAt);
  const endAt = active ? null : Number(session.endedAt);
  const endTimeText = chargeEndTimeText(session, active);
  const endDateText = active ? "" : chargeDateLabel(endAt);
  const cost = chargeCostBreakdown(session);
  const editable = Boolean(cost);

  const item = document.createElement("article");
  item.className = `${active ? "charge-item active" : "charge-item"}${editable ? " charge-editable" : ""}`;
  item.dataset.startedAt = String(session.startedAt);
  item.setAttribute("role", "listitem");
  item.setAttribute(
    "aria-label",
    `${dateText}: ${active ? "зарядка идёт" : "зарядка"} с ${startSoc} до ${endSoc}%, `
      + `начало в ${startTimeText}, ${active ? "конец пока неизвестен"
        : `конец в ${endTimeText}, ${endDateText}`}, `
      + `пробег при старте ${odoText}`
      + (cost ? `, сумма за зарядку примерно ${chargeNumberLabel(cost.sum)} Br` : "")
      + (editable ? ", нажмите, чтобы выбрать тариф и исправить кВт·ч или сумму" : "")
  );

  const head = document.createElement("div");
  head.className = "charge-item-head";
  const when = document.createElement("div");
  when.className = "charge-when";
  const dateEl = document.createElement("time");
  dateEl.className = "charge-date";
  dateEl.textContent = dateText;
  if (Number.isFinite(date.getTime())) dateEl.dateTime = date.toISOString();
  when.append(dateEl);
  head.append(when);
  if (active) {
    const badge = document.createElement("span");
    badge.className = "charge-badge";
    badge.textContent = "идёт зарядка";
    head.append(badge);
  } else if (endDateText && endDateText !== dateText) {
    const endWhen = document.createElement("div");
    endWhen.className = "charge-when charge-when-end";
    const endDateEl = document.createElement("time");
    endDateEl.className = "charge-date";
    endDateEl.textContent = endDateText;
    const endDate = new Date(endAt);
    if (Number.isFinite(endDate.getTime())) endDateEl.dateTime = endDate.toISOString();
    endWhen.append(endDateEl);
    head.append(endWhen);
  }
  item.append(head);

  const times = document.createElement("div");
  times.className = "charge-times";
  times.append(
    chargeTimePoint("Время начала", startTimeText, session.startedAt),
    chargeTimePoint("Время конца", endTimeText, endAt)
  );
  item.append(times);

  const values = document.createElement("div");
  values.className = "charge-values";
  const arrow = document.createElement("span");
  arrow.className = "charge-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";
  values.append(chargeSocCell("Начало", startSoc), arrow, chargeSocCell(active ? "Сейчас" : "Конец", endSoc));
  item.append(values);

  const bottom = document.createElement("div");
  bottom.className = "charge-bottom";
  const caption = document.createElement("span");
  caption.className = "charge-caption";
  caption.textContent = "Пробег при старте";
  const odo = document.createElement("span");
  odo.className = "charge-odo";
  if (odoText === "нет данных") odo.classList.add("missing");
  odo.textContent = odoText;
  bottom.append(caption, odo);
  item.append(bottom);
  item.append(stationBlockForSession(session));

  if (cost) {
    const costRow = document.createElement("div");
    costRow.className = "charge-cost";
    const costLabel = document.createElement("span");
    costLabel.className = "charge-cost-label";
    costLabel.textContent = active ? "Сумма сейчас" : "Сумма за зарядку";
    const costDetail = document.createElement("small");
    costDetail.className = "charge-cost-detail";
    const tariffPrefix = cost.tariff.name ? `${cost.tariff.name} · ` : "";
    const nowrap = (text) => {
      const part = document.createElement("span");
      part.textContent = text;
      return part;
    };
    const pricePart = document.createElement("span");
    if (cost.unit === "min") {
      pricePart.append(`${chargeNumberLabel(cost.price)} `, chargeCurrencySign(), "/мин");
      if (cost.manualAmount) {
        costDetail.append(`${tariffPrefix}сумма вручную · `, pricePart);
      } else {
        costDetail.append(
          `${tariffPrefix}`,
          nowrap(formatChargeDuration(cost.durationMs)),
          " × ",
          pricePart
        );
      }
    } else {
      pricePart.append(`${chargeNumberLabel(cost.price)} `, chargeCurrencySign(), "/кВт·ч");
      costDetail.append(
        `${tariffPrefix}${cost.manual ? "факт: " : "из сети ≈ "}`,
        nowrap(`${chargeNumberLabel(cost.energy)} кВт·ч`),
        " · ",
        pricePart
      );
    }
    const costSum = document.createElement("strong");
    costSum.className = "charge-cost-sum";
    appendChargeMoney(costSum, cost.sum, true);
    costLabel.append(costDetail);
    costRow.append(costLabel, costSum);
    item.append(costRow);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "charge-edit-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.textContent = cost.manual
      ? "Изменить тариф и фактические данные"
      : cost.unit === "min"
        ? "Изменить тариф и сумму"
        : "Изменить тариф и кВт·ч";
    const editor = createChargeEditor(session, cost);
    item.append(toggle, editor);
    editor.addEventListener("click", (event) => event.stopPropagation());
    item.addEventListener("click", (event) => {
      if (!editor.hidden) return;
      if (!event.target.closest || event.target.closest(".charge-edit")) return;
      setChargeEditorOpen(item, editor, toggle, true);
    });
  }
  return item;
}

function chargeSyncTimeLabel(at) {
  const n = Number(at);
  if (!Number.isFinite(n) || n <= 0) return "";
  const date = new Date(n);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return `сегодня, ${chargeTimeLabel(n)}`;
  const day = `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`;
  const year = date.getFullYear() === now.getFullYear() ? "" : `.${date.getFullYear()}`;
  return `${day}${year}, ${chargeTimeLabel(n)}`;
}

/** Короткий статус синхронизации истории зарядок с ГУ. */
function chargeSyncStatusText() {
  if (relayChargesSyncing) return "Запрашиваю историю с ГУ…";
  if (relayChargesError) return relayChargesError;
  if (relayChargesNotice) return relayChargesNotice;
  if (chargesServer.since > 0 && chargesServer.syncedAt > 0) {
    return `Данные с ГУ · обновлено ${chargeSyncTimeLabel(chargesServer.syncedAt)}`;
  }
  if (!tgRelayEnabled()) return "Telegram-релей выключен · история с ГУ недоступна";
  if (tgRelayConfigProblem()) return "Telegram-релей не настроен · история с ГУ недоступна";
  return "История с ГУ ещё не запрашивалась";
}

const CHARGE_TOTAL_PERIODS = [
  { key: "3", months: 3, title: "За 3 месяца" },
  { key: "6", months: 6, title: "За 6 месяцев" },
  { key: "12", months: 12, title: "За год" },
  { key: "all", months: null, title: "За всё время" },
];

function chargeTotalsPeriodDef(key) {
  return CHARGE_TOTAL_PERIODS.find((period) => period.key === key)
    || CHARGE_TOTAL_PERIODS[CHARGE_TOTAL_PERIODS.length - 1];
}

function chargeStartedInPeriod(session, period, ref = new Date()) {
  const at = Number(session && session.startedAt);
  if (!Number.isFinite(at)) return false;
  if (!period.months) return true;
  const start = new Date(ref.getFullYear(), ref.getMonth() - (period.months - 1), 1).getTime();
  return at >= start;
}

function chargeCostSum(sessions) {
  let total = 0;
  let found = false;
  for (const session of sessions) {
    const cost = chargeCostBreakdown(session);
    if (!cost) continue;
    total += cost.sum;
    found = true;
  }
  return found ? total : null;
}

function renderChargeTotals(view) {
  const box = $("#chargeTotals");
  if (!box) return;
  const sessions = [...(view.active ? [view.active] : []), ...view.sessions];
  if (!settings.chargeCost.enabled || sessions.length === 0) {
    box.hidden = true;
    return;
  }
  const allTotal = chargeCostSum(sessions);
  if (allTotal === null) {
    box.hidden = true;
    return;
  }
  const now = new Date();
  const period = chargeTotalsPeriodDef(chargeTotalsPeriod);
  const periodSessions = period.months
    ? sessions.filter((session) => chargeStartedInPeriod(session, period, now))
    : sessions;
  const periodTotalEl = $("#chargePeriodTotal");
  if (periodTotalEl) appendChargeMoney(periodTotalEl, chargeCostSum(periodSessions) ?? 0, true);
  const periodLabel = $("#chargePeriodLabel");
  if (periodLabel) periodLabel.textContent = period.title;
  const periodSub = $("#chargePeriodSub");
  if (periodSub) periodSub.textContent = chargeCountLabel(periodSessions.length);
  $$("#chargePeriodTabs button").forEach((button) => {
    const on = button.dataset.chargePeriod === period.key;
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", String(on));
  });
  box.hidden = false;
}

function renderChargeHistory() {
  const host = $("#chargesList");
  if (!host) return;
  const view = chargeHistory(chargingBook);
  const count = view.sessions.length + (view.active ? 1 : 0);
  const countEl = $("#chargesCount");
  if (countEl) countEl.textContent = chargeCountLabel(count);
  renderChargeTotals(view);
  const editHint = $("#chargesEditHint");
  if (editHint) {
    editHint.hidden = !settings.chargeCost.enabled || count === 0;
    if (settings.chargeCost.enabled && count > 0) {
      editHint.textContent = settings.chargeCost.tariffs.length
        ? "Нажмите на зарядку, чтобы выбрать тариф и исправить кВт·ч или сумму."
        : "Добавьте тариф: Настройки → Основное → Стоимость зарядки.";
    }
  }
  const clearBtn = $("#chargesClear");
  if (clearBtn) clearBtn.disabled = count === 0;
  const empty = $("#chargesEmpty");
  if (empty) empty.hidden = count > 0;

  const sync = $("#chargesSyncStatus");
  if (sync) {
    sync.textContent = chargeSyncStatusText();
    sync.classList.toggle("error", Boolean(relayChargesError));
    sync.classList.toggle("busy", relayChargesSyncing);
    sync.classList.toggle("ok", !relayChargesSyncing && !relayChargesError && chargesServer.since > 0);
  }
  const refresh = $("#chargesRefresh");
  if (refresh) {
    refresh.disabled = relayChargesSyncing;
    refresh.textContent = relayChargesSyncing ? "Запрос…" : "Обновить";
  }

  const fragment = document.createDocumentFragment();
  if (view.active) fragment.append(createChargeItem(view.active, true));
  for (const session of view.sessions) fragment.append(createChargeItem(session, false));
  host.replaceChildren(fragment);
}

function clearChargeHistory() {
  const count = chargingBook.sessions.length + (chargingBook.active ? 1 : 0);
  if (count === 0) return;
  if (!confirm("Очистить всю историю зарядок? Это действие нельзя отменить.")) return;
  chargingBook = normalizeChargeBook(null);
  safeSet(K.charges, JSON.stringify(chargingBook));
  chargeFacts = {};
  safeRemove(K.chargeFacts);
  chargePlaces = {};
  safeRemove(K.chargePlaces);
  // Серверную историю эта команда не чистит. Отметка не даёт старому отчёту
  // ГУ вернуть удалённые записи при следующем синке.
  chargesClearedAt = Date.now();
  persistChargesMeta();
  renderChargeHistory();
  toast("История зарядок очищена");
}

/** Мета синхронизации с ГУ (since/syncedAt) и время последней очистки истории. */
function restoreChargesMeta() {
  let server = null;
  try {
    server = JSON.parse(safeGet(K.chargesServer) || "null");
  } catch {
    server = null;
  }
  const since = Number(server && server.since);
  const syncedAt = Number(server && server.syncedAt);
  chargesServer =
    server &&
    Number.isSafeInteger(since) &&
    since > 0 &&
    Number.isFinite(syncedAt) &&
    syncedAt > 0
      ? { since, syncedAt }
      : { since: 0, syncedAt: 0 };
  const cleared = Number(safeGet(K.chargesClearedAt) || "0");
  chargesClearedAt = Number.isFinite(cleared) && cleared > 0 ? cleared : 0;
}

function persistChargesMeta() {
  if (chargesServer.since > 0 && chargesServer.syncedAt > 0) {
    safeSet(K.chargesServer, JSON.stringify(chargesServer));
  } else {
    safeRemove(K.chargesServer);
  }
  if (chargesClearedAt > 0) safeSet(K.chargesClearedAt, String(chargesClearedAt));
  else safeRemove(K.chargesClearedAt);
}

function restoreChargingBook() {
  restoreChargesMeta();
  chargeFacts = normalizeChargeFacts(safeGet(K.chargeFacts));
  restoreChargePlaces();
  chargeTotalsPeriod = chargeTotalsPeriodDef(safeGet(K.chargeTotalsPeriod)).key;
  let raw = null;
  try {
    raw = JSON.parse(safeGet(K.charges) || "null");
  } catch {
    raw = null;
  }
  chargingBook = normalizeChargeBook(raw);
  renderChargeHistory();
}

/** Детерминированный id серверной зарядки: gu-<startedAt>, при коллизии — суффикс. */
function chargeServerId(startedAt, used) {
  const base = `gu-${startedAt}`;
  let id = base;
  let n = 1;
  while (used.has(id)) {
    n += 1;
    id = `${base}-${n}`;
  }
  used.add(id);
  return id;
}

/**
 * Применяет полностью собранную и сверенную историю зарядок с ГУ.
 *
 * Книга = серверные записи (активная — из отчёта) + legacy-сессии локальной
 * книги, начатые до since (до начала серверного учёта). Локальные сессии
 * после since не дублируем. Записи сервера, начатые не позже chargesClearedAt,
 * не возвращаем после «Очистить историю».
 *
 * Без валидного since>0 книгу не трогаем и локальное наблюдение не выключаем.
 */
function applyRelayCharges(info) {
  const since = Number(info && info.since);
  const entries = Array.isArray(info && info.entries) ? info.entries : [];
  if (!Number.isFinite(since) || since <= 0) {
    relayChargesNotice = "ГУ ещё не ведёт историю зарядок · локальные наблюдения продолжаются";
    renderChargeHistory();
    return false;
  }

  const clearedAt = chargesClearedAt > 0 ? chargesClearedAt : 0;
  const serverEntries = entries.filter((entry) => entry.startedAt > clearedAt);
  const serverStarts = new Set(serverEntries.map((entry) => entry.startedAt));

  const legacy = [];
  for (const session of chargingBook.sessions) {
    if (session.startedAt >= since) continue;
    if (session.startedAt <= clearedAt) continue;
    if (serverStarts.has(session.startedAt)) continue;
    legacy.push({ ...session });
  }
  const legacyActive = chargingBook.active;
  if (
    legacyActive &&
    legacyActive.startedAt < since &&
    legacyActive.startedAt > clearedAt &&
    !serverStarts.has(legacyActive.startedAt)
  ) {
    // Локальная активная зарядка, начатая до серверного учёта: сохраняем её
    // как завершённую на последнем известном максимуме. Активную ведёт отчёт ГУ.
    legacy.push({
      id: legacyActive.id,
      startedAt: legacyActive.startedAt,
      endedAt: legacyActive.maxAt,
      startSoc: legacyActive.startSoc,
      endSoc: legacyActive.endSoc,
      odo: legacyActive.odo,
    });
  }

  const used = new Set();
  const sessions = [];
  for (const session of legacy) {
    if (used.has(session.id)) continue;
    used.add(session.id);
    sessions.push(session);
  }

  const ordered = serverEntries.slice().sort((a, b) => b.startedAt - a.startedAt);
  let active = null;
  for (const entry of ordered) {
    const id = chargeServerId(entry.startedAt, used);
    if (entry.endedAt === 0) {
      const activeEntry = {
        id,
        startedAt: entry.startedAt,
        startSoc: entry.startSoc,
        endSoc: entry.endSoc,
        odo: entry.odo,
        maxAt: entry.maxAt,
      };
      if (active) {
        // Защита от невалидного отчёта: активная может быть только одна.
        sessions.push({ ...activeEntry, endedAt: activeEntry.maxAt });
      } else {
        active = activeEntry;
      }
      continue;
    }
    sessions.push({
      id,
      startedAt: entry.startedAt,
      endedAt: entry.endedAt,
      startSoc: entry.startSoc,
      endSoc: entry.endSoc,
      odo: entry.odo,
    });
  }

  let last = null;
  if (active) {
    last = { soc: active.endSoc, odo: active.odo, at: active.maxAt };
  } else if (sessions.length) {
    const newest = sessions.slice().sort((a, b) => b.startedAt - a.startedAt)[0];
    last = { soc: newest.endSoc, odo: newest.odo, at: newest.endedAt };
  }

  chargingBook = normalizeChargeBook({ v: 1, last, active, sessions });
  safeSet(K.charges, JSON.stringify(chargingBook));
  chargesServer = { since, syncedAt: Date.now() };
  persistChargesMeta();
  relayChargesError = "";
  relayChargesNotice = "";
  reconcileChargePlaces();
  renderChargeHistory();
  return true;
}

function relayChargesOfflineText(message) {
  if (/не в сети|не на связи/i.test(String(message || ""))) {
    return "ГУ не в сети · показана сохранённая история";
  }
  return String(message || "История зарядок недоступна.").trim();
}

async function clearRelayChargesRequests() {
  const pending = relayChargesRequestIds;
  relayChargesRequestIds = [];
  for (const item of pending) await deleteRelayServiceMessage(item.id);
}

async function cleanupRelayChargesRequests() {
  const now = Date.now();
  const pending = [];
  for (const item of relayChargesRequestIds) {
    if (now - item.at > RELAY_CHARGES_TIMEOUT_MS) await deleteRelayServiceMessage(item.id);
    else pending.push(item);
  }
  relayChargesRequestIds = pending;
}

function armRelayChargesTimeout() {
  clearTimeout(relayChargesTimer);
  const attempt = relayChargesAttempt;
  relayChargesTimer = setTimeout(() => {
    if (attempt !== relayChargesAttempt || !relayChargesSyncing) return;
    failRelayCharges("ГУ не ответило за 25 с · история не обновлена");
  }, RELAY_CHARGES_TIMEOUT_MS);
}

function failRelayCharges(message) {
  clearTimeout(relayChargesTimer);
  relayChargesTimer = 0;
  relayChargesSyncing = false;
  relayChargesPending = null;
  relayChargesAttempt += 1;
  relayChargesError = message || "Не удалось получить историю зарядок с ГУ";
  relayChargesNotice = "";
  renderChargeHistory();
  clearRelayChargesRequests().catch(() => {});
}

async function sendRelayChargesPage(page) {
  const pending = relayChargesPending;
  if (!pending || !relayChargesSyncing) return;
  if (!Number.isInteger(page) || page < 1 || page > RELAY_CHARGES_MAX_PAGES) {
    failRelayCharges("Ответ ГУ содержит недопустимый номер страницы · история не обновлена");
    return;
  }
  pending.nextPage = page;
  const text = relayOutgoing(`${RELAY_CHARGES_COMMAND} ${page}`);
  if (!text) {
    failRelayCharges("Не удалось сформировать запрос истории зарядок.");
    return;
  }
  armRelayChargesTimeout();
  let result;
  try {
    result = await tgrelaySendMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      thread: settings.tgRelay.thread,
      text,
      fetchImpl: nativeFetch || fetch,
    });
  } catch {
    if (relayChargesPending === pending) {
      failRelayCharges("Ошибка Telegram: не удалось отправить запрос истории зарядок");
    }
    return;
  }
  if (relayChargesPending !== pending) return;
  if (!result.ok) {
    failRelayCharges(`Ошибка Telegram: ${result.error || "запрос истории зарядок не отправлен"}`);
    return;
  }
  const messageId = Number(result.data && result.data.result && result.data.result.message_id);
  if (Number.isFinite(messageId) && messageId > 0) {
    relayChargesRequestIds.push({ id: messageId, at: Date.now() });
  }
  renderChargeHistory();
}

async function requestRelayCharges({ manual = false } = {}) {
  if (relayChargesSyncing) return;
  if (!tgRelayEnabled()) {
    if (manual) toast("Telegram-релей выключен — история с ГУ недоступна.");
    renderChargeHistory();
    return;
  }
  const problem = tgRelayConfigProblem();
  if (problem) {
    if (manual) toast(problem);
    renderChargeHistory();
    return;
  }
  relayChargesAttempt += 1;
  relayChargesSyncing = true;
  relayChargesError = "";
  relayChargesNotice = "";
  relayChargesPending = {
    attempt: relayChargesAttempt,
    pages: 0,
    total: 0,
    since: 0,
    entries: [],
    nextPage: 1,
  };
  renderChargeHistory();
  await sendRelayChargesPage(1);
}

function finishRelayChargesSync(pending) {
  if (!pending) return;
  const total = pending.total;
  const entries = pending.entries;
  if (entries.length !== total) {
    failRelayCharges(
      `Ответ ГУ неполный: получено ${entries.length} из ${total} записей · история не обновлена`
    );
    return;
  }
  let previous = null;
  let activeCount = 0;
  for (const entry of entries) {
    if (previous !== null && entry.startedAt >= previous) {
      failRelayCharges("Записи ГУ о зарядках не по порядку · история не обновлена");
      return;
    }
    previous = entry.startedAt;
    if (entry.endedAt === 0) activeCount += 1;
  }
  if (activeCount > 1) {
    failRelayCharges("Ответ ГУ содержит несколько активных зарядок · история не обновлена");
    return;
  }
  clearTimeout(relayChargesTimer);
  relayChargesTimer = 0;
  relayChargesSyncing = false;
  relayChargesPending = null;
  relayChargesAttempt += 1;
  relayChargesError = "";
  applyRelayCharges({ entries, total, since: pending.since, pages: pending.pages });
}

async function handleRelayChargesReply(info, messageId) {
  const pending = relayChargesPending;
  if (!pending || !relayChargesSyncing) return;
  if (info.kind === "charges-error") {
    await deleteRelayServiceMessage(messageId);
    failRelayCharges(relayChargesOfflineText(info.message));
    return;
  }
  if (info.kind !== "charges") return;
  if (info.page !== pending.nextPage) {
    await deleteRelayServiceMessage(messageId);
    failRelayCharges("Ответ ГУ не соответствует запросу · история не обновлена");
    return;
  }
  if (info.page === 1) {
    pending.pages = info.pages;
    pending.total = info.total;
    pending.since = info.since;
  } else if (
    pending.pages !== info.pages ||
    pending.total !== info.total ||
    pending.since !== info.since
  ) {
    await deleteRelayServiceMessage(messageId);
    failRelayCharges("Страницы истории зарядок ГУ не согласованы · история не обновлена");
    return;
  }
  pending.entries.push(...info.entries);
  if (pending.entries.length > pending.total) {
    await deleteRelayServiceMessage(messageId);
    failRelayCharges(
      `Ответ ГУ содержит больше записей, чем заявлено (${pending.entries.length} из ${pending.total}) · история не обновлена`
    );
    return;
  }
  await deleteRelayServiceMessage(messageId);
  if (info.page < pending.pages) {
    await clearRelayChargesRequests();
    if (relayChargesPending !== pending || !relayChargesSyncing) return;
    await sendRelayChargesPage(info.page + 1);
    return;
  }
  await clearRelayChargesRequests();
  finishRelayChargesSync(pending);
}

async function requestRelayTrips({ manual = false } = {}) {
  if (relayTripsBusy) return;
  const fail = (message) => {
    relayTripsError = message;
    renderRelayTrips();
    if (manual) toast(message);
  };
  if (!tgRelayEnabled()) return fail("Telegram-релей не настроен — статистика недоступна.");
  const problem = tgRelayConfigProblem();
  if (problem) return fail(problem);
  const text = relayOutgoing(RELAY_TRIPS_COMMAND);
  if (!text) return fail("Не удалось сформировать запрос /trips.");

  relayTripsBusy = true;
  relayTripsError = "";
  relayTripsLastRequestAt = Date.now();
  renderRelayTrips();
  try {
    const result = await tgrelaySendMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      thread: settings.tgRelay.thread,
      text,
      fetchImpl: nativeFetch || fetch,
    });
    if (!result.ok) {
      fail(result.error || "Telegram не принял запрос поездок");
      return;
    }
    const messageId = Number(result.data && result.data.result && result.data.result.message_id);
    if (Number.isFinite(messageId) && messageId > 0) {
      relayTripsRequestIds.push({ id: messageId, at: Date.now() });
    }
    if (manual) toast("Запрос поездок отправлен");
  } catch {
    fail("Не удалось запросить поездки через Telegram.");
  } finally {
    relayTripsBusy = false;
    renderRelayTrips();
  }
}

async function relayMaybeRequestTrips({ force = false } = {}) {
  archiveStaleRelayTrips();
  if (!tgRelayEnabled() || relayTripsBusy || relayTripsRequestIds.length) return;
  if (tgRelayConfigProblem()) return;
  if (!force) {
    const now = Date.now();
    if (relayTripsLastRequestAt && now - relayTripsLastRequestAt < RELAY_TRIPS_INTERVAL_MS) return;
    const current = relayTrips && relayTrips.monthKey === currentTripMonthKey();
    if (current && relayTrips.at && now - relayTrips.at < RELAY_TRIPS_INTERVAL_MS) return;
  }
  await requestRelayTrips();
}

/** Пинутая выше загрузка поездок: при открытии приложения и при возврате связи. */
function relayRequestTripsOnOpen() {
  if (!tgRelayEnabled() || tgRelayConfigProblem()) return;
  relayTripsLastRequestAt = 0;
  void relayMaybeRequestTrips({ force: true }).catch(() => {});
}

/**
 * GU только что вернулась в сеть. Просим поездки сразу; если в этот момент
 * висел старый /trips (он может истечь через 25 с), повторим через 30 с — при
 * условии, что за это время свежий отчёт так и не пришёл.
 */
/**
 * Связь с ГУ вернулась, пока открыта история зарядок. Если запрос уже висел,
 * даём ему завершиться (он истечёт за 25 с) и через 30 с повторяем; если ответ
 * уже обновил chargesServer.syncedAt — второй запрос не нужен.
 */
function relayRefreshChargesAfterReconnect() {
  if (!chargesOpen || !tgRelayEnabled() || tgRelayConfigProblem()) return;
  const started = Date.now();
  clearTimeout(relayChargesReconnectTimer);
  const retry = () => {
    relayChargesReconnectTimer = 0;
    if (!chargesOpen || relayChargesSyncing || tgRelayConfigProblem()) return;
    if (chargesServer.syncedAt >= started) return;
    requestRelayCharges().catch(() => {});
  };
  if (!relayChargesSyncing) {
    requestRelayCharges().catch(() => {});
  }
  relayChargesReconnectTimer = setTimeout(retry, 30000);
}

async function relayRefreshTripsAfterReconnect() {
  relayTripsLastRequestAt = 0;
  const started = Date.now();
  await relayMaybeRequestTrips({ force: true }).catch(() => {});
  if (relayTrips && Number(relayTrips.fetchedAt) >= started) return;
  clearTimeout(relayTripsReconnectTimer);
  relayTripsReconnectTimer = setTimeout(() => {
    relayTripsReconnectTimer = 0;
    if (relayAsleep) return;
    if (relayTrips && Number(relayTrips.fetchedAt) >= started) return;
    relayTripsLastRequestAt = 0;
    void relayMaybeRequestTrips({ force: true }).catch(() => {});
  }, 30000);
}

async function clearRelayTripsRequests() {
  const pending = relayTripsRequestIds;
  relayTripsRequestIds = [];
  for (const item of pending) await deleteRelayServiceMessage(item.id);
}

async function cleanupRelayTripsRequests() {
  const now = Date.now();
  const pending = [];
  for (const item of relayTripsRequestIds) {
    if (now - item.at > 25000) await deleteRelayServiceMessage(item.id);
    else pending.push(item);
  }
  relayTripsRequestIds = pending;
}

async function relayMaybeRequestTemp() {
  if (!tgRelayEnabled() || !relayAsleep) return;
  if (Date.now() - relayTempLastRequestAt < RELAY_TEMP_INTERVAL_MS) return;
  relayTempLastRequestAt = Date.now();
  const text = relayOutgoing("/temp");
  if (!text) return;
  const result = await tgrelaySendMessage({
    token: settings.tgRelay.token,
    chat: settings.tgRelay.chat,
    thread: settings.tgRelay.thread,
    text,
    fetchImpl: nativeFetch || fetch,
  });
  if (!result.ok) {
    relayReportError(result.error || "Telegram не принял запрос температуры");
    setRelayLinkPill("error");
    return;
  }
  const messageId = Number(result.data && result.data.result && result.data.result.message_id);
  if (Number.isFinite(messageId) && messageId > 0) {
    relayTempRequestIds.push({ id: messageId, at: Date.now() });
  }
}

async function relayMaybeRequestScreen() {
  if (!settings.guScreenAuto || relayScreenRequested || relayScreenSending) return;
  relayScreenRequested = true;
  relayScreenSending = true;
  relayScreenRequestAt = Date.now();
  relayScreenError = "";
  relayScreenErrorAt = 0;
  renderLinkCheck();
  try {
    const text = relayOutgoing(RELAY_SCREEN_COMMAND);
    if (!text) return;
    const result = await tgrelaySendMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      thread: settings.tgRelay.thread,
      text,
      fetchImpl: nativeFetch || fetch,
    });
    if (!result.ok) {
      const message = result.error || "Telegram не принял запрос экрана ГУ";
      relayScreenError = message;
      relayScreenErrorAt = Date.now();
      relayReportError(message);
      setRelayLinkPill("error");
    }
  } catch (err) {
    const message = (err && err.message) || "Нет связи с Telegram";
    relayScreenError = message;
    relayScreenErrorAt = Date.now();
    relayReportError(message);
    setRelayLinkPill("error");
  } finally {
    relayScreenSending = false;
    renderLinkCheck();
  }
}

async function relayMaybeRequestStatus({ force = false } = {}) {
  if (!relayStatusSettleGate.allows()) return { sent: false, reason: "settle" };
  const now = Date.now();
  // Обычно раз в 15 с; после сетевой ошибки — раньше (2/4/8/12 с), но только
  // внутри 90-секундного окна. После ответа/отправки снова обычный интервал.
  if (!force && now < relayStatusRetry.nextRequestAt(relayStatusLastRequestAt, RELAY_STATUS_INTERVAL_MS)) {
    return { sent: false, reason: "interval" };
  }
  // Один /status за раз: иначе нельзя достоверно сопоставить ответ с
  // ревизией, с которой он был запрошен.
  if (relayStatusRequestIds.length) return { sent: false, reason: "pending" };
  if (relayOutbox.hasPending()) return { sent: false, reason: "outbox" };
  const requestRevision = climateRevision.snapshot();
  relayStatusLastRequestAt = now;
  const text = relayOutgoing(RELAY_STATUS_COMMAND);
  if (!text) return { sent: false, reason: "no-command" };
  const result = await tgrelaySendMessage({
    token: settings.tgRelay.token,
    chat: settings.tgRelay.chat,
    thread: settings.tgRelay.thread,
    text,
    fetchImpl: nativeFetch || fetch,
  });
  if (!result.ok) {
    const message = result.error || "Telegram не принял запрос статуса";
    relayLastStatusError = message;
    relayLastStatusErrorAt = Date.now();
    if (isTransientStatusError(result)) relayStatusRetry.fail(result, relayLastStatusErrorAt);
    relayReportError(message);
    setRelayLinkPill("error");
    renderLinkCheck();
    return { sent: false, reason: "send-error", error: message };
  }
  relayStatusRetry.reset();
  relayLastStatusError = "";
  relayLastStatusErrorAt = 0;
  const messageId = Number(result.data && result.data.result && result.data.result.message_id);
  relayCommandBurst = 0;
  relayStatusRequestIds.push({
    id: Number.isFinite(messageId) && messageId > 0 ? messageId : 0,
    // Время начала отправки, а не получения ответа API: сообщение модуля
    // может прийти раньше, чем вернётся HTTP-ответ Telegram. Иначе на медленной
    // сети собственный свежий /status отсеивался бы как «старый».
    at: now,
    revision: requestRevision,
  });
  renderLinkCheck();
  return { sent: true };
}

/** Версия прошивки: ответ модуля на /ip (строка «Версия: …»). Не чаще раза в 10 минут. */
async function relayMaybeRequestFirmware() {
  if (!tgRelayEnabled() || tgRelayConfigProblem()) return;
  if (relayFirmwareBusy || relayFirmwareRequestIds.length) return;
  const now = Date.now();
  if (now - relayFirmwareLastRequestAt < RELAY_FIRMWARE_INTERVAL_MS) return;
  relayFirmwareLastRequestAt = now;
  relayFirmwareBusy = true;
  relayFirmwareError = "";
  relayFirmwareErrorAt = 0;
  renderLinkCheck();
  try {
    const text = relayOutgoing(RELAY_FIRMWARE_COMMAND);
    if (!text) return;
    const result = await tgrelaySendMessage({
      token: settings.tgRelay.token,
      chat: settings.tgRelay.chat,
      thread: settings.tgRelay.thread,
      text,
      fetchImpl: nativeFetch || fetch,
    });
    if (!result.ok) {
      const message = result.error || "Telegram не принял запрос версии прошивки";
      relayFirmwareError = message;
      relayFirmwareErrorAt = Date.now();
      relayReportError(message);
      setRelayLinkPill("error");
      return;
    }
    const messageId = Number(result.data && result.data.result && result.data.result.message_id);
    relayFirmwareRequestIds.push({
      id: Number.isFinite(messageId) && messageId > 0 ? messageId : 0,
      at: Date.now(),
    });
  } catch (err) {
    const message = (err && err.message) || "Нет связи с Telegram";
    relayFirmwareError = message;
    relayFirmwareErrorAt = Date.now();
    relayReportError(message);
    setRelayLinkPill("error");
  } finally {
    relayFirmwareBusy = false;
    renderLinkCheck();
  }
}

/* ---------------------------------------------- будильники DF Box preheat */
function loadAlarmStore() {
  try {
    return normalizeAlarmStore(JSON.parse(safeGet(K.alarms) || "null"));
  } catch {
    return normalizeAlarmStore(null);
  }
}

function saveAlarmStore() {
  try {
    safeSet(K.alarms, JSON.stringify(alarmStore));
  } catch {
    /* приватный режим */
  }
}

function alarmTransportReady() {
  return tgRelayEnabled() && !tgRelayConfigProblem();
}

function alarmNotReadyText() {
  if (!tgRelayEnabled()) {
    return "Будильники DF Box работают через Telegram-релей. Он выключен — включите «Управлять через Telegram-канал или группу» в Настройках → Связь.";
  }
  const problem = tgRelayConfigProblem();
  if (problem) return `Telegram-релей настроен не полностью: ${problem}`;
  return "";
}

function clearAlarmPending(request) {
  if (request && alarmPending !== request) return;
  alarmPending = null;
  if (alarmRequestTimer) {
    clearTimeout(alarmRequestTimer);
    alarmRequestTimer = 0;
  }
}

/** Ответ бота «ALARMS {json}»: разбираем, удаляем служебные сообщения, будим ожидающий запрос. */
async function relayTakeAlarmReply(msg) {
  const parsed = parseAlarmsReply(msg && msg.text);
  if (!parsed) return false;
  const pending = alarmPending;
  if (!pending) {
    addLog("⚠️ Будильники DF Box: ответ без ожидающего запроса");
    return true;
  }
  clearAlarmPending(pending);
  if (pending.id) await deleteRelayServiceMessage(pending.id);
  if (msg.message_id) await deleteRelayServiceMessage(msg.message_id);
  if (parsed.error === "bad_reply") {
    pending.resolve({ ok: false, code: "bad_reply", error: parsed.parseError });
    return true;
  }
  if (parsed.action && pending.action && parsed.action !== pending.action) {
    pending.resolve({
      ok: false,
      code: "bad_request",
      error: `Ответ DF Box Связи относится к «${parsed.action}», а запрошено «${pending.action}». Повторите.`,
    });
    return true;
  }
  if (!parsed.ok) {
    const code = parsed.error || "failed";
    pending.resolve({ ok: false, code, error: alarmErrorText(code, parsed.text) });
    return true;
  }
  pending.resolve({ ok: true, data: parsed.data || {}, action: parsed.action || pending.action });
  return true;
}

/** Один запрос /alarms <action> через Telegram-релей; без параллельных запросов. */
function alarmRequestSend(action, payload = null, extra = {}) {
  return new Promise((resolve) => {
    if (alarmPending) {
      resolve({ ok: false, code: "busy", error: alarmErrorText("busy") });
      return;
    }
    if (!alarmTransportReady()) {
      resolve({ ok: false, code: "relay", error: alarmNotReadyText() || alarmErrorText("relay") });
      return;
    }
    const command = alarmCommandText(action, action === "list" ? null : payload);
    if (!command) {
      resolve({ ok: false, code: "bad_request", error: "Не удалось собрать команду будильника." });
      return;
    }
    const text = relayOutgoing(command);
    if (!text) {
      resolve({ ok: false, code: "relay", error: alarmErrorText("relay") });
      return;
    }
    const request = { action, at: Date.now(), id: 0, extra, resolve };
    // Резервируем до await, чтобы двойной клик не отправил два запроса.
    alarmPending = request;
    Promise.resolve()
      .then(() =>
        tgrelaySendMessage({
          token: settings.tgRelay.token,
          chat: settings.tgRelay.chat,
          thread: settings.tgRelay.thread,
          text,
          fetchImpl: nativeFetch || fetch,
        })
      )
      .then((result) => {
        if (alarmPending !== request) return;
        if (!result.ok) {
          clearAlarmPending(request);
          resolve({ ok: false, code: "telegram", error: alarmErrorText("telegram", result.error || "") });
          return;
        }
        const messageId = Number(result.data && result.data.result && result.data.result.message_id);
        request.id = Number.isFinite(messageId) && messageId > 0 ? messageId : 0;
        request.at = Date.now();
        alarmRequestTimer = setTimeout(() => {
          if (alarmPending !== request) return;
          clearAlarmPending(request);
          if (request.id) void deleteRelayServiceMessage(request.id);
          resolve({ ok: false, code: "no_reply", error: alarmErrorText("no_reply") });
        }, ALARM_REQUEST_TIMEOUT_MS);
      })
      .catch((err) => {
        if (alarmPending !== request) return;
        clearAlarmPending(request);
        resolve({
          ok: false,
          code: "telegram",
          error: alarmErrorText("telegram", (err && err.message) || ""),
        });
      });
  });
}

function relayMessageTargetsUs(msg) {
  if (!msg || !msg.chat) return false;
  const targetChat = Number(normalizeRelayChat(settings.tgRelay.chat));
  if (!Number.isFinite(targetChat) || Number(msg.chat.id) !== targetChat) return false;
  const targetThread = normalizeRelayThread(settings.tgRelay.thread);
  const msgThread = Number(msg.message_thread_id) || 0;
  if (targetThread) return msgThread === Number(targetThread);
  return msgThread === 0;
}

function relayScreenDataUrl(result) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < result.bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, result.bytes.subarray(i, i + chunk));
  }
  return `data:${result.mime || "image/jpeg"};base64,${btoa(binary)}`;
}

async function relayTakeGuScreen(msg) {
  if (!Array.isArray(msg && msg.photo) || !msg.photo.length) return false;
  if (String(msg.caption || "").trim() !== GU_SCREEN_CAPTION) return false;
  let pick = msg.photo[0];
  for (const p of msg.photo) {
    if ((Number(p.width) || 0) > (Number(pick.width) || 0)) pick = p;
  }
  let result;
  try {
    result = await tgrelayDownloadFile({
      token: settings.tgRelay.token,
      fileId: pick.file_id,
      fetchImpl: nativeFetch || fetch,
      timeoutMs: 30000,
    });
  } catch (err) {
    result = { ok: false, error: err.message || "Нет связи с Telegram" };
  }
  if (result.ok) {
    const dataUrl = relayScreenDataUrl(result);
    const gotAt = Date.now();
    safeSet(K.guScreen, dataUrl);
    safeSet(K.guScreenAt, String(gotAt));
    guScreenAt = gotAt;
    relayScreenError = "";
    relayScreenErrorAt = 0;
    syncGuScreen();
    addLog(`🖥 Экран ГУ обновлён · ${linkClockText(gotAt)}`);
    renderLinkCheck();
  } else {
    relayScreenError = result.error || "ошибка Telegram";
    relayScreenErrorAt = Date.now();
    addLog(`⚠️ Не удалось получить экран ГУ: ${relayScreenError}`);
    renderLinkCheck();
  }
  await deleteRelayServiceMessage(msg.message_id);
  return true;
}

async function relayPollUpdatesOnce() {
  const result = await tgrelayPollUpdates({
    token: settings.tgRelay.token,
    offset: relayUpdatesOffset,
    fetchImpl: nativeFetch || fetch,
  });
  if (!result.ok) {
    // Не сдвигаем уже назначенный повтор на каждом 2-секундном тике: иначе
    // /status так и не успеет отправиться, пока не восстановится getUpdates.
    if (!relayStatusRetry.nextAt && isTransientStatusError(result)) {
      relayStatusRetry.fail(result, Date.now());
    }
    relayReportError(result.error || "Telegram не принял запрос статуса");
    setRelayLinkPill("error");
    return;
  }
  if (relayError) {
    relayError = "";
    relayErrorAt = 0;
    renderTgRelayStatus();
    renderLinkCheck();
    setRelayLinkPill("connecting");
  }
  if (result.nextOffset !== relayUpdatesOffset) {
    relayUpdatesOffset = result.nextOffset;
    safeSet(K.relayOffset, String(relayUpdatesOffset));
  }
  for (const update of result.updates) {
    const msg = update.message || update.channel_post;
    if (!msg || !relayMessageTargetsUs(msg)) continue;
    const observedAt = telegramMessageTime(msg);
    // Сообщения пользователей не являются статусом; статус присылает бот.
    if (msg.from && msg.from.is_bot === false) continue;
    if (
      msg.from &&
      msg.from.is_bot &&
      /^\/(?:screen|alarms?)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(String(msg.text || "").trim())
    ) {
      continue;
    }
    if (await relayTakeGuScreen(msg)) continue;
    if (await relayTakeAlarmReply(msg)) continue;
    const charges = parseRelayChargesText(msg.text);
    if (charges) {
      if (relayChargesSyncing) await handleRelayChargesReply(charges, msg.message_id);
      continue;
    }
    if (looksLikeRelayChargesText(msg.text)) {
      // Заголовок ответа о зарядках узнан, но разбор не прошёл: не ждём
      // таймаут синка, сразу показываем ошибку и оставляем книгу как была.
      if (relayChargesSyncing) {
        await deleteRelayServiceMessage(msg.message_id);
        failRelayCharges("Повреждённый ответ ГУ о зарядках · история не обновлена");
      }
      continue;
    }
    const trips = parseRelayTripsText(msg.text);
    if (trips) {
      const requested = relayTripsRequestIds.length > 0;
      applyRelayTrips(trips);
      if (requested) {
        await deleteRelayServiceMessage(msg.message_id);
        await clearRelayTripsRequests();
      }
      continue;
    }
    const tempInfo = parseRelayTempText(msg.text);
    if (tempInfo) {
      applyEspTemp(tempInfo, observedAt);
      await deleteRelayServiceMessage(msg.message_id);
      await clearRelayTempRequests();
      continue;
    }
    const firmware = parseFirmwareVersion(msg.text);
    if (firmware) {
      relayFirmwareVersion = firmware;
      relayFirmwareVersionAt = Date.now();
      relayFirmwareError = "";
      relayFirmwareErrorAt = 0;
      renderLinkCheck();
      if (relayFirmwareRequestIds.length) {
        const isReply = looksLikeIpReply(msg.text);
        // Ответ на наш /ip (или стартовое сообщение с версией) уже дал версию:
        // служебное сообщение-запрос и ответ убираем из чата.
        if (isReply) await deleteRelayServiceMessage(msg.message_id);
        await clearRelayFirmwareRequests();
        if (isReply) continue;
      }
    }
    const botText = String(msg.text || "").replace(/\s+/g, " ").trim();
    const status = parseRelayStatusText(msg.text);
    const routineStatus = status && status.kind === "status" && !/ошибка|not_parked|связи с приложением нет/i.test(botText);
    if (botText && !routineStatus) addLog(`🤖 ${botText.length > 500 ? botText.slice(0, 500) + "…" : botText}`);
    if (!status) {
      // Ответ бота на команду/отчёт «Прогрев выключен» — значит состояние
      // могло измениться. Не ждём 15-секундного интервала: следующий тик
      // запросит свежий /status, как только очередь команд опустеет.
      relayReceiptOnReply(botText);
      relayStatusLastRequestAt = 0;
      continue;
    }
    const statusRequest =
      relayStatusRequestIds.find((item) => statusReplyMatchesRequest(observedAt, item.at)) || null;
    if (!statusRequest) {
      // Запоздавший ответ на сброшенный запрос после фона: удаляем сообщение,
      // но не трогаем новый pending и не применяем старое состояние.
      await deleteRelayServiceMessage(msg.message_id);
      continue;
    }
    const statusRevision = statusRequest.revision;
    if (status.kind === "status") {
      climateRevision.applyIfFresh(
        statusRevision,
        () => applyRelayStatus(status, observedAt),
        { pending: relayOutbox.hasPending() }
      );
    } else if (status.kind === "no-link") {
      climateRevision.applyIfFresh(
        statusRevision,
        () => applyRelayNoLink(status, observedAt),
        { pending: relayOutbox.hasPending() }
      );
    }
    await deleteRelayServiceMessage(msg.message_id);
    await clearRelayStatusRequests();
  }
  relayLastPollOkAt = Date.now();
  renderLinkCheck();
}

async function relayPollTick({ forceStatus = false } = {}) {
  if (!tgRelayEnabled()) {
    setRelayLinkPill("idle");
    return { ran: false, reason: "disabled" };
  }
  // Настройки приостанавливают опрос, только пока они видимы. Поверх них
  // могут быть открыты «Проверка связи» или «О программе» — тогда опрос идёт.
  if (document.hidden || (settingsOpen && !linkCheckOpen && !aboutOpen) || relayFinding) {
    return { ran: false, reason: "paused" };
  }
  if (tgRelayConfigProblem()) {
    setRelayLinkPill("error");
    return { ran: false, reason: "config" };
  }
  if (relayPollBusy) return { ran: false, reason: "busy" };
  relayPollBusy = true;
  let statusRequest = { sent: false, reason: "not-run" };
  try {
    await relayPollUpdatesOnce();
    // Сначала статус: именно его ждёт гейт свежести. /screen может занять
    // отдельную сетевую отправку и раньше задерживал первый /status на старте/возврате.
    statusRequest = await relayMaybeRequestStatus({ force: forceStatus });
    await relayMaybeRequestScreen();
    await relayMaybeRequestFirmware();
    await relayMaybeRequestTemp();
    await relayMaybeRequestTrips();
    await cleanupRelayStatusRequests();
    await cleanupRelayFirmwareRequests();
    await cleanupRelayTempRequests();
    await cleanupRelayTripsRequests();
    await cleanupRelayChargesRequests();
    return { ran: true, statusRequest };
  } catch {
    relayReportError("Ошибка опроса Telegram");
    setRelayLinkPill("error");
    return { ran: true, statusRequest: { sent: false, reason: "error" } };
  } finally {
    relayPollBusy = false;
  }
}

function tgRelayEnabled() {
  return Boolean(settings.tgRelay.enabled);
}

/** Что не так с настройками релея; пустая строка — всё готово. */
function tgRelayConfigProblem() {
  const token = String(settings.tgRelay.token || "").trim();
  const chat = String(settings.tgRelay.chat || "").trim();
  const thread = String(settings.tgRelay.thread || "").trim();
  const bot = normalizeBotUsername(settings.tgRelay.bot);
  if (!token) return RELAY_TOKEN_EMPTY;
  if (!relayTokenLooksValid(token)) return RELAY_TOKEN_INVALID;
  if (!chat) return RELAY_CHAT_EMPTY;
  if (!normalizeRelayChat(chat)) return RELAY_CHAT_INVALID;
  if (thread && !normalizeRelayThread(thread)) return RELAY_THREAD_INVALID;
  if (!bot) return RELAY_BOT_INVALID;
  return "";
}

function relayReportError(message, { quiet = false } = {}) {
  if (!message) return;
  relayError = message;
  relayErrorAt = Date.now();
  relayNotice = "";
  renderTgRelayStatus();
  renderLinkCheck();
  const now = Date.now();
  if (!quiet && (message !== relayLastError || now - relayLastErrorAt > 15000)) {
    relayLastError = message;
    relayLastErrorAt = now;
    toast(message);
  }
}

function renderTgRelayStatus() {
  const out = $("#tgRelayStatusOut");
  if (!out) return;
  out.classList.remove("error", "ok");
  if (relayBusy) {
    out.textContent = relayBusy;
    return;
  }
  if (relayError) {
    out.textContent = relayError;
    out.classList.add("error");
    return;
  }
  const problem = tgRelayConfigProblem();
  if (relayNotice) {
    out.textContent = relayNotice;
    out.classList.add("ok");
    return;
  }
  if (!problem) {
    if (!tgRelayEnabled()) {
      out.textContent = "Готово, но переключатель «Управлять через Telegram-канал или группу» выключен.";
      return;
    }
    const chat = normalizeRelayChat(settings.tgRelay.chat);
    const thread = normalizeRelayThread(settings.tgRelay.thread);
    const bot = normalizeBotUsername(settings.tgRelay.bot);
    const target = thread ? `${chat} · тема #${thread}` : chat;
    out.textContent = `Готово: команды идут в ${target} с упоминанием @${bot}.`;
    out.classList.add("ok");
    return;
  }
  if (!tgRelayEnabled()) {
    out.textContent = "Telegram-релей выключен — команды в Telegram не отправляются.";
    return;
  }
  out.textContent = problem;
  out.classList.add("error");
}

function renderTgRelayChannelCommand() {
  const row = $("#tgRelayChannelCmdRow");
  const code = $("#tgRelayChannelCmd");
  const label = $("#tgRelayChannelCmdLabel");
  const command = relayChannelCommand(settings.tgRelay.chat, settings.tgRelay.thread);
  if (row) row.hidden = !command;
  if (code) code.textContent = command;
  if (label) {
    label.textContent = "Что отправить боту машины";
  }
  const hint = $("#tgRelayChannelCmdHint");
  if (hint) {
    const bot = normalizeBotUsername(settings.tgRelay.bot);
    hint.textContent = bot
      ? `Скопируйте команду и отправьте её @${bot} в личные сообщения — не в канал и не в группу. Это готовая команда, а не поле ввода — скопируйте её кнопкой.`
      : "Сначала укажите «Бот машины — username без @» выше. Затем скопируйте команду и отправьте её боту в личные сообщения — не в канал и не в группу.";
  }
}

function applyTgRelayTarget(target) {
  if (!target || typeof target !== "object") return false;
  settings.tgRelay.chat = String(target.chatId ?? "");
  settings.tgRelay.thread =
    target.threadId === null || target.threadId === undefined ? "" : String(target.threadId);
  saveSettings();
  const chatInput = $("#tgRelayChatInput");
  if (chatInput) chatInput.value = settings.tgRelay.chat;
  const threadInput = $("#tgRelayThreadInput");
  if (threadInput) threadInput.value = settings.tgRelay.thread;
  relayError = "";
  if (target.kind === "group" && target.isForum && !settings.tgRelay.thread) {
    relayNotice = `Найдено: ${relayTargetLabel(target)}. Тема General: команды уйдут без ID темы; для другой темы напишите в ней и повторите поиск.`;
  } else {
    relayNotice = `Найдено: ${relayTargetLabel(target)}.`;
  }
  renderTgRelayTargets([]);
  renderTgRelayChannelCommand();
  renderTgRelayStatus();
  applyAutoOffHint();
  updateUI();
  return true;
}

function renderTgRelayTargets(targets) {
  relayFoundTargets = Array.isArray(targets) ? targets : [];
  const host = $("#tgRelayChannelPick");
  if (!host) return;
  host.replaceChildren();
  if (relayFoundTargets.length < 2) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const label = document.createElement("p");
  label.className = "tiny";
  label.textContent = "Найдено несколько вариантов — выберите канал или тему:";
  host.append(label);
  relayFoundTargets.forEach((target) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wide ghost";
    btn.textContent = relayTargetLabel(target);
    btn.title = `${target.chatId}${target.threadId ? ` · тема #${target.threadId}` : ""}`;
    btn.addEventListener("click", () => {
      applyTgRelayTarget(target);
      toast(`Выбрано: ${relayTargetLabel(target)}`);
    });
    host.append(btn);
  });
  if (
    relayFoundTargets.some(
      (target) => target.kind === "group" && target.isForum && !normalizeRelayThread(target.threadId)
    )
  ) {
    const warn = document.createElement("p");
    warn.className = "tiny";
    warn.textContent =
      "General (без ID) — общая тема группы: команды уйдут без ID темы. Для нужной темы напишите в ней и повторите поиск.";
    host.append(warn);
  }
}

function renderTgRelayForm() {
  const toggle = $("#tgRelayEnabledToggle");
  if (toggle) toggle.checked = settings.tgRelay.enabled;
  const tokenInput = $("#tgRelayTokenInput");
  if (tokenInput) tokenInput.value = settings.tgRelay.token;
  const chatInput = $("#tgRelayChatInput");
  if (chatInput) chatInput.value = settings.tgRelay.chat;
  const threadInput = $("#tgRelayThreadInput");
  if (threadInput) threadInput.value = settings.tgRelay.thread;
  const botInput = $("#tgRelayBotInput");
  if (botInput) botInput.value = settings.tgRelay.bot;
  renderTgRelayTargets([]);
  renderTgRelayChannelCommand();
  renderTgRelayStatus();
}

function syncTgRelayFields() {
  const oldToken = settings.tgRelay.token;
  const oldChat = settings.tgRelay.chat;
  let changed = false;
  const tokenInput = $("#tgRelayTokenInput");
  if (tokenInput) {
    const value = tokenInput.value.trim();
    if (value !== settings.tgRelay.token) {
      settings.tgRelay.token = value;
      changed = true;
    }
  }
  const chatInput = $("#tgRelayChatInput");
  if (chatInput) {
    const value = chatInput.value.trim();
    if (value !== settings.tgRelay.chat) {
      settings.tgRelay.chat = value;
      changed = true;
    }
  }
  const threadInput = $("#tgRelayThreadInput");
  if (threadInput) {
    const value = threadInput.value.trim();
    if (value !== settings.tgRelay.thread) {
      settings.tgRelay.thread = value;
      changed = true;
    }
  }
  const botInput = $("#tgRelayBotInput");
  if (botInput) {
    const raw = botInput.value.trim();
    const value = normalizeBotUsername(raw) || raw.replace(/^@+/, "");
    if (value !== settings.tgRelay.bot) {
      settings.tgRelay.bot = value;
      changed = true;
    }
    if (botInput.value !== value) botInput.value = value;
  }
  if (changed) {
    if (oldToken !== settings.tgRelay.token || oldChat !== settings.tgRelay.chat) {
      relayUpdatesOffset = 0;
      safeRemove(K.relayOffset);
    }
    saveSettings();
  }
  return changed;
}

/** Явное сохранение из нижней кнопки настроек: применяет поля и показывает подтверждение. */
function saveSettingsFromForm() {
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === "function") active.blur();
  syncTgRelayFields();
  saveSettings();
  renderTgRelayChannelCommand();
  renderTgRelayStatus();
  applyAutoOffHint();
  const status = $("#settingsSaveStatus");
  if (status) status.textContent = "Настройки сохранены";
}

/* --------------------------------------------------------------- onboarding */
function onboardingRelayReady() {
  const r = settings.tgRelay || {};
  const token = String(r.token || "").trim();
  const chat = normalizeRelayChat(r.chat);
  const thread = String(r.thread || "").trim();
  const bot = normalizeBotUsername(r.bot);
  return relayTokenLooksValid(token) && Boolean(chat) && Boolean(bot) && (!thread || Boolean(normalizeRelayThread(thread)));
}

function showOnboarding() {
  const box = $("#onboarding");
  if (!box) return;
  const r = settings.tgRelay || {};
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value || "";
  };
  set("onboardingToken", r.token);
  set("onboardingChat", r.chat);
  set("onboardingThread", r.thread);
  set("onboardingBot", r.bot);
  const status = $("#onboardingStatus");
  if (status) {
    status.textContent = "";
    status.classList.remove("ok", "error");
  }
  box.hidden = false;
  document.body.classList.add("onboarding-open");
}

function hideOnboarding() {
  const box = $("#onboarding");
  if (box) box.hidden = true;
  document.body.classList.remove("onboarding-open");
}

function setOnboardingStatus(message, kind = "") {
  const status = $("#onboardingStatus");
  if (!status) return;
  status.textContent = message;
  status.classList.remove("ok", "error");
  if (kind) status.classList.add(kind);
}

function saveOnboarding() {
  const token = String($("#onboardingToken")?.value || "").trim();
  const chatRaw = String($("#onboardingChat")?.value || "").trim();
  const threadRaw = String($("#onboardingThread")?.value || "").trim();
  const botRaw = String($("#onboardingBot")?.value || "").trim();

  if (!token) return setOnboardingStatus("Вставьте токен бота BoxButler.", "error");
  if (!relayTokenLooksValid(token)) return setOnboardingStatus("Токен выглядит неверно: нужен формат 123456789:AA…", "error");
  if (!chatRaw) return setOnboardingStatus("Укажите ID канала или группы.", "error");
  const chat = normalizeRelayChat(chatRaw);
  if (!chat) return setOnboardingStatus("ID канала/группы должен быть отрицательным числом, например -100…", "error");
  const thread = threadRaw ? normalizeRelayThread(threadRaw) : "";
  if (threadRaw && !thread) return setOnboardingStatus("ID темы должен быть положительным числом, например 42.", "error");
  const bot = normalizeBotUsername(botRaw);
  if (!bot) return setOnboardingStatus("Укажите username бота машины без @.", "error");

  const prevToken = settings.tgRelay.token;
  const prevChat = settings.tgRelay.chat;
  settings.tgRelay.token = token;
  settings.tgRelay.chat = chat;
  settings.tgRelay.thread = thread;
  settings.tgRelay.bot = bot;
  if (prevToken !== token || prevChat !== chat) {
    relayUpdatesOffset = 0;
    safeRemove(K.relayOffset);
  }
  saveSettings();
  safeSet(K.onboarding, "done");
  renderTgRelayForm();
  setOnboardingStatus("Данные сохранены.", "ok");
  hideOnboarding();
  toast("Данные сохранены. Включить управление — в Настройках → Связь.");
}

function deferOnboarding() {
  safeSet(K.onboarding, "later");
  hideOnboarding();
  toast("Данные можно ввести позже: Настройки → Связь.");
}

function maybeShowOnboarding() {
  if (safeGet(K.onboarding)) return;
  if (onboardingRelayReady()) {
    safeSet(K.onboarding, "done");
    return;
  }
  showOnboarding();
}

function relayIsDuplicate(text) {
  return relayOutbox.isDuplicate(text, RELAY_DUPLICATE_WINDOW_MS);
}

/** Команда с упоминанием бота машины: в группе без него Telegram не отдаст её боту. */
function relayOutgoing(command) {
  return withBotMention(command, settings.tgRelay.bot);
}

/* ------------------------------------------- подтверждение команд в UI */
function relayReceiptShortCommand(text) {
  return String(text || "")
    .replace(/@[A-Za-z0-9_]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function relayReceiptTerminal(receipt) {
  return Boolean(
    receipt &&
      ["confirmed", "saved", "cancelled", "failed", "timeout"].includes(receipt.state)
  );
}

function relayReceiptClearTimer() {
  if (relayReceiptTimer) {
    clearTimeout(relayReceiptTimer);
    relayReceiptTimer = 0;
  }
}

function relayReceiptArmTimeout(receipt) {
  relayReceiptClearTimer();
  if (!receipt || relayReceiptTerminal(receipt)) return;
  const wait = Math.max(0, (receipt.timeoutAt || 0) - Date.now());
  relayReceiptTimer = setTimeout(() => {
    relayReceiptTimer = 0;
    if (relayReceipt !== receipt || relayReceiptTerminal(receipt)) return;
    if (settingsOpen || document.hidden) {
      receipt.timeoutAt = Date.now() + RELAY_RECEIPT_TIMEOUT_MS;
      relayReceiptArmTimeout(receipt);
      return;
    }
    receipt.state = "timeout";
    relayReceiptRender();
    toast(relayReceiptText(receipt));
  }, wait);
}

function relayReceiptText(receipt) {
  const command = relayReceiptShortCommand(receipt.lastText);
  if (receipt.state === "queued") {
    return receipt.total > 1
      ? `⏳ Отправляю команды: 0 из ${receipt.total}…`
      : `⏳ Отправляю ${command}…`;
  }
  if (receipt.state === "sending") {
    return receipt.error
      ? `⏳ ${receipt.error}`
      : `⏳ Отправляю команды: ${receipt.sent} из ${receipt.total}…`;
  }
  if (receipt.state === "awaiting") {
    if (receipt.mismatch) {
      return "⏳ Команда отправлена, но статус пока не совпадает — жду подтверждения…";
    }
    return receipt.total > 1
      ? `📨 Отправлено команд: ${receipt.total}. Жду подтверждения модуля…`
      : `📨 ${command} отправлена. Жду подтверждения модуля…`;
  }
  if (receipt.state === "ack") {
    if (receipt.mismatch) {
      return "⏳ Модуль ответил, но статус пока не совпал. Жду подтверждения…";
    }
    return receipt.replyKind === "applied"
      ? "🧩 Модуль применил команду. Сверяю статус автомобиля…"
      : `🧩 Модуль: ${receipt.reply} Жду выполнения…`;
  }
  if (receipt.state === "confirmed") {
    return receipt.reply
      ? `✅ Выполнено: ${receipt.reply}`
      : "✅ Выполнено — состояние автомобиля подтверждено.";
  }
  if (receipt.state === "saved") return `💾 ${receipt.reply}`;
  if (receipt.state === "cancelled") return `⚠️ ${receipt.reply}`;
  if (receipt.state === "failed") return `⚠️ ${receipt.error}`;
  if (receipt.state === "timeout") {
    return `⚠️ ${command}: нет подтверждения за ${Math.round(RELAY_RECEIPT_TIMEOUT_MS / 1000)} с. Команда могла не дойти или выполнение зависло.`;
  }
  return "";
}

function relayReceiptRender() {
  const out = $("#commandReceipt");
  if (!out) return;
  if (relayReceiptHideTimer) {
    clearTimeout(relayReceiptHideTimer);
    relayReceiptHideTimer = 0;
  }
  if (!relayReceipt) {
    out.hidden = true;
    return;
  }
  const state = relayReceipt.state;
  out.hidden = false;
  out.textContent = relayReceiptText(relayReceipt);
  out.className = `form-status command-receipt${
    ["confirmed", "saved"].includes(state)
      ? " ok"
      : ["failed", "cancelled", "timeout"].includes(state)
        ? " error"
        : ""
  }`;
  const receipt = relayReceipt;
  relayReceiptHideTimer = setTimeout(() => {
    relayReceiptHideTimer = 0;
    if (relayReceipt !== receipt) return;
    out.hidden = true;
  }, RELAY_RECEIPT_HIDE_MS);
}

function relayReceiptBegin(texts, kind, expected) {
  let receipt = relayReceipt;
  const canExtend = Boolean(
    receipt &&
      ["queued", "sending"].includes(receipt.state) &&
      receipt.sent === 0 &&
      receipt.failed === 0
  );
  if (!canExtend) {
    relayReceiptClearTimer();
    receipt = {
      id: ++relayReceiptSeq,
      total: 0,
      sent: 0,
      failed: 0,
      state: "queued",
      fields: [],
      expected: {},
      lastText: "",
      reply: "",
      replyKind: "",
      error: "",
      mismatch: false,
      timeoutAt: 0,
      at: Date.now(),
    };
    relayReceipt = receipt;
  }
  receipt.total += texts.length;
  receipt.lastText = texts[texts.length - 1] || receipt.lastText;
  receipt.at = Date.now();
  for (const field of relayVerifyFields(kind)) {
    if (!receipt.fields.includes(field)) receipt.fields.push(field);
  }
  receipt.expected = {};
  for (const field of receipt.fields) receipt.expected[field] = expected ? expected[field] : undefined;
  receipt.mismatch = false;
  relayReceiptRender();
  return receipt;
}

function relayReceiptOnSent(job) {
  const receipt = job && job.meta && job.meta.receipt;
  if (!receipt || receipt !== relayReceipt || relayReceiptTerminal(receipt)) return;
  receipt.sent += 1;
  receipt.error = "";
  if (receipt.failed > 0) {
    receipt.state = "failed";
    relayReceiptRender();
    return;
  }
  if (receipt.sent >= receipt.total) {
    receipt.state = "awaiting";
    receipt.timeoutAt = Date.now() + RELAY_RECEIPT_TIMEOUT_MS;
    relayReceiptArmTimeout(receipt);
  } else {
    receipt.state = "sending";
  }
  relayReceiptRender();
}

function relayReceiptOnRetry(job, delayMs) {
  const receipt = job && job.meta && job.meta.receipt;
  if (!receipt || receipt !== relayReceipt || relayReceiptTerminal(receipt)) return;
  receipt.state = "sending";
  receipt.error = `Telegram временно недоступен; повтор через ${Math.max(1, Math.ceil(delayMs / 1000))} с…`;
  relayReceiptRender();
}

function relayReceiptOnFailed(job, message) {
  const receipt = job && job.meta && job.meta.receipt;
  if (!receipt || receipt !== relayReceipt || relayReceiptTerminal(receipt)) return;
  receipt.failed += 1;
  receipt.state = "failed";
  receipt.error = `Не отправлено: ${message}`;
  relayReceiptClearTimer();
  relayReceiptRender();
}

function relayReceiptOnReply(text) {
  const reply = classifyRelayCommandReply(text);
  if (!reply) return;
  // Свежее подтверждение модуля важнее отложенного повтора недоставленной команды.
  relayOutbox.cancelPendingRetry("reply");
  const receipt = relayReceipt;
  if (!receipt || !["awaiting", "ack"].includes(receipt.state)) return;
  receipt.reply = reply.text;
  receipt.replyKind = reply.kind;
  if (reply.kind === "cancelled" || reply.kind === "saved" || reply.kind === "failed") {
    receipt.state = reply.kind;
    if (reply.kind === "failed") receipt.error = reply.text;
    relayReceiptClearTimer();
    if (reply.kind === "cancelled") toast(`⚠️ ${reply.text}`);
    else if (reply.kind === "failed") toast(`⚠️ ${reply.text}`);
    else toast(`💾 ${reply.text}`);
  } else if (reply.kind === "applied") {
    if (receipt.fields.length) {
      receipt.state = "ack";
    } else {
      receipt.state = "confirmed";
      relayReceiptClearTimer();
      toast(`✅ ${reply.text}`);
    }
  } else if (reply.kind === "accepted") {
    receipt.state = "ack";
  }
  relayReceiptRender();
}

function relayReceiptOnStatus(status) {
  const receipt = relayReceipt;
  if (!receipt || !["awaiting", "ack"].includes(receipt.state) || !receipt.fields.length) return;
  if (relayStatusConfirms(status, receipt.fields, receipt.expected)) {
    receipt.state = "confirmed";
    relayReceiptClearTimer();
    toast("✅ Команда выполнена — состояние автомобиля подтверждено.");
  } else {
    receipt.mismatch = true;
  }
  relayReceiptRender();
}

/**
 * Поставить команды в очередь. Дебаунс 250 мс собирает быстрые нажатия,
 * одинаковые команды подряд не дублируются.
 */
function relayEnqueueCommands(commands, { kind = "", expected = climate } = {}) {
  const texts = [];
  for (const command of commands || []) {
    const text = relayOutgoing(command);
    // Настройки климата не считаем дублями по времени: если пользователь
    // быстро поменял поток/вентилятор/сиденье, нужна последняя команда,
    // а не только первая из «одинаковых».
    if (!text || (!relayIsSettingCommand(text) && relayIsDuplicate(text))) continue;
    texts.push(text);
  }
  if (!texts.length) return 0;
  const receipt = relayReceiptBegin(texts, kind, expected);
  let added = 0;
  for (const text of texts) {
    if (relayOutbox.enqueue(text, { schedule: false, meta: { receipt } })) added += 1;
  }
  if (added) {
    relayOutbox.schedule();
    // После применения команды просим свежий /status сразу после отправки,
    // не дожидаясь очередного планового опроса.
    relayStatusLastRequestAt = 0;
  }
  return added;
}

/** Отправить одну команду сейчас и дождаться результата (кнопки модуля). */
function relaySendNow(command) {
  return new Promise((resolve) => {
    const text = relayOutgoing(command);
    if (!text) {
      resolve({ ok: false, error: "Пустая команда — нечего отправлять." });
      return;
    }
    const problem = tgRelayConfigProblem();
    if (problem) {
      relayReportError(problem);
      resolve({ ok: false, error: problem });
      return;
    }
    relayOutbox.enqueue(text, { resolve, schedule: false });
    relayStatusLastRequestAt = 0;
    relayOutbox.flushSoon();
  });
}

function flushRelayQueue() {
  relayOutbox.flushSoon();
}

async function tgRelayModuleCommand(kind, { silent = false } = {}) {
  const start = kind === "start";
  const problem = tgRelayConfigProblem();
  if (problem) {
    relayReportError(problem, { quiet: silent });
    return false;
  }
  const result = await relaySendNow(start ? RELAY_START_COMMAND : RELAY_STOP_COMMAND);
  if (!result.ok) {
    if (!silent) toast(result.error || "Команда не отправлена");
    return false;
  }
  if (!silent) {
    toast(start ? "🚗 Telegram-релей: импульс /relay отправлен" : "🛑 Telegram-релей: команда /off отправлена");
  }
  bot?.notify(
    start
      ? "🚗 Telegram-релей: реле — импульс пробуждения."
      : "🛑 Telegram-релей: команда выключения машины отправлена."
  );
  return true;
}

async function tgRelayFind() {
  if (relayFinding) return;
  syncTgRelayFields();
  const token = String(settings.tgRelay.token || "").trim();
  if (!token) {
    relayReportError(RELAY_TOKEN_EMPTY);
    return;
  }
  if (!relayTokenLooksValid(token)) {
    relayReportError(RELAY_TOKEN_INVALID);
    return;
  }
  relayFinding = true;
  relayBusy = "Ищу канал или тему в Telegram…";
  relayError = "";
  relayNotice = "";
  renderTgRelayStatus();
  const btn = $("#tgRelayFindBtn");
  if (btn) btn.disabled = true;
  try {
    const result = await tgrelayFindTargets({ token, fetchImpl: nativeFetch || fetch });
    if (!result.ok) {
      relayReportError(result.error || "Не удалось получить каналы и темы");
      return;
    }
    const targets = Array.isArray(result.targets) ? result.targets : [];
    if (!targets.length) {
      renderTgRelayTargets([]);
      relayReportError(RELAY_TARGET_EMPTY_HINT);
      return;
    }
    if (targets.length === 1) {
      const target = targets[0];
      applyTgRelayTarget(target);
      toast(`Найдено: ${relayTargetLabel(target)}`);
      return;
    }
    renderTgRelayTargets(targets);
    relayError = "";
    relayNotice = `Найдено вариантов: ${targets.length}. Выберите нужный.`;
    toast("Найдено несколько вариантов — выберите канал или тему");
  } finally {
    relayFinding = false;
    relayBusy = "";
    if (btn) btn.disabled = false;
    renderTgRelayStatus();
  }
}

async function copyToClipboard(value) {
  const text = String(value || "");
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* пробуем старый способ */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------- schedules */
function pad2(n) {
  return String(n).padStart(2, "0");
}

function localDateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

async function runSchedule(s) {
  if (remoteLocked) {
    toast("🔒 Расписание пропущено: машина в движении");
    return;
  }
  const label = s.mode === "heat" ? "прогрев" : s.mode === "cool" ? "охлаждение" : "запуск";
  notifyApp(`Расписание ${s.time}: ${label}…`);
  bot?.notify(`⏰ Расписание ${s.time}: ${label}.`);
  if (s.mode !== "start") {
    ensurePower();
    engine.apply("set_target", s.mode === "heat" ? 24 : 20);
    engine.apply("set_fan", 3);
    engine.apply("set_airflow", s.mode === "heat" ? "feet" : "face");
  }
  if (tgRelayEnabled()) {
    // В режиме Telegram-релея «Только запуск» отправляет /relay через бот BoxButler.
    if (s.mode === "start") await deviceStart({ silent: true });
  } else if (settings.device.start) {
    await deviceStart({ silent: true });
  }
}

function checkSchedules() {
  const now = new Date();
  const day = now.getDay() || 7;
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const today = localDateKey(now);
  settings.schedules.forEach((s) => {
    if (!s.on || s.time !== hm || !s.days.includes(day)) return;
    const stamp = `${today} ${hm}`;
    if (s.last === stamp) return;
    s.last = stamp;
    saveSettings();
    runSchedule(s);
  });
}

/* ---------------------------------------------------------------- comfort */
let lastComfortAlert = 0;
let targetReached = false;
let remoteLocked = false;
let remoteLockReason = "";

function checkTargetReached() {
  if (!climate.power) return;
  if (targetReached) return;
  const diff = Math.abs(climate.cabin - climate.target);
  if (diff > 0.05) return;
  targetReached = true;
  const mode = settings.targetNotify;
  if (mode === "off") return;
  const msg = `🎯 Цель достигнута: ${fmtTemp(climate.cabin)} °C в салоне.`;
  if (mode === "app" || mode === "both") notifyApp(msg);
  if (mode === "telegram" || mode === "both") bot?.notify(msg);
}

function checkComfort() {
  const { heat, cool, auto, alert } = settings.comfort;
  if (!alert) return;
  const t = climate.cabin;
  const cold = t < heat;
  const hot = t > cool;
  if (!cold && !hot) return;
  if (Date.now() - lastComfortAlert < 30 * 60 * 1000) return;
  lastComfortAlert = Date.now();
  const msg = cold
    ? `🥶 В машине ${fmtTemp(t)} °C — холодно. Рекомендуется включить климат.`
    : `🥵 В машине ${fmtTemp(t)} °C — жарко. Рекомендуется включить климат.`;
  notifyApp(msg);
  bot?.notify(msg);
  if (auto) {
    ensurePower();
    engine.apply("set_target", cold ? 24 : 20);
    engine.apply("set_fan", 3);
    engine.apply("set_airflow", cold ? "feet" : "face");
    bot?.notify(`🚗 Авто-комфорт: включил климат на ${cold ? 24 : 20} °C.`);
  }
}

const access = {
  chats: () => settings.chats,
  isPaired: (id) => settings.chats.some((c) => String(c.id) === String(id)),
  addChat(chat) {
    const title = [chat.first_name, chat.last_name].filter(Boolean).join(" ") || chat.username || "Telegram";
    const entry = { id: chat.id, title, date: Date.now() };
    settings.chats = settings.chats.filter((c) => String(c.id) !== String(chat.id));
    settings.chats.push(entry);
    saveSettings();
    renderChats();
    return entry;
  },
  pairingActive: () => Boolean(pairing.code) && Date.now() < pairing.expires,
  verifyPairing(code) {
    if (!access.pairingActive()) {
      pairing.code = null;
      return false;
    }
    pairing.attempts += 1;
    const ok = String(code) === pairing.code;
    if (ok || pairing.attempts >= 5) {
      pairing.code = null;
      pairing.expires = 0;
    }
    renderPairing();
    return ok;
  },
};

function persistClimate() {
  if (DEMO) return;
  safeSet(K.climate, JSON.stringify(climate));
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistClimate();
  }, 1200);
}

function makePairing() {
  const code = randomCode();
  pairing = { code, expires: Date.now() + 10 * 60 * 1000, attempts: 0 };
  renderPairing();
  return code;
}

/* ----------------------------------------------------------------- батареи */
function batterySourceLabel() {
  const base = batterySource.type === "http" ? "мост" : batterySource.type === "native" ? "плагин" : "симулятор";
  if (batterySource.type === "sim") return base;
  if (batteryError) return `${base} · нет`;
  if (!batteryHasData) return `${base} · …`;
  return base;
}

function renderBattery() {
  const show = batterySource.type === "sim" || batteryHasData;
  const view = show ? battery : { ...battery, lv: null, hv: null, remaining: null, capacity: null };
  const lv = view.lv;
  const hv = view.hv;
  $("#batLv").textContent = lv === null ? "—" : lv.toFixed(2);
  $("#batHv").textContent = hv === null ? "—" : String(Math.round(hv));
  const lvPct = lv === null ? 0 : Math.max(0, Math.min(100, ((lv - 11.5) / 2) * 100));
  const hvPct = hv === null ? 0 : Math.max(0, Math.min(100, hv));
  $("#batLvBar").style.width = `${lvPct}%`;
  $("#batHvBar").style.width = `${hvPct}%`;

  const lvInfo = lvState(view);
  const hvInfo = hvState(view);
  const lvTile = $("#batLvTile");
  const hvTile = $("#batHvTile");
  lvTile.classList.toggle("warn", lvInfo.tone === "warn");
  lvTile.classList.toggle("crit", lvInfo.tone === "crit");
  hvTile.classList.toggle("warn", hvInfo.tone === "warn");
  hvTile.classList.toggle("crit", hvInfo.tone === "crit");
  hvTile.classList.toggle("charging", Boolean(view.charging));
  $("#batLvState").textContent = lvInfo.text;
  $("#batHvState").textContent = view.charging ? `зарядка · ${hvInfo.text}` : hvInfo.text;
  $("#batSource").textContent = batterySourceLabel();

}

function checkBatteryWarnings() {
  const list = batteryWarnings(battery);
  const current = new Set(list.map((w) => w.text));
  for (const warning of list) {
    if (!activeWarnings.has(warning.text)) {
      toast(warning.text);
      bot?.notify(`⚠️ ${warning.text}
${batteryLineShort()}`);
    }
  }
  activeWarnings = current;
}

function batteryLineShort() {
  const lv = battery.lv === null ? "—" : `${battery.lv.toFixed(2)} В`;
  const hv = battery.hv === null ? "—" : `${Math.round(battery.hv)}%`;
  return `🔋 ${hv} · 🔌 12 В ${lv}`;
}

async function pollBattery() {
  if (batterySource.type === "sim") return;
  try {
    if (batterySource.type === "http") {
      battery = await fetchHttpBattery(batterySource.url);
    } else {
      const native = await readNativeBattery();
      if (!native) throw new Error("Нативный плагин CarBattery не установлен");
      battery = native;
    }
    batteryError = "";
    batteryHasData = true;
    batteryUpdated = Date.now();
  } catch (err) {
    const message = String(err && err.message ? err.message : err);
    batteryError = /fetch|network|load failed|abort/i.test(message) ? "нет связи" : message;
  }
  renderBattery();
  checkBatteryWarnings();
  if (settingsOpen) renderBatterySettings();
}

function startBatteryLoop() {
  if (batteryTimer) clearInterval(batteryTimer);
  if (batterySource.type === "sim") {
    batteryTimer = setInterval(() => {
      battery = batterySim.tick(1, climate);
      batteryHasData = true;
      batteryUpdated = Date.now();
      renderBattery();
      checkBatteryWarnings();
    }, 1000);
  } else {
    pollBattery();
    batteryTimer = setInterval(pollBattery, 5000);
  }
}

function renderBatterySettings() {
  $$("#batSourceSeg button").forEach((b) => b.classList.toggle("on", b.dataset.bat === batterySource.type));
  const field = $("#batUrlField");
  if (field) field.hidden = batterySource.type !== "http";
  const url = $("#batUrl");
  if (url && document.activeElement !== url) url.value = batterySource.url;
  const status = $("#batStatus");
  if (!status) return;
  status.classList.remove("error", "ok");
  if (batterySource.type === "sim") {
    status.textContent = "Симулятор: 12 В и ВВ-батарея меняются вместе с климатом.";
  } else if (batterySource.type === "native") {
    status.textContent = "Данные с нативного плагина CarBattery.";
  } else if (!batterySource.url) {
    status.textContent = "Укажите URL моста — например http://192.168.1.50:8787/battery";
  } else if (batteryError) {
    status.textContent = batteryHasData
      ? `Мост недоступен: ${batteryError}. Показаны последние данные.`
      : `Мост недоступен: ${batteryError}. Данных ещё нет — показаны прочерки.`;
    status.classList.add("error");
  } else if (!batteryHasData) {
    status.textContent = "Ожидаем первый ответ моста…";
  } else {
    const s = Date.now() - batteryUpdated;
    status.textContent = `Мост отвечает. Обновлено ${Math.max(0, Math.round(s / 1000))} с назад.`;
    status.classList.add("ok");
  }
}

async function testBatterySource() {
  const status = $("#batStatus");
  if (!status) return;
  if (batterySource.type === "sim") {
    battery = batterySim.tick(1, climate);
    status.textContent = "Симулятор работает.";
    status.classList.add("ok");
    renderBattery();
    return;
  }
  if (!batterySource.url) {
    status.textContent = "Укажите URL моста.";
    status.classList.add("error");
    return;
  }
  status.textContent = "Проверяем…";
  try {
    battery = await fetchHttpBattery(batterySource.url);
    batteryError = "";
    batteryHasData = true;
    batteryUpdated = Date.now();
    renderBattery();
    status.textContent = "Мост ответил, данные получены.";
    status.classList.add("ok");
  } catch (err) {
    batteryError = err.message;
    status.textContent = `Ошибка: ${err.message}`;
    status.classList.add("error");
  }
}

function setupBatterySettings() {
  $("#batSourceSeg").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-bat]");
    if (!btn) return;
    batterySource.type = btn.dataset.bat;
    batteryHasData = false;
    batteryError = "";
    safeSet(K.batSource, batterySource.type);
    renderBatterySettings();
    startBatteryLoop();
    renderBattery();
  });
  $("#batUrl").addEventListener("change", (event) => {
    batterySource.url = event.target.value.trim();
    safeSet(K.batUrl, batterySource.url);
    startBatteryLoop();
  });
  $("#batTest").addEventListener("click", testBatterySource);
}

/* -------------------------------------------------------------------- theme */
function resolveScheme() {
  if (settings.theme === "light" || settings.theme === "dark") return settings.theme;
  return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function syncNativeChrome() {
  const cap = window.Capacitor;
  const statusBar = cap && cap.Plugins && cap.Plugins.StatusBar;
  if (!statusBar) return;
  statusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  statusBar.setStyle({ style: scheme === "dark" ? "DARK" : "LIGHT" }).catch(() => {});
  statusBar.setBackgroundColor({ color: scheme === "dark" ? "#0e0f13" : "#f2f2f6" }).catch(() => {});
}

function applyTheme({ rerenderCabin = true } = {}) {
  scheme = resolveScheme();
  document.body.dataset.theme = scheme;
  syncNativeChrome();
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (meta) meta.setAttribute("content", scheme === "dark" ? "#0e0f13" : "#f2f2f5");
  $$("#themeSeg button").forEach((b) => {
    const on = b.dataset.themeValue === settings.theme;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  if (rerenderCabin) renderCabin();
  renderCarList();
}

/* ------------------------------------------------------------------- render */
function syncCabinPhoto() {
  const car = getCar(settings.carId);
  if (!car || !car.photo) return;
  const light = scheme !== "dark";
  const on = light ? (car.photoLight || car.photo) : car.photo;
  const off = light ? (car.photoLightOff || car.photoOff || car.photo) : (car.photoOff || car.photo);
  const want = climate.power ? on : off;
  const photo = document.querySelector(".photo-cabin .cabin-photo");
  const fill = document.querySelector(".photo-cabin .cabin-fill");
  if (photo && photo.getAttribute("src") !== want) photo.setAttribute("src", want);
  if (fill && fill.getAttribute("src") !== want) fill.setAttribute("src", want);
  syncGuScreen();
}

function syncGuScreen() {
  const wrap = document.querySelector(".photo-screen");
  const img = wrap && wrap.querySelector(".screen-app");
  if (!wrap || !img) return;
  const data = settings.guScreenAuto ? safeGet(K.guScreen) || "" : "";
  const src = data || DEFAULT_GU_SCREEN_SRC;
  if (img.getAttribute("src") !== src) img.src = src;
  wrap.classList.add("has-gu-screen");
  positionGuScreen();
}

/**
 * Экран ГУ нарисован на фото салона серым прямоугольником 435..665 × 815..972
 * (исходник 1080×1935). Само фото в .cabin-photo — object-fit: cover, поэтому
 * при сжатой карточке/без панели его кадр обрезается сверху и снизу. Ставим
 * .photo-screen по фактически видимому прямоугольнику, а не по процентам
 * контейнера: иначе сверху/снизу вылезает серая полоса с фотографии.
 */
const GU_SCREEN_SOURCE = { x0: 435 / 1080, x1: 665 / 1080, y0: 815 / 1935, y1: 972 / 1935 };

function positionGuScreen() {
  const wrap = document.querySelector(".photo-cabin .photo-screen");
  const host = wrap && wrap.parentElement;
  if (!wrap || !host) return;
  const W = host.clientWidth;
  const H = host.clientHeight;
  if (!W || !H) return;
  const srcW = 1080;
  const srcH = 1935;
  const scale = Math.max(W / srcW, H / srcH);
  const offX = (W - srcW * scale) / 2;
  const offY = (H - srcH * scale) / 2;
  wrap.style.left = `${((offX + GU_SCREEN_SOURCE.x0 * srcW * scale) / W * 100).toFixed(3)}%`;
  wrap.style.top = `${((offY + GU_SCREEN_SOURCE.y0 * srcH * scale) / H * 100).toFixed(3)}%`;
  wrap.style.width = `${(((GU_SCREEN_SOURCE.x1 - GU_SCREEN_SOURCE.x0) * srcW * scale) / W * 100).toFixed(3)}%`;
  wrap.style.height = `${(((GU_SCREEN_SOURCE.y1 - GU_SCREEN_SOURCE.y0) * srcH * scale) / H * 100).toFixed(3)}%`;
}

function renderGuScreenModeUI() {
  const toggle = $("#guScreenAutoToggle");
  if (toggle) toggle.checked = settings.guScreenAuto;
  const note = $("#guScreenModeNote");
  if (note) note.textContent = settings.guScreenAuto ? "с ГУ" : "стандартный";
}

function fitCabin() {
  const cabin = $("#cabin");
  const host = cabin && cabin.parentElement;
  if (!cabin || !host) return;
  const aspect = 1080 / 1935;
  const availW = host.clientWidth;
  if (!availW) return;
  // Главное изображение масштабируется по ширине экрана; высота — по пропорции
  // исходного фото. Поэтому на любом телефоне оно занимает всю доступную ширину,
  // а не подгоняется под оставшуюся высоту с пустыми полями по бокам.
  const w = availW;
  const h = w / aspect;
  cabin.style.width = `${w}px`;
  cabin.style.height = `${h}px`;
  airGust.resize();
  positionGuScreen();
}

window.addEventListener("resize", fitCabin);

function renderCabin() {
  const car = getCar(settings.carId);
  const host = $("#cabinArt");
  if (host) host.remove();
  const art = document.createElement("div");
  art.className = "cabin-art";
  art.id = "cabinArt";
  art.innerHTML = buildCabin(car.id, scheme);
  $("#cabin").prepend(art);
  airGust.bind();
  syncCabinPhoto();
  applyClusterCalib();
  applySeatCalib();
  fitCabin();

  const hotspots = car.hotspots;
  const screen = $("#screenHot");
  screen.style.left = `${hotspots.screen.x}%`;
  screen.style.top = `${hotspots.screen.y}%`;
  screen.style.width = `${hotspots.screen.w}%`;
  screen.style.height = `${hotspots.screen.h}%`;

  $("#carName").textContent = car.name;
  updateUI();
}

// Количество отдельных потоков в каждом режиме (физических дефлекторов):
// лицо — 4 (2 центр + 2 края), ноги — 2, лицо+ноги — 6, стекло — 3 (лобовое).
const FLOW_COUNTS = { head: 4, foot: 2, head_and_foot: 6, foot_and_window: 1 };
// Множитель яркости отдельных потоков (лобовое на тёмном стекле слабо видно).
const FLOW_ALPHA = {
  foot_and_window: { 0: 1.2 },
};
// Дополнительный множитель плотности для светлой темы (тень сильнее/темнее).
const FLOW_ALPHA_LIGHT = {
  foot_and_window: { 0: 1 }, // без усиления: иначе соседние кадры накладываются и мерцают
};
// Дефолтное смещение отдельных потоков (поверх калибровки пользователя).
const FLOW_OFFSET = {
  foot_and_window: { 0: { y: -8 } }, // лобовое: чуть выше центрального планшета
};

// Калибровка потоков, перенесённая из рабочего Butler пользователя:
// без неё заводские струи ложились не на свои места на фото салона.
const DEFAULT_AIR_CALIB = {
  head: {
    x: -0.5,
    y: -2,
    s: 0.9803921568627451,
    lanes: [
      { x: -16.5, y: -7.5, s: 1 },
      { x: -1, y: -6, s: 1 },
      { x: 1, y: -6, s: 1 },
      { x: 13, y: -7.5, s: 1 },
    ],
  },
  foot: {
    x: 0,
    y: -8,
    s: 1,
    lanes: [
      { x: -1, y: 0, s: 1 },
      { x: 1, y: 0, s: 1 },
    ],
  },
  foot_and_window: {
    x: -1,
    y: -9.5,
    s: 0.7884931755816561,
    lanes: [
      { x: 1.5, y: 15, s: 1.4568111725277988 },
      { x: -1, y: 3, s: 1 },
      { x: 1, y: 3.5, s: 1 },
    ],
  },
  head_and_foot: {
    x: 0,
    y: -8,
    s: 1,
    lanes: [
      { x: -15, y: -1.5, s: 1 },
      { x: 0, y: 0, s: 1 },
      { x: 0, y: 0, s: 1 },
      { x: 13.5, y: -1.5, s: 1 },
    ],
  },
};

function calibFor(name, lane) {
  const c = (settings.calib && settings.calib[name]) || DEFAULT_AIR_CALIB[name] || {};
  const base = {
    x: Number(c.x) || 0,
    y: Number(c.y) || 0,
    s: Number(c.s) || 1,
  };
  if (lane === null || lane === undefined) return base;
  const arr = Array.isArray(c.lanes) ? c.lanes : [];
  const l = arr[lane] || {};
  return {
    x: base.x + (Number(l.x) || 0),
    y: base.y + (Number(l.y) || 0),
    s: base.s * (Number(l.s) || 1),
  };
}

const LANES = [
  [0.0, 0.21],
  [0.19, 0.5],
  [0.5, 0.81],
  [0.79, 1.0],
];

function saveCalib() {
  safeSet(K.calib, JSON.stringify(settings.calib || {}));
}

function saveClusterCalib() {
  safeSet(K.cluster, JSON.stringify(settings.cluster || {}));
}

function applyClusterCalib() {
  const el = document.querySelector(".cluster-screen");
  if (!el) return;
  const c = settings.cluster || {};
  el.style.left = `${c.left}%`;
  el.style.top = `${c.top}%`;
  el.style.width = `${c.width}%`;
  el.style.height = `${c.height}%`;
}

function saveSeatCalib() {
  safeSet(K.seat, JSON.stringify(settings.seat || {}));
}

function applySeatCalib() {
  const el = document.querySelector(".seat-icon");
  if (!el) return;
  const c = settings.seat || {};
  el.style.left = `${c.left}%`;
  el.style.top = `${c.top}%`;
  el.style.width = `${c.width}%`;
  el.style.height = `${c.height}%`;
}

function nextSchedule() {
  const items = (settings.schedules || []).filter((x) => x && x.on);
  if (!items.length) return "";
  const now = new Date();
  const day = now.getDay() || 7;
  const mins = now.getHours() * 60 + now.getMinutes();
  let best = null;
  for (const it of items) {
    const [h, m] = String(it.time || "07:00").split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) continue;
    const t = h * 60 + m;
    for (let d = 0; d < 8; d += 1) {
      const wd = ((day - 1 + d) % 7) + 1;
      if (!Array.isArray(it.days) || !it.days.includes(wd)) continue;
      const delta = d * 1440 + t - mins;
      if (delta < 0) continue;
      if (!best || delta < best.delta) best = { delta, h, m, mode: it.mode };
      break;
    }
  }
  if (!best) return "";
  const label = best.delta === 0 ? "сейчас" : best.delta < 60
    ? `через ${best.delta} мин`
    : best.delta < 1440
      ? `сегодня в ${String(best.h).padStart(2, "0")}:${String(best.m).padStart(2, "0")}`
      : `завтра в ${String(best.h).padStart(2, "0")}:${String(best.m).padStart(2, "0")}`;
  return label;
}

function addLog(line) {
  const text = String(line == null ? "" : line);
  if (!text) return;
  const rows = appendBotLog(parseBotLog(safeGet(K.botLog)), text);
  safeSet(K.botLog, JSON.stringify(rows));
  const host = $("#logList");
  if (!host) return;
  host.querySelector(".log-empty")?.remove();
  const el = document.createElement("div");
  el.className = "log-line";
  el.textContent = `${formatBotLogTime(rows[0].at)}  ${rows[0].text}`;
  host.prepend(el);
  while (host.childElementCount > BOT_LOG_LIMIT) host.lastElementChild.remove();
}

function renderBotLog() {
  const host = $("#logList");
  if (!host) return;
  host.replaceChildren();
  const rows = parseBotLog(safeGet(K.botLog));
  if (!rows.length) {
    const empty = document.createElement("div");
    empty.className = "log-empty";
    empty.textContent = "Пока пусто — здесь появятся сообщения ботов.";
    host.append(empty);
    return;
  }
  for (const row of rows) {
    const el = document.createElement("div");
    el.className = "log-line";
    el.textContent = `${formatBotLogTime(row.at)}  ${row.text}`;
    host.append(el);
  }
}

function clearLogs() {
  safeRemove(K.botLog);
  const host = $("#logList");
  if (!host) return;
  host.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "log-empty";
  empty.textContent = "Пока пусто — здесь появятся сообщения ботов.";
  host.append(empty);
}

function renderAbout() {
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set("appVersion", APP_VERSION);
  set("footerVersion", APP_VERSION);
  set("aboutVersion", APP_VERSION);
  set("aboutDfboxVersion", `${LINK_CHECK_MIN_DFBOX_APP}+`);
  set("aboutFirmwareVersion", `${LINK_CHECK_MIN_FIRMWARE}+`);
}

/** Снимок известных приложению состояний для «Проверки связи» (без сети и секретов). */
function linkCheckState() {
  const statusPending = relayStatusRequestIds[relayStatusRequestIds.length - 1] || null;
  const firmwarePending = relayFirmwareRequestIds[0] || null;
  return {
    now: Date.now(),
    relayEnabled: tgRelayEnabled(),
    configProblem: tgRelayConfigProblem(),
    relayError,
    relayErrorAt,
    lastPollAt: relayLastPollOkAt,
    lastStatusAt: relayLastStatusAt,
    lastStatusReplyAt: relayLastStatusReplyAt,
    lastStatusReplyKind: relayLastStatusReplyKind,
    statusPending: relayStatusRequestIds.length,
    statusRequestAt: statusPending ? statusPending.at : relayStatusLastRequestAt,
    statusError: relayLastStatusError,
    statusErrorAt: relayLastStatusErrorAt,
    asleep: relayAsleep,
    noLinkAt: relayNoLinkAt,
    firmwareVersion: relayFirmwareVersion,
    firmwareAt: relayFirmwareVersionAt,
    firmwareError: relayFirmwareError,
    firmwareErrorAt: relayFirmwareErrorAt,
    firmwarePending: relayFirmwareRequestIds.length,
    firmwareRequestAt: firmwarePending ? firmwarePending.at : relayFirmwareLastRequestAt,
    hasScreen: Boolean(safeGet(K.guScreen)),
    screenAuto: settings.guScreenAuto,
    screenAt: guScreenAt,
    screenRequested: relayScreenRequested,
    screenRequestAt: relayScreenRequestAt,
    screenError: relayScreenError,
    screenErrorAt: relayScreenErrorAt,
  };
}

function renderLinkCheck() {
  if (!linkCheckOpen) return;
  const summary = $("#linkCheckSummary");
  const body = $("#linkCheckBody");
  if (!summary || !body) return;
  const model = buildLinkCheck(linkCheckState());
  summary.dataset.level = model.overall.level;
  summary.innerHTML = `<span class="link-check-dot" aria-hidden="true"></span><div><strong>${escapeHtml(
    model.overall.title
  )}</strong><p>${escapeHtml(model.overall.text)}</p></div>`;
  body.innerHTML = model.items
    .map((item) => {
      const lines = item.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
      const action = item.action
        ? `<p class="link-check-action"><strong>Что сделать:</strong> ${escapeHtml(item.action)}</p>`
        : "";
      return `<article class="link-check-card" data-level="${item.level}" data-check="${item.id}">
        <div class="link-check-card-head">
          <h2 class="link-check-card-title">${escapeHtml(item.title)}</h2>
          <span class="link-check-badge">${escapeHtml(item.label)}</span>
        </div>
        ${lines}${action}
      </article>`;
    })
    .join("");
  const updated = $("#linkCheckUpdated");
  if (updated) {
    updated.textContent = `Обновлено в ${linkClockText(model.generatedAt)} · время ответов обновляется автоматически, пока экран открыт`;
  }
}

/* -------------------------------------------------- будильники DF Box: UI */
/** Одноразово отключить старые локальные расписания, чтобы не было дублей. */
function retireLegacySchedules() {
  const result = retireLegacyScheduleList(settings.schedules);
  if (!result.disabled) return 0;
  settings.schedules = result.schedules;
  saveSettings();
  alarmStore = {
    ...alarmStore,
    legacyDisabled: (Number(alarmStore.legacyDisabled) || 0) + result.disabled,
  };
  saveAlarmStore();
  return result.disabled;
}

function updateAlarmMeta(data, alarms) {
  const d = data && typeof data === "object" ? data : {};
  const count = Number(d.count);
  const active = Number(d.active);
  const next = Number(d.next);
  alarmMeta = {
    count: Number.isFinite(count) ? Math.max(0, Math.floor(count)) : alarms.length,
    active: Number.isFinite(active)
      ? Math.max(0, Math.floor(active))
      : alarms.filter((alarm) => alarm.enabled).length,
    next: Number.isFinite(next) && next > 0 ? next : 0,
  };
}

function applyAlarmResult(action, data, { entry = null, payload = null, wasLoaded = true } = {}) {
  const at = Date.now();
  if (action === "list") {
    const list = normalizeAlarmList(data);
    alarmList = list;
    alarmListLoaded = true;
    alarmListAt = at;
    alarmStore = reconcileAlarmStore(list, alarmStore);
    saveAlarmStore();
    updateAlarmMeta(data, list);
    return { ok: true };
  }
  if (action === "upsert") {
    if (!data || !data.alarm || typeof data.alarm !== "object") {
      return { ok: false, error: "DF Box Связь вернула ответ без будильника. Нажмите «Обновить»." };
    }
    const alarm = normalizeAlarm(data.alarm);
    if (!alarm.id) {
      return { ok: false, error: "DF Box Связь вернула будильник без id. Нажмите «Обновить»." };
    }
    if (wasLoaded) {
      const index = alarmList.findIndex((item) => item.id === alarm.id);
      alarmList = index >= 0 ? alarmList.map((item, i) => (i === index ? alarm : item)) : [...alarmList, alarm];
      alarmListAt = at;
    } else {
      alarmList = alarmList.some((item) => item.id === alarm.id)
        ? alarmList.map((item) => (item.id === alarm.id ? alarm : item))
        : [...alarmList, alarm];
      alarmListLoaded = false;
    }
    if (entry) {
      alarmStore = {
        ...alarmStore,
        byId: {
          ...alarmStore.byId,
          [String(alarm.id)]: {
            arrival: entry.arrival,
            travelMin: entry.travelMin,
            days: entry.days,
          },
        },
      };
      saveAlarmStore();
    }
    updateAlarmMeta(data, alarmList);
    return { ok: true, alarm };
  }
  if (action === "delete") {
    const id = Number(data && data.id !== undefined ? data.id : payload && payload.id);
    if (id) {
      alarmList = alarmList.filter((item) => item.id !== id);
      if (alarmStore.byId[String(id)]) {
        const byId = { ...alarmStore.byId };
        delete byId[String(id)];
        alarmStore = { ...alarmStore, byId };
        saveAlarmStore();
      }
    }
    if (wasLoaded) alarmListAt = at;
    else alarmListLoaded = false;
    updateAlarmMeta(data, alarmList);
    return { ok: true };
  }
  return { ok: true };
}

async function runAlarmAction(action, payload = null, { entry = null, notice = "" } = {}) {
  if (alarmBusy) return { ok: false, code: "busy", error: alarmErrorText("busy") };
  const wasLoaded = alarmListLoaded;
  alarmBusy = action;
  alarmError = "";
  alarmNotice = "";
  renderAlarms();
  const result = await alarmRequestSend(action, payload, { entry });
  alarmBusy = "";
  if (result.ok) {
    let applied;
    try {
      applied = applyAlarmResult(action, result.data || {}, { entry, payload, wasLoaded });
    } catch {
      applied = { ok: false, error: "Не удалось сохранить данные будильника." };
    }
    if (applied.ok) alarmNotice = notice;
    else alarmError = applied.error;
  } else {
    alarmError = result.error || alarmErrorText("");
    if (result.code === "telegram" || result.code === "no_reply" || result.code === "bad_reply") {
      addLog(`⚠️ Будильники DF Box: ${alarmError}`);
    }
  }
  renderAlarms();
  if (result.ok && action !== "list" && !wasLoaded) {
    // Список ещё ни разу не загружали — догрузим его целиком, не блокируя результат.
    setTimeout(() => {
      if (alarmsOpen && !alarmBusy && !alarmPending) void refreshAlarms();
    }, 0);
  }
  return result;
}

async function refreshAlarms() {
  if (alarmBusy || alarmPending) return;
  if (!alarmTransportReady()) {
    alarmError = alarmNotReadyText() || alarmErrorText("relay");
    renderAlarms();
    return;
  }
  await runAlarmAction("list", null, { notice: "" });
}

function readAlarmForm() {
  const arrival = String($("#alarmArrival")?.value || "");
  const travelRaw = String($("#alarmTravel")?.value ?? "");
  const travelMin = travelRaw.trim() === "" ? NaN : Number(travelRaw.trim().replace(",", "."));
  const days = $$("#alarmDays input:checked").map((input) => Number(input.value));
  const enabled = Boolean($("#alarmEnabled")?.checked);
  return { arrival, travelMin, days, enabled };
}

function setAlarmFormError(message = "") {
  const el = $("#alarmFormError");
  if (!el) return;
  el.hidden = !message;
  el.textContent = message;
}

function updateAlarmPreview() {
  const el = $("#alarmPreview");
  if (!el) return;
  $$("#alarmDays .alarm-day").forEach((label) => {
    const input = label.querySelector("input");
    label.classList.toggle("on", Boolean(input && input.checked));
  });
  const form = readAlarmForm();
  const preview = alarmStartPreview({
    arrival: form.arrival,
    travelMin: form.travelMin,
    days: form.days,
  });
  el.textContent = preview.text;
  el.classList.toggle("error", !preview.ok);
}

function resetAlarmForm({ focus = false } = {}) {
  alarmEditingId = 0;
  const arrival = $("#alarmArrival");
  if (arrival) arrival.value = ALARM_DEFAULT_ARRIVAL;
  const travel = $("#alarmTravel");
  if (travel) travel.value = String(ALARM_DEFAULT_TRAVEL_MIN);
  $$("#alarmDays input").forEach((input) => {
    input.checked = Number(input.value) <= 5;
  });
  const enabled = $("#alarmEnabled");
  if (enabled) enabled.checked = true;
  setAlarmFormError("");
  updateAlarmPreview();
  renderAlarms();
  if (focus) arrival?.focus();
}

function startEditAlarm(id) {
  const alarm = alarmList.find((item) => item.id === id && item.boxbutler);
  if (!alarm) return;
  if (!alarmTransportReady()) {
    alarmError = alarmNotReadyText() || alarmErrorText("relay");
    renderAlarms();
    return;
  }
  const info = alarmArrivalInfo(alarm, alarmStore);
  alarmEditingId = id;
  const arrival = $("#alarmArrival");
  if (arrival) arrival.value = info.arrival;
  const travel = $("#alarmTravel");
  if (travel) travel.value = String(info.travelMin);
  const mask = Number.isFinite(Number(info.days)) ? Number(info.days) : alarm.days;
  $$("#alarmDays input").forEach((input) => {
    input.checked = Boolean(mask & (1 << (Number(input.value) - 1)));
  });
  const enabled = $("#alarmEnabled");
  if (enabled) enabled.checked = alarm.enabled;
  setAlarmFormError("");
  updateAlarmPreview();
  renderAlarms();
  const card = $("#alarmFormCard");
  if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ block: "start", behavior: "smooth" });
  arrival?.focus({ preventScroll: true });
}

function alarmCardHtml(alarm) {
  const busy = Boolean(alarmBusy || alarmPending);
  const start = formatAlarmTime(alarm.hh * 60 + alarm.mm);
  const startDays = maskDaysText(alarm.days);
  let details = "";
  let actions = "";
  if (alarm.boxbutler) {
    const info = alarmArrivalInfo(alarm, alarmStore);
    const arrivalMask = Number.isFinite(Number(info.days)) ? Number(info.days) : alarm.days;
    const preview = alarmStartPreview({
      arrival: info.arrival,
      travelMin: info.travelMin,
      days: daysForMask(arrivalMask),
    });
    details += `<p>Прибытие к <b>${escapeHtml(info.arrival)}</b> · в пути ${escapeHtml(String(info.travelMin))} мин</p>`;
    details += `<p>Дни прибытия: <b>${escapeHtml(maskDaysText(arrivalMask))}</b></p>`;
    if (preview.ok && preview.daysBack > 0) {
      details += `<p class="alarm-midnight-note">Старт накануне дня прибытия (переход через полночь): дни старта — ${escapeHtml(startDays)}.</p>`;
    }
    details += `<p class="alarm-heating">${escapeHtml(alarmHeatingText(alarm))}</p>`;
    actions = `<div class="alarm-item-actions">
      <label class="alarm-toggle"><input type="checkbox" data-alarm-toggle="${alarm.id}" ${alarm.enabled ? "checked" : ""} ${busy ? "disabled" : ""}><span>${alarm.enabled ? "Включён" : "Выключен"}</span></label>
      <div class="alarm-item-buttons">
        <button type="button" class="alarm-btn" data-alarm-edit="${alarm.id}" ${busy ? "disabled" : ""}>Изменить</button>
        <button type="button" class="alarm-btn alarm-btn-danger" data-alarm-delete="${alarm.id}" ${busy ? "disabled" : ""} aria-label="Отменить будильник с прибытием к ${escapeHtml(info.arrival)}">Отменить</button>
      </div>
    </div>`;
  } else {
    details += `<p>Дни старта: <b>${escapeHtml(startDays)}</b></p>`;
    details += `<p class="alarm-heating">${escapeHtml(alarmHeatingText(alarm))}</p>`;
    details += '<p class="alarm-item-note">Создан в DF Box — здесь только показан; изменяйте его в DF Box Связи.</p>';
  }
  return `<article class="alarm-item" data-alarm-id="${alarm.id}" data-level="${alarm.enabled ? "on" : "off"}">
    <div class="alarm-item-head">
      <div class="alarm-item-time-wrap">
        <strong class="alarm-item-time">${escapeHtml(start)}</strong>
        <span class="alarm-item-kind">старт на ГУ · ${alarm.enabled ? "включён" : "выключен"}</span>
      </div>
      <span class="alarm-badge">${alarm.boxbutler ? "BoxButler" : "DF Box"}</span>
    </div>
    <div class="alarm-item-details">${details}</div>
    ${actions}
  </article>`;
}

function renderAlarms() {
  if (!alarmsOpen) return;
  const ready = alarmTransportReady();
  const busy = Boolean(alarmBusy || alarmPending);
  const banner = $("#alarmsBanner");
  if (banner) {
    let html = "";
    let level = "";
    let busyText = "";
    if (alarmBusy === "list") busyText = "Загружаю будильники из DF Box Связи…";
    else if (alarmBusy === "upsert") busyText = "Сохраняю будильник в DF Box Связи…";
    else if (alarmBusy === "delete") busyText = "Отменяю будильник в DF Box Связи…";
    if (!ready) {
      html = `<p>${escapeHtml(alarmNotReadyText())}</p><button type="button" class="alarm-banner-btn" data-alarms-action="settings">Открыть Настройки → Связь</button>`;
      level = "warn";
    } else if (alarmError) {
      html = `<p><strong>Ошибка:</strong> ${escapeHtml(alarmError)}</p>`;
      level = "error";
    } else if (alarmNotice) {
      html = `<p>${escapeHtml(alarmNotice)}</p>`;
      level = "ok";
    } else if (busy) {
      html = `<p>${escapeHtml(busyText || "Жду ответа DF Box Связи…")}</p>`;
      level = "info";
    } else if (!alarmListLoaded) {
      html = '<p>Список будильников ещё не загружен. Нажмите «Обновить».</p>';
      level = "info";
    }
    banner.className = `alarms-banner${level ? ` is-${level}` : ""}`;
    banner.innerHTML = html;
    banner.hidden = !html;
  }

  const disabled = !ready || busy;
  const controls = [
    $("#alarmArrival"),
    $("#alarmTravel"),
    $("#alarmEnabled"),
    $("#alarmSave"),
    $("#alarmEditCancel"),
    ...$$("#alarmDays input"),
  ];
  for (const el of controls) {
    if (el) el.disabled = disabled;
  }
  $("#alarmFormCard")?.classList.toggle("is-disabled", !ready);
  $("#alarmFormCard")?.classList.toggle("is-busy", busy);
  const editing = alarmEditingId > 0;
  const title = $("#alarmFormTitle");
  if (title) title.textContent = editing ? "Изменить будильник" : "Новый будильник";
  const saveBtn = $("#alarmSave");
  if (saveBtn) saveBtn.textContent = editing ? "Сохранить изменения" : "Добавить будильник";
  const editCancel = $("#alarmEditCancel");
  if (editCancel) editCancel.hidden = !editing;

  const refreshBtn = $("#alarmsRefresh");
  if (refreshBtn) {
    refreshBtn.disabled = !ready || busy;
    refreshBtn.textContent = alarmBusy === "list" ? "Обновляю…" : "Обновить";
  }
  const summary = $("#alarmsSummary");
  if (summary) {
    if (!ready) summary.textContent = "Нет связи с DF Box Связью — список недоступен.";
    else if (!alarmListLoaded) summary.textContent = busy ? "Загружаю список…" : "Список ещё не загружен.";
    else summary.textContent = alarmSummaryText(alarmMeta, Date.now());
  }
  const updated = $("#alarmsUpdated");
  if (updated) {
    updated.textContent =
      alarmListLoaded && alarmListAt
        ? `Обновлено в ${linkClockText(alarmListAt)} · данные из DF Box Связи`
        : "";
  }
  const legacy = $("#alarmsLegacyNote");
  if (legacy) {
    const n = Number(alarmStore.legacyDisabled) || 0;
    legacy.hidden = !n;
    legacy.textContent = n
      ? `Старые локальные расписания BoxButler (${n}) отключены при переходе на будильники DF Box: они больше не запускаются, чтобы не дублировать прогревы, и не зависят от открытого приложения.`
      : "";
  }
  const listEl = $("#alarmsList");
  if (listEl) {
    if (!ready) {
      listEl.innerHTML = '<div class="alarms-empty">Будильники DF Box недоступны, пока Telegram-релей выключен или не настроен.</div>';
    } else if (!alarmListLoaded) {
      listEl.innerHTML = busy
        ? '<div class="alarms-empty">Загружаю список из DF Box Связи…</div>'
        : '<div class="alarms-empty">Список не загружен. Нажмите «Обновить».</div>';
    } else if (!alarmList.length) {
      listEl.innerHTML = '<div class="alarms-empty">Будильников в DF Box пока нет. Добавьте первый — он будет работать на ГУ без BoxButler.</div>';
    } else {
      listEl.innerHTML = alarmList.map(alarmCardHtml).join("");
    }
  }
  updateAlarmPreview();
}

async function saveAlarmForm() {
  if (alarmBusy || alarmPending) return;
  const form = readAlarmForm();
  const built = buildAlarmUpsert({
    id: alarmEditingId || 0,
    arrival: form.arrival,
    travelMin: form.travelMin,
    days: form.days,
    enabled: form.enabled,
  });
  if (!built.ok) {
    setAlarmFormError(built.error);
    updateAlarmPreview();
    return;
  }
  setAlarmFormError("");
  if (!alarmTransportReady()) {
    alarmError = alarmNotReadyText() || alarmErrorText("relay");
    renderAlarms();
    return;
  }
  const wasEditing = alarmEditingId > 0;
  const result = await runAlarmAction("upsert", built.payload, {
    entry: built.entry,
    notice: wasEditing
      ? "Будильник изменён в DF Box Связи."
      : "Будильник добавлен в DF Box Связи.",
  });
  if (result.ok) {
    resetAlarmForm();
  } else if (result.code === "not_found") {
    setAlarmFormError(result.error);
  }
}

async function toggleAlarm(id, enabled) {
  const built = buildAlarmToggle(id, enabled);
  if (!built.ok) {
    alarmError = built.error;
    renderAlarms();
    return;
  }
  await runAlarmAction("upsert", built.payload, {
    notice: enabled ? "Будильник включён в DF Box Связи." : "Будильник выключен в DF Box Связи.",
  });
}

async function deleteAlarm(id) {
  const built = buildAlarmDelete(id);
  if (!built.ok) {
    alarmError = built.error;
    renderAlarms();
    return;
  }
  const result = await runAlarmAction("delete", built.payload, {
    notice: "Будильник отменён в DF Box Связи.",
  });
  if (result.ok) {
    if (alarmEditingId === id) resetAlarmForm();
  } else if (result.code === "not_found") {
    alarmError = "";
    alarmNotice = alarmErrorText("not_found");
    alarmList = alarmList.filter((item) => item.id !== id);
    if (alarmStore.byId[String(id)]) {
      const byId = { ...alarmStore.byId };
      delete byId[String(id)];
      alarmStore = { ...alarmStore, byId };
      saveAlarmStore();
    }
    alarmMeta = {
      ...alarmMeta,
      count: alarmList.length,
      active: alarmList.filter((item) => item.enabled).length,
    };
    if (alarmEditingId === id) resetAlarmForm();
    renderAlarms();
  }
}

function addSchedule() {
  settings.schedules.push({ on: true, time: "07:00", mode: "heat", days: [1, 2, 3, 4, 5] });
  saveSettings();
  renderSchedules();
}

function renderCarList() {
  const list = $("#carList");
  if (!list) return;
  list.replaceChildren();
  for (const car of CARS) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `car-card${car.id === settings.carId ? " on" : ""}`;
    card.dataset.car = car.id;
    card.innerHTML = `
      <span class="car-thumb">${buildCabin(car.id, scheme)}</span>
      <span class="car-meta">
        <strong></strong>
        <span></span>
        <small></small>
      </span>
      <span class="car-check"><svg class="ic"><use href="#i-check"/></svg></span>`;
    card.querySelector(".car-meta strong").textContent = car.name;
    card.querySelector(".car-meta span").textContent = car.spec;
    card.querySelector(".car-meta small").textContent = car.note;
    card.addEventListener("click", () => selectCar(car.id));
    list.append(card);
  }
  const noteEl = $("#carNoteSettings");
  if (noteEl) noteEl.textContent = getCar(settings.carId).note;
}

function renderCarPicker() {
  const list = $("#carPickerList");
  if (!list) return;
  list.replaceChildren();
  for (const car of CARS) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `car-card${car.id === settings.carId ? " on" : ""}`;
    card.innerHTML = `
      <span class="car-thumb">${buildCabin(car.id, scheme)}</span>
      <span class="car-meta">
        <strong></strong>
        <span></span>
        <small></small>
      </span>
      <span class="car-check"><svg class="ic"><use href="#i-check"/></svg></span>`;
    card.querySelector(".car-meta strong").textContent = car.name;
    card.querySelector(".car-meta span").textContent = car.spec;
    card.querySelector(".car-meta small").textContent = car.note;
    card.addEventListener("click", () => {
      selectCar(car.id);
      closeCarPicker();
    });
    list.append(card);
  }
}

function openCarPicker() {
  renderCarPicker();
  carPickerOpen = true;
  $("#carPickerSheet").classList.add("open");
  $("#carPickerSheet").setAttribute("aria-hidden", "false");
  const backdrop = $("#backdrop");
  backdrop.hidden = false;
  requestAnimationFrame(() => backdrop.classList.add("show"));
  history.pushState({ butler: "cars" }, "");
}

function closeCarPicker(popHistory = true) {
  if (!carPickerOpen) return;
  carPickerOpen = false;
  $("#carPickerSheet").classList.remove("open");
  $("#carPickerSheet").setAttribute("aria-hidden", "true");
  const backdrop = $("#backdrop");
  backdrop.classList.remove("show");
  setTimeout(() => {
    if (!quickOpen && !carPickerOpen) backdrop.hidden = true;
  }, 320);
  if (popHistory && history.state && history.state.butler === "cars") history.back();
}

function selectCar(id) {
  if (settings.carId === id) return;
  settings.carId = id;
  saveSettings();
  renderCabin();
  renderCarList();
  toast(`Автомобиль: ${getCar(id).name}`);
}

function seatTint() {
  const pal = getPalette(settings.carId, scheme);
  if (!climate.power) return { soft: pal.seat, head: pal.seatHead, glow: "transparent", level: 0, mode: null };
  if (climate.seat) {
    const color = HEAT[climate.seat - 1];
    return {
      soft: color,
      head: mix(pal.seatHead, color, 0.22),
      glow: `${color}aa`,
      level: climate.seat,
      mode: "heat",
    };
  }
  if (climate.vent) {
    const color = VENT[climate.vent - 1];
    return {
      soft: color,
      head: mix(pal.seatHead, color, 0.22),
      glow: `${color}aa`,
      level: climate.vent,
      mode: "vent",
    };
  }
  return { soft: pal.seat, head: pal.seatHead, glow: "transparent", level: 0, mode: null };
}

function airColor(tone = airFlowTone(climate)) {
  const fan = climate.fan / MAX_FAN;
  if (tone === "cool") return mix("#e6f5ff", "#6fb8ff", 0.2 + 0.65 * fan);
  if (tone === "heat") return mix("#fff2e2", "#ffb877", 0.2 + 0.65 * fan);
  return mix("#f4f0ff", "#b7a9ff", 0.25 + 0.6 * fan);
}

function airModes() {
  switch (climate.airflow) {
    case "face":
      return ["face"];
    case "feet":
      return ["feet"];
    case "glass":
      return ["glass"];
    case "feet_glass":
      return ["feet", "glass"];
    case "face_feet":
      return ["face", "feet"];
    default:
      return ["face", "feet"];
  }
}

function renderAirIcons() {
  const host = $("#airIcons");
  if (!host) return;
  if (settings.airStyle !== "icons") {
    host.style.display = "none";
    host.replaceChildren();
    return;
  }
  host.style.display = "block";
  host.replaceChildren();
  if (!climate.power || climate.fan <= 0) return;
  const positions = {
    face: [
      [440, 517],
      [560, 517],
    ],
    feet: [
      [255, 565],
      [745, 565],
    ],
    glass: [
      [380, 238],
      [620, 238],
    ],
  };
  const icons = { face: "i-face", feet: "i-feet", glass: "i-glass" };
  for (const mode of airModes()) {
    const pts = positions[mode];
    if (!pts) continue;
    for (const [x, y] of pts) {
      const el = document.createElement("div");
      el.className = `air-icon air-icon-${mode}`;
      el.style.left = `${x / 10}%`;
      el.style.top = `${y / 12.5}%`;
      el.innerHTML = `<svg class="ic"><use href="#${icons[mode]}"/></svg>`;
      host.append(el);
    }
  }
}

function applyAirStyle() {
  document.body.classList.toggle("air-style-icons", settings.airStyle === "icons");
  renderAirIcons();
}

/* --------------------------------------------------------- live air gusts */
const AIR_GUST_PATHS = {
  faceL: [440, 490, 440, 540, 440, 595, 440, 653],
  faceR: [560, 490, 560, 540, 560, 595, 560, 653],
  feetL: [205, 538, 205, 595, 205, 653, 205, 710],
  feetR: [795, 538, 795, 595, 795, 653, 795, 710],
  glassLStrip: [380, 210, 380, 192, 380, 172, 380, 150],
  glassRStrip: [620, 210, 620, 192, 620, 172, 620, 150],
};

const AIR_GUST_MODES = {
  face: ["faceL", "faceR"],
  feet: ["feetL", "feetR"],
  glass: ["glassLStrip", "glassRStrip"],
  feet_glass: ["feetL", "feetR", "glassLStrip", "glassRStrip"],
  face_feet: ["faceL", "faceR", "feetL", "feetR"],
};

function cubicAt(c, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * mt * c[0] + 3 * mt * mt * t * c[2] + 3 * mt * t * t * c[4] + t * t * t * c[6],
    y: mt * mt * mt * c[1] + 3 * mt * mt * t * c[3] + 3 * mt * t * t * c[5] + t * t * t * c[7],
  };
}

function cubicDir(c, t) {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (c[2] - c[0]) + 6 * mt * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]),
    y: 3 * mt * mt * (c[3] - c[1]) + 6 * mt * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]),
  };
}

function hexAlpha(hex, alpha) {
  if (!hex || hex[0] !== "#") return hex;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

const airGust = (() => {
  let canvas = null;
  let ctx = null;
  let raf = 0;
  let last = 0;
  let particles = [];
  let state = { power: false, fan: 0, mode: "face_feet", color: "#ffae63" };
  const reduce = Boolean(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  function bind() {
    const next = document.querySelector("#airCanvas");
    if (next === canvas) return;
    canvas = next;
    ctx = canvas ? canvas.getContext("2d") : null;
    particles = [];
    resize();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function resize() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function isWarm(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return true;
    const v = parseInt(m[1], 16);
    return ((v >> 16) & 255) > (v & 255);
  }

  // Наборы кадров из прошивки ГУ.
  const FLOW_SETS = {
    head: { dir: "assets/flow/head/", count: 33 },
    foot: { dir: "assets/flow/foot/", count: 33 },
    head_and_foot: { dir: "assets/flow/head_and_foot/", count: 33 },
    foot_and_window: { dir: "assets/flow/foot_and_window/", count: 33 },
  };
  const MODE_SET = {
    face: "head",
    feet: "foot",
    face_feet: "head_and_foot",
    glass: "foot_and_window",
    feet_glass: "foot_and_window",
  };
  // «Ноги + стекло» показывает оба потока: к ногам и к лобовому.
  const MODE_SETS = {
    face: ["head"],
    feet: ["foot"],
    face_feet: ["head_and_foot"],
    glass: ["foot_and_window"],
    feet_glass: ["foot", "foot_and_window"],
  };
  const images = {};
  const FRAME_COUNT = 33;
  let frame = 0;
  let lastFrameAt = 0;
  let prevSet = null;
  let prevAlpha = 0;

  function setImages(name) {
    const cfg = FLOW_SETS[name];
    if (!cfg || images[name]) return images[name] || null;
    images[name] = [];
    for (let i = 0; i < cfg.count; i += 1) {
      const img = new Image();
      img.src = `${cfg.dir}${String(i).padStart(2, "0")}.webp`;
      images[name].push(img);
    }
    return images[name];
  }

  let sideCanvas = null;
  let sideCtx = null;
  const maskImages = {};

  function maskFor(setName, lane, erase) {
    const key = `${setName}_${lane}${erase ? "_erase" : ""}`;
    if (maskImages[key] === undefined) {
      const img = new Image();
      img.src = `assets/masks/${key}.png`;
      maskImages[key] = img;
    }
    return maskImages[key];
  }

  function ensureSide() {
    if (!sideCanvas) {
      sideCanvas = document.createElement("canvas");
      sideCtx = sideCanvas.getContext("2d");
    }
    if (sideCanvas.width !== canvas.width || sideCanvas.height !== canvas.height) {
      sideCanvas.width = canvas.width;
      sideCanvas.height = canvas.height;
    }
  }

  function paintLane(img, alpha, tint, tintAlpha, setName, lane) {
    if (!img || !img.complete || !img.naturalWidth) return;
    // кадры потоков рассчитаны на 1920×880; растягиваем по ширине и ставим на зону приборки
    const glassMode = state.mode === "glass" || state.mode === "feet_glass";
    // у стекла крайние струи разводим чуть шире
    const w = canvas.width * (glassMode ? 1.32 : 1.12);
    const h = (w * img.naturalHeight) / img.naturalWidth;
    // линия дефлекторов в кадре — 41% высоты; для стекла дополнительно поднимаем к лобовому
    const y = canvas.height * 0.57 - h * 0.41 - (glassMode ? canvas.height * 0.1 : 0);
    const cfg = calibFor(setName, lane);
    const cw = w * cfg.s;
    const ch = h * cfg.s;
    const cx = (canvas.width - cw) / 2 + (cfg.x / 100) * canvas.width;
    const cy = y + (ch - h) / 2 + (cfg.y / 100) * canvas.height;
    ensureSide();
    sideCtx.clearRect(0, 0, sideCanvas.width, sideCanvas.height);
    sideCtx.globalCompositeOperation = "source-over";
    sideCtx.drawImage(img, cx, cy, cw, ch);
    if (lane === null || lane === undefined) {
      sideCtx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = alpha;
      ctx.drawImage(sideCanvas, 0, 0);
      ctx.globalAlpha = 1;
      if (tint) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = tint;
        ctx.globalAlpha = tintAlpha;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
      return;
    }
    sideCtx.globalCompositeOperation = "destination-in";
    const mask = maskFor(setName, lane);
    if (mask && mask.complete && mask.naturalWidth) {
      sideCtx.drawImage(mask, 0, 0, sideCanvas.width, sideCanvas.height);
      sideCtx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = alpha;
      ctx.drawImage(sideCanvas, 0, 0);
      ctx.globalAlpha = 1;
      if (tint) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = tint;
        ctx.globalAlpha = tintAlpha;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
      return;
    }
    const g = sideCtx.createLinearGradient(0, 0, sideCanvas.width, 0);
    const [a0, a1] = LANES[lane];
    const f = 0.02;
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(Math.max(0, a0), a0 <= 0 ? "rgba(0,0,0,1)" : "rgba(0,0,0,0)");
    g.addColorStop(Math.min(1, a0 + f), "rgba(0,0,0,1)");
    g.addColorStop(Math.max(0, a1 - f), "rgba(0,0,0,1)");
    g.addColorStop(Math.min(1, a1), a1 >= 1 ? "rgba(0,0,0,1)" : "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    sideCtx.fillStyle = g;
    sideCtx.fillRect(0, 0, sideCanvas.width, sideCanvas.height);
    sideCtx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = alpha;
    ctx.drawImage(sideCanvas, 0, 0);
    ctx.globalAlpha = 1;
    if (tint) {
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = tint;
      ctx.globalAlpha = tintAlpha;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  function baseRect(img, setName = null) {
    const w = canvas.width * 0.92;
    const h = (w * img.naturalHeight) / img.naturalWidth;
    const glass = setName === "foot_and_window"
      || (!setName && (state.mode === "glass" || state.mode === "feet_glass"));
    const widen = glass ? 1.0 / 0.92 : 1;
    const ww = w * widen;
    const hh = h * widen;
    const y = canvas.height * 0.57 - hh * 0.41 - (glass ? canvas.height * 0.1 : 0);
    return { x: (canvas.width - ww) / 2, y, w: ww, h: hh };
  }

  function moved(cfg) {
    return Math.abs(cfg.x) > 0.01 || Math.abs(cfg.y) > 0.01 || Math.abs(cfg.s - 1) > 0.005;
  }

  function buildLayer(img, setName, lane, tint, tintAlpha, base) {
    ensureSide();
    sideCtx.clearRect(0, 0, sideCanvas.width, sideCanvas.height);
    sideCtx.globalCompositeOperation = "source-over";
    sideCtx.drawImage(img, base.x, base.y, base.w, base.h);
    sideCtx.globalCompositeOperation = "destination-in";
    const mask = maskFor(setName, lane);
    if (!mask || !mask.complete || !mask.naturalWidth) {
      sideCtx.globalCompositeOperation = "source-over";
      return false;
    }
    sideCtx.drawImage(mask, base.x, base.y, base.w, base.h);
    sideCtx.globalCompositeOperation = "source-over";
    if (tint) {
      sideCtx.globalCompositeOperation = "source-atop";
      sideCtx.fillStyle = tint;
      sideCtx.globalAlpha = tintAlpha;
      sideCtx.fillRect(0, 0, sideCanvas.width, sideCanvas.height);
      sideCtx.globalAlpha = 1;
      sideCtx.globalCompositeOperation = "source-over";
    }
    return true;
  }

  const streamCache = {};

  function streamImages(setName, lane) {
    const key = `${setName}_${lane}`;
    if (!streamCache[key]) {
      const arr = [];
      for (let i = 0; i < FRAME_COUNT; i += 1) {
        const img = new Image();
        img.src = `assets/streams/${setName}/${lane}_${String(i).padStart(2, "0")}.webp`;
        arr.push(img);
      }
      streamCache[key] = arr;
    }
    return streamCache[key];
  }

  function draw() {
    if (!ctx || !canvas) return;
    if (settings.airStyle === "visual") {
      drawAirGlow(ctx, canvas, state, performance.now());
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.power || state.fan <= 0) {
      lastFrameAt = 0;
      return;
    }
    const sets = MODE_SETS[state.mode] || [MODE_SET[state.mode] || "head_and_foot"];
    const set = sets[0];
    const now = performance.now();
    if (!lastFrameAt) lastFrameAt = now;
    // непрерывная позиция анимации: кадр + плавный переход к следующему (без рывков/мерцания)
    const f = (now - lastFrameAt) / (1000 / 14);
    const frameInt = Math.floor(f);
    const frac = f - frameInt;
    const frameA = frameInt % FRAME_COUNT;
    const frameB = (frameInt + 1) % FRAME_COUNT;
    const ref = streamImages(set, 0)[frameA];
    if (!ref || !ref.complete || !ref.naturalWidth) return;

    // Плавный кроссфейд на половине интервала: переход между кадрами не выглядит мерцанием.
    const blend = Math.min(1, Math.max(0, (frac - 0.5) / 0.5));

    const drawLanes = (target, frameIdx, onlySets = sets) => {
      const baseAlpha = target.globalAlpha;
      for (const setName of onlySets) {
        const setRef = streamImages(setName, 0)[frameIdx];
        if (!setRef || !setRef.complete || !setRef.naturalWidth) continue;
        // У каждой части режима своя геометрия: ноги — обычная, стекло — приподнятое.
        const base = baseRect(setRef, setName);
        const count = FLOW_COUNTS[setName] || 4;
        for (let lane = 0; lane < count; lane += 1) {
          const img = streamImages(setName, lane)[frameIdx];
          if (!img || !img.complete || !img.naturalWidth) continue;
          const cfg = calibFor(setName, lane);
          const boost = (scheme !== "dark" ? (FLOW_ALPHA_LIGHT[setName] || {}) : {})[lane]
            || (FLOW_ALPHA[setName] || {})[lane] || 1;
          const off = (FLOW_OFFSET[setName] || {})[lane] || {};
          const dx = cfg.x + (off.x || 0);
          const dy = cfg.y + (off.y || 0);
          const cw = base.w * cfg.s;
          const ch = base.h * cfg.s;
          const cx = base.x + (base.w - cw) / 2 + (dx / 100) * canvas.width;
          const cy = base.y + (base.h - ch) / 2 + (dy / 100) * canvas.height;
          target.globalAlpha = Math.min(1, baseAlpha * boost);
          target.drawImage(img, cx, cy, cw, ch);
        }
      }
      target.globalAlpha = baseAlpha;
    };

    if (scheme !== "dark") {
      // светлая тема: поток рисуется как мягкая тень (multiply), иначе он пропадает на светлой коже
      const paintLight = (drawSets, alpha, passes = 3, tintColor = null, composite = "multiply", staticFrame = null) => {
        if (!drawSets.length) return;
        ensureSide();
        sideCtx.clearRect(0, 0, sideCanvas.width, sideCanvas.height);
        sideCtx.globalCompositeOperation = "source-over";
        if (staticFrame !== null) {
          // Тонкий поток на стекле от покадровой анимации заметно мерцает —
          // держим его статичным, чтобы не было пульсации.
          sideCtx.globalAlpha = 1;
          drawLanes(sideCtx, staticFrame, drawSets);
        } else {
          for (let pass = 0; pass < passes; pass += 1) {
            sideCtx.globalAlpha = 1 - blend;
            drawLanes(sideCtx, frameA, drawSets);
            sideCtx.globalAlpha = blend;
            drawLanes(sideCtx, frameB, drawSets);
          }
        }
        sideCtx.globalAlpha = 1;
        sideCtx.globalCompositeOperation = "source-atop";
        sideCtx.fillStyle = tintColor || (isWarm(state.color) ? "#a87d52" : "#6f7f9c");
        sideCtx.globalAlpha = 0.95;
        sideCtx.fillRect(0, 0, sideCanvas.width, sideCanvas.height);
        sideCtx.globalAlpha = 1;
        sideCtx.globalCompositeOperation = "source-over";
        ctx.globalCompositeOperation = composite;
        ctx.globalAlpha = alpha;
        ctx.drawImage(sideCanvas, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      };
      // Поток на стекло на светлой теме — отдельный тёмный слой с одним проходом
      // и обычным кроссфейдом кадров: так он заметнее и не мерцает.
      paintLight(sets.filter((s) => s !== "foot_and_window"), 0.38);
      paintLight(
        sets.filter((s) => s === "foot_and_window"),
        0.68,
        1,
        "#86bfe8",
        "source-over",
        0,
      );
      return;
    }

    ctx.globalAlpha = 0.40 * (1 - blend);
    drawLanes(ctx, frameA);
    ctx.globalAlpha = 0.40 * blend;
    drawLanes(ctx, frameB);
    ctx.globalAlpha = 1;

    const light = scheme !== "dark";
    const tint = light
      ? (isWarm(state.color) ? "rgba(120,86,56,1)" : "rgba(52,74,110,1)")
      : (isWarm(state.color) ? "rgba(255,196,120,1)" : "rgba(150,200,255,1)");
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = tint;
    ctx.globalAlpha = light ? 0.58 : 0.66;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (reduce || !ctx) return;
    const dt = Math.min(64, now - (last || now));
    last = now;
    draw();
  }

  function set(next) {
    state = { ...state, ...next };
    if (!canvas) bind();
  }

  return { bind, set, resize };
})();

function dots(level) {
  return [1, 2, 3].map((i) => `<i class="${i <= level ? "on" : ""}"></i>`).join("");
}

function updateQuickModes() {
  const flags = quickModeFlags(climate);
  const bind = (id, on) => {
    const el = $(id);
    if (!el) return;
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  };
  bind("#quickHeat", flags.heat);
  bind("#quickSnow", flags.cool);
}

function statusAgeText(ms) {
  if (ms === null || ms === undefined) return "нет данных";
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 15) return "только что";
  if (sec < 60) return `${sec} с назад`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  return `${Math.round(hours / 24)} дн назад`;
}

function statusTimeText(ts) {
  return new Date(ts).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function carMapHtml() {
  restoreRelayLocation();
  if (!relayLocation) return '<p class="car-state-note">Место пока неизвестно.</p>';
  const lat = Number(relayLocation.lat);
  const lon = Number(relayLocation.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return '<p class="car-state-note">Место пока неизвестно.</p>';
  }
  const age = relayLocationAt ? statusAgeText(Date.now() - relayLocationAt) : "нет данных";
  return `<div class="car-map-wrap"><div id="carMap" class="car-map" role="img" aria-label="Карта последнего места автомобиля"></div></div>
    <p class="car-state-note">Последнее известное место · ${age}</p>`;
}

/** «12.45 В · норма» для шторки; без значения — «нет данных». */
function relayBatt12Text() {
  if (relayBatt12 === null || relayBatt12 === undefined) return "нет данных";
  const volts = Number(relayBatt12);
  if (!Number.isFinite(volts)) return "нет данных";
  return `${volts.toFixed(2)} В · ${lvState({ lv: volts }).text}`;
}

function carStateSheetHtml() {
  const enabled = tgRelayEnabled();
  const at = relayLastStatusAt;
  const ageMs = at ? Date.now() - at : null;
  const row = (name, value) => `<div class="car-state-row"><span>${name}</span><b>${value}</b></div>`;
  const hasNumber = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));
  const seatText = climate.seat
    ? `подогрев ${climate.seat}/3`
    : climate.vent
      ? `вентиляция ${climate.vent}/3`
      : "выключено";
  let note = "";
  if (!enabled) {
    note = at
      ? "Релей выключен. Показаны последние полученные данные."
      : "Релей выключен — данных о машине пока нет.";
  } else if (relayAsleep) {
    note = "Машина спит: ГУ/CAN не в сети. Датчик ESP показан отдельно; температура салона — последняя известная.";
  } else if (!at) {
    note = "Релей включён, но статус машины ещё не получен.";
  } else if (ageMs > 120000) {
    note = "Данные устарели: нового статуса давно нет.";
  }
  let html = note ? `<p class="car-state-note">${note}</p>` : "";
  html += row("Связь с ГУ", relayAsleep ? "нет (машина спит)" : at ? "на связи" : "нет данных");
  html += row("Telegram-релей", enabled ? "включён" : "выключен");
  const hasGuScreen = Boolean(safeGet(K.guScreen));
  html += row(
    "Экран ГУ",
    hasGuScreen
      ? guScreenAt
        ? `снимок ${statusTimeText(guScreenAt)} · ${statusAgeText(Date.now() - guScreenAt)}`
        : "снимок есть · время неизвестно"
      : "снимка нет"
  );
  html += row(
    "Последний статус",
    relayAsleep && relayNoLinkAt > at
      ? `ГУ не в сети · ${statusAgeText(Date.now() - relayNoLinkAt)}`
      : at
        ? `${statusTimeText(at)} · ${statusAgeText(ageMs)}`
        : "нет данных"
  );
  // ESP-замер имеет смысл только пока ГУ спит: на связи его никто не обновляет.
  if (relayAsleep && relayEspTemp !== null && relayEspTemp !== undefined) {
    html += '<p class="quick-label">Датчик ESP</p>';
    html += row("Температура", `${fmtTemp(relayEspTemp)} °C`);
    html += row("Обновлено", statusAgeText(relayEspTempAt ? Date.now() - relayEspTempAt : null));
  } else if (relayAsleep) {
    html += '<p class="quick-label">Датчик ESP</p>';
    html += row("Температура", "запрашиваю…");
  }
  html += '<p class="quick-label">Место</p>';
  html += carMapHtml();
  if (at) {
    html += `<p class="quick-label">${relayAsleep ? "Последние известные настройки" : "Климат"}</p>`;
    html += row("Состояние", climate.power ? "включён" : "выключен");
    if (hasNumber(climate.target)) html += row("Цель", `${fmtTemp(climate.target)} °C`);
    if (hasNumber(climate.cabin)) {
      html += row(relayAsleep ? "В салоне (последние)" : "В салоне",
              `${fmtTemp(climate.cabin)} °C`);
    }
    if (hasNumber(climate.outside)) {
      html += row(relayAsleep ? "На улице (последние)" : "На улице",
              `${fmtTemp(climate.outside)} °C`);
    } else {
      html += row("На улице", "нет данных");
    }
    html += row("Обдув", `${climate.fan}/${MAX_FAN}`);
    html += row("Поток", AIRFLOW_LABEL[climate.airflow] || climate.airflow || "—");
    html += row("Сиденье", seatText);
    html += row("AUTO климата", climate.auto ? "вкл" : "выкл");
    html += '<p class="quick-label">Батарея</p>';
    html += row("Заряд", relayBattery !== null && relayBattery !== undefined ? `${relayBattery}%` : "нет данных");
    html += row("АКБ 12 В", relayBatt12Text());
    html += row("Пробег", chargeOdoLabel(relayOdo));
  } else if (relayAsleep) {
    html += '<p class="quick-label">Последние известные данные</p>';
    if (hasNumber(relayLastKnownTarget)) html += row("Цель (сохранено)", `${fmtTemp(relayLastKnownTarget)} °C`);
    html += '<p class="quick-label">Батарея</p>';
    html += row("Заряд", relayBattery !== null && relayBattery !== undefined ? `${relayBattery}%` : "нет данных");
    html += row("АКБ 12 В", relayBatt12Text());
    html += row("Пробег", chargeOdoLabel(relayOdo));
  } else {
    html += '<p class="car-state-note">Данные о климате и батарее ещё не получены.</p>';
  }
  return html;
}

/**
 * Датчик ESP — не датчик салона: он нагревается. Пока ГУ спит, показываем
 * последнюю известную температуру салона и явно помечаем её как последнюю,
 * а свежий ESP остаётся отдельной строкой в статусе.
 */
function syncCabinTag() {
  const valueEl = $("#cabinTemp");
  const sourceEl = $("#cabinSource");
  if (!valueEl) return;
  const value = climate.cabin;
  const has = value !== null && value !== undefined && Number.isFinite(Number(value));
  valueEl.textContent = has ? `${Number(value).toFixed(1)}°` : "—";
  if (sourceEl) sourceEl.textContent = relayAsleep ? "В салоне (последние)" : "В салоне";
}

/** Применяем ли сейчас правило свежести (в демо и без Telegram-релея — нет). */
function freshnessGateRequired() {
  return !DEMO && tgRelayEnabled();
}

function currentStatusFreshness(now = Date.now()) {
  if (!freshnessGateRequired()) {
    return { level: "fresh", allowsPower: true, observedAt: relayObservedAt, gateActive: false, ageMs: 0 };
  }
  return statusFreshness({
    now,
    observedAt: relayObservedAt,
    gateStartedAt: statusGateStartedAt,
  });
}

/**
 * Запомнить время реального ответа /status (в том числе no-link). Только это
 * снимает «Проверяю состояние»: локальные оптимистичные правки не являются
 * подтверждением того, что происходит в машине.
 */
function rememberStatusObservation(at) {
  const ts = Number(at) > 0 ? Number(at) : Date.now();
  relayObservedAt = ts;
  statusGateStartedAt = 0;
  safeSet(K.relayObservedAt, String(ts));
  renderStatusFreshness();
}

/** После запуска/возврата из фона снова ждём свежий ответ, не доверяя кэшу. */
function awaitFreshStatusOnResume() {
  if (!freshnessGateRequired()) return;
  statusGateStartedAt = Date.now();
  renderStatusFreshness();
}

/**
 * Пока состояние не подтверждено, не показываем старый климат как текущий и
 * не даём нажать питание/открыть климат. Настройки и меню остаются доступны.
 */
function renderStatusFreshness(now = Date.now()) {
  const gate = $("#stateGate");
  const main = $(".main");
  if (!gate) return;
  const f = currentStatusFreshness(now);
  const blocked = f.level !== "fresh";
  gate.hidden = !blocked;
  document.body.classList.toggle("status-gate", blocked);
  main?.classList.toggle("status-gate-on", blocked);
  if (blocked) {
    const title = $("#stateGateTitle");
    const text = $("#stateGateText");
    if (f.level === "checking") {
      if (title) title.textContent = "Проверяю состояние…";
      if (text) text.textContent = "Жду свежий статус от машины — управление появится после ответа.";
    } else {
      const at = Number(f.observedAt) || Number(relayObservedAt) || Number(climate.updatedAt) || 0;
      if (title) title.textContent = at ? `Данные от ${statusTimeText(at)}` : "Нет свежих данных";
      if (text) text.textContent = "Свежий статус не пришёл. Управление временно недоступно, пока машина не ответит.";
    }
  }

  const powerBtn = $("#powerBtn");
  if (powerBtn) {
    powerBtn.disabled = blocked;
    powerBtn.title = blocked ? "Жду свежий статус — управление недоступно" : "Включить климат / выключить машину";
    powerBtn.setAttribute(
      "aria-label",
      blocked ? "Жду свежий статус — управление недоступно" : "Питание: включить климат или выключить машину"
    );
    if (blocked) powerBtn.setAttribute("aria-disabled", "true");
    else powerBtn.removeAttribute("aria-disabled");
  }
  for (const id of ["climateQuick", "comfortQuick"]) {
    const btn = $(`#${id}`);
    if (!btn) continue;
    btn.disabled = blocked;
    if (blocked) btn.setAttribute("aria-disabled", "true");
    else btn.removeAttribute("aria-disabled");
  }
}

function updateUI() {
  const s = climate;
  const tint = seatTint();
  document.body.classList.toggle("climate-off", !s.power);
  const savedClimateNote = $("#savedClimateNote");
  if (savedClimateNote) savedClimateNote.hidden = s.power;
  syncCabinPhoto();
  const cabin = $("#cabin");
  const airTone = airFlowTone(s);
  cabin.style.setProperty("--air", airColor(airTone));
  airGust.set({ power: s.power, fan: s.fan, mode: s.airflow, color: airColor(airTone) });
  // Цвет визуальных потоков идёт от той же разницы «цель − салон», что и
  // airColor: цель ниже салона — синие (охлаждение), выше — красноватые (нагрев).
  // Допуск 0.15 °C не даёт цвету дёргаться на границе цели и салона.
  const airCanvasEl = $("#airCanvas");
  if (airCanvasEl) {
    airCanvasEl.style.filter = airTone === "heat"
      ? "brightness(1.08) contrast(1.02) hue-rotate(150deg) saturate(0.85)"
      : "brightness(1.08) contrast(1.02) saturate(1.08)";
  }
  renderAirIcons();
  cabin.style.setProperty("--seat-glow", tint.glow);
  cabin.style.setProperty("--seat-level", tint.mode ? 0.32 + tint.level * 0.17 : 0);

  const seatIcon = document.querySelector(".seat-icon");
  if (seatIcon) {
    const heat = Number(s.seat) || 0;
    const vent = Number(s.vent) || 0;
    const mode = heat > 0 ? "heat" : vent > 0 ? "vent" : "off";
    const level = heat > 0 ? heat : vent;
    seatIcon.dataset.mode = mode;
    seatIcon.dataset.level = String(level || 0);
    const use = seatIcon.querySelector("use");
    if (use) use.setAttribute("href", mode === "vent" ? "#i-vent" : "#i-flame");
  }

  const group = $("#cabinArt #seat-driver");
  if (group) {
    group.classList.toggle("tinted", Boolean(tint.mode));
    $$(".seat-soft", group).forEach((el) => {
      el.style.fill = tint.mode ? tint.soft : "";
    });
    $$(".seat-head", group).forEach((el) => {
      el.style.fill = tint.mode ? tint.head : "";
    });
  }

  $$("#cabinArt .air-path").forEach((path) => path.classList.remove("on"));
  if (s.power && s.fan > 0) {
    for (const mode of airModes()) {
      $$(`#cabinArt .air-${mode}`).forEach((path) => path.classList.add("on"));
    }
  }

  const temp = $("#cabinArt .screen-temp");
  if (temp) temp.textContent = s.power ? `${fmtTemp(s.target)}°` : "";
  const dot = $("#cabinArt .screen-dot");
  if (dot) {
    const color = s.power ? airColor() : "#3a4656";
    dot.setAttribute("fill", color);
    dot.style.background = color;
  }

  syncCabinTag();
  $("#targetStat").textContent = Number(s.target).toFixed(1);
  const fanStatEl = $("#fanStat");
  if (fanStatEl) fanStatEl.textContent = `${s.fan}/${MAX_FAN}`;
  $("#flowStat").textContent = FLOW_SHORT[s.airflow];
  const tempRange2 = $("#tempRange2");
  if (tempRange2 && Number(tempRange2.value) !== s.target) tempRange2.value = String(s.target);
  $$("#fanBars button").forEach((b, i) => b.classList.toggle("on", i < s.fan));
  const fanAuto2 = $("#fanAutoBtn2");
  if (fanAuto2) {
    const on = Boolean(s.auto);
    fanAuto2.classList.toggle("on", on);
    fanAuto2.setAttribute("aria-pressed", String(on));
  }
  $$("#flowChips button").forEach((b) => b.classList.toggle("on", b.dataset.flow === s.airflow));
  const nextBtn = $("#nextPreheat");
  if (nextBtn) {
    const next = nextSchedule();
    nextBtn.innerHTML = next
      ? `⏰ <b>Прогрев</b> ${next}`
      : "⏰ Прогрев: нет расписания";
  }
  const fanAuto = $("#fanAutoBtn");
  if (fanAuto) {
    const on = Boolean(s.power && s.auto);
    fanAuto.classList.toggle("on", on);
    fanAuto.textContent = on ? "Авто вкл" : "Авто выкл";
    fanAuto.setAttribute("aria-pressed", String(on));
  }
  const powerBtnEl = $("#powerBtn");
  powerBtnEl.classList.toggle("on", s.power);
  powerBtnEl.setAttribute("aria-pressed", String(Boolean(s.power)));
  renderRemoteLock();

  syncSeatLevels();

  updateQuickModes();
  if (quickOpen) updateQuick();
  renderBattery();
  renderStatusFreshness();
}

function buildSeatLevelButtons(host, kind) {
  if (!host) return;
  host.replaceChildren();
  for (const level of [0, 1, 2, 3]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `level-btn ${kind}`;
    b.dataset.level = String(level);
    b.textContent = level === 0 ? "Выкл" : String(level);
    b.setAttribute(
      "aria-label",
      `${kind === "heat" ? "Подогрев" : "Вентиляция"} сиденья: ${level === 0 ? "выключено" : `${level} из 3`}`
    );
    b.addEventListener("click", () => {
      const current = kind === "heat" ? climate.seat : climate.vent;
      const next = level === current ? 0 : level;
      if (next > 0) ensurePower();
      engine.apply(kind === "heat" ? "set_seat" : "set_vent", next);
    });
    host.append(b);
  }
}

function syncSeatLevels() {
  const s = climate;
  const groups = [
    ["#heatLevels", s.seat],
    ["#ventLevels", s.vent],
    ["#panelHeatLevels", s.seat],
    ["#panelVentLevels", s.vent],
  ];
  for (const [selector, value] of groups) {
    $$(`${selector} .level-btn`).forEach((b) => {
      const on = Number(b.dataset.level) === Number(value);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }
  const label = s.seat
    ? `подогрев ${s.seat}/3`
    : s.vent
      ? `вентиляция ${s.vent}/3`
      : "выключено";
  const seatNow = $("#seatNow");
  if (seatNow) seatNow.textContent = label;
  const panelSeatNow = $("#panelSeatNow");
  if (panelSeatNow) panelSeatNow.textContent = label;
}

/* -------------------------------------------------------------------- панели */
/** Кнопки ступеней сиденья в основной панели «Поток и сиденье». */
function setupSeatPanels() {
  buildSeatLevelButtons($("#panelHeatLevels"), "heat");
  buildSeatLevelButtons($("#panelVentLevels"), "vent");
}

function togglePanel(name) {
  const panels = {
    climate: $("#panelClimate"),
    seat: $("#panelSeat"),
    calib: $("#panelCalib"),
  };
  if (!panels[name]) return;
  const already = panels[name].classList.contains("open");
  Object.entries(panels).forEach(([key, el]) => el && el.classList.toggle("open", !already && key === name));
  document.body.classList.toggle("panel-open", !already);
  if (!panels.calib || !panels.calib.classList.contains("open")) {
    document.body.classList.remove("calib-seat");
  }
  document.querySelectorAll("#climateQuick, #comfortQuick").forEach((b) => b.classList.remove("active"));
  if (!already && name === "climate") $("#climateQuick")?.classList.add("active");
  if (!already && name === "seat") $("#comfortQuick")?.classList.add("active");
  requestAnimationFrame(fitCabin);
  // Как в Butler: изображение не скрывается и не обрезается — при открытии
  // панели страница поднимается выше, показывая климат под фото.
  if (!already) {
    setTimeout(() => {
      const panel = panels[name];
      if (panel && panel.classList.contains("open")) {
        const footer = $(".quickbar");
        const footerHeight = footer ? footer.getBoundingClientRect().height : 0;
        // Воздух над нижним баром даёт margin-bottom у .flow-chips: 8 px от панели + 16 px отступа.
        const bottomLimit = window.innerHeight - footerHeight - 8;
        const rect = panel.getBoundingClientRect();
        // Поднимаем изображение вверх ровно настолько, чтобы панель климата
        // целиком оказалась над нижней панелью. Пропорции фото не меняются.
        const delta = rect.bottom - bottomLimit;
        if (delta > 0) {
          window.scrollBy({ top: delta, behavior: "smooth" });
        } else if (rect.top < 0) {
          window.scrollBy({ top: rect.top - 8, behavior: "smooth" });
        }
      }
    }, 330);
  } else {
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  }
}

/**
 * Не даём нижним кнопкам панели климата прыгать, когда над ними меняется
 * высота подсказки о выключенном климате или строки статуса команды.
 * При росте/сжатии контента возвращаем flowChips ту же экранную позицию
 * прокруткой. Учитываем и автоматическое поджатие прокрутки браузером.
 */
function keepClimateControlsAnchored() {
  const panel = $("#panelClimate");
  const inner = panel?.querySelector(".panel-inner");
  const flow = $("#flowChips");
  if (!panel || !inner || !flow || typeof ResizeObserver === "undefined") return;

  let anchorTop = flow.getBoundingClientRect().top;
  let adjusting = false;
  window.addEventListener("scroll", () => {
    if (!adjusting) anchorTop = flow.getBoundingClientRect().top;
  }, { passive: true });
  window.addEventListener("resize", () => {
    anchorTop = flow.getBoundingClientRect().top;
  });

  new ResizeObserver(() => {
    const current = flow.getBoundingClientRect().top;
    if (!panel.classList.contains("open")) {
      anchorTop = current;
      return;
    }
    const delta = current - anchorTop;
    if (Math.abs(delta) <= 0.5) {
      anchorTop = current;
      return;
    }
    adjusting = true;
    window.scrollBy(0, delta);
    anchorTop = flow.getBoundingClientRect().top;
    requestAnimationFrame(() => {
      adjusting = false;
      anchorTop = flow.getBoundingClientRect().top;
    });
  }).observe(inner);
}

function ensurePower() {
  if (!climate.power) engine.apply("power_on");
}

/** Выбор направления: «Стекло» («Лобовое») по логике машины ставит максимальный обдув 8. */
function selectAirflow(flow) {
  ensurePower();
  engine.apply("set_airflow", flow);
  if (flow === "glass") engine.apply("set_fan", MAX_FAN);
}

/** Содержимое подменю «Об автомобиле»: три раздела с иконкой, названием и пояснением. */
function menuSheetHtml() {
  const item = (action, icon, title, note, extraClass = "") => `
    <button type="button" class="menu-item${extraClass ? ` ${extraClass}` : ""}" data-menu="${action}">
      <span class="menu-item-icon" aria-hidden="true"><svg class="ic"><use href="#${icon}"/></svg></span>
      <span class="menu-item-text"><strong>${title}</strong><small>${note}</small></span>
      <svg class="ic menu-item-chev" aria-hidden="true"><use href="#i-chev"/></svg>
    </button>`;
  return `
    <div class="menu-list">
      ${item("state", "i-car", "Состояние авто", "Связь, климат, батареи и место")}
      ${item("alarms", "i-alarm", "Прогрев к 07:30", "Будильники DF Box · работают без телефона")}
      ${item("charges", "i-bolt", "Зарядка", "История зарядок за всё время")}
      ${item("trips", "i-route", "Поездки", "Пробег, время и поездки за месяц")}
    </div>`;
}

/** Переход из меню заменяет его запись в истории, а не добавляет вторую. */
function openMenuTarget(action) {
  closeQuick(false);
  const replaceHistory = true;
  if (action === "state") openQuick("state", { replaceHistory });
  else if (action === "alarms") openAlarms({ replaceHistory });
  else if (action === "charges") openCharges({ replaceHistory });
  else if (action === "trips") openTrips({ replaceHistory });
}

let carOffAction = "car";

/** Показать отдельное подтверждение опасного car.off. Само по себе окно ничего не отправляет. */
function openCarOffDialog(action = "car") {
  const dialog = $("#carOffDialog");
  if (!dialog || dialog.open) return false;
  const start = action === "carStart";
  if ((start || action === "car") && !currentStatusFreshness().allowsPower) {
    toast("Жду свежий статус — управление пока недоступно");
    return false;
  }
  if (remoteLocked) {
    toast(`🔒 Удалённое управление отключено: ${remoteLockReason || "машина в движении"}`);
    return false;
  }
  carOffAction = start ? "carStart" : action === "deviceStop" ? "deviceStop" : "car";
  dialog.classList.toggle("is-start", start);
  const title = $("#carOffTitle");
  const text = $("#carOffText");
  const confirm = $("#carOffConfirm");
  if (start) {
    if (title) title.textContent = "Включить климат?";
    if (text) {
      text.textContent =
        "Машина проснётся и включится климат. Запуск произойдёт только после нажатия «Включить».";
    }
    if (confirm) confirm.textContent = "Включить";
  } else {
    if (title) title.textContent = "Выключить машину?";
    if (text) {
      text.textContent =
        "Машина и климат выключатся полностью. Нажатие на кнопку питания только открывает это подтверждение — выключение произойдёт после нажатия «Выключить».";
    }
    if (confirm) confirm.textContent = "Выключить";
  }
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  // Фокус по умолчанию — на безопасной «Отмене», а не на подтверждении.
  requestAnimationFrame(() => $("#carOffCancel")?.focus());
  return true;
}

/**
 * Подтверждённое выключение машины (car.off / power_off_car).
 * Само по себе нажатие кнопки питания при включённом климате лишь открывает окно.
 */
function performCarOff() {
  if (!currentStatusFreshness().allowsPower) {
    toast("Жду свежий статус — управление пока недоступно");
    return;
  }
  if (remoteLocked) {
    toast(`🔒 Удалённое управление отключено: ${remoteLockReason || "машина в движении"}`);
    return;
  }
  if (climate.power) {
    const result = engine.apply("power_off_car");
    if (tgRelayEnabled() && !tgRelayConfigProblem()) {
      toast(result.relayAdded ? "🛑 Команда выключения машины отправлена" : "Команда выключения машины уже отправлена");
    }
    return;
  }
  // Климат уже выключен, но машина могла остаться запущенной: явный /off.
  if (tgRelayEnabled()) {
    const problem = tgRelayConfigProblem();
    if (problem) {
      relayReportError(problem);
      return;
    }
    const added = relayEnqueueCommands([RELAY_STOP_COMMAND], {
      kind: "power_off_car",
      expected: climate,
    });
    toast(added ? "🛑 Команда выключения машины отправлена" : "Команда выключения машины уже отправлена");
    return;
  }
  toast("Машина уже выключена");
}

/** Запуск климата только после подтверждения в диалоге. */
function performCarOn() {
  if (!currentStatusFreshness().allowsPower) {
    toast("Жду свежий статус — управление пока недоступно");
    return;
  }
  if (remoteLocked) {
    toast(`🔒 Удалённое управление отключено: ${remoteLockReason || "машина в движении"}`);
    return;
  }
  if (climate.power) return;
  const result = engine.apply("power_on");
  if (tgRelayEnabled() && !tgRelayConfigProblem()) {
    toast(result.relayAdded ? "▶️ Команда запуска климата отправлена" : "Команда запуска уже отправлена");
  }
}

async function confirmCarOff() {
  const action = carOffAction;
  carOffAction = "car";
  const dialog = $("#carOffDialog");
  if (dialog?.open) dialog.close("confirm");
  if (remoteLocked) {
    toast(`🔒 Удалённое управление отключено: ${remoteLockReason || "машина в движении"}`);
    return;
  }
  if (action === "deviceStop") {
    await deviceStop();
    return;
  }
  if (action === "carStart") {
    performCarOn();
    return;
  }
  if (quickOpen === "menu") closeQuick();
  performCarOff();
}

function openQuick(kind, { replaceHistory = false } = {}) {
  closeQuick(false);
  quickOpen = kind;
  const title = $("#quickTitle");
  const body = $("#quickBody");
  const flowIcons = { face: "i-face", feet: "i-feet", glass: "i-glass", feet_glass: "i-feetglass", face_feet: "i-facefeet" };

  if (kind === "menu") {
    title.textContent = "Об автомобиле";
    body.innerHTML = menuSheetHtml();
    body.querySelectorAll("[data-menu]").forEach((b) =>
      b.addEventListener("click", () => openMenuTarget(b.dataset.menu))
    );
  } else if (kind === "climate") {
    title.textContent = "Климат";
    body.innerHTML = `
      <div class="quick-temp">
        <button class="quick-round" data-step="-0.5" aria-label="Минус 0,5">−</button>
        <div class="value"><span id="quickTempValue">${Number(climate.target).toFixed(1)}</span><small>°C</small></div>
        <button class="quick-round" data-step="0.5" aria-label="Плюс 0,5">+</button>
      </div>
      <input type="range" class="quick-range" id="quickTempRange" min="16" max="30" step="0.5" value="${climate.target}" aria-label="Целевая температура">
      <p class="quick-label">Обдув</p>
      <div class="quick-fan">${Array.from({ length: MAX_FAN + 1 }, (_, i) => i)
        .map((n) => `<button type="button" data-fan="${n}">${n}</button>`)
        .join("")}</div>
      <button type="button" class="quick-auto" id="quickAuto">Авто-обдув</button>`;
    body.querySelectorAll("[data-step]").forEach((b) =>
      b.addEventListener("click", () => engine.apply("step_target", Number(b.dataset.step)))
    );
    body.querySelectorAll("[data-fan]").forEach((b) =>
      b.addEventListener("click", () => {
        const n = Number(b.dataset.fan);
        if (n > 0) ensurePower();
        engine.apply("set_fan", n);
      })
    );
    body.querySelector("#quickTempRange")?.addEventListener("input", (event) => {
      engine.apply("set_target", Number(event.target.value));
    });
    body.querySelector("#quickAuto")?.addEventListener("click", () => {
      ensurePower();
      engine.apply("set_auto", !climate.auto);
    });
  } else if (kind === "state") {
    title.textContent = "Состояние автомобиля";
    body.innerHTML = carStateSheetHtml();
  } else {
    title.textContent = "Поток и сиденье";
    body.innerHTML = `
      <div class="quick-flow">${AIRFLOWS.map(
        (f) => `<button type="button" data-flow="${f.id}"><svg class="ic"><use href="#${flowIcons[f.id]}"/></svg><span>${f.label}</span></button>`
      ).join("")}</div>
      <p class="quick-label">Сиденье</p>
      <div class="quick-seat">
        <div class="quick-seat-row"><span>Подогрев</span><div class="quick-levels">${[1, 2, 3, 0]
          .map((n) => `<button type="button" data-seat="${n}">${n || "выкл"}</button>`)
          .join("")}</div></div>
        <div class="quick-seat-row"><span>Вентиляция</span><div class="quick-levels">${[1, 2, 3, 0]
          .map((n) => `<button type="button" data-vent="${n}">${n || "выкл"}</button>`)
          .join("")}</div></div>
      </div>`;
    body.querySelectorAll("[data-flow]").forEach((b) =>
      b.addEventListener("click", () => selectAirflow(b.dataset.flow))
    );
    body.querySelectorAll("[data-seat]").forEach((b) =>
      b.addEventListener("click", () => {
        const n = Number(b.dataset.seat);
        if (n > 0) ensurePower();
        engine.apply("set_seat", n);
      })
    );
    body.querySelectorAll("[data-vent]").forEach((b) =>
      b.addEventListener("click", () => {
        const n = Number(b.dataset.vent);
        if (n > 0) ensurePower();
        engine.apply("set_vent", n);
      })
    );
  }
  $("#quickSheet").classList.add("open");
  $("#quickSheet").setAttribute("aria-hidden", "false");
  const backdrop = $("#backdrop");
  backdrop.hidden = false;
  requestAnimationFrame(() => backdrop.classList.add("show"));
  if (replaceHistory) history.replaceState({ butler: "quick" }, "");
  else history.pushState({ butler: "quick" }, "");
  const menuBtn = $("#btnMenu");
  if (menuBtn) {
    menuBtn.classList.toggle("active", kind === "menu");
    menuBtn.setAttribute("aria-expanded", kind === "menu" ? "true" : "false");
  }
  updateQuick();
}

function closeQuick(popHistory = true) {
  if (!quickOpen) return;
  quickOpen = null;
  $("#quickSheet").classList.remove("open");
  $("#quickSheet").setAttribute("aria-hidden", "true");
  $("#btnMenu")?.classList.remove("active");
  $("#btnMenu")?.setAttribute("aria-expanded", "false");
  const backdrop = $("#backdrop");
  backdrop.classList.remove("show");
  setTimeout(() => {
    if (!quickOpen) backdrop.hidden = true;
  }, 320);
  if (popHistory && history.state && history.state.butler === "quick") history.back();
}

function updateQuick() {
  if (!quickOpen || quickOpen === "menu") return;
  if (quickOpen === "state") {
    const body = $("#quickBody");
    disposeCarMap();
    if (body) body.innerHTML = carStateSheetHtml();
    initCarMap();
    return;
  }
  if (quickOpen === "climate") {
    const value = $("#quickTempValue");
    if (value) value.textContent = Number(climate.target).toFixed(1);
    const range = $("#quickTempRange");
    if (range) range.value = String(climate.target);
    $$("#quickBody [data-fan]").forEach((b) => b.classList.toggle("on", Number(b.dataset.fan) === climate.fan));
    const quickAuto = $("#quickAuto");
    if (quickAuto) {
      const on = Boolean(climate.power && climate.auto);
      quickAuto.classList.toggle("on", on);
      quickAuto.textContent = on ? "Авто-обдув: включён" : "Авто-обдув: выключен";
    }
  } else {
    $$("#quickBody [data-flow]").forEach((b) => b.classList.toggle("on", b.dataset.flow === climate.airflow));
    $$("#quickBody [data-seat]").forEach((b) => b.classList.toggle("on", Number(b.dataset.seat) === climate.seat));
    $$("#quickBody [data-vent]").forEach((b) => b.classList.toggle("on", Number(b.dataset.vent) === climate.vent));
  }
}

function switchTab(name, { scroll = true } = {}) {
  settingsTab = name;
  $$("#settingsTabs [data-tab]").forEach((btn) => {
    const on = btn.dataset.tab === name;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });
  $$("#settingsPage .tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === name));
  if (scroll) $("#settingsPage .page-body")?.scrollTo({ top: 0, behavior: "smooth" });
}

function openSettings({ tab = null, replaceHistory = false } = {}) {
  settingsOpen = true;
  if (replaceHistory) history.replaceState({ butler: "settings" }, "");
  else history.pushState({ butler: "settings" }, "");
  renderCarList();
  renderForm();
  renderPairing();
  renderChats();
  renderBatterySettings();
  applyTheme({ rerenderCabin: false });
  if (tab) settingsTab = tab;
  switchTab(settingsTab, { scroll: false });
  $("#settingsPage").classList.add("open");
  $("#settingsPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeSettings(popHistory = true) {
  settingsOpen = false;
  // Пока настройки открыты, опрос Telegram приостановлен. После закрытия
  // запрашиваем актуальный статус, не дожидаясь 15-секундного интервала.
  if (tgRelayEnabled()) relayStatusLastRequestAt = 0;
  $("#settingsPage").classList.remove("open");
  $("#settingsPage").setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (popHistory && history.state && history.state.butler === "settings") history.back();
}

function openTrips({ replaceHistory = false } = {}) {
  if (tripsOpen) return;
  tripsOpen = true;
  tripsView = "current";
  tripsArchiveMonth = "";
  if (replaceHistory) history.replaceState({ butler: "trips" }, "");
  else history.pushState({ butler: "trips" }, "");
  renderRelayTrips();
  $("#tripsPage").classList.add("open");
  $("#tripsPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  relayMaybeRequestTrips({ force: true }).catch(() => {});
}

function closeTrips(popHistory = true) {
  if (!tripsOpen) return;
  tripsOpen = false;
  $("#tripsPage").classList.remove("open");
  $("#tripsPage").setAttribute("aria-hidden", "true");
  if (!settingsOpen && !quickOpen) document.body.style.overflow = "";
  if (popHistory && history.state && history.state.butler === "trips") history.back();
}

function openCharges({ replaceHistory = false } = {}) {
  if (chargesOpen) return;
  chargesOpen = true;
  if (replaceHistory) history.replaceState({ butler: "charges" }, "");
  else history.pushState({ butler: "charges" }, "");
  reconcileChargePlaces();
  renderChargeHistory();
  $("#chargesPage").classList.add("open");
  $("#chargesPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  loadChargingCatalog();
  requestRelayCharges().catch(() => {});
}

function closeCharges(popHistory = true) {
  if (!chargesOpen) return;
  chargesOpen = false;
  $("#chargesPage").classList.remove("open");
  $("#chargesPage").setAttribute("aria-hidden", "true");
  if (!settingsOpen && !quickOpen) document.body.style.overflow = "";
  if (popHistory && history.state && history.state.butler === "charges") history.back();
}

/** «Проверка связи» и «О программе» открываются из настроек и заменяют их собой. */
function hideSettingsForSubpage() {
  if (!settingsOpen) return;
  settingsOpen = false;
  $("#settingsPage").classList.remove("open");
  $("#settingsPage").setAttribute("aria-hidden", "true");
}

function openLinkCheck({ replaceHistory = false } = {}) {
  if (linkCheckOpen) return;
  hideSettingsForSubpage();
  linkCheckOpen = true;
  if (replaceHistory) history.replaceState({ butler: "linkCheck" }, "");
  else history.pushState({ butler: "linkCheck" }, "");
  // Открытие экрана — явный запрос свежих данных: один /status, один /ip и
  // один /screen. Дальше опрос идёт обычным таймером, без спама.
  relayStatusLastRequestAt = 0;
  relayFirmwareLastRequestAt = 0;
  if (!relayScreenSending) relayScreenRequested = false;
  renderLinkCheck();
  $("#linkCheckPage").classList.add("open");
  $("#linkCheckPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  if (!DEMO && tgRelayEnabled() && !tgRelayConfigProblem()) void relayPollTick().catch(() => {});
}

function closeLinkCheck(popHistory = true) {
  if (!linkCheckOpen) return;
  linkCheckOpen = false;
  $("#linkCheckPage").classList.remove("open");
  $("#linkCheckPage").setAttribute("aria-hidden", "true");
  if (!settingsOpen && !quickOpen && !aboutOpen) document.body.style.overflow = "";
  if (popHistory && history.state && history.state.butler === "linkCheck") history.back();
}

function openAbout({ replaceHistory = false } = {}) {
  if (aboutOpen) return;
  hideSettingsForSubpage();
  aboutOpen = true;
  if (replaceHistory) history.replaceState({ butler: "about" }, "");
  else history.pushState({ butler: "about" }, "");
  renderAbout();
  $("#aboutPage").classList.add("open");
  $("#aboutPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeAbout(popHistory = true) {
  if (!aboutOpen) return;
  aboutOpen = false;
  $("#aboutPage").classList.remove("open");
  $("#aboutPage").setAttribute("aria-hidden", "true");
  if (!settingsOpen && !quickOpen && !linkCheckOpen) document.body.style.overflow = "";
  if (popHistory && history.state && history.state.butler === "about") history.back();
}

function openAlarms({ replaceHistory = false } = {}) {
  if (alarmsOpen) return;
  hideSettingsForSubpage();
  retireLegacySchedules();
  alarmsOpen = true;
  if (replaceHistory) history.replaceState({ butler: "alarms" }, "");
  else history.pushState({ butler: "alarms" }, "");
  alarmError = "";
  alarmNotice = "";
  renderAlarms();
  $("#alarmsPage").classList.add("open");
  $("#alarmsPage").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  if (alarmTransportReady() && !alarmBusy && !alarmPending) void refreshAlarms();
}

function closeAlarms(popHistory = true) {
  if (!alarmsOpen) return;
  alarmsOpen = false;
  $("#alarmsPage").classList.remove("open");
  $("#alarmsPage").setAttribute("aria-hidden", "true");
  if (!settingsOpen && !quickOpen && !linkCheckOpen && !aboutOpen) {
    document.body.style.overflow = "";
  }
  if (popHistory && history.state && history.state.butler === "alarms") history.back();
}

/**
 * Кнопка «Проверить сейчас»: один явный запрос /status (в обход settle gate),
 * а также /ip и /screen. Если фоновый опрос занят, ждём его завершения и
 * показываем в статусе фактический результат, а не обещание.
 */
async function checkLinkNow() {
  const btn = $("#linkCheckRefresh");
  const statusEl = $("#linkCheckStatus");
  if (!linkCheckOpen || !btn || btn.disabled) return;
  if (DEMO) {
    if (statusEl) statusEl.textContent = "Демо-режим: сеть не используется, показаны данные страницы.";
    renderLinkCheck();
    return;
  }
  if (!tgRelayEnabled()) {
    if (statusEl) statusEl.textContent = "Telegram-релей выключен. Включите его в Настройках → Связь.";
    renderLinkCheck();
    return;
  }
  const problem = tgRelayConfigProblem();
  if (problem) {
    if (statusEl) statusEl.textContent = problem;
    renderLinkCheck();
    return;
  }
  btn.disabled = true;
  btn.textContent = "Проверяю…";
  if (statusEl) {
    statusEl.textContent = settings.guScreenAuto
      ? "Проверяю связь: /status, /ip и /screen…"
      : "Проверяю связь: /status и /ip (экран ГУ — стандартный)…";
  }
  relayStatusLastRequestAt = 0;
  relayFirmwareLastRequestAt = 0;
  if (!relayScreenSending) relayScreenRequested = false;
  renderLinkCheck();
  const waitRelayIdle = async (maxMs = 4000) => {
    const deadline = Date.now() + maxMs;
    while (relayPollBusy && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return !relayPollBusy;
  };
  let result = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    // Ручной проход не должен молча теряться, если в этот момент идёт фоновый тик.
    if (relayPollBusy) await waitRelayIdle();
    try {
      result = await relayPollTick({ forceStatus: true });
    } catch {
      result = { ran: false, reason: "error" };
    }
    if (!(result && result.ran === false && result.reason === "busy")) break;
    await waitRelayIdle();
  }
  renderLinkCheck();
  btn.disabled = false;
  btn.textContent = "Проверить сейчас";
  const status = result && result.statusRequest;
  let message;
  if (status && status.sent) {
    message = "Запрос /status отправлен. Ответы появятся в карточках по мере поступления.";
  } else if (status && status.reason === "pending") {
    message = "Запрос /status уже выполняется — жду ответа от ГУ.";
  } else if (status && status.reason === "settle") {
    message = "Команда ещё применяется — /status уйдёт автоматически через пару секунд.";
  } else if (status && status.reason === "outbox") {
    message = "Очередь команд ещё отправляется — /status уйдёт только после неё. Нажмите «Проверить сейчас» ещё раз через пару секунд.";
  } else if (status && status.reason === "send-error") {
    message = `Не удалось отправить /status: ${status.error || "нет связи с Telegram"}.`;
  } else if (result && result.reason === "paused") {
    message = "Приложение в фоне или открыты настройки — /status не отправлен.";
  } else if (result && result.reason === "disabled") {
    message = "Telegram-релей выключен — /status не отправлен.";
  } else if (result && result.reason === "config") {
    message = `Настройки релея неполные — /status не отправлен. ${tgRelayConfigProblem()}`.trim();
  } else if (result && result.reason === "busy") {
    message = "Предыдущий опрос ещё выполняется — /status не отправлен. Повторите через пару секунд.";
  } else {
    message = "Не удалось отправить /status — повторите проверку.";
  }
  if (statusEl) statusEl.textContent = message;
  setTimeout(() => {
    if (!linkCheckOpen) return;
    renderLinkCheck();
    if (statusEl && statusEl.textContent === message) statusEl.textContent = "";
  }, status && status.sent ? 5000 : 7000);
}

function goBack() {
  const tariffDialog = $("#chargeTariffDialog");
  if (tariffDialog?.open) {
    tariffDialog.close();
    return true;
  }
  const carOffDialog = $("#carOffDialog");
  if (carOffDialog?.open) {
    carOffDialog.close("cancel");
    return true;
  }
  if (carPickerOpen) {
    closeCarPicker();
    return true;
  }
  if (quickOpen) {
    closeQuick();
    return true;
  }
  if (aboutOpen) {
    closeAbout();
    return true;
  }
  if (linkCheckOpen) {
    closeLinkCheck();
    return true;
  }
  if (alarmsOpen) {
    closeAlarms();
    return true;
  }
  if (settingsOpen) {
    closeSettings();
    return true;
  }
  if (chargesOpen) {
    closeCharges();
    return true;
  }
  if (tripsOpen) {
    closeTrips();
    return true;
  }
  if (document.querySelector(".panel.open")) {
    const active = document.querySelector("#climateQuick.active, #comfortQuick.active");
    if (active) togglePanel(active.id === "climateQuick" ? "climate" : "seat");
    return true;
  }
  return false;
}

function renderSchedules() {
  const host = $("#scheduleList");
  if (!host) return;
  host.replaceChildren();
  const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const modes = [["heat", "Прогрев"], ["cool", "Охлаждение"], ["start", "Только запуск"]];
  settings.schedules.forEach((s, i) => {
    const row = document.createElement("div");
    row.className = "schedule-row";
    row.innerHTML = `
      <div class="schedule-top">
        <label class="schedule-on"><input type="checkbox" data-sched-on="${i}" ${s.on ? "checked" : ""}><span>Вкл</span></label>
        <input class="schedule-time" type="time" value="${s.time}" data-sched-time="${i}" aria-label="Время">
        <select class="schedule-mode" data-sched-mode="${i}" aria-label="Действие">
          ${modes.map(([v, l]) => `<option value="${v}" ${s.mode === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>
      <button type="button" class="schedule-del" data-sched-del="${i}" aria-label="Удалить будильник">×</button>
      <div class="schedule-days">
        ${dayNames
          .map(
            (n, k) =>
              `<label class="schedule-day"><input type="checkbox" data-sched-day="${i}:${k + 1}" ${s.days.includes(k + 1) ? "checked" : ""}><span>${n}</span></label>`
          )
          .join("")}
      </div>`;
    host.append(row);
  });
  host.querySelectorAll("[data-sched-on]").forEach((el) =>
    el.addEventListener("change", () => {
      settings.schedules[Number(el.dataset.schedOn)].on = el.checked;
      saveSettings();
    })
  );
  host.querySelectorAll("[data-sched-time]").forEach((el) =>
    el.addEventListener("change", () => {
      settings.schedules[Number(el.dataset.schedTime)].time = el.value || "07:00";
      saveSettings();
    })
  );
  host.querySelectorAll("[data-sched-mode]").forEach((el) =>
    el.addEventListener("change", () => {
      settings.schedules[Number(el.dataset.schedMode)].mode = el.value;
      saveSettings();
    })
  );
  host.querySelectorAll("[data-sched-del]").forEach((el) =>
    el.addEventListener("click", () => {
      settings.schedules.splice(Number(el.dataset.schedDel), 1);
      saveSettings();
      renderSchedules();
    })
  );
  host.querySelectorAll("[data-sched-day]").forEach((el) =>
    el.addEventListener("change", () => {
      const [i, d] = el.dataset.schedDay.split(":").map(Number);
      const entry = settings.schedules[i];
      entry.days = el.checked
        ? [...new Set([...entry.days, d])].sort((a, b) => a - b)
        : entry.days.filter((x) => x !== d);
      saveSettings();
    })
  );
}

function renderForm() {
  const input = $("#tokenInput");
  input.value = "";
  input.placeholder = token ? "Токен сохранён — введите новый, чтобы заменить" : "123456789:AA…";
  $("#botNameInput").value = settings.botName;
  $("#rememberToken").checked = settings.remember;
  $("#remindToggle").checked = settings.remind;
  const autoOffRange = $("#autoOffRange");
  if (autoOffRange) autoOffRange.value = String(settings.autoOffMin);
  const autoOffValue = $("#autoOffValue");
  if (autoOffValue) autoOffValue.textContent = autoOffValueText();
  renderGuScreenModeUI();
  const devStart = $("#deviceStartInput");
  if (devStart) devStart.value = settings.device.start;
  const devStop = $("#deviceStopInput");
  if (devStop) devStop.value = settings.device.stop;
  const devStatus = $("#deviceStatusInput");
  if (devStatus) devStatus.value = settings.device.status;
  const devUser = $("#deviceUserInput");
  if (devUser) devUser.value = settings.device.user;
  const devPass = $("#devicePassInput");
  if (devPass) devPass.value = settings.device.pass;
  renderTgRelayForm();
  applyAutoOffHint();
  applyChargeCostSettingsUI();
  const heatInput = $("#comfortHeatInput");
  if (heatInput) heatInput.value = String(settings.comfort.heat);
  const coolInput = $("#comfortCoolInput");
  if (coolInput) coolInput.value = String(settings.comfort.cool);
  const autoToggle = $("#comfortAutoToggle");
  if (autoToggle) autoToggle.checked = settings.comfort.auto;
  const alertToggle = $("#comfortAlertToggle");
  if (alertToggle) alertToggle.checked = settings.comfort.alert;
  $$("#targetNotifySeg button").forEach((b) => b.classList.toggle("on", b.dataset.targetNotify === settings.targetNotify));
  renderSchedules();
  $("#tokenStoreHint").hidden = false;
  const status = $("#formStatus");
  status.classList.remove("error", "ok");
  if (botState === "online") {
    status.textContent = `Бот @${botDetail} проверен: токен и имя совпали.`;
    status.classList.add("ok");
  } else if (botState === "connecting") {
    status.textContent = "Проверяем токен и имя бота…";
  } else if (botState === "error") {
    status.textContent = botDetail;
    status.classList.add("error");
  } else if (botState === "paused") {
    status.textContent = "Бот на паузе — вернитесь в приложение, чтобы продолжить.";
  } else if (botState === "demo") {
    status.textContent = "Демо-режим: бот не подключён. Введите токен, чтобы управлять из Telegram.";
  } else {
    status.textContent = "Бот не подключён.";
  }
  $("#disconnectBtn").hidden = !(botState === "online" || botState === "connecting" || botState === "paused" || DEMO);
  $("#pairingBox").hidden = botState !== "online";
  $("#verifyBtn").disabled = botState === "connecting";
}

function renderPairing() {
  if ((!pairing.code && !DEMO) || (!settingsOpen && !DEMO)) {
    // всё равно обновим, если панель открыта
  }
  const active = Boolean(pairing.code) && Date.now() < pairing.expires;
  const codeEl = $("#pairCode");
  if (codeEl) {
    if (pairing.code) {
      codeEl.textContent = `${pairing.code.slice(0, 3)} ${pairing.code.slice(3)}`;
    } else {
      codeEl.textContent = "— — —";
    }
  }
  const hint = $("#pairHint");
  if (hint) {
    if (active) {
      const left = Math.max(0, Math.floor((pairing.expires - Date.now()) / 1000));
      hint.textContent = `Отправьте код боту в Telegram. Одноразовый, осталось ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.`;
    } else {
      hint.textContent = "Код не активен. Нажмите «Новый код» и отправьте его боту.";
    }
  }
  const box = $("#pairingBox");
  if (box) box.hidden = botState !== "online";
  const codeArea = $("#pairingCodeArea");
  const addBtn = $("#addPairing");
  const hasChats = settings.chats.length > 0;
  if (codeArea) codeArea.hidden = hasChats && !pairingOpen;
  if (addBtn) addBtn.hidden = !hasChats || pairingOpen;
}

function renderChats() {
  const list = $("#chatList");
  if (!list) return;
  list.replaceChildren();
  for (const chat of settings.chats) {
    const row = document.createElement("div");
    row.className = "chat-row";
    const title = document.createElement("strong");
    title.textContent = chat.title || "Telegram";
    const meta = document.createElement("span");
    meta.textContent = `id ${chat.id}`;
    const revoke = document.createElement("button");
    revoke.type = "button";
    revoke.className = "revoke";
    revoke.textContent = "Отозвать";
    revoke.addEventListener("click", () => {
      if (!confirm(`Отозвать доступ у чата «${chat.title || chat.id}»?`)) return;
      settings.chats = settings.chats.filter((c) => String(c.id) !== String(chat.id));
      saveSettings();
      renderChats();
      toast("Доступ отозван");
    });
    row.append(title, meta, revoke);
    list.append(row);
  }
}

/* --------------------------------------------------------------------- bot */
function setBotState(state, detail = "") {
  botState = state;
  botDetail = detail;
  const pill = $("#botPill");
  pill.classList.remove("online", "connecting", "error", "demo");
  const labels = {
    off: "Не подключён",
    connecting: "Подключение",
    online: `@${detail || "бот"}`,
    error: "Ошибка",
    paused: "Пауза",
    demo: "Демо",
  };
  if (state === "online") pill.classList.add("online");
  if (state === "connecting") pill.classList.add("connecting");
  if (state === "error") pill.classList.add("error");
  if (state === "demo") pill.classList.add("demo");
  $("#botLabel").textContent = labels[state] || "Бот";
  $("#pairingBox").hidden = state !== "online";
  $("#disconnectBtn").hidden = !(state === "online" || state === "connecting" || state === "paused" || state === "demo");
  $("#verifyBtn").disabled = state === "connecting";
  if (settingsOpen) renderForm();
  if (state === "online") {
    if (!pairing.code) makePairing();
    renderPairing();
  }
}

async function startBot({ tokenValue, nameValue, remember, fromForm = true } = {}) {
  const cleanToken = String(tokenValue || token || "").trim();
  const cleanName = normalizeBotName(nameValue || settings.botName);
  if (!cleanToken) {
    setBotState("error", "Вставьте токен от @BotFather.");
    return false;
  }
  if (!cleanName) {
    setBotState("error", "Укажите точное имя бота — оно должно совпасть с именем в Telegram.");
    return false;
  }

  setBotState("connecting");
  await stopBot({ silent: true, keepState: true });

  const candidate = new TelegramBot({
    token: cleanToken,
    username: cleanName,
    engine,
    access,
    getBattery: () => battery,
    device: { start: deviceStart, stop: deviceStop, status: deviceStatus },
    isRemoteLocked: () => remoteLocked,
    schedules: () => settings.schedules,
    onStatus: (state, detail) => setBotState(state, detail),
    onChats: () => {
      pairingOpen = false;
      renderChats();
      renderPairing();
      toast("Новый чат привязан");
    },
    onLog: (line) => {
      if (!line.includes(cleanToken)) console.info("[butler]", line);
      addLog(line);
    },
    fetchImpl: nativeFetch || fetch,
  });

  try {
    await candidate.start();
  } catch (err) {
    bot = null;
    setBotState("error", err.message || "Не удалось подключить бота");
    if (err.kind === "mismatch" || err.kind === "invalid") {
      tokenStore.clear();
      token = "";
      if (fromForm) $("#tokenInput").value = "";
    }
    return false;
  }

  bot = candidate;
  token = cleanToken;
  settings.botName = candidate.me?.username || cleanName;
  settings.remember = Boolean(remember ?? settings.remember);
  tokenStore.set(token, settings.remember);
  saveSettings();
  if (!pairing.code) makePairing();
  setBotState("online", settings.botName);
  renderForm();
  renderPairing();
  if (fromForm) toast("Бот проверен: токен и имя совпали");
  return true;
}

async function stopBot({ silent = false, keepState = false } = {}) {
  if (bot) {
    const current = bot;
    bot = null;
    await current.stop({ silent: true });
  }
  if (!silent && !keepState) setBotState("off");
}

async function connectStored() {
  if (!token || !settings.botName) {
    setBotState("off");
    return;
  }
  await startBot({ tokenValue: token, nameValue: settings.botName, remember: settings.remember, fromForm: false });
}

async function disconnectBot() {
  if (!confirm("Отключить бота и удалить токен с этого устройства?")) return;
  await stopBot({ silent: true });
  tokenStore.clear();
  token = "";
  pairing = { code: null, expires: 0, attempts: 0 };
  pairingOpen = false;
  setBotState("off");
  renderForm();
  renderPairing();
  toast("Бот отключён, токен удалён");
}

/* ------------------------------------------------------------------- toast */
function toast(text) {
  if (!text) return;
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

/* ----------------------------------------------------------- push notifications */
function localNotifications() {
  return window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.LocalNotifications : null;
}

let notifyChannelReady = false;
async function ensureNotifications() {
  const plugin = localNotifications();
  if (!plugin) return false;
  try {
    if (typeof plugin.checkPermissions === "function") {
      const perm = await plugin.checkPermissions();
      if (perm.display !== "granted") {
        const req = await plugin.requestPermissions();
        if (req.display !== "granted") return false;
      }
    }
    if (!notifyChannelReady && typeof plugin.createChannel === "function") {
      await plugin.createChannel({
        id: "butler",
        name: "Butler",
        description: "Климат автомобиля",
        importance: 5,
        visibility: 1,
        sound: "default",
        vibration: true,
      }).catch(() => {});
      notifyChannelReady = true;
    }
    return true;
  } catch {
    return false;
  }
}

let notifySeq = 0;
async function notifyApp(text, { toast: showToast = true } = {}) {
  if (showToast) toast(text);
  const plugin = localNotifications();
  if (!plugin) return;
  try {
    const ok = await ensureNotifications();
    if (!ok) return;
    notifySeq = (notifySeq + 1) % 2000000000;
    await plugin.schedule({
      notifications: [
        {
          id: notifySeq + 1,
          title: "Butler",
          body: text,
          channelId: "butler",
          schedule: { at: new Date(Date.now() + 150) },
        },
      ],
    });
  } catch {
    /* нет разрешения — остаётся всплывающее сообщение */
  }
}

/* ------------------------------------------------------------------- demo */
function setupDemo() {
  setBotState("demo");
  $("#botLabel").textContent = "Демо";
  renderPairing();
  renderChats();
}

/* ------------------------------------------------------------------ events */
function bindEvents() {
  $("#onboardingForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveOnboarding();
  });
  $("#onboardingLater")?.addEventListener("click", deferOnboarding);
  $("#btnSettings").addEventListener("click", () => openSettings());
  $("#openLinkCheck")?.addEventListener("click", () => openLinkCheck());
  $("#openAbout")?.addEventListener("click", () => openAbout());
  $("#openAlarms")?.addEventListener("click", () => openAlarms());
  $("#closeLinkCheck")?.addEventListener("click", () => closeLinkCheck());
  $("#closeAbout")?.addEventListener("click", () => closeAbout());
  $("#closeAlarms")?.addEventListener("click", () => closeAlarms());
  $("#alarmsRefresh")?.addEventListener("click", () => {
    void refreshAlarms();
  });
  $("#alarmArrival")?.addEventListener("input", updateAlarmPreview);
  $("#alarmArrival")?.addEventListener("change", updateAlarmPreview);
  $("#alarmTravel")?.addEventListener("input", updateAlarmPreview);
  $("#alarmTravel")?.addEventListener("change", updateAlarmPreview);
  $("#alarmDays")?.addEventListener("change", updateAlarmPreview);
  $("#alarmSave")?.addEventListener("click", () => {
    void saveAlarmForm();
  });
  $("#alarmEditCancel")?.addEventListener("click", () => resetAlarmForm({ focus: true }));
  $("#alarmsList")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-alarm-edit]");
    if (edit) {
      startEditAlarm(Number(edit.dataset.alarmEdit));
      return;
    }
    const del = event.target.closest("[data-alarm-delete]");
    if (del) void deleteAlarm(Number(del.dataset.alarmDelete));
  });
  $("#alarmsList")?.addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-alarm-toggle]");
    if (toggle) void toggleAlarm(Number(toggle.dataset.alarmToggle), toggle.checked);
  });
  $("#alarmsBanner")?.addEventListener("click", (event) => {
    if (!event.target.closest('[data-alarms-action="settings"]')) return;
    closeAlarms(false);
    openSettings({ tab: "module", replaceHistory: true });
  });
  $("#linkCheckRefresh")?.addEventListener("click", () => {
    void checkLinkNow();
  });
  $("#linkCheckOpenSettings")?.addEventListener("click", () => {
    closeLinkCheck(false);
    openSettings({ tab: "module", replaceHistory: true });
  });
  $("#settingsTabs").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-tab]");
    if (btn) switchTab(btn.dataset.tab);
  });
  $("#openSettingsCar").addEventListener("click", openCarPicker);
  $("#closeSettings").addEventListener("click", () => closeSettings());
  $("#botPill").addEventListener("click", () => openSettings());
  $("#closeTrips").addEventListener("click", () => closeTrips());
  $("#tripsRefresh").addEventListener("click", () => requestRelayTrips({ manual: true }));
  $("#tripsTabCurrent").addEventListener("click", () => setTripsView("current"));
  $("#tripsTabArchive").addEventListener("click", () => setTripsView("archive"));
  $(".trips-tabs")?.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tripsView === "archive" ? "current" : "archive";
    setTripsView(next);
    (next === "archive" ? $("#tripsTabArchive") : $("#tripsTabCurrent"))?.focus();
  });
  $("#tripsArchiveClear").addEventListener("click", clearTripsArchive);
  $("#closeCharges").addEventListener("click", () => closeCharges());
  $("#chargesClear").addEventListener("click", clearChargeHistory);
  $("#chargesRefresh").addEventListener("click", () => requestRelayCharges({ manual: true }));
  $("#chargePeriodTabs")?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-charge-period]");
    if (!button) return;
    chargeTotalsPeriod = button.dataset.chargePeriod;
    safeSet(K.chargeTotalsPeriod, chargeTotalsPeriod);
    renderChargeTotals(chargeHistory(chargingBook));
  });
  const tariffDialog = $("#chargeTariffDialog");
  if (tariffDialog) {
    $("#chargeTariffDialogClose")?.addEventListener("click", () => tariffDialog.close());
    tariffDialog.addEventListener("click", (event) => {
      if (event.target === tariffDialog) tariffDialog.close();
    });
  }
  const stationDialog = $("#chargeStationDialog");
  if (stationDialog) {
    $("#chargeStationDialogClose")?.addEventListener("click", closeChargeStationDialog);
    $("#chargeStationDialogClear")?.addEventListener("click", clearChargeStationForSession);
    stationDialog.addEventListener("click", (event) => {
      if (event.target === stationDialog) closeChargeStationDialog();
    });
    stationDialog.addEventListener("cancel", () => {
      chargeStationDialogSession = null;
      chargeStationDialogCandidates = [];
    });
    $("#chargeStationDialogList")?.addEventListener("click", (event) => {
      const option = event.target.closest("button[data-station-id]");
      if (!option) return;
      const station = chargeStationDialogCandidates.find((item) => item.id === option.dataset.stationId);
      if (station) selectChargeStationForSession(station);
    });
  }

  $("#powerBtn").addEventListener("click", () => {
    if (!currentStatusFreshness().allowsPower) {
      toast("Жду свежий статус — управление пока недоступно");
      return;
    }
    if (!climate.power) {
      openCarOffDialog("carStart");
      return;
    }
    // Включённый климат — одно нажатие открывает подтверждение выключения
    // машины; сама команда уходит только после подтверждения в диалоге.
    openCarOffDialog("car");
  });
  const carOffDialog = $("#carOffDialog");
  $("#carOffConfirm")?.addEventListener("click", () => {
    void confirmCarOff();
  });
  carOffDialog?.addEventListener("click", (event) => {
    if (event.target === carOffDialog) carOffDialog.close("cancel");
  });
  carOffDialog?.addEventListener("cancel", () => {
    carOffAction = "car";
  });
  carOffDialog?.addEventListener("close", () => {
    carOffAction = "car";
  });
  // Центральный экран на фото открывает обычную панель «Климат»;
  // старая полноэкранная шторка осталась от прежнего интерфейса.
  $("#screenHot").addEventListener("click", () => togglePanel("climate"));
  $("#climateQuick").addEventListener("click", () => togglePanel("climate"));
  $("#comfortQuick").addEventListener("click", () => togglePanel("seat"));
  $("#backdrop").addEventListener("click", () => {
    if (carPickerOpen) closeCarPicker();
    else if (quickOpen) closeQuick();
  });
  $("#carPickerClose").addEventListener("click", () => closeCarPicker());
  $("#quickClose").addEventListener("click", () => closeQuick());
  $("#btnMenu").addEventListener("click", () => {
    if (quickOpen === "menu") return;
    openQuick("menu");
  });

  $("#fanAutoBtn")?.addEventListener("click", () => {
    ensurePower();
    engine.apply("set_auto", !climate.auto);
  });

  $("#scheduleAdd")?.addEventListener("click", addSchedule);
  $("#logClear")?.addEventListener("click", clearLogs);

  const bars = $("#fanBars");
  if (bars) {
    for (let i = 1; i <= MAX_FAN; i += 1) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.fan = String(i);
      b.setAttribute("aria-label", `Обдув ${i} из ${MAX_FAN}`);
      b.addEventListener("click", () => {
        ensurePower();
        // Не toggle: для Telegram-релея 0 превращается в минимальный /fan 1,
        // поэтому клик по уже выбранной скорости давал 1/8 вместо 4/8.
        engine.apply("set_fan", i);
      });
      bars.append(b);
    }
  }
  $("#tempRange2")?.addEventListener("input", (e) => engine.apply("set_target", Number(e.target.value)));
  $("#tempMinus2")?.addEventListener("click", () => engine.apply("step_target", -0.5));
  $("#tempPlus2")?.addEventListener("click", () => engine.apply("step_target", 0.5));
  $("#fanAutoBtn2")?.addEventListener("click", () => { ensurePower(); engine.apply("set_auto", !climate.auto); });
  $$("#flowChips button").forEach((b) => b.addEventListener("click", () => selectAirflow(b.dataset.flow)));
  // «Быстрый прогрев» ГУ: 26°, ноги+стекло, A/C выкл, наружная рециркуляция,
  // подогрев сиденья 2. Скорость обдува штатный сценарий не меняет.
  $("#quickHeat")?.addEventListener("click", () => {
    ensurePower();
    engine.apply("set_target", 26);
    engine.apply("set_airflow", "feet_glass");
    engine.apply("set_fan", MAX_FAN);
    engine.apply("set_seat", 2);
    engine.apply("set_ac", false);
    engine.apply("set_recirc", false);
    updateQuickModes();
  });
  // «Быстрое охлаждение» ГУ: 16°, в лицо, обдув 8, A/C вкл, рециркуляция
  // салона. Подогрев сиденья снимает, но вентиляцию сиденья не трогает.
  $("#quickSnow")?.addEventListener("click", () => {
    ensurePower();
    engine.apply("set_target", MIN_TARGET);
    engine.apply("set_airflow", "face");
    engine.apply("set_fan", MAX_FAN);
    engine.apply("clear_seat_heat");
    engine.apply("set_ac", true);
    engine.apply("set_recirc", true);
    updateQuickModes();
  });

  // калибровка потоков
  let calibSet = "head";
  let calibLane = null; // null = все потоки
  function renderCalibSide() {
    const host = $("#calibSide");
    if (!host) return;
    if (calibSet === "cluster" || calibSet === "seat") {
      host.replaceChildren();
      return;
    }
    const count = FLOW_COUNTS[calibSet] || 4;
    host.replaceChildren();
    const all = document.createElement("button");
    all.type = "button";
    all.dataset.lane = "all";
    all.textContent = "Все";
    all.classList.toggle("on", calibLane === null);
    host.append(all);
    for (let i = 0; i < count; i += 1) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.lane = String(i);
      b.textContent = String(i + 1);
      b.classList.toggle("on", calibLane === i);
      host.append(b);
    }
  }
  function renderCalib() {
    const val = $("#calibValue");
    if (val) {
      if (calibSet === "cluster") {
        const c = settings.cluster || {};
        val.textContent = `Приборка — L ${c.left.toFixed(1)} · T ${c.top.toFixed(1)} · W ${c.width.toFixed(1)} · H ${c.height.toFixed(1)}`;
      } else if (calibSet === "seat") {
        const c = settings.seat || {};
        val.textContent = `Сиденье — L ${c.left.toFixed(1)} · T ${c.top.toFixed(1)} · W ${c.width.toFixed(1)} · H ${c.height.toFixed(1)}`;
      } else {
        const cfg = calibFor(calibSet, calibLane);
        const laneName = calibLane === null ? "все потоки" : `поток ${calibLane + 1}`;
        const setName = { head: "Лицо", foot: "Ноги", foot_and_window: "Стекло", head_and_foot: "Лицо+ноги" }[calibSet] || calibSet;
        val.textContent = `${setName} · ${laneName} — X ${cfg.x.toFixed(1)} · Y ${cfg.y.toFixed(1)} · S ${cfg.s.toFixed(2)}`;
      }
    }
    $$("#calibModes button").forEach((b) => b.classList.toggle("on", b.dataset.set === calibSet));
    const calibPanel = $("#panelCalib");
    document.body.classList.toggle(
      "calib-seat",
      calibSet === "seat" && !!calibPanel && calibPanel.classList.contains("open"),
    );
    renderCalibSide();
  }
  function nudge(dx, dy, ds) {
    if (calibSet === "cluster") {
      const c = settings.cluster || DEFAULT_CLUSTER_CALIB;
      settings.cluster = {
        left: Math.max(0, Math.min(50, c.left + dx)),
        top: Math.max(0, Math.min(50, c.top + dy)),
        width: Math.max(2, Math.min(20, c.width * ds)),
        height: Math.max(1, Math.min(12, c.height * ds)),
      };
      saveClusterCalib();
      applyClusterCalib();
      renderCalib();
      return;
    }
    if (calibSet === "seat") {
      const c = settings.seat || { left: 14, top: 79.5, width: 5.4, height: 3.1 };
      settings.seat = {
        left: Math.max(-10, Math.min(70, c.left + dx)),
        top: Math.max(0, Math.min(80, c.top + dy)),
        width: Math.max(5, Math.min(80, c.width * ds)),
        height: Math.max(5, Math.min(90, c.height * ds)),
      };
      saveSeatCalib();
      applySeatCalib();
      renderCalib();
      return;
    }
    settings.calib = settings.calib || {};
    const cur = settings.calib[calibSet] || {};
    if (calibLane === null) {
      const b = { x: 0, y: 0, s: 1, ...cur };
      settings.calib[calibSet] = {
        ...cur,
        x: b.x + dx,
        y: b.y + dy,
        s: Math.max(0.4, Math.min(2.2, b.s * ds)),
      };
    } else {
      const lanes = Array.isArray(cur.lanes) ? cur.lanes.slice() : [];
      const l = { x: 0, y: 0, s: 1, ...(lanes[calibLane] || {}) };
      lanes[calibLane] = {
        x: l.x + dx,
        y: l.y + dy,
        s: Math.max(0.4, Math.min(2.2, l.s * ds)),
      };
      settings.calib[calibSet] = { ...cur, lanes };
    }
    saveCalib();
    renderCalib();
  }
  const SET_FLOW = { head: "face", foot: "feet", foot_and_window: "glass", head_and_foot: "face_feet" };
  const FLOW_SET = { face: "head", feet: "foot", glass: "foot_and_window", face_feet: "head_and_foot" };
  $("#calibOpen")?.addEventListener("click", () => {
    calibSet = FLOW_SET[climate.airflow] || "head";
    calibLane = null;
    togglePanel("calib");
    renderCalib();
  });
  $$("#calibModes button").forEach((b) => b.addEventListener("click", () => {
    calibSet = b.dataset.set;
    calibLane = null;
    if (calibSet !== "cluster" && calibSet !== "seat") {
      const flow = SET_FLOW[calibSet];
      if (flow && climate.airflow !== flow) {
        ensurePower();
        engine.apply("set_airflow", flow);
      }
    }
    renderCalib();
  }));
  $("#calibSide")?.addEventListener("click", (event) => {
    const b = event.target.closest("button[data-lane]");
    if (!b) return;
    calibLane = b.dataset.lane === "all" ? null : Number(b.dataset.lane);
    renderCalib();
  });
  $$("#panelCalib [data-move]").forEach((b) => b.addEventListener("click", () => {
    const m = b.dataset.move;
    const d = calibSet === "cluster" ? 0.25 : 0.5;
    nudge(m === "left" ? -d : m === "right" ? d : 0, m === "up" ? -d : m === "down" ? d : 0, 1);
  }));
  $$("#panelCalib [data-scale]").forEach((b) => b.addEventListener("click", () => {
    const k = Number(b.dataset.scale);
    const f = calibSet === "cluster" ? 1.01 : 1.02;
    nudge(0, 0, k > 0 ? f : 1 / f);
  }));
  $("#calibReset")?.addEventListener("click", () => {
    if (calibSet === "cluster") {
      settings.cluster = { ...DEFAULT_CLUSTER_CALIB };
      saveClusterCalib();
      applyClusterCalib();
      renderCalib();
      return;
    }
    if (calibSet === "seat") {
      settings.seat = { left: 14, top: 79.5, width: 5.4, height: 3.1 };
      saveSeatCalib();
      applySeatCalib();
      renderCalib();
      return;
    }
    settings.calib = settings.calib || {};
    if (calibLane === null) settings.calib[calibSet] = { x: 0, y: 0, s: 1 };
    else {
      const cur = settings.calib[calibSet] || {};
      const lanes = Array.isArray(cur.lanes) ? cur.lanes.slice() : [];
      lanes[calibLane] = { x: 0, y: 0, s: 1 };
      settings.calib[calibSet] = { ...cur, lanes };
    }
    saveCalib();
    renderCalib();
  });
  $("#calibResetAll")?.addEventListener("click", () => {
    settings.calib = {};
    settings.cluster = { ...DEFAULT_CLUSTER_CALIB };
    settings.seat = { left: 0.5, top: 37, width: 40, height: 48 };
    saveCalib();
    saveClusterCalib();
    saveSeatCalib();
    applyClusterCalib();
    applySeatCalib();
    renderCalib();
  });
  renderCalib();

  $("#remindToggle").addEventListener("change", (event) => {
    settings.remind = event.target.checked;
    saveSettings();
    reminderAt = 0;
    updateUI();
  });

  $("#autoOffRange").addEventListener("input", (event) => {
    settings.autoOffMin = Number(event.target.value);
    saveSettings();
    if (climate.power) {
      if (tgRelayEnabled()) {
        // В релее автоотключение ведёт модуль: минуты уйдут в ближайшей команде /on.
        // Слайдер двигают часто — на каждое движение команду не шлём.
      } else {
        climate.autoOffAt = settings.autoOffMin > 0 ? Date.now() + settings.autoOffMin * 60000 : 0;
      }
    }
    const value = $("#autoOffValue");
    if (value) value.textContent = autoOffValueText();
    applyAutoOffHint();
    updateUI();
  });

  $("#guScreenAutoToggle")?.addEventListener("change", (event) => {
    settings.guScreenAuto = event.target.checked;
    saveSettings();
    relayScreenRequested = false;
    relayScreenError = "";
    relayScreenErrorAt = 0;
    renderGuScreenModeUI();
    syncGuScreen();
    renderLinkCheck();
    if (settings.guScreenAuto) void relayPollTick().catch(() => {});
  });

  $("#chargeCostEnabled").addEventListener("change", (event) => {
    settings.chargeCost.enabled = event.target.checked;
    saveSettings();
    applyChargeCostSettingsUI();
    reconcileChargePlaces();
    renderChargeHistory();
  });

  const addChargeTariff = () => {
    const nameInput = $("#chargeTariffName");
    const priceInput = $("#chargeTariffPrice");
    if (!nameInput || !priceInput) return;
    const name = String(nameInput.value || "").trim().slice(0, 80);
    const price = chargePriceValue(priceInput.value);
    // В Основных настраиваем только цену за кВт·ч: минутных тарифов у нас нет.
    const unit = "kwh";
    if (!name) {
      nameInput.setAttribute("aria-invalid", "true");
      chargeToggleStatus("Введите название тарифа.", "error");
      return;
    }
    nameInput.removeAttribute("aria-invalid");
    if (price === null) {
      priceInput.setAttribute("aria-invalid", "true");
      chargeToggleStatus("Введите цену числом больше 0, например 0,73.", "error");
      return;
    }
    priceInput.removeAttribute("aria-invalid");
    const used = new Set(settings.chargeCost.tariffs.map((tariff) => tariff.id));
    const tariff = { id: newChargeTariffId(used), name, price, unit };
    settings.chargeCost.tariffs.push(tariff);
    saveSettings();
    nameInput.value = "";
    priceInput.value = "";
    applyChargeCostSettingsUI();
    renderChargeHistory();
    chargeToggleStatus(`Тариф «${tariff.name}» добавлен.`, "ok");
    toast("Тариф добавлен");
  };
  $("#chargeTariffAdd").addEventListener("click", addChargeTariff);
  $("#chargeTariffName").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addChargeTariff();
    }
  });
  $("#chargeTariffPrice").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addChargeTariff();
    }
  });
  $("#chargeTariffList").addEventListener("click", (event) => {
    const remove = event.target.closest("button[data-tariff-delete]");
    if (!remove) return;
    const tariff = chargeTariffById(remove.dataset.tariffDelete);
    if (!tariff) return;
    const used = Object.values(chargeFacts).filter((fact) => fact.tariffId === tariff.id).length;
    const tail = used > 0
      ? " Зарядки с этим тарифом будут пересчитаны по первому тарифу списка."
      : "";
    if (!confirm(`Удалить тариф «${tariff.name}»?${tail}`)) return;
    settings.chargeCost.tariffs = settings.chargeCost.tariffs.filter((item) => item.id !== tariff.id);
    saveSettings();
    applyChargeCostSettingsUI();
    renderChargeHistory();
    toast("Тариф удалён");
  });

  $("#themeSeg").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-theme-value]");
    if (!btn) return;
    settings.theme = btn.dataset.themeValue;
    saveSettings();
    applyTheme();
    renderForm();
  });

  $("#verifyBtn").addEventListener("click", async () => {
    const fieldToken = $("#tokenInput").value.trim();
    const fieldName = $("#botNameInput").value.trim();
    const status = $("#formStatus");
    status.classList.remove("error", "ok");
    status.textContent = "Проверяем…";
    $("#verifyBtn").disabled = true;
    const ok = await startBot({
      tokenValue: fieldToken || token,
      nameValue: fieldName,
      remember: $("#rememberToken").checked,
      fromForm: true,
    });
    $("#verifyBtn").disabled = false;
    if (ok) {
      $("#tokenInput").value = "";
      $("#tokenInput").placeholder = "Токен сохранён — введите новый, чтобы заменить";
      renderForm();
    } else {
      renderForm();
    }
  });

  $("#toggleToken").addEventListener("click", () => {
    const input = $("#tokenInput");
    input.type = input.type === "password" ? "text" : "password";
  });

  $("#newPairing").addEventListener("click", () => {
    if (botState !== "online") {
      toast("Сначала подключите бота");
      return;
    }
    makePairing();
    toast("Новый код создан");
  });

  $("#addPairing").addEventListener("click", () => {
    if (botState !== "online") {
      toast("Сначала подключите бота");
      return;
    }
    pairingOpen = true;
    makePairing();
    renderPairing();
    toast("Код для нового чата создан");
  });

  $("#disconnectBtn").addEventListener("click", disconnectBot);

  $("#testNotify").addEventListener("click", () => {
    if (!bot || botState !== "online") {
      toast("Бот не подключён — сначала подключите его");
      return;
    }
    if (!settings.chats.length) {
      toast("Нет привязанного чата — привяжите его кодом");
      return;
    }
    bot.notify("🔔 Butler: тестовое уведомление. Климат на связи.");
    toast("Тестовое сообщение отправлено в привязанный чат");
  });

  const bindDeviceInput = (id, key) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", () => {
      settings.device[key] = el.value.trim();
      saveSettings();
    });
  };
  bindDeviceInput("#deviceStartInput", "start");
  bindDeviceInput("#deviceStopInput", "stop");
  bindDeviceInput("#deviceStatusInput", "status");
  bindDeviceInput("#deviceUserInput", "user");
  bindDeviceInput("#devicePassInput", "pass");

  const onTgRelayFieldChange = () => {
    syncTgRelayFields();
    relayError = "";
    relayNotice = "";
    renderTgRelayTargets([]);
    renderTgRelayChannelCommand();
    renderTgRelayStatus();
    applyAutoOffHint();
    updateUI();
  };
  $("#tgRelayTokenInput")?.addEventListener("change", onTgRelayFieldChange);
  $("#tgRelayChatInput")?.addEventListener("change", onTgRelayFieldChange);
  $("#tgRelayThreadInput")?.addEventListener("change", onTgRelayFieldChange);
  $("#tgRelayBotInput")?.addEventListener("change", onTgRelayFieldChange);
  $("#tgRelayChatInput")?.addEventListener("input", () => {
    if (relayFoundTargets.length) renderTgRelayTargets([]);
  });
  $("#tgRelayThreadInput")?.addEventListener("input", () => {
    if (relayFoundTargets.length) renderTgRelayTargets([]);
  });

  $("#tgRelayTokenToggle")?.addEventListener("click", () => {
    const input = $("#tgRelayTokenInput");
    if (input) input.type = input.type === "password" ? "text" : "password";
  });

  $("#tgRelayEnabledToggle")?.addEventListener("change", (event) => {
    settings.tgRelay.enabled = event.target.checked;
    saveSettings();
    relayError = "";
    relayNotice = "";
    if (settings.tgRelay.enabled) {
      climate.autoOffAt = null;
      const problem = tgRelayConfigProblem();
      if (problem) toast(problem);
    } else if (climate.power) {
      climate.autoOffAt = settings.autoOffMin > 0 ? Date.now() + settings.autoOffMin * 60000 : 0;
    }
    renderTgRelayStatus();
    updateUI();
    applyAutoOffHint();
  });

  $("#tgRelayFindBtn")?.addEventListener("click", () => {
    void tgRelayFind();
  });

  $("#tgRelayChannelCmdCopy")?.addEventListener("click", async () => {
    const code = $("#tgRelayChannelCmd");
    const ok = await copyToClipboard(code ? code.textContent.trim() : "");
    toast(ok ? "Команда /channel скопирована" : "Не удалось скопировать — выделите текст вручную");
  });

  $("#deviceTestBtn").addEventListener("click", async () => {
    const out = $("#deviceStatusOut");
    out.classList.remove("error", "ok");
    if (tgRelayEnabled()) {
      out.textContent =
        "В режиме Telegram-релея статус модуля не читается — показано последнее известное состояние.";
      out.classList.add("error");
      return;
    }
    if (!settings.device.status) {
      out.textContent = "Укажите URL статуса, чтобы читать данные модуля.";
      out.classList.add("error");
      return;
    }
    out.textContent = "Проверяем…";
    const r = await deviceStatus();
    if (!r || !r.ok) {
      out.textContent = `Модуль не ответил: ${(r && (r.status || r.error)) || "ошибка"}`;
      out.classList.add("error");
      return;
    }
    const d = r.data || {};
    const bits = [];
    if (d.temp !== undefined || d.temperature !== undefined) bits.push(`Температура: ${d.temp ?? d.temperature} °C`);
    if (d.humidity !== undefined) bits.push(`Влажность: ${d.humidity} %`);
    if (d.relay !== undefined) bits.push(`Реле: ${d.relay ? "вкл" : "выкл"}`);
    if (d.car !== undefined) bits.push(`Машина: ${d.car ? "включена" : "выключена"}`);
    if (d.fw) bits.push(`Прошивка: ${d.fw}`);
    if (d.ip) bits.push(`IP: ${d.ip}`);
    if (d.app !== undefined) bits.push(`Приложение: ${d.app ? "на связи" : "не на связи"}`);
    out.textContent = bits.length ? bits.join(" · ") : `HTTP ${r.status}: связь с модулем есть.`;
    out.classList.add("ok");
  });

  $("#deviceStartBtn").addEventListener("click", async () => {
    if (!settings.device.start && !tgRelayEnabled()) {
      toast("Сначала укажите URL запуска");
      return;
    }
    if (!confirm("Пробудить машину через модуль?")) return;
    await deviceStart();
  });

  $("#deviceStopBtn").addEventListener("click", async () => {
    if (!settings.device.stop && !tgRelayEnabled()) {
      toast("Сначала укажите URL остановки");
      return;
    }
    // Остановка машины — опасное действие: то же доступное окно подтверждения,
    // что и для нажатия кнопки питания при включённом климате.
    openCarOffDialog("deviceStop");
  });

  $("#comfortHeatInput").addEventListener("change", (event) => {
    settings.comfort.heat = Number(event.target.value);
    saveSettings();
    lastComfortAlert = 0;
  });

  $("#comfortCoolInput").addEventListener("change", (event) => {
    settings.comfort.cool = Number(event.target.value);
    saveSettings();
    lastComfortAlert = 0;
  });

  $("#comfortAutoToggle").addEventListener("change", (event) => {
    settings.comfort.auto = event.target.checked;
    saveSettings();
  });

  $("#comfortAlertToggle").addEventListener("change", (event) => {
    settings.comfort.alert = event.target.checked;
    saveSettings();
  });

  $("#pushTestBtn").addEventListener("click", async () => {
    const out = $("#pushTestStatus");
    out.classList.remove("error", "ok");
    out.textContent = "Проверяем…";
    const plugin = localNotifications();
    if (!plugin) {
      out.textContent = "Push доступен только в приложении на телефоне (в браузере — всплывающее сообщение).";
      out.classList.add("error");
      return;
    }
    const ok = await ensureNotifications();
    if (!ok) {
      out.textContent = "Нет разрешения на уведомления. Разрешите их в настройках телефона: BoxButler → Уведомления.";
      out.classList.add("error");
      return;
    }
    await notifyApp("🔔 BoxButler: тестовое уведомление. Если вы видите его в списке уведомлений — всё работает.");
    out.textContent = "Уведомление отправлено — проверьте список уведомлений.";
    out.classList.add("ok");
  });

  $("#targetNotifySeg").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-target-notify]");
    if (!btn) return;
    settings.targetNotify = btn.dataset.targetNotify;
    saveSettings();
    targetReached = false;
    renderForm();
  });

  $("#settingsSave")?.addEventListener("click", saveSettingsFromForm);

  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) {
      if (botState === "online" || botState === "connecting") {
        await stopBot({ silent: true });
        setBotState("paused", "бот приостановлен, пока приложение в фоне");
      }
    } else if (botState === "paused" && token) {
      await connectStored();
      if (botState === "off") setBotState("paused");
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    goBack();
  });

  window.addEventListener("popstate", () => {
    goBack();
  });

  const capApp = window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.App : null;
  if (capApp && typeof capApp.addListener === "function") {
    const listener = capApp.addListener("backButton", () => {
      if (!goBack()) capApp.exitApp();
    });
    if (listener && listener.catch) listener.catch(() => {});
  }

  if (window.matchMedia) {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", () => {
      if (settings.theme === "auto") {
        applyTheme();
        renderForm();
      }
    });
  }
}

/* ---------------------------------------------------------------- install */
let deferredInstall = null;
function setupInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstall = event;
    $("#installBtn").hidden = false;
  });
  $("#installBtn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $("#installBtn").hidden = true;
  });
  window.addEventListener("appinstalled", () => {
    $("#installBtn").hidden = true;
    toast("Приложение установлено");
  });
}

/* --------------------------------------------------- обновление PWA */
function setupPwaUpdateBanner(registrationPromise) {
  const banner = $("#updateBanner");
  const button = $("#updateReloadBtn");
  if (!banner || !button || !("serviceWorker" in navigator)) return;

  // Первая установка service worker не должна показывать «обновление».
  // После неё (или если страницей уже управляет SW) любой новый SW — это
  // обновление, и можно показывать баннер.
  let canPrompt = Boolean(navigator.serviceWorker.controller);
  let shown = false;
  const show = () => {
    if (!canPrompt || shown) return;
    shown = true;
    banner.hidden = false;
  };

  button.addEventListener("click", () => {
    button.disabled = true;
    button.textContent = "Обновляю…";
    window.location.reload();
  });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (canPrompt) show();
    else canPrompt = true; // завершилась первичная установка SW
  });

  Promise.resolve(registrationPromise)
    .then((registration) => {
      if (!registration) return;
      const trackWorker = (worker) => {
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed") show();
        });
      };
      if (registration.waiting) show();
      if (registration.installing) trackWorker(registration.installing);
      registration.addEventListener("updatefound", () => trackWorker(registration.installing));

      let lastUpdateCheck = 0;
      const checkForUpdate = () => {
        if (document.visibilityState !== "visible" || !navigator.onLine) return;
        const now = Date.now();
        if (now - lastUpdateCheck < 60000) return;
        lastUpdateCheck = now;
        registration.update().catch(() => {});
      };
      document.addEventListener("visibilitychange", checkForUpdate);
      window.addEventListener("online", checkForUpdate);
      window.addEventListener("focus", checkForUpdate);
      checkForUpdate();
    })
    .catch(() => {});
}

/* -------------------------------------------------------------------- boot */
function simulateLoop() {
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    // В режиме Telegram-релея состояние меняет модуль, а не симулятор.
    const result = tgRelayEnabled() ? { changed: false } : stepState(climate, dt);
    if (result.changed) {
      climate = result.state;
      updateUI();
      if (result.note) {
        notifyApp(result.note);
        bot?.notify(`🔔 ${result.note}\n🌡 В салоне ${fmtTemp(climate.cabin)} °C`);
      }
    }

    if (climate.power && settings.remind) {
      if (!reminderAt) reminderAt = Date.now() + 15 * 60 * 1000;
      if (Date.now() >= reminderAt) {
        reminderAt = Date.now() + 15 * 60 * 1000;
        if (bot && botState === "online" && settings.chats.length) {
          notifyApp("⏰ Климат всё ещё включён. Если он не нужен — выключите его в приложении или командой /off.");
          bot.notify("⏰ Климат всё ещё включён. Если он не нужен — выключите его в приложении или командой /off.");
        }
      }
    } else {
      reminderAt = 0;
    }
  }, 200);
  setInterval(persistClimate, 4000);
  setInterval(checkComfort, 5000);
  setInterval(checkTargetReached, 1000);
  setInterval(pollDeviceStatus, 8000);
  setInterval(relayPollTick, 2000);
  setInterval(renderStatusFreshness, 5000);
  setInterval(() => {
    if (linkCheckOpen) renderLinkCheck();
  }, 5000);
  setInterval(() => {
    if (tripsOpen) renderRelayTrips();
    if (chargesOpen) {
      reconcileChargePlaces();
      renderChargeHistory();
    }
  }, 30000);
  // checkSchedules больше не запускается: локальные расписания заменены
  // будильниками DF Box preheat (см. mobile/dfbox-alarms.js).
  setInterval(async () => {
    if (!token || botState !== "online") return;
    try {
      await verifyBot(token, settings.botName, nativeFetch || fetch);
    } catch (err) {
      await stopBot({ silent: true });
      if (err.kind === "mismatch" || err.kind === "invalid") {
        tokenStore.clear();
        token = "";
      }
      setBotState("error", `Проверка не пройдена: ${err.message}`);
    }
  }, 10 * 60 * 1000);
  setInterval(() => {
    if (settingsOpen) renderPairing();
  }, 1000);
}

function boot() {
  // BoxButler управляет машиной только через Telegram-релей.
  // Локальные расписания больше не запускаем: их заменяют будильники DF Box,
  // которые работают на ГУ автономно. Старые включённые записи отключаем,
  // чтобы они не дублировали прогревы и не требовали открытого приложения.
  retireLegacySchedules();
  $("#airHint").textContent = "Нажмите на экран — климат";
  if (safeGet(K.hint)) $("#airHint").style.display = "none";
  document.documentElement.style.setProperty("--app-version", APP_VERSION);

  applyTheme({ rerenderCabin: false });
  setupSeatPanels();
  renderCabin();
  applyTheme({ rerenderCabin: false });
  bindEvents();
  keepClimateControlsAnchored();
  setupBatterySettings();
  setupInstall();
  renderAbout();
  renderBotLog();
  restoreRelayTrips();
  renderRelayTrips();
  restoreChargingBook();
  loadChargingCatalog();
  startBatteryLoop();
  simulateLoop();
  relayRequestTripsOnOpen();

  // В нативной оболочке ассеты уже лежат в APK и обновляются вместе с ним.
  // Старый service worker из предыдущей установки кэшировал старые файлы и
  // показывал старую версию после обновления — поэтому здесь его снимаем.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    if (window.Capacitor) {
      navigator.serviceWorker
        .getRegistrations?.()
        .then((regs) => regs.forEach((reg) => reg.unregister()))
        .catch(() => {});
      if (window.caches) {
        caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))).catch(() => {});
      }
    } else {
      const registration = navigator.serviceWorker.register("./sw.js");
      setupPwaUpdateBanner(registration);
      registration.catch(() => {});
    }
  }

  if (DEMO) {
    setupDemo();
    renderForm();
    setRelayLinkPill("idle");
    return;
  }

  if (token && settings.botName) {
    connectStored();
  } else {
    setBotState("off");
  }
  if (token) {
    $("#tokenInput").placeholder = "Токен сохранён — введите новый, чтобы заменить";
  }
  setRelayLinkPill("idle");
  renderStatusFreshness();
  maybeShowOnboarding();
}

boot();
applyAirStyle();
// На iOS не показываем системный запрос уведомлений сразу при первом запуске:
// просим разрешение только по действию пользователя (например, «Проверить push»).
// На Android поведение оставляем прежним.
const isIOSNative = Boolean(
  window.Capacitor &&
  typeof window.Capacitor.getPlatform === "function" &&
  window.Capacitor.getPlatform() === "ios"
);
if (!isIOSNative) ensureNotifications().catch(() => {});

/* Экспорт для отладки в консоли (без токена) */
window.__butler = {
  get state() {
    return climate;
  },
  get botState() {
    return botState;
  },
  get battery() {
    return battery;
  },
  get batterySource() {
    return batterySource;
  },
  get charges() {
    return chargeHistory(chargingBook);
  },
  get chargePlaces() {
    return JSON.parse(JSON.stringify(chargePlaces));
  },
  get stationCatalogStatus() {
    return {
      status: chargingCatalogStatus,
      error: chargingCatalogError,
      count: chargingCatalog ? chargingCatalog.stations.length : 0,
      meta: chargingCatalog ? chargingCatalog.meta : null,
    };
  },
  reconcileChargePlaces,
  get chargeSync() {
    return {
      syncing: relayChargesSyncing,
      error: relayChargesError,
      notice: relayChargesNotice,
      since: chargesServer.since,
      syncedAt: chargesServer.syncedAt,
      clearedAt: chargesClearedAt,
      pendingRequests: relayChargesRequestIds.length,
      pendingPage: relayChargesPending ? relayChargesPending.nextPage : 0,
    };
  },
  ingestRelayStatus(status) {
    applyRelayStatus(status);
    return chargeHistory(chargingBook);
  },
  apply: (kind, value) => engine.apply(kind, value),
  setBot(stub, status = "online") {
    bot = stub;
    botState = status;
  },
  seatNotify: (state, kind) => scheduleSeatNotify(state, kind),
  get remoteLocked() {
    return remoteLocked;
  },
  updateRemoteLock,
  maskToken,
  log: (line) => addLog(String(line || "")),
  /** Текущая модель экрана «Проверка связи» (без сети; только для отладки/тестов). */
  get linkCheck() {
    return buildLinkCheck(linkCheckState());
  },
  /** Состояние будильников DF Box (без токенов; для отладки/офлайн-тестов). */
  get alarms() {
    return {
      list: alarmList,
      store: alarmStore,
      meta: alarmMeta,
      busy: alarmBusy,
      error: alarmError,
      notice: alarmNotice,
      loaded: alarmListLoaded,
      editingId: alarmEditingId,
    };
  },
  version: APP_VERSION,
};
