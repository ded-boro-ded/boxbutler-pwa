/**
 * Telegram-релей: управление машиной, когда телефон не в сети модуля.
 *
 * Приложение пишет команды ботом BoxButler в приватный канал или в выбранную тему
 * группы с темами (Bot API sendMessage), а бот машины читает channel_post /
 * message и управляет машиной. Здесь только чистые функции маппинга и тонкий
 * клиент Bot API без DOM, чтобы их можно было проверить в Node
 * (`node --test mobile/test/tgrelay.test.mjs`).
 *
 * Токен бота BoxButler нигде не логируется и не попадает в сообщения об ошибках.
 */

import { fmtTemp } from "./climate.js";
import { CHARGE_MAX_AT, CHARGE_MIN_AT } from "./charging.js";

export const TG_RELAY_API = "https://api.telegram.org/bot";
export const TG_RELAY_FILE_API = "https://api.telegram.org/file/bot";
export const TG_RELAY_TIMEOUT_MS = 12000;

/** Направление обдува BoxButler → flow бота машины. */
export const AIRFLOW_TO_FLOW = Object.freeze({
  face: 10,
  face_feet: 20,
  feet: 30,
  feet_glass: 40,
  glass: 50,
});

/** Обдув BoxButler 0…8 → обдув модуля 1…8 (0 становится 1). */
export function fanToModule(fan) {
  const n = Number(fan);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(8, Math.round(n)));
}

export function flowForAirflow(airflow) {
  return AIRFLOW_TO_FLOW[airflow] || AIRFLOW_TO_FLOW.face_feet;
}

/** Команды кнопок «Модуль запуска» в режиме релея. */
export const RELAY_START_COMMAND = "/relay";
export const RELAY_STOP_COMMAND = "/off";
export const RELAY_STATUS_COMMAND = "/status";
export const RELAY_SCREEN_COMMAND = "/screen";
export const RELAY_TRIPS_COMMAND = "/trips";
export const RELAY_CHARGES_COMMAND = "/charges";

/** Бот машины по умолчанию (username без @). */

export const RELAY_TOKEN_EMPTY = "Не задан токен бота BoxButler.";
export const RELAY_TOKEN_INVALID = "Токен бота BoxButler выглядит неверно: нужен формат 123456789:AA…";
export const RELAY_CHAT_EMPTY = "Не задан ID канала/группы.";
export const RELAY_CHAT_INVALID =
  "ID канала/группы должен быть отрицательным числом (пример: -1001234567890).";
export const RELAY_THREAD_INVALID = "ID темы указан неверно: нужно положительное число (например 42).";
export const RELAY_BOT_INVALID = "Укажите username бота машины (например my_car_bot).";
export const RELAY_TARGET_EMPTY_HINT =
  "Цели не найдены. Для канала: добавьте бота BoxButler и бота машины в приватный канал " +
  "(обоих — администраторами), напишите там что-нибудь и нажмите «Найти канал/тему» ещё раз. " +
  "Для группы с темами: добавьте обоих в группу, сделайте бота BoxButler администратором " +
  "(или выключите ему Group Privacy), включите Bot-to-Bot Communication Mode у бота машины, " +
  "напишите в нужной теме и повторите.";

const RELAY_STATUS_FLOW = Object.freeze({
  "лицо": "face",
  "лицо + ноги": "face_feet",
  "лицо+ноги": "face_feet",
  "ноги": "feet",
  "ноги + стекло": "feet_glass",
  "ноги+стекло": "feet_glass",
  "стекло + лицо": "feet_glass",
  "стекло+лицо": "feet_glass",
  "лицо + стекло": "feet_glass",
  "лицо+стекло": "feet_glass",
  "лобовое": "glass",
  "стекло": "glass",
});

function parseStatusNumber(value) {
  const n = Number(String(value ?? "").replace(",", ".").replace(/[^\d+.-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function parseStatusDuration(value) {
  const text = String(value ?? "").toLowerCase();
  const hours = text.match(/(\d+)\s*ч/);
  const minutes = text.match(/(\d+)\s*мин/);
  if (!hours && !minutes) return null;
  return (hours ? Number(hours[1]) : 0) * 60 + (minutes ? Number(minutes[1]) : 0);
}

const RELAY_MONTHS_RU = Object.freeze({
  январь: 1,
  февраль: 2,
  март: 3,
  апрель: 4,
  май: 5,
  июнь: 6,
  июль: 7,
  август: 8,
  сентябрь: 9,
  октябрь: 10,
  ноябрь: 11,
  декабрь: 12,
});

function parseStatusLocation(latText, lonText) {
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/**
 * Напряжение низковольтной АКБ 12 В из строки «АКБ 12 В: 12.45 В».
 * Это не заряд тяговой батареи (поле battery, %). Допускаем запятую как
 * десятичный разделитель и только правдоподобные значения 5…18 В.
 */
function parseBatt12Line(line) {
  const m = String(line ?? "").match(
    /^АКБ\s*12\s*В(?:\s*\(сохранено\))?:\s*(-?\d+(?:[.,]\d+)?)\s*В?\s*$/i
  );
  if (!m) return null;
  const volts = Number(m[1].replace(",", "."));
  if (!Number.isFinite(volts) || volts < 5 || volts > 18) return null;
  return volts;
}

/**
 * Одометр из строки «Пробег: 20868 км». Пробелы и неразрывные пробелы
 * допускаем как разделители тысяч. Отрицательные и слишком большие значения
 * считаем мусором.
 */
function parseOdometerLine(line) {
  const m = String(line ?? "").match(/^Пробег:\s*(\d[\d\s\u00a0]*)\s*км\s*$/i);
  if (!m) return null;
  const km = Number(m[1].replace(/[\s\u00a0]/g, ""));
  if (!Number.isSafeInteger(km) || km < 0 || km > 9999999) return null;
  return km;
}

/** Признак стоянки из строки «Стоянка: да» / «Стоянка: нет». */
function parseParkedLine(line) {
  const m = String(line ?? "").match(/^Стоянка:\s*(да|нет)\s*$/i);
  if (!m) return null;
  return m[1].toLowerCase() === "да";
}

/**
 * Разбор текста /status от бота машины.
 *
 * Бот машины присылает человекочитаемый текст:
 *   Климат: нагрев, осталось 15 мин
 *   В салоне: 18.6 °C
 *   На улице: 8 °C
 *   Цель: 24 °C
 *   Обдув: 5
 *   Поток: лицо+ноги
 *   Сиденье: подогрев 1
 *   AUTO климата: вкл
 * Если связи с ГУ нет — «Связи с приложением нет: …».
 *
 * Возвращает { kind: "status", connected, power, cabin, outside, target, fan,
 * airflow, seat, vent, auto } или { kind: "no-link", connected: false },
 * для чужих сообщений — null.
 */
export function parseRelayStatusText(text) {
  const raw = String(text ?? "").replace(/\r/g, "");
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  if (/^Связи с приложением нет/i.test(lines[0])) {
    const out = { kind: "no-link", connected: false };
    for (const line of lines.slice(1)) {
      let m = line.match(/^Цель(?:\s*\(сохранено\))?:\s*(.+?)\s*°C/i);
      if (m) {
        out.target = parseStatusNumber(m[1]);
        continue;
      }
      m = line.match(/^Заряд батареи:\s*(\d+)\s*%/i);
      if (m) {
        out.battery = Math.max(0, Math.min(100, Number(m[1])));
        continue;
      }
      const batt12 = parseBatt12Line(line);
      if (batt12 !== null) {
        out.batt12 = batt12;
        continue;
      }
      const odo = parseOdometerLine(line);
      if (odo !== null) {
        out.odo = odo;
        continue;
      }
      m = line.match(/^Место:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
      if (m) {
        const location = parseStatusLocation(m[1], m[2]);
        if (location) out.location = location;
      }
    }
    return out;
  }
  if (!/^Климат:/i.test(lines[0])) return null;

  const head = lines[0].replace(/^Климат:\s*/i, "").trim();
  let power = true;
  if (/^(выключен|выключается|ошибка)/i.test(head)) power = false;

  const out = {
    kind: "status",
    connected: true,
    power,
    cabin: null,
    outside: null,
    target: null,
    fan: null,
    airflow: null,
    seat: null,
    vent: null,
    auto: null,
    battery: null,
    batt12: null,
    odo: null,
    parked: null,
  };

  for (const line of lines.slice(1)) {
    let m = line.match(/^В салоне:\s*(.+?)\s*°C/i);
    if (m) {
      out.cabin = parseStatusNumber(m[1]);
      continue;
    }
    m = line.match(/^На улице:\s*(.+?)\s*°C/i);
    if (m) {
      out.outside = parseStatusNumber(m[1]);
      continue;
    }
    m = line.match(/^Цель:\s*(.+?)\s*°C/i);
    if (m) {
      out.target = parseStatusNumber(m[1]);
      continue;
    }
    m = line.match(/^Обдув:\s*(\d+)/i);
    if (m) {
      out.fan = Number(m[1]);
      continue;
    }
    m = line.match(/^Поток:\s*(.+)$/i);
    if (m) {
      out.airflow = RELAY_STATUS_FLOW[String(m[1]).trim().toLowerCase()] || null;
      continue;
    }
    m = line.match(/^Сиденье:\s*(.+)$/i);
    if (m) {
      const seat = String(m[1]).trim().toLowerCase();
      const heat = seat.match(/^подогрев\s+(\d+)/);
      const vent = seat.match(/^вентиляция\s+(\d+)/);
      if (heat) {
        out.seat = Math.max(0, Math.min(3, Number(heat[1])));
        out.vent = 0;
      } else if (vent) {
        out.vent = Math.max(0, Math.min(3, Number(vent[1])));
        out.seat = 0;
      } else {
        out.seat = 0;
        out.vent = 0;
      }
      continue;
    }
    m = line.match(/^AUTO климата:\s*(.+)$/i);
    if (m) {
      out.auto = /^(вкл|on|true|да)/i.test(m[1].trim());
      continue;
    }
    m = line.match(/^Заряд батареи:\s*(\d+)\s*%/i);
    if (m) {
      out.battery = Math.max(0, Math.min(100, Number(m[1])));
      continue;
    }
    const batt12 = parseBatt12Line(line);
    if (batt12 !== null) {
      out.batt12 = batt12;
      continue;
    }
    const odo = parseOdometerLine(line);
    if (odo !== null) {
      out.odo = odo;
      continue;
    }
    const parked = parseParkedLine(line);
    if (parked !== null) {
      out.parked = parked;
      continue;
    }
    m = line.match(/^Место:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
    if (m) {
      const location = parseStatusLocation(m[1], m[2]);
      if (location) out.location = location;
    }
  }

  if (!out.power) {
    out.fan = 0;
    out.seat = 0;
    out.vent = 0;
  }
  return out;
}

/**
 * Разбор ответа бота на /temp.
 *
 * ESP присылает показания своего датчика даже при спящем ГУ:
 *   В салоне: 22,7 °C
 *   Цель: 24 °C
 *   Связи с приложением нет: …
 *
 * Возвращает { kind: "esp-temp", temperature, target, noLink }.
 */
export function parseRelayTempText(text) {
  const raw = String(text ?? "").replace(/\r/g, "");
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const first = lines[0].match(/^В салоне:\s*(.+?)\s*°C/i);
  if (!first) return null;
  const out = {
    kind: "esp-temp",
    temperature: parseStatusNumber(first[1]),
    target: null,
    noLink: /Связи с приложением нет/i.test(raw),
  };
  for (const line of lines.slice(1)) {
    const target = line.match(/^Цель:\s*(.+?)\s*°C/i);
    if (target) out.target = parseStatusNumber(target[1]);
  }
  return out;
}

/**
 * Разбор ответа /trips от бота машины.
 *
 * ГУ присылает человекочитаемый месячный отчёт:
 *   📊 Поездки за декабрь 2026
 *   Итого: 123,4 км · 5 ч 45 мин · 12 поездок
 *   01.12: 12,3 км · 34 мин · 2
 * Возвращает { kind: "trips", monthKey, monthLabel, km, minutes, trips, days }
 * или { kind: "trips-error", message }; чужие сообщения — null.
 */
export function parseRelayTripsText(text) {
  const raw = String(text ?? "").replace(/\r/g, "");
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  if (/^Статистика поездок недоступна/i.test(lines[0])) {
    return { kind: "trips-error", message: lines[0] };
  }

  const head = lines[0].match(
    /^(?:📊\s*)?Поездки за\s+([А-Яа-яЁё]+)\s+(\d{4})\s*$/i
  );
  if (!head) return null;
  const monthNumber = RELAY_MONTHS_RU[head[1].toLowerCase()];
  if (!monthNumber) return null;
  const monthKey = `${head[2]}-${String(monthNumber).padStart(2, "0")}`;
  const monthLabel = `${head[1].toLowerCase()} ${head[2]}`;

  let total = null;
  let sourceAt = 0;
  let stale = false;
  const days = [];
  for (const line of lines.slice(1)) {
    let m = line.match(/^Данные на\s+(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})$/i);
    if (m) {
      const at = new Date(
        Number(m[3]),
        Number(m[2]) - 1,
        Number(m[1]),
        Number(m[4]),
        Number(m[5])
      ).getTime();
      if (Number.isFinite(at)) sourceAt = at;
      continue;
    }
    if (/показаны последние|ГУ не в сети/i.test(line)) {
      stale = true;
      continue;
    }
    m = line.match(
      /^Итого:\s*([\d.,]+)\s*км\s*[·•]\s*(.+?)\s*[·•]\s*(\d+)\s+поезд/i
    );
    if (m) {
      const km = parseStatusNumber(m[1]);
      const minutes = parseStatusDuration(m[2]);
      if (km !== null && minutes !== null) {
        total = { km, minutes, trips: Number(m[3]) };
      }
      continue;
    }
    m = line.match(
      /^(\d{2})\.(\d{2}):\s*([\d.,]+)\s*км\s*[·•]\s*(.+?)\s*[·•]\s*(\d+)\s*$/
    );
    if (!m) continue;
    const day = Number(m[1]);
    const month = Number(m[2]);
    const km = parseStatusNumber(m[3]);
    const minutes = parseStatusDuration(m[4]);
    const trips = Number(m[5]);
    if (
      !Number.isFinite(day) ||
      month !== monthNumber ||
      km === null ||
      minutes === null ||
      !Number.isFinite(trips)
    ) {
      continue;
    }
    days.push({
      date: `${head[2]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      day,
      km,
      minutes,
      trips,
    });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  const sumKm = days.reduce((sum, day) => sum + day.km, 0);
  const sumMinutes = days.reduce((sum, day) => sum + day.minutes, 0);
  const sumTrips = days.reduce((sum, day) => sum + day.trips, 0);
  return {
    kind: "trips",
    monthKey,
    monthLabel,
    km: total ? total.km : sumKm,
    minutes: total ? total.minutes : sumMinutes,
    trips: total ? total.trips : sumTrips,
    sourceAt,
    stale,
    days,
  };
}
const RELAY_CHARGES_HEADER =
  /^🔋\s*Зарядки ВВ-батареи\s*·\s*стр\.\s*(\d+)\s*\/\s*(\d+)\s*$/;
const RELAY_CHARGES_ERROR = /^История зарядок недоступна/i;

function relayChargesInt(value) {
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Похоже ли сообщение на ответ /charges (целый или битый).
 * Нужно, чтобы не засчитать повреждённую страницу за чужой текст и не ждать
 * таймаут синка.
 */
export function looksLikeRelayChargesText(text) {
  const first = String(text ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (!first) return false;
  return RELAY_CHARGES_ERROR.test(first) || /^🔋\s*Зарядки ВВ-батареи/.test(first);
}

/**
 * Разбор ответа ГУ на /charges (протокол v1, страница истории зарядок).
 *
 *   🔋 Зарядки ВВ-батареи · стр. 1/3
 *   v1
 *   page=1
 *   pages=3
 *   total=67
 *   since=1797780000000
 *   1797786050000|1797789050000|40|82|20868|0
 *   1797780000000|0|40|54|20868|1797780300000
 *
 * Строка записи: startedAt|endedAt|startSoc|endSoc|odo|maxAt.
 * endedAt=0 — активная зарядка (maxAt >= startedAt), у завершённой maxAt=0.
 * odo `-` — неизвестен. Записи строго по startedAt по убыванию.
 *
 * Возвращает { kind: "charges", page, pages, total, since, entries }.
 * Для «История зарядок недоступна…» — { kind: "charges-error", message }.
 * Чужие сообщения и страницы с нарушенным форматом — null (целиком, без
 * частичного результата).
 */
export function parseRelayChargesText(text) {
  const raw = String(text ?? "").replace(/\r/g, "");
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  if (RELAY_CHARGES_ERROR.test(lines[0])) {
    return { kind: "charges-error", message: lines[0] };
  }

  const head = lines[0].match(RELAY_CHARGES_HEADER);
  if (!head) return null;
  if (lines.length < 6 || lines[1] !== "v1") return null;
  const pageMatch = lines[2].match(/^page=(\d+)$/);
  const pagesMatch = lines[3].match(/^pages=(\d+)$/);
  const totalMatch = lines[4].match(/^total=(\d+)$/);
  const sinceMatch = lines[5].match(/^since=(\d+)$/);
  if (!pageMatch || !pagesMatch || !totalMatch || !sinceMatch) return null;

  const page = relayChargesInt(pageMatch[1]);
  const pages = relayChargesInt(pagesMatch[1]);
  const total = relayChargesInt(totalMatch[1]);
  const since = relayChargesInt(sinceMatch[1]);
  if (page === null || pages === null || total === null || since === null) return null;
  if (pages < 1 || pages > 999) return null;
  if (page < 1 || page > pages) return null;
  // Номер страницы в заголовке и в мете должен совпадать.
  if (page !== Number(head[1]) || pages !== Number(head[2])) return null;
  if (since !== 0 && (since < CHARGE_MIN_AT || since > CHARGE_MAX_AT)) return null;

  const entries = [];
  let previousStartedAt = null;
  for (const line of lines.slice(6)) {
    const parts = line.split("|");
    if (parts.length !== 6) return null;
    const startedAt = relayChargesInt(parts[0]);
    const endedAt = relayChargesInt(parts[1]);
    const startSoc = relayChargesInt(parts[2]);
    const endSoc = relayChargesInt(parts[3]);
    const maxAt = relayChargesInt(parts[5]);
    if (
      startedAt === null || endedAt === null || startSoc === null ||
      endSoc === null || maxAt === null
    ) return null;
    if (startedAt < CHARGE_MIN_AT || startedAt > CHARGE_MAX_AT) return null;
    if (startSoc < 1 || startSoc > 100 || endSoc < 1 || endSoc > 100) return null;
    if (endSoc < startSoc) return null;

    let odo = null;
    if (parts[4] !== "-") {
      odo = relayChargesInt(parts[4]);
      if (odo === null) return null;
    }

    if (endedAt === 0) {
      // Активная: maxAt — время последнего роста SOC.
      if (maxAt < startedAt || maxAt > CHARGE_MAX_AT) return null;
      if (maxAt < CHARGE_MIN_AT) return null;
    } else {
      if (endedAt < startedAt || endedAt > CHARGE_MAX_AT) return null;
      if (maxAt !== 0) return null;
    }

    // Новые сверху; одинаковый startedAt сделал бы неоднозначный id gu-<startedAt>.
    if (previousStartedAt !== null && startedAt >= previousStartedAt) return null;
    previousStartedAt = startedAt;
    entries.push({ startedAt, endedAt, startSoc, endSoc, odo, maxAt });
  }
  if (entries.length > total) return null;

  return { kind: "charges", page, pages, total, since, entries };
}

/** Старое имя подсказки (для совместимости). */
export const RELAY_CHANNEL_EMPTY_HINT = RELAY_TARGET_EMPTY_HINT;

export class TgRelayError extends Error {
  constructor(message, kind = "network", status = 0) {
    super(message);
    this.name = "TgRelayError";
    this.kind = kind;
    this.status = status;
  }
}

function clampNumber(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function roundHalf(value) {
  return Math.round(value * 2) / 2;
}

function intInRange(value, low, high) {
  const n = Number(value);
  if (!Number.isFinite(n)) return low;
  return clampNumber(Math.round(n), low, high);
}

function firstFinite(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function cleanTarget(value) {
  const n = firstFinite(value, 22);
  return clampNumber(roundHalf(n), 16, 30);
}

/** Проверка формата токена бота BoxButler (тот же, что в bot.js, но без импорта UI-модуля). */
export function relayTokenLooksValid(token) {
  return /^\d{5,12}:[A-Za-z0-9_-]{25,}$/.test(String(token || "").trim());
}

/**
 * ID канала/супергруппы: только отрицательное число (прошивка сравнивает chat ID).
 * @username не принимается. Пустая строка/мусор → "".
 */
export function normalizeRelayChat(value) {
  const raw = String(value ?? "").trim();
  if (!/^-\d+$/.test(raw)) return "";
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n >= 0) return "";
  return String(n);
}

/** ID темы: положительное число; пусто/0/мусор → "". */
export function normalizeRelayThread(value) {
  const raw = String(value ?? "").trim();
  if (!/^\d+$/.test(raw)) return "";
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0) return "";
  return String(n);
}

/** Username бота: убирает ведущие @, проверяет допустимые символы; мусор → "". */
export function normalizeBotUsername(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{3,32}$/.test(raw)) return "";
  return raw;
}

/**
 * Добавить упоминание бота машины к команде: `/on 60` → `/on@<username> 60`.
 * Уже существующее упоминание не дублируется, аргументы сохраняются.
 * Не-команды и команды с невалидным username возвращаются как есть.
 */
export function withBotMention(command, botUsername) {
  const text = String(command ?? "").trim();
  if (!text) return "";
  const bot = normalizeBotUsername(botUsername);
  if (!bot) return text;
  if (!text.startsWith("/")) return text;
  const spaceIndex = text.search(/\s/);
  const head = spaceIndex === -1 ? text : text.slice(0, spaceIndex);
  const rest = spaceIndex === -1 ? "" : text.slice(spaceIndex);
  if (head.length < 2) return text;
  if (head.includes("@")) return text;
  return `${head}@${bot}${rest}`;
}

/**
 * Минуты для `/on`; бот машины принимает 5…60, 0/пусто → максимум 60.
 */
export function relayOnMinutes(autoOffMin) {
  const n = Number(autoOffMin);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.max(5, Math.min(60, Math.round(n)));
}

/**
 * Команды бота машины для действия Butler (`engine.apply`).
 *
 * Возвращает массив «чистых» команд (без @упоминания; его добавляет очередь
 * через `withBotMention`). Для действий, которых у бота машины нет, — пустой
 * массив: ничего не выдумываем.
 *
 * `power_on` сначала синхронизирует настройки (temp/fan/seat/vent/flow/auto),
 * затем шлёт `/on <мин>`, чтобы модуль применил состояние приложения, а не
 * старый профиль.
 */
export function relayCommandsFor(kind, { state, value = null, autoOffMin = 0 } = {}) {
  const s = state && typeof state === "object" ? state : {};

  switch (kind) {
    case "power_on": {
      const target = cleanTarget(s.target);
      return [
        `/temp ${fmtTemp(target)}`,
        `/fan ${fanToModule(s.fan)}`,
        `/seat ${intInRange(s.seat, 0, 3)}`,
        `/vent ${intInRange(s.vent, 0, 3)}`,
        `/flow ${flowForAirflow(s.airflow)}`,
        `/auto ${s.auto ? "on" : "off"}`,
        `/on ${relayOnMinutes(autoOffMin)}`,
      ];
    }
    case "power_off":
      return ["/climoff"];
    case "set_target":
    case "step_target":
    case "target_up":
    case "target_down": {
      return [`/temp ${fmtTemp(cleanTarget(firstFinite(s.target, value)))}`];
    }
    case "set_fan":
    case "fan_up":
    case "fan_down": {
      // Сначала применяем текущее направление: в машине команда /fan
      // надёжнее доходит после того, как ГУ заново применило поток.
      const fan = fanToModule(firstFinite(s.fan, value, 0));
      return ["/auto off", `/flow ${flowForAirflow(s.airflow)}`, `/fan ${fan}`];
    }
    case "set_seat":
      return [`/seat ${intInRange(firstFinite(s.seat, value, 0), 0, 3)}`];
    case "set_vent":
      return [`/vent ${intInRange(firstFinite(s.vent, value, 0), 0, 3)}`];
    case "set_ac":
      return [`/ac ${s.ac ? "on" : "off"}`];
    case "set_recirc":
      return [`/recirc ${s.recirc ? "in" : "out"}`];
    case "clear_seat_heat":
      // Штатное быстрое охлаждение снимает только подогрев; уже включённую
      // вентиляцию сиденья оно не трогает.
      return ["/seat 0"];
    case "set_airflow":
      return ["/auto off", `/flow ${flowForAirflow(s.airflow || value)}`];
    case "set_auto": {
      const auto = s.auto === undefined || s.auto === null ? Boolean(value) : Boolean(s.auto);
      return [`/auto ${auto ? "on" : "off"}`];
    }
    default:
      return [];
  }
}

/** Команда настройки климата, которую нельзя терять при быстрых нажатиях. */
export function relayIsSettingCommand(text) {
  return /^\/(?:temp|fan|seat|vent|flow|auto|ac|recirc)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(String(text || ""));
}

/**
 * Какие поля /status должны совпасть с ожидаемым состоянием после команды.
 * Проверяем только суть команды: например, AUTO off может штатно изменить
 * раскрытый обдув, а /target при AUTO — пересчитать скорость вентилятора.
 * A/C и рециркуляции в /status нет — их подтверждает только ответ модуля.
 */
const RELAY_VERIFY_FIELDS = Object.freeze({
  power_on: Object.freeze(["power"]),
  power_off: Object.freeze(["power"]),
  power_off_car: Object.freeze([]),
  set_target: Object.freeze(["target"]),
  step_target: Object.freeze(["target"]),
  target_up: Object.freeze(["target"]),
  target_down: Object.freeze(["target"]),
  set_fan: Object.freeze(["fan", "auto"]),
  fan_up: Object.freeze(["fan", "auto"]),
  fan_down: Object.freeze(["fan", "auto"]),
  set_airflow: Object.freeze(["airflow", "auto"]),
  set_seat: Object.freeze(["seat", "vent"]),
  set_vent: Object.freeze(["vent", "seat"]),
  set_auto: Object.freeze(["auto"]),
  set_ac: Object.freeze([]),
  set_recirc: Object.freeze([]),
  clear_seat_heat: Object.freeze(["seat"]),
});

export function relayVerifyFields(kind) {
  return [...(RELAY_VERIFY_FIELDS[kind] || [])];
}

/** Свежий /status подтверждает команду, только если все целевые поля совпали. */
export function relayStatusConfirms(status, fields, expected) {
  if (!status || status.kind !== "status") return false;
  if (!Array.isArray(fields) || !fields.length || !expected) return false;
  return fields.every(
    (field) =>
      status[field] !== null &&
      status[field] !== undefined &&
      status[field] === expected[field]
  );
}

/**
 * Разобрать ответ бота машины на команду.
 *   applied   — «… — применил.»
 *   saved     — «… — сохранил…» / «… — обновил ожидающую команду.»
 *   cancelled — «… отменил ожидающую команду.» / «Команда … отменена.»
 *   accepted  — промежуточный ответ («Принял: …», «Выключаю климат.»)
 *   failed    — явный отказ модуля.
 * Возвращает null для сообщений, не являющихся подтверждением команды.
 */
export function classifyRelayCommandReply(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (/(?:отменил|отменена|отменён|отменен)/i.test(clean)) {
    return { kind: "cancelled", text: clean };
  }
  if (/—\s*применил\.?$/i.test(clean)) return { kind: "applied", text: clean };
  if (/—\s*(?:сохранил|обновил ожидающую)/i.test(clean)) {
    return { kind: "saved", text: clean };
  }
  if (/(?:не удалось|не знаю такую команду|вне диапазона|не задан|не задана|недоступн|не в сети|нет связи|неверн|ошибк)/i.test(clean)) {
    return { kind: "failed", text: clean };
  }
  if (/^(?:принял:|выключаю климат|нажимаю реле|проверяю салон|заменил предыдущую команду)/i.test(clean)) {
    return { kind: "accepted", text: clean };
  }
  if (/машина (?:уже )?выключена/i.test(clean)) return { kind: "applied", text: clean };
  return null;
}

/**
 * Разбор ответа `getUpdates` на цели релея: каналы и супергруппы (с темами).
 *
 * Возвращает уникальные цели:
 * [{ chatId, title, threadId, isForum, kind }], где kind — "channel" | "group",
 * threadId — число темы или null (канал / General / группа без темы).
 * Личные чаты и обычные (basic) группы игнорируются.
 */
export function parseRelayTargets(payload) {
  const updates =
    Array.isArray(payload) ? payload : payload && Array.isArray(payload.result) ? payload.result : [];
  const byKey = new Map();

  const addTarget = (target) => {
    const chatId = Number(target.chatId);
    if (!Number.isSafeInteger(chatId) || chatId >= 0) return;
    const threadId = target.threadId === null || target.threadId === undefined ? null : Number(target.threadId);
    const key = `${target.kind}:${chatId}:${threadId === null ? "" : threadId}`;
    if (byKey.has(key)) return;
    byKey.set(key, {
      chatId,
      title: String(target.title || chatId),
      threadId,
      isForum: Boolean(target.isForum),
      kind: target.kind,
    });
  };

  for (const update of updates) {
    if (!update || typeof update !== "object") continue;

    const channelPost = update.channel_post || update.edited_channel_post;
    if (channelPost && channelPost.chat && typeof channelPost.chat === "object") {
      const chat = channelPost.chat;
      if (!chat.type || chat.type === "channel") {
        addTarget({
          chatId: chat.id,
          title: chat.title || chat.username || "",
          threadId: null,
          isForum: false,
          kind: "channel",
        });
      }
    }

    const msg = update.message;
    if (msg && msg.chat && typeof msg.chat === "object") {
      const chat = msg.chat;
      if (chat.type !== "supergroup") continue;
      const rawThread = Number(msg.message_thread_id);
      const threadId = Number.isInteger(rawThread) && rawThread > 0 ? rawThread : null;
      addTarget({
        chatId: chat.id,
        title: chat.title || chat.username || "",
        threadId,
        isForum: Boolean(chat.is_forum),
        kind: "group",
      });
    }
  }

  return [...byKey.values()];
}

/** Подпись цели для списка/статуса. */
export function relayTargetLabel(target) {
  const t = target && typeof target === "object" ? target : {};
  const title = String(t.title || t.chatId || "без названия");
  const thread = normalizeRelayThread(t.threadId);
  if (t.kind === "channel") return `${title} · канал`;
  if (thread) return `${title} · тема #${thread}`;
  if (t.isForum) return `${title} · тема General (без ID)`;
  return `${title} · группа`;
}

/**
 * Команда для личного чата с ботом машины: `/channel <chatId> <threadId>`
 * для темы и `/channel <chatId>` для канала/группы без темы.
 */
export function relayChannelCommand(chat, thread) {
  const id = normalizeRelayChat(chat);
  if (!id) return "";
  const topic = normalizeRelayThread(thread);
  return topic ? `/channel ${id} ${topic}` : `/channel ${id}`;
}

/** Текст ошибки Bot API. Никогда не включает токен/URL. */
export function telegramErrorText(status, method = "send") {
  if (status === 401 || status === 403) {
    return "Telegram не принял токен бота BoxButler. Проверьте его у @BotFather.";
  }
  if (status === 409) {
    return method === "getUpdates"
      ? "У бота BoxButler установлен webhook — getUpdates недоступен. Снимите webhook и повторите поиск."
      : "Telegram вернул конфликт (409). Повторите позже.";
  }
  if (status === 429) return "Telegram временно ограничил отправку (429). Попробуйте позже.";
  if (status === 400) return "Telegram отклонил запрос (400). Проверьте ID канала/группы, ID темы и токен.";
  if (status === 404) return "Telegram не нашёл метод или чат (404). Проверьте токен и ID канала/группы.";
  return `Telegram ответил ошибкой (${status || "нет связи"}).`;
}

/**
 * Запрос к Bot API. Не бросает наружу URL с токеном: сеть/таймаут → TgRelayError.
 * Возвращает { ok, status, data, text }.
 */
async function telegramRequest(token, method, { query = null, body = null, fetchImpl = fetch, timeoutMs = TG_RELAY_TIMEOUT_MS } = {}) {
  const clean = String(token || "").trim();
  if (!clean) throw new TgRelayError(RELAY_TOKEN_EMPTY, "config");
  if (typeof fetchImpl !== "function") throw new TgRelayError("HTTP-клиент недоступен", "config");

  let url = `${TG_RELAY_API}${clean}/${method}`;
  if (query && typeof query === "object") {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) params.set(name, String(value));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const init = { method: body === null ? "GET" : "POST", headers: {} };
  if (body !== null) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let controller = null;
  if (typeof AbortController !== "undefined") {
    controller = new AbortController();
    init.signal = controller.signal;
  }

  let timer = null;
  let res;
  try {
    const request = Promise.resolve().then(() => fetchImpl(url, init));
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          /* ignore */
        }
        reject(new TgRelayError("Telegram не ответил вовремя. Проверьте интернет.", "timeout"));
      }, timeoutMs);
    });
    res = await Promise.race([request, timeout]);
  } catch (err) {
    if (err instanceof TgRelayError) throw err;
    throw new TgRelayError(
      "Нет связи с Telegram. Проверьте интернет; в браузере (PWA) может мешать CORS — надёжнее приложение.",
      "network"
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  let data = null;
  let text = "";
  try {
    if (res && typeof res.text === "function") {
      text = await res.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
    } else if (res && typeof res.json === "function") {
      data = await res.json();
      text = data ? JSON.stringify(data) : "";
    }
  } catch {
    /* не-JSON ответ не ломает разбор ошибки */
  }

  const status = Number(res && res.status) || 0;
  const ok = res && typeof res.ok === "boolean" ? Boolean(res.ok) : status >= 200 && status < 300;
  return { ok, status, data, text };
}

/**
 * Одноразовый поиск каналов и групп/тем через getUpdates бота BoxButler.
 * timeout=0 — не держим long polling. Возвращает { ok, status, targets, error }.
 */
export async function tgrelayFindTargets({ token, fetchImpl = fetch, timeoutMs = TG_RELAY_TIMEOUT_MS } = {}) {
  const clean = String(token || "").trim();
  if (!clean) return { ok: false, status: 0, targets: [], error: RELAY_TOKEN_EMPTY };
  if (!relayTokenLooksValid(clean)) {
    return { ok: false, status: 0, targets: [], error: RELAY_TOKEN_INVALID };
  }
  let r;
  try {
    r = await telegramRequest(clean, "getUpdates", {
      query: {
        timeout: "0",
        limit: "100",
        allowed_updates: JSON.stringify(["message", "channel_post"]),
      },
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    return { ok: false, status: 0, targets: [], error: err.message || "Нет связи с Telegram" };
  }
  if (!r.ok || !r.data || r.data.ok !== true) {
    const code = (r.data && r.data.error_code) || r.status;
    return { ok: false, status: code, targets: [], error: telegramErrorText(code, "getUpdates") };
  }
  return { ok: true, status: r.status, targets: parseRelayTargets(r.data), error: "" };
}

/**
 * Один короткий getUpdates для живого статуса. timeout=0, чтобы не держать
 * соединение; приложение опрашивает раз в несколько секунд.
 * Возвращает { ok, status, updates, nextOffset, error }.
 */
export async function tgrelayPollUpdates({
  token,
  offset = 0,
  limit = 100,
  fetchImpl = fetch,
  timeoutMs = TG_RELAY_TIMEOUT_MS,
} = {}) {
  const clean = String(token || "").trim();
  if (!clean) return { ok: false, status: 0, updates: [], nextOffset: offset, error: RELAY_TOKEN_EMPTY };
  if (!relayTokenLooksValid(clean)) {
    return { ok: false, status: 0, updates: [], nextOffset: offset, error: RELAY_TOKEN_INVALID };
  }
  const query = {
    timeout: "0",
    limit: String(Math.max(1, Math.min(100, Number(limit) || 100))),
    allowed_updates: JSON.stringify(["message", "channel_post"]),
  };
  const n = Number(offset);
  if (Number.isFinite(n) && n > 0) query.offset = String(Math.round(n));
  let r;
  try {
    r = await telegramRequest(clean, "getUpdates", { query, fetchImpl, timeoutMs });
  } catch (err) {
    return { ok: false, status: 0, updates: [], nextOffset: offset, error: err.message || "Нет связи с Telegram" };
  }
  if (!r.ok || !r.data || r.data.ok !== true) {
    const code = (r.data && r.data.error_code) || r.status;
    return {
      ok: false,
      status: code,
      updates: [],
      nextOffset: offset,
      error: telegramErrorText(code, "getUpdates"),
    };
  }
  const updates = Array.isArray(r.data.result) ? r.data.result : [];
  let nextOffset = Number(offset) || 0;
  for (const update of updates) {
    const id = Number(update && update.update_id);
    if (Number.isFinite(id)) nextOffset = Math.max(nextOffset, id + 1);
  }
  return { ok: true, status: r.status, updates, nextOffset, error: "" };
}

/**
 * Отправка одной команды в канал/группу (в тему, если задан thread) ботом BoxButler.
 * Возвращает { ok, status, data, error }; сеть/таймаут не бросает.
 */
export async function tgrelaySendMessage({
  token,
  chat,
  thread = "",
  text,
  fetchImpl = fetch,
  timeoutMs = TG_RELAY_TIMEOUT_MS,
} = {}) {
  const clean = String(token || "").trim();
  const target = normalizeRelayChat(chat);
  const rawThread = String(thread ?? "").trim();
  const topic = rawThread ? normalizeRelayThread(rawThread) : "";
  const message = String(text ?? "").trim();
  if (!clean) return { ok: false, status: 0, data: null, error: RELAY_TOKEN_EMPTY };
  if (!relayTokenLooksValid(clean)) return { ok: false, status: 0, data: null, error: RELAY_TOKEN_INVALID };
  if (!target) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: String(chat || "").trim() ? RELAY_CHAT_INVALID : RELAY_CHAT_EMPTY,
    };
  }
  if (rawThread && !topic) return { ok: false, status: 0, data: null, error: RELAY_THREAD_INVALID };
  if (!message) return { ok: false, status: 0, data: null, error: "Пустая команда — нечего отправлять." };

  const payload = {
    chat_id: target,
    text: message,
    disable_notification: true,
    disable_web_page_preview: true,
  };
  if (topic) payload.message_thread_id = Number(topic);

  let r;
  try {
    r = await telegramRequest(clean, "sendMessage", {
      body: payload,
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      kind: (err && err.kind) || "network",
      error: err.message || "Нет связи с Telegram",
    };
  }
  if (!r.ok || !r.data || r.data.ok !== true) {
    const code = (r.data && r.data.error_code) || r.status;
    return { ok: false, status: code, data: r.data, error: telegramErrorText(code) };
  }
  return { ok: true, status: r.status, data: r.data, error: "" };
}

/**
 * Скачать файл Telegram по file_id (фото экрана ГУ присылает бот машины).
 * Возвращает { ok, status, bytes: Uint8Array|null, mime, error }.
 */
export async function tgrelayDownloadFile({
  token,
  fileId,
  fetchImpl = fetch,
  timeoutMs = TG_RELAY_TIMEOUT_MS,
} = {}) {
  const clean = String(token || "").trim();
  const id = String(fileId || "").trim();
  if (!clean) return { ok: false, status: 0, bytes: null, mime: "", error: RELAY_TOKEN_EMPTY };
  if (!relayTokenLooksValid(clean)) {
    return { ok: false, status: 0, bytes: null, mime: "", error: RELAY_TOKEN_INVALID };
  }
  if (!id) return { ok: false, status: 0, bytes: null, mime: "", error: "Нет file_id фото." };
  let r;
  try {
    r = await telegramRequest(clean, "getFile", {
      query: { file_id: id },
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      bytes: null,
      mime: "",
      error: err.message || "Нет связи с Telegram",
    };
  }
  if (!r.ok || !r.data || r.data.ok !== true) {
    const code = (r.data && r.data.error_code) || r.status;
    return { ok: false, status: code, bytes: null, mime: "", error: telegramErrorText(code, "file") };
  }
  const filePath = String((r.data.result && r.data.result.file_path) || "").trim();
  if (!filePath) {
    return { ok: false, status: r.status, bytes: null, mime: "", error: "Telegram не дал путь к файлу." };
  }
  let controller = null;
  let timer = null;
  try {
    const init = { method: "GET", responseType: "blob" };
    if (typeof AbortController !== "undefined") {
      controller = new AbortController();
      init.signal = controller.signal;
    }
    const request = Promise.resolve().then(() =>
      fetchImpl(`${TG_RELAY_FILE_API}${clean}/${filePath}`, init)
    );
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          /* ignore */
        }
        reject(new TgRelayError("Telegram не отдал снимок вовремя.", "timeout"));
      }, timeoutMs);
    });
    const res = await Promise.race([request, timeout]);
    const status = Number(res && res.status) || 0;
    if ((res && res.ok === false) || status >= 400) {
      return {
        ok: false,
        status,
        bytes: null,
        mime: "",
        error: telegramErrorText(status, "file"),
      };
    }
    let bytes = null;
    if (res && typeof res.arrayBuffer === "function") {
      bytes = new Uint8Array(await res.arrayBuffer());
    } else if (res && typeof res.bytes === "function") {
      bytes = new Uint8Array(await res.bytes());
    } else if (res && res.data instanceof Uint8Array) {
      bytes = res.data;
    }
    if (!bytes || !bytes.length) {
      return { ok: false, status, bytes: null, mime: "", error: "Telegram вернул пустой снимок." };
    }
    const headers = res && res.headers;
    const mime =
      (headers && typeof headers.get === "function" && headers.get("content-type")) ||
      (/\.png$/i.test(filePath) ? "image/png" : "image/jpeg");
    return { ok: true, status, bytes, mime, error: "" };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      bytes: null,
      mime: "",
      error: err.message || "Не удалось скачать снимок из Telegram",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Удалить служебное сообщение (запрос /status или ответ бота машины). */
export async function tgrelayDeleteMessage({
  token,
  chat,
  messageId,
  fetchImpl = fetch,
  timeoutMs = TG_RELAY_TIMEOUT_MS,
} = {}) {
  const clean = String(token || "").trim();
  const target = normalizeRelayChat(chat);
  const id = Number(messageId);
  if (!clean) return { ok: false, status: 0, error: RELAY_TOKEN_EMPTY };
  if (!relayTokenLooksValid(clean)) return { ok: false, status: 0, error: RELAY_TOKEN_INVALID };
  if (!target) return { ok: false, status: 0, error: RELAY_CHAT_INVALID };
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { ok: false, status: 0, error: "Неверный ID сообщения." };
  }
  let r;
  try {
    r = await telegramRequest(clean, "deleteMessage", {
      body: { chat_id: target, message_id: id },
      fetchImpl,
      timeoutMs,
    });
  } catch (err) {
    return { ok: false, status: 0, error: err.message || "Нет связи с Telegram" };
  }
  if (!r.ok || !r.data || r.data.ok !== true) {
    const code = (r.data && r.data.error_code) || r.status;
    return { ok: false, status: code, error: telegramErrorText(code, "delete") };
  }
  return { ok: true, status: r.status, error: "" };
}


/**
 * Время, к которому относится сообщение Telegram (msg.date, секунды).
 * Не позже текущего времени: часы телефона могут немного спешить.
 * Нужно, чтобы «Обновлено» показывало возраст замера, а не получения.
 */
export function telegramMessageTime(message, now = Date.now()) {
  const sec = Number(message && message.date);
  if (!Number.isFinite(sec) || sec <= 0) return now;
  return Math.min(now, sec * 1000);
}
