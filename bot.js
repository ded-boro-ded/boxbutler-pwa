/**
 * Telegram-бот в браузере: проверка токена и имени, привязка чата, команды.
 * Работает, пока приложение открыто (iOS/Android не дают держать long polling в фоне).
 */

import { batteryLine, batteryWarnings } from "./battery.js";
import { APP_VERSION, BUILD_CODE, BUILD_DATE } from "./version.js";
import {
  AIRFLOWS,
  AIRFLOW_LABEL,
  MAX_FAN,
  MAX_SEAT,
  MAX_TARGET,
  MAX_VENT,
  MIN_TARGET,
  applyCommand,
  fmtTemp,
  statusText,
} from "./climate.js";

export class BotError extends Error {}

const API = "https://api.telegram.org/bot";

const COMMANDS = [
  "Команды:",
  "/status — состояние и клавиатура",
  "/on · /off — климат",
  "/temp 23.5 — цель, 16…30 (можно +0.5)",
  "/fan 3 — обдув, 0…5",
  "/flow ноги — поток: лицо, ноги, стекло, ноги+стекло, лицо+ноги",
  "/seat 2 — подогрев сиденья, 0…3",
  "/vent 2 — вентиляция, 0…3 (алиас /cool)",
  "/auto on — авто-обдув",
  "/battery — 12 В и ВВ",
  "/startcar — запустить машину (модуль)",
  "/stopcar — остановить машину",
  "/device — статус модуля",
  "/schedule — расписание",
  "/version — версия",
].join("\n");

/** Нативный HTTP для Android/iOS (CapacitorHttp): обходит ограничения WebView/CORS. */
export function createNativeFetch() {
  const cap = typeof window !== "undefined" ? window.Capacitor : null;
  const http = cap && cap.Plugins ? cap.Plugins.CapacitorHttp : null;
  if (!http || typeof http.request !== "function") return null;
  return async function nativeFetch(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    let data;
    if (options.json !== undefined) {
      data = options.json;
      headers["Content-Type"] = "application/json";
    } else if (options.body instanceof URLSearchParams) {
      data = options.body.toString();
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else if (options.body !== undefined) {
      data = options.body;
    }
    const request = {
      url,
      method: options.method || "GET",
      headers,
      data,
      connectTimeout: 15000,
      readTimeout: 30000,
    };
    if (options.responseType) request.responseType = options.responseType;
    const res = await http.request(request);
    const raw = res.data;
    const response = {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      json: async () => (typeof raw === "string" ? JSON.parse(raw) : raw),
      text: async () => (typeof raw === "string" ? raw : JSON.stringify(raw)),
    };
    if (options.responseType === "arraybuffer" || options.responseType === "blob") {
      response.arrayBuffer = async () => {
        if (raw instanceof ArrayBuffer) return raw;
        let b64 = typeof raw === "string" ? raw : "";
        if (b64.startsWith("data:")) {
          const comma = b64.indexOf(",");
          if (comma >= 0) b64 = b64.slice(comma + 1);
        }
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
      };
    }
    return response;
  };
}

export function normalizeBotName(name) {
  return String(name || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function maskToken(token) {
  if (!token) return "";
  if (token.length <= 8) return "•".repeat(token.length);
  const [head, tail] = token.split(":");
  if (!tail) return token.slice(0, 4) + "•••" + token.slice(-4);
  return `${head}:•••${tail.slice(-4)}`;
}

export function tokenLooksValid(token) {
  return /^\d{5,12}:[A-Za-z0-9_-]{25,}$/.test(String(token || "").trim());
}

/** Проверяет токен и точное имя бота. Возвращает @username либо бросает BotError. */
export async function verifyBot(token, expectedName, fetchImpl = fetch) {
  const clean = String(token || "").trim();
  const name = normalizeBotName(expectedName);
  if (!clean) throw new BotError("Вставьте токен от @BotFather");
  if (!tokenLooksValid(clean)) throw new BotError("Токен выглядит неверно: нужен формат 123456789:AA…");
  if (!name) throw new BotError("Укажите точное имя бота без @ — оно есть у @BotFather");

  let data;
  try {
    const res = await fetchImpl(`${API}${clean}/getMe`, { method: "GET" });
    data = await res.json();
  } catch (err) {
    const netErr = new BotError("Нет связи с Telegram. Проверьте интернет и повторите.");
    netErr.kind = "network";
    throw netErr;
  }
  if (!data || !data.ok) {
    const err = new BotError("Telegram не принял токен. Проверьте его у @BotFather.");
    err.kind = "invalid";
    throw err;
  }
  const me = data.result || {};
  if (!me.is_bot) {
    const err = new BotError("Токен принадлежит не боту.");
    err.kind = "invalid";
    throw err;
  }
  if (normalizeBotName(me.username) !== name) {
    const err = new BotError(
      `Токен принадлежит @${me.username}, а указано @${name}. Подключение отменено — имя должно совпадать точно.`
    );
    err.kind = "mismatch";
    throw err;
  }
  return { username: me.username, id: me.id };
}

export function parseFlow(raw) {
  const text = String(raw || "")
    .toLowerCase()
    .replace(/\+/g, " ")
    .replace(/_/g, " ")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^на /, "");
  const map = {
    "лицо": "face",
    face: "face",
    "ноги": "feet",
    feet: "feet",
    "стекло": "glass",
    "лобовое": "glass",
    "ноги стекло": "feet_glass",
    "ноги лобовое": "feet_glass",
    "ноги и лобовое": "feet_glass",
    "feet glass": "feet_glass",
    "лицо ноги": "face_feet",
    "лицо и ноги": "face_feet",
    "face feet": "face_feet",
    "все": "face_feet",
  };
  return map[text] || null;
}

export function parseTempArg(raw, current) {
  const s = String(raw || "")
    .replace(",", ".")
    .replace(/°|c/gi, "")
    .trim();
  if (!s) return null;
  if (s.startsWith("+") || s.startsWith("-") || s.startsWith("−")) {
    const delta = Number(s.replace("−", "-"));
    if (!Number.isFinite(delta)) return null;
    return current + delta;
  }
  const value = Number(s);
  return Number.isFinite(value) ? value : null;
}

export function parseLevelArg(raw, current, low, high) {
  const s = String(raw || "").replace("−", "-").trim();
  if (!s) return null;
  if (s.startsWith("+") || s.startsWith("-")) {
    const delta = Number(s);
    if (!Number.isFinite(delta)) return null;
    return Math.max(low, Math.min(high, current + delta));
  }
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return Math.max(low, Math.min(high, Math.round(value)));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function keyboard(state) {
  const powerLabel = state.power ? "Выключить" : "Включить";
  return {
    inline_keyboard: [
      [{ text: powerLabel, callback_data: state.power ? "p:0" : "p:1" }],
      [
        { text: "−0.5°", callback_data: "t:-0.5" },
        { text: `${fmtTemp(state.target)} °C`, callback_data: "st" },
        { text: "+0.5°", callback_data: "t:+0.5" },
      ],
      [
        { text: "Обдув −", callback_data: "f:-1" },
        { text: `Обдув ${state.fan}/${MAX_FAN}`, callback_data: "st" },
        { text: "Обдув +", callback_data: "f:+1" },
      ],
      [{ text: `Поток: ${AIRFLOW_LABEL[state.airflow]}`, callback_data: "fl:next" }],
      [
        { text: "Подогрев −", callback_data: "s:-1" },
        { text: `Подогрев ${state.seat}/${MAX_SEAT}`, callback_data: "st" },
        { text: "Подогрев +", callback_data: "s:+1" },
      ],
      [
        { text: "Вент −", callback_data: "v:-1" },
        { text: `Вентиляция ${state.vent}/${MAX_VENT}`, callback_data: "st" },
        { text: "Вент +", callback_data: "v:+1" },
      ],
      [
        { text: state.auto ? "Авто: выкл" : "Авто: вкл", callback_data: state.auto ? "a:0" : "a:1" },
        { text: "Обновить", callback_data: "st" },
      ],
    ],
  };
}

export class TelegramBot {
  constructor({ token, username, engine, access, getBattery, onStatus, onNotice, onChats, onLog, fetchImpl = fetch, device = null, schedules = () => [], isRemoteLocked = () => false }) {
    this.token = token;
    this.username = username;
    this.engine = engine;
    this.access = access;
    this.getBattery = getBattery || (() => null);
    this.onStatus = onStatus || (() => {});
    this.onNotice = onNotice || (() => {});
    this.onChats = onChats || (() => {});
    this.onLog = onLog || (() => {});
    this.fetchImpl = fetchImpl;
    this.device = device;
    this.schedules = schedules;
    this.isRemoteLocked = isRemoteLocked;
    this.sendQueue = [];
    this.urgent = false;
    this.sending = false;
    this.offset = 0;
    this.stopped = true;
    this.controller = null;
    this.me = null;
    this.errors = 0;
    this.rate = new Map();
    this.pollPromise = null;
  }

  get api() {
    return `${API}${this.token}`;
  }

  fullStatus(state = this.engine.getState()) {
    const outsideKnown = state.outside !== null && state.outside !== undefined
      && Number.isFinite(Number(state.outside));
    const text = `${statusText(state)}\n🌡 Улица: `
      + (outsideKnown ? `${fmtTemp(state.outside)} °C` : "нет данных");
    const battery = this.getBattery();
    if (!battery) return text;
    const warn = batteryWarnings(battery)
      .map((w) => `⚠️ ${w.text}`)
      .join("\n");
    return `${text}\n\n${batteryLine(battery)}${warn ? `\n${warn}` : ""}`;
  }

  async start() {
    if (this.pollPromise) return;
    this.stopped = false;
    this.onStatus("connecting", "");
    try {
      this.me = await verifyBot(this.token, this.username, this.fetchImpl);
    } catch (err) {
      this.onStatus("error", err.message);
      throw err;
    }
    this.onLog?.(`Бот @${this.me.username} проверен`);
    try {
      await this.skipBacklog();
    } catch (err) {
      const detail = this.friendlyError(err);
      const wrapped = new BotError(detail);
      wrapped.kind = err.kind;
      this.onStatus("error", detail);
      throw wrapped;
    }
    this.onStatus("online", this.me.username);
    this.pollPromise = this.pollLoop();
  }

  async skipBacklog() {
    const res = await this.fetchImpl(`${this.api}/getUpdates?limit=100&timeout=0`, {});
    let data;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!data || !data.ok) {
      const detail = (data && data.description) || "Telegram не отдал обновления";
      const err = new BotError(detail);
      err.kind = data && data.error_code === 409 ? "conflict" : "telegram";
      throw err;
    }
    const updates = data.result || [];
    for (const update of updates) {
      const msg = update.message;
      if (!msg || (msg.chat && msg.chat.type !== "private")) continue;
      if (this.access.isPaired(msg.chat.id)) continue;
      const text = (msg.text || "").trim();
      if (text.startsWith("/")) continue;
      const digits = text.replace(/\D/g, "");
      if (digits.length !== 6 || !this.access.pairingActive()) continue;
      try {
        await this.handleUpdate(update);
      } catch (err) {
        this.onLog?.(`Ошибка привязки: ${err.message}`);
      }
    }
    if (updates.length) {
      this.offset = Math.max(this.offset, updates[updates.length - 1].update_id + 1);
    }
  }

  async stop({ silent = false } = {}) {
    this.stopped = true;
    if (this.controller) this.controller.abort();
    this.controller = null;
    this.pollPromise = null;
    this.me = null;
    if (!silent) this.onStatus("off", "");
  }

  async pollLoop() {
    while (!this.stopped) {
      this.controller = new AbortController();
      try {
        const params = new URLSearchParams({
          timeout: "20",
          offset: String(this.offset),
          allowed_updates: JSON.stringify(["message", "callback_query"]),
        });
        const res = await this.fetchImpl(`${this.api}/getUpdates?${params}`, {
          signal: this.controller.signal,
        });
        const data = await res.json();
        if (!data.ok) throw new BotError(data.description || "Telegram вернул ошибку");
        this.errors = 0;
        if (this.onStatus) this.onStatus("online", this.me?.username || this.username);
        for (const update of data.result || []) {
          this.offset = Math.max(this.offset, update.update_id + 1);
          try {
            await this.handleUpdate(update);
          } catch (err) {
            this.onLog?.(`Ошибка обработки: ${err.message}`);
          }
        }
      } catch (err) {
        if (this.stopped || err.name === "AbortError") break;
        this.errors += 1;
        this.onStatus("error", this.friendlyError(err));
        await sleep(Math.min(15000, 2000 * this.errors));
      }
    }
  }

  friendlyError(err) {
    const text = String(err && err.message ? err.message : err).toLowerCase();
    if (text.includes("unauthorized") || text.includes("not found")) return "Telegram отозвал токен — подключите заново.";
    if (text.includes("conflict") || text.includes("terminated") || text.includes("already")) {
      return "Этот бот уже запущен на другом устройстве. Остановите его (например, настольное приложение) или возьмите отдельного бота.";
    }
    if (text.includes("network") || text.includes("fetch") || text.includes("failed") || text.includes("load")) {
      return "Нет связи с Telegram. Проверьте интернет или VPN.";
    }
    return "Ошибка Telegram. Повторяем…";
  }

  async fetchJson(method, payload) {
    // form-urlencoded — «простой» CORS-запрос без preflight:
    // Telegram отвечает на OPTIONS 501, поэтому JSON-запрос из браузера был бы заблокирован.
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(payload || {})) {
      if (value === undefined || value === null) continue;
      body.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    }
    const res = await this.fetchImpl(`${this.api}/${method}`, { method: "POST", body, json: payload });
    const data = await res.json();
    if (!data || data.ok === false) {
      const err = new BotError((data && data.description) || "Telegram вернул ошибку");
      err.code = data && data.error_code;
      err.retryAfter = data && data.parameters && data.parameters.retry_after;
      throw err;
    }
    return data;
  }

  send(chatId, text, extra = {}) {
    return new Promise((resolve) => {
      this.sendQueue.push({ chatId, text, extra, resolve });
      this.pumpSendQueue();
    });
  }

  async pumpSendQueue() {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.sendQueue.length) {
        const job = this.sendQueue.shift();
        await this.deliverSend(job);
        job.resolve?.();
        if (!this.urgent) await sleep(1100);
      }
    } finally {
      this.sending = false;
    }
  }

  // В фоне таймеры WebView замирают — сливаем очередь без паузы.
  flushQueue() {
    this.urgent = true;
    this.pumpSendQueue();
  }

  async deliverSend(job) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.fetchJson("sendMessage", { chat_id: job.chatId, text: job.text, ...job.extra });
        return;
      } catch (err) {
        if (err.code === 429) {
          await sleep(Math.min(10, Number(err.retryAfter) || 1) * 1000);
          continue;
        }
        if (attempt < 2) {
          await sleep(900);
          continue;
        }
        this.onLog?.(`sendMessage: ${err.message}`);
      }
    }
  }

  async handleUpdate(update) {
    const msg = update.message;
    const cb = update.callback_query;
    if (msg) return this.handleMessage(msg);
    if (cb) return this.handleCallback(cb);
  }

  isAllowed(chatId) {
    return this.access.isPaired(chatId);
  }

  rateAllowed(chatId) {
    const now = Date.now();
    const arr = (this.rate.get(chatId) || []).filter((t) => now - t < 60000);
    if (arr.length >= 20) {
      this.rate.set(chatId, arr);
      return false;
    }
    arr.push(now);
    this.rate.set(chatId, arr);
    return true;
  }

  async handleMessage(msg) {
    const chat = msg.chat || {};
    const text = (msg.text || "").trim();
    if (chat.type !== "private") {
      await this.send(chat.id, "Бот управляет личным автомобилем и работает только в личных сообщениях.");
      return;
    }
    if (this.isAllowed(chat.id)) {
      if (!this.rateAllowed(chat.id)) {
        await this.send(chat.id, "Слишком много команд. Подождите минуту.");
        return;
      }
      const digits = text.replace(/\D/g, "");
      if (digits.length === 6 && !text.startsWith("/")) {
        await this.send(
          chat.id,
          "✅ Этот чат уже привязан — код больше не нужен. Управляйте климатом командами или из приложения.\n" +
            "Код нужен только для другого чата: создайте его в приложении → Настройки → Telegram."
        );
        return;
      }
      return this.handleCommand(chat, text);
    }
    if (!text.startsWith("/")) {
      return this.tryPair(chat, text);
    }
    const command = text.split(/\s|@/)[0];
    if (command === "/start" || command === "/help") {
      await this.send(
        chat.id,
        "🚗 Butler — климат автомобиля\n\n" +
          "Чтобы привязать этот чат, откройте приложение Butler → Настройки → Telegram и введите код из шести цифр.\n\n" +
          (this.access.pairingActive()
            ? "Код действует 10 минут."
            : "Код не активен — создайте новый в приложении.")
      );
      return;
    }
    await this.send(chat.id, "🔒 Этот чат не привязан к автомобилю. Введите код из приложения.");
  }

  async tryPair(chat, text) {
    const digits = text.replace(/\D/g, "");
    if (digits.length !== 6) {
      await this.send(chat.id, "🔒 Введите код из приложения (6 цифр) или откройте /start.");
      return;
    }
    if (this.access.verifyPairing(digits)) {
      const entry = this.access.addChat(chat);
      this.onChats?.();
      await this.send(
        chat.id,
        `✅ Чат привязан${chat.username ? " @" + chat.username : ""}. Теперь можно управлять климатом.\n\n` +
          this.fullStatus(),
        { reply_markup: keyboard(this.engine.getState()) }
      );
      this.onLog?.(`Привязан чат ${chat.id}`);
      return;
    }
    await this.send(chat.id, "❌ Код неверный или истёк. Создайте новый в приложении Butler.");
  }

  async handleCommand(chat, text) {
    const state = this.engine.getState();
    const [rawCmd, ...args] = text.split(/\s+/);
    const cmd = rawCmd.split("@")[0].toLowerCase();
    const arg = args.join(" ").trim();
    const readOnly = ["/start", "/help", "/status", "/version", "/battery", "/device", "/schedule"];
    if (this.isRemoteLocked() && !readOnly.includes(cmd)) {
      await this.send(chat.id, "🔒 Удалённое управление отключено: машина в движении. Включится после следующего запуска.");
      return;
    }

    switch (cmd) {
      case "/start":
      case "/help":
        await this.send(chat.id, `${this.fullStatus(state)}\n\n${COMMANDS}`, { reply_markup: keyboard(state) });
        return;
      case "/status":
        await this.send(chat.id, this.fullStatus(state), { reply_markup: keyboard(state) });
        return;
      case "/version":
        await this.send(chat.id, `Butler ${APP_VERSION} · сборка ${BUILD_CODE} · ${BUILD_DATE}`);
        return;
      case "/startcar": {
        if (!this.device || !this.device.start) {
          await this.send(chat.id, "Модуль запуска не настроен: Настройки → Модуль запуска.");
          return;
        }
        const ok = await this.device.start({ silent: true });
        await this.send(chat.id, ok ? "🚗 Команда запуска отправлена модулю." : "⚠️ Модуль не ответил — проверьте связь.");
        return;
      }
      case "/stopcar": {
        if (!this.device || !this.device.stop) {
          await this.send(chat.id, "Модуль остановки не настроен: Настройки → Модуль запуска.");
          return;
        }
        const ok = await this.device.stop({ silent: true });
        await this.send(chat.id, ok ? "🛑 Команда остановки отправлена модулю." : "⚠️ Модуль не ответил — проверьте связь.");
        return;
      }
      case "/device": {
        if (!this.device || !this.device.status) {
          await this.send(chat.id, "Статус модуля не настроен: Настройки → Модуль запуска → URL статуса.");
          return;
        }
        const r = await this.device.status();
        if (!r || !r.ok) {
          await this.send(chat.id, `⚠️ Модуль не ответил: ${(r && (r.status || r.error)) || "ошибка"}`);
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
        if (d.climate !== undefined) bits.push(`Климат: ${d.climate}`);
        await this.send(chat.id, bits.length ? `📡 Модуль: ${bits.join(" · ")}` : `📡 Модуль на связи (HTTP ${r.status}).`);
        return;
      }
      case "/schedule": {
        const list = this.schedules() || [];
        const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
        const lines = list.map(
          (s, i) =>
            `${i + 1}. ${s.time} · ${s.mode === "heat" ? "прогрев" : s.mode === "cool" ? "охлаждение" : "запуск"} · ${s.days.map((d) => days[d - 1]).filter(Boolean).join(" ") || "—"} · ${s.on ? "вкл" : "выкл"}`
        );
        await this.send(chat.id, `Расписание:\n${lines.join("\n")}`);
        return;
      }
      case "/battery": {
        const battery = this.getBattery();
        if (!battery) {
          await this.send(chat.id, "Данные о батареях недоступны: источник не настроен.");
          return;
        }
        const warn = batteryWarnings(battery).map((w) => `⚠️ ${w.text}`).join("\n");
        await this.send(chat.id, batteryLine(battery) + (warn ? `\n${warn}` : ""));
        return;
      }
      case "/on":
        return this.applyAndReply(chat, "power_on", null);
      case "/off":
        return this.applyAndReply(chat, "power_off", null);
      case "/temp": {
        if (!arg) {
          await this.send(chat.id, `Сейчас цель ${fmtTemp(state.target)} °C. Задайте 16…30 или шаг: /temp +0.5`, {
            reply_markup: keyboard(state),
          });
          return;
        }
        const value = parseTempArg(arg, state.target);
        if (value === null) {
          await this.send(chat.id, "Не понял температуру. Пример: /temp 22.5 или /temp -1");
          return;
        }
        return this.applyAndReply(chat, "set_target", value);
      }
      case "/fan": {
        if (!arg) {
          await this.send(chat.id, `Обдув ${state.fan}/${MAX_FAN}. Задайте 0…5 или /fan +1`, {
            reply_markup: keyboard(state),
          });
          return;
        }
        const value = parseLevelArg(arg, state.fan, 0, MAX_FAN);
        if (value === null) {
          await this.send(chat.id, "Обдув: число 0…5, например /fan 3");
          return;
        }
        return this.applyAndReply(chat, "set_fan", value);
      }
      case "/seat": {
        if (!arg) {
          await this.send(chat.id, `Подогрев ${state.seat}/${MAX_SEAT}. Задайте 0…3 или /seat +1`, {
            reply_markup: keyboard(state),
          });
          return;
        }
        const value = parseLevelArg(arg, state.seat, 0, MAX_SEAT);
        if (value === null) {
          await this.send(chat.id, "Подогрев: число 0…3, например /seat 2");
          return;
        }
        return this.applyAndReply(chat, "set_seat", value);
      }
      case "/vent":
      case "/cool": {
        if (!arg) {
          await this.send(chat.id, `Вентиляция ${state.vent}/${MAX_VENT}. Задайте 0…3 или /vent +1`, {
            reply_markup: keyboard(state),
          });
          return;
        }
        const value = parseLevelArg(arg, state.vent, 0, MAX_VENT);
        if (value === null) {
          await this.send(chat.id, "Вентиляция: число 0…3, например /vent 2");
          return;
        }
        return this.applyAndReply(chat, "set_vent", value);
      }
      case "/flow": {
        if (!arg) {
          await this.send(
            chat.id,
            "Куда дуть:\n• /flow лицо\n• /flow ноги\n• /flow стекло — лобовое\n• /flow ноги+стекло — ноги и стекло\n• /flow лицо+ноги",
            { reply_markup: keyboard(state) }
          );
          return;
        }
        const mode = parseFlow(arg);
        if (!mode) {
          await this.send(chat.id, "Не понял направление. Пример: /flow ноги или /flow лицо+ноги");
          return;
        }
        return this.applyAndReply(chat, "set_airflow", mode);
      }
      case "/auto": {
        if (!arg) {
          await this.send(chat.id, `Авто-обдув: ${state.auto ? "включён" : "выключен"}. /auto on или /auto off`);
          return;
        }
        const on = ["on", "вкл", "1", "true"].includes(arg.toLowerCase());
        const off = ["off", "выкл", "0", "false"].includes(arg.toLowerCase());
        if (!on && !off) {
          await this.send(chat.id, "Используйте /auto on или /auto off");
          return;
        }
        return this.applyAndReply(chat, "set_auto", on);
      }
      default:
        await this.send(chat.id, COMMANDS);
    }
  }

  async applyAndReply(chat, kind, value) {
    try {
      const { state, note } = this.engine.apply(kind, value, { silent: true });
      await this.send(chat.id, this.fullStatus(state), { reply_markup: keyboard(state) });
      if (note) this.onNotice?.(note);
    } catch (err) {
      await this.send(chat.id, err.message || "Не получилось");
    }
  }

  async handleCallback(cb) {
    if (this.isRemoteLocked()) {
      await this.fetchJson("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: "🔒 Удалённое управление отключено: машина в движении.",
        show_alert: true,
      });
      return;
    }
    const chat = (cb.message && cb.message.chat) || {};
    if (!this.isAllowed(chat.id)) {
      await this.fetchJson("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: "Нет доступа: привяжите чат в приложении.",
        show_alert: true,
      });
      return;
    }
    if (!this.rateAllowed(chat.id)) {
      await this.fetchJson("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: "Слишком часто. Подождите минуту.",
        show_alert: true,
      });
      return;
    }
    const data = cb.data || "";
    const state = this.engine.getState();
    let answer = "Готово";
    try {
      if (data === "st") {
        answer = "Обновлено";
      } else if (data === "p:1") {
        this.engine.apply("power_on", null, { silent: true });
        answer = "Климат включён";
      } else if (data === "p:0") {
        this.engine.apply("power_off", null, { silent: true });
        answer = "Климат выключен";
      } else if (data.startsWith("t:")) {
        this.engine.apply("step_target", Number(data.slice(2)), { silent: true });
        answer = `Цель ${fmtTemp(this.engine.getState().target)} °C`;
      } else if (data.startsWith("f:")) {
        this.engine.apply("set_fan", Math.max(0, Math.min(MAX_FAN, state.fan + Number(data.slice(2)))), { silent: true });
        answer = `Обдув ${this.engine.getState().fan}/${MAX_FAN}`;
      } else if (data.startsWith("s:")) {
        this.engine.apply("set_seat", Math.max(0, Math.min(MAX_SEAT, state.seat + Number(data.slice(2)))), { silent: true });
        answer = `Подогрев ${this.engine.getState().seat}/${MAX_SEAT}`;
      } else if (data.startsWith("v:")) {
        this.engine.apply("set_vent", Math.max(0, Math.min(MAX_VENT, state.vent + Number(data.slice(2)))), { silent: true });
        answer = `Вентиляция ${this.engine.getState().vent}/${MAX_VENT}`;
      } else if (data === "fl:next") {
        const ids = AIRFLOWS.map((a) => a.id);
        const next = ids[(ids.indexOf(state.airflow) + 1) % ids.length];
        this.engine.apply("set_airflow", next, { silent: true });
        answer = AIRFLOW_LABEL[next];
      } else if (data.startsWith("a:")) {
        this.engine.apply("set_auto", data === "a:1", { silent: true });
        answer = data === "a:1" ? "Авто-обдув включён" : "Авто-обдув выключен";
      }
    } catch (err) {
      await this.fetchJson("answerCallbackQuery", {
        callback_query_id: cb.id,
        text: err.message || "Не получилось",
        show_alert: true,
      });
      return;
    }
    await this.fetchJson("answerCallbackQuery", { callback_query_id: cb.id, text: answer });
    const after = this.engine.getState();
    await this.fetchJson("editMessageText", {
      chat_id: chat.id,
      message_id: cb.message.message_id,
      text: this.fullStatus(after),
      reply_markup: keyboard(after),
    }).catch(() => null);
  }

  notify(text) {
    for (const chat of this.access.chats()) {
      this.send(chat.id, text);
    }
  }
}

export { applyCommand, MAX_TARGET, MIN_TARGET };
