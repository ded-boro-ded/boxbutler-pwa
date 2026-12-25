/**
 * Будильники DF Box preheat для BoxButler: чистые функции без DOM, сети и таймеров.
 *
 * DF Box хранит только время СТАРТА (hh:mm) и маску дней старта. BoxButler даёт
 * пользователю привычную пару «прибытие + в пути, мин» и сам пересчитывает
 * старт по модулю 24 часов. При переходе через полночь маска дней сдвигается
 * на предыдущий день (дни в DF Box относятся ко дню старта).
 *
 * Транспорт — Telegram-релей по контракту docs/PROTOCOL.md §3.4.2:
 * `/alarms list`, `/alarms upsert {…}`, `/alarms delete {"id":…}`;
 * ответы бота начинаются с `ALARMS ` и содержат JSON.
 */

export const ALARM_DAYS = Object.freeze([
  { value: 1, label: "Пн", long: "Понедельник" },
  { value: 2, label: "Вт", long: "Вторник" },
  { value: 3, label: "Ср", long: "Среда" },
  { value: 4, label: "Чт", long: "Четверг" },
  { value: 5, label: "Пт", long: "Пятница" },
  { value: 6, label: "Сб", long: "Суббота" },
  { value: 7, label: "Вс", long: "Воскресенье" },
]);

export const ALARM_DEFAULT_ARRIVAL = "07:30";
/** Ручной запас «в пути» по умолчанию, мин (без карт/пробок). */
export const ALARM_DEFAULT_TRAVEL_MIN = 20;
export const ALARM_MAX_TRAVEL_MIN = 240;
export const ALARM_COMMAND_MAX = 3000;
export const ALARM_REQUEST_TIMEOUT_MS = 25000;

/**
 * Настройки прогрева, которые BoxButler кладёт в будильник DF Box.
 * Совпадают со сценарием «Прогрев»: 26 °C, обдув 8, ноги+стекло, подогрев
 * сиденья 2, A/C выключен. DF Box хранит только старт и эти параметры.
 */
export const ALARM_PRESET = Object.freeze({
  durationMin: 20,
  tempC10: 260,
  fan: 8,
  flow: 40,
  seatMode: 1,
  seatLevel: 2,
  acOff: true,
});

const FLOW_VALUES = Object.freeze([0, 10, 20, 30, 40, 50]);

function pad2(n) {
  return String(n).padStart(2, "0");
}

function intOr(value, min, max, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** "7:30" / "07:30" → { hh, mm, minutes } или null. */
export function parseAlarmTime(text) {
  const m = String(text ?? "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return { hh, mm, minutes: hh * 60 + mm };
}

/** Минуты от полуночи → "ЧЧ:ММ" (по модулю суток). */
export function formatAlarmTime(totalMinutes) {
  const n = Number(totalMinutes);
  const minutes = Number.isFinite(n) ? ((Math.round(n) % 1440) + 1440) % 1440 : 0;
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** Дни недели [1…7] (1=Пн) → битовая маска DF Box (1=Пн … 64=Вс). */
export function maskForDays(days) {
  if (!Array.isArray(days)) return 0;
  let mask = 0;
  for (const raw of days) {
    const d = Number(raw);
    if (Number.isInteger(d) && d >= 1 && d <= 7) mask |= 1 << (d - 1);
  }
  return mask & 127;
}

/** Битовая маска DF Box → дни недели [1…7]. */
export function daysForMask(mask) {
  const m = intOr(mask, 0, 127, 0);
  const days = [];
  for (let d = 1; d <= 7; d += 1) {
    if (m & (1 << (d - 1))) days.push(d);
  }
  return days;
}

/** Сдвиг маски на k дней назад внутри недели (Пн → Вс при k=1). */
export function shiftMaskBack(mask, daysBack) {
  const m = intOr(mask, 0, 127, 0);
  const k = ((Math.trunc(Number(daysBack)) || 0) % 7 + 7) % 7;
  if (!k) return m;
  return ((m >> k) | ((m & ((1 << k) - 1)) << (7 - k))) & 127;
}

/** Сдвиг маски на k дней вперёд внутри недели (Вс → Пн при k=1). */
export function shiftMaskForward(mask, daysForward) {
  const m = intOr(mask, 0, 127, 0);
  const k = ((Math.trunc(Number(daysForward)) || 0) % 7 + 7) % 7;
  if (!k) return m;
  return ((m << k) | (m >> (7 - k))) & 127;
}

export function maskDaysText(mask) {
  const m = intOr(mask, 0, 127, 0);
  if (!m) return "Один раз";
  if (m === 127) return "Ежедневно";
  if (m === 31) return "Пн–Пт";
  if (m === 96) return "Сб, Вс";
  return daysForMask(m)
    .map((d) => ALARM_DAYS[d - 1].label)
    .join(", ");
}

/**
 * Главный расчёт: прибытие − «в пути» по модулю 24 часов.
 *
 * Возвращает:
 *   { ok:true, hh, mm, minutes, days, daysBack, arrivalMinutes, travelMin }
 * или { ok:false, error:"…" } для UI.
 */
export function computeAlarmStart({ arrival, travelMin, days } = {}) {
  const time = parseAlarmTime(arrival);
  if (!time) return { ok: false, error: "Укажите время прибытия в формате ЧЧ:ММ." };
  let travel = travelMin;
  if (typeof travel === "string") {
    if (!travel.trim()) return { ok: false, error: "Укажите запас времени в пути, мин." };
    travel = Number(travel.replace(",", "."));
  }
  if (
    !Number.isFinite(travel) ||
    !Number.isInteger(travel) ||
    travel < 0 ||
    travel > ALARM_MAX_TRAVEL_MIN
  ) {
    return {
      ok: false,
      error: `В пути должно быть целое число минут от 0 до ${ALARM_MAX_TRAVEL_MIN}.`,
    };
  }
  const arrivalMask = maskForDays(days);
  if (!arrivalMask) return { ok: false, error: "Выберите хотя бы один день недели." };
  const raw = time.minutes - travel;
  // travel ≤ 240, поэтому переход через полночь максимум один, но формула общая.
  const daysBack = raw < 0 ? Math.ceil(-raw / 1440) : 0;
  const minutes = ((raw % 1440) + 1440) % 1440;
  return {
    ok: true,
    hh: Math.floor(minutes / 60),
    mm: minutes % 60,
    minutes,
    days: shiftMaskBack(arrivalMask, daysBack),
    daysBack,
    arrivalMinutes: time.minutes,
    travelMin: travel,
  };
}

/** Подпись-предпросмотр для формы: «Старт в DF Box: 07:10 · дни старта: Пн–Пт». */
export function alarmStartPreview(input = {}) {
  const result = computeAlarmStart(input);
  if (!result.ok) return { ok: false, text: result.error };
  const start = formatAlarmTime(result.minutes);
  let text = `Старт в DF Box: ${start} · дни старта: ${maskDaysText(result.days)}`;
  if (result.daysBack > 0) {
    text += ` · день прибытия: ${maskDaysText(maskForDays(input.days))}; старт накануне`;
  }
  return { ok: true, text, start, days: result.days, daysBack: result.daysBack };
}

function validId(id) {
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/**
 * Объект для `/alarms upsert`. Для нового будильника id не передаётся; для
 * изменения — id > 0. Время и дни — уже время/дни СТАРТА в DF Box.
 */
export function buildAlarmUpsert({
  id = 0,
  arrival,
  travelMin,
  days,
  enabled = true,
  preset = ALARM_PRESET,
} = {}) {
  const computed = computeAlarmStart({ arrival, travelMin, days });
  if (!computed.ok) return computed;
  const alarmId = validId(id);
  if (id !== undefined && id !== null && id !== 0 && id !== "0" && !alarmId) {
    return { ok: false, error: "Некорректный id будильника." };
  }
  const payload = {
    ...preset,
    hh: computed.hh,
    mm: computed.mm,
    days: computed.days,
    enabled: Boolean(enabled),
  };
  if (alarmId) {
    // id первым полем — так проще читать команду в журнале.
    return {
      ok: true,
      payload: { id: alarmId, ...payload },
      computed,
      entry: {
        arrival: formatAlarmTime(computed.arrivalMinutes),
        travelMin: computed.travelMin,
        days: maskForDays(days),
      },
    };
  }
  return {
    ok: true,
    payload,
    computed,
    entry: {
      arrival: formatAlarmTime(computed.arrivalMinutes),
      travelMin: computed.travelMin,
      days: maskForDays(days),
    },
  };
}

/** Частичное обновление только enabled (включить/выключить, не затирая поля). */
export function buildAlarmToggle(id, enabled) {
  const alarmId = validId(id);
  if (!alarmId) return { ok: false, error: "Некорректный id будильника." };
  return { ok: true, payload: { id: alarmId, enabled: Boolean(enabled) } };
}

export function buildAlarmDelete(id) {
  const alarmId = validId(id);
  if (!alarmId) return { ok: false, error: "Некорректный id будильника." };
  return { ok: true, payload: { id: alarmId } };
}

/** Текст команды боту машины: без @упоминания (его добавляет relayOutgoing). */
export function alarmCommandText(action, payload = null) {
  const act = String(action || "");
  if (act === "list") return "/alarms list";
  if (act !== "upsert" && act !== "delete") return "";
  if (!payload || typeof payload !== "object") return "";
  const json = JSON.stringify(payload);
  if (json.length > ALARM_COMMAND_MAX) return "";
  return `/alarms ${act} ${json}`;
}

/** Разбор ответа бота «ALARMS {json}». Для чужих сообщений — null. */
export function parseAlarmsReply(text) {
  const raw = String(text ?? "").trim();
  if (!/^ALARMS(?:\s|$)/.test(raw)) return null;
  const body = raw.replace(/^ALARMS\s*/, "").trim();
  let obj = null;
  try {
    obj = JSON.parse(body);
  } catch {
    obj = null;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return {
      ok: false,
      action: "",
      data: null,
      error: "bad_reply",
      text: "",
      parseError: "Повреждённый ответ DF Box Связи о будильниках — список не изменён.",
      raw,
    };
  }
  const data = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) ? obj.data : null;
  return {
    ok: obj.ok === true,
    action: String(obj.action || ""),
    data,
    error: String(obj.error ?? (data && data.error) ?? ""),
    text: String(obj.text ?? (data && data.text) ?? ""),
    parseError: "",
    raw: obj,
  };
}

/** Человеческое объяснение ошибки DF Box Связи / транспорта. */
export function alarmErrorText(error, detail = "") {
  const code = String(error ?? "");
  const text = String(detail ?? "").trim();
  switch (code) {
    case "app_offline":
      return "Нет связи с ГУ: машина спит или DF Box Связь не на связи. Будильник не изменён. Разбудите машину и повторите.";
    case "timeout":
      return "ГУ не ответило вовремя. Будильник не изменён. Проверьте связь с машиной и повторите.";
    case "bad_json":
      return "DF Box Связь не поняла запрос (неверный JSON). Проверьте параметры будильника и повторите.";
    case "bad_request":
      return "DF Box Связь отклонила запрос: неверное действие или параметры будильника.";
    case "too_large":
      return "Запрос или ответ слишком большой для Telegram. Сократите список будильников или повторите позже.";
    case "not_found":
      return "Будильник уже удалён в DF Box Связи.";
    case "failed":
      return `DF Box Связь не смогла сохранить будильник: ${text || "внутренняя ошибка"}.`;
    case "bad_reply":
      return text || "Повреждённый ответ DF Box Связи о будильниках — список не изменён.";
    case "busy":
      return "Дождитесь ответа DF Box Связи на предыдущий запрос.";
    case "relay":
      return "Telegram-релей выключен или не настроен. Включите его в Настройках → Связь.";
    case "telegram":
      return `Не удалось отправить запрос в Telegram: ${text || "нет связи"}. Будильник не изменён.`;
    case "no_reply":
      return "DF Box Связь не ответила за 25 с. Будильник не изменён. Проверьте, что бот машины в сети, и повторите.";
    default:
      return text ? `DF Box Связь: ${text}` : "Не удалось получить ответ от DF Box Связи. Повторите позже.";
  }
}

/** Значения будильника из DF Box с учётом опущенных значений по умолчанию. */
export function normalizeAlarm(raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  const id = validId(a.id);
  const rawFlow = Number(a.flow);
  return {
    id,
    hh: intOr(a.hh, 0, 23, 7),
    mm: intOr(a.mm, 0, 59, 30),
    days: intOr(a.days, 0, 127, 0),
    durationMin: intOr(a.durationMin ?? a.dur, 1, 180, 15),
    tempC10: intOr(a.tempC10 ?? a.temp, 150, 320, 220),
    fan: intOr(a.fan, 0, 8, 3),
    flow: FLOW_VALUES.includes(rawFlow) ? rawFlow : 0,
    seatMode: [0, 1, 2].includes(Number(a.seatMode)) ? Number(a.seatMode) : 0,
    seatLevel: intOr(a.seatLevel, 0, 3, 0),
    defrost: Boolean(a.defrost),
    auto: Boolean(a.auto),
    acOff: Boolean(a.acOff),
    recirc: Boolean(a.recirc),
    rearDefrost: Boolean(a.rearDefrost ?? a.rearDef),
    mainLightOff: Boolean(a.mainLightOff ?? a.lightOff),
    colorIndex: intOr(a.colorIndex ?? a.color, -1, 999, -1),
    enabled: a.enabled === undefined || a.enabled === null ? true : Boolean(a.enabled),
    boxbutler: Boolean(a.boxbutler),
  };
}

export function normalizeAlarmList(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.alarms) ? data.alarms : [];
  return list.map(normalizeAlarm).filter((alarm) => alarm.id > 0);
}

/** Хранилище BoxButler (прибытие/в пути/дни прибытия по id) из localStorage. */
export function normalizeAlarmStore(raw) {
  const out = { byId: {}, legacyDisabled: 0 };
  if (!raw || typeof raw !== "object") return out;
  const source = raw.byId && typeof raw.byId === "object" ? raw.byId : {};
  for (const [key, value] of Object.entries(source)) {
    const id = validId(key);
    if (!id || !value || typeof value !== "object") continue;
    const time = parseAlarmTime(value.arrival);
    if (!time) continue;
    const travel = Number(value.travelMin);
    const travelMin = Number.isInteger(travel) && travel >= 0 && travel <= ALARM_MAX_TRAVEL_MIN ? travel : 0;
    const days = value.days === undefined ? 0 : intOr(value.days, 0, 127, 0);
    out.byId[String(id)] = { arrival: formatAlarmTime(time.minutes), travelMin, days };
  }
  out.legacyDisabled = Math.max(0, Math.floor(Number(raw.legacyDisabled) || 0));
  return out;
}

/**
 * Сверить локальные записи с фактическим списком DF Box.
 * - неизменённый будильник BoxButler сохраняет прибытие/в пути;
 * - если время/дни изменили в DF Box напрямую, запас «в пути» сохраняем,
 *   а прибытие пересчитываем из нового старта;
 * - чужие (не boxbutler) будильники не трогаем и не храним;
 * - удалённые из DF Box записи убираем.
 */
export function reconcileAlarmStore(alarms, store) {
  const prev = store && store.byId && typeof store.byId === "object" ? store.byId : {};
  const next = { byId: {}, legacyDisabled: Math.max(0, Math.floor(Number(store && store.legacyDisabled) || 0)) };
  for (const alarm of Array.isArray(alarms) ? alarms : []) {
    if (!alarm || !alarm.boxbutler || !(alarm.id > 0)) continue;
    const key = String(alarm.id);
    const existing = prev[key];
    if (existing) {
      const travelMin = existing.travelMin;
      const startMin = alarm.hh * 60 + alarm.mm;
      const stayNextDay = startMin + travelMin >= 1440;
      // Старые записи без дней прибытия восстанавливаем из дней старта и запаса.
      const arrivalDays = existing.days ? existing.days : shiftMaskForward(alarm.days, stayNextDay ? 1 : 0);
      const computed = computeAlarmStart({
        arrival: existing.arrival,
        travelMin,
        days: daysForMask(arrivalDays),
      });
      if (computed.ok && computed.hh === alarm.hh && computed.mm === alarm.mm && computed.days === alarm.days) {
        next.byId[key] = {
          arrival: formatAlarmTime(computed.arrivalMinutes),
          travelMin,
          days: arrivalDays,
        };
        continue;
      }
      // Изменено в DF Box: сохраняем «в пути», прибытие и дни прибытия пересчитываем.
      next.byId[key] = {
        arrival: formatAlarmTime(startMin + travelMin),
        travelMin,
        days: shiftMaskForward(alarm.days, stayNextDay ? 1 : 0),
      };
      continue;
    }
    // Записи BoxButler нет: считаем, что запас «в пути» 0, прибытие = старту.
    next.byId[key] = {
      arrival: formatAlarmTime(alarm.hh * 60 + alarm.mm),
      travelMin: 0,
      days: alarm.days,
    };
  }
  return next;
}

/** Данные прибытия для показа/редактирования будильника BoxButler. */
export function alarmArrivalInfo(alarm, store) {
  const entry = store && store.byId ? store.byId[String(alarm && alarm.id)] : null;
  if (entry) {
    return {
      arrival: entry.arrival,
      travelMin: entry.travelMin,
      days: entry.days || maskForDays(alarm.days),
      stored: true,
    };
  }
  return {
    arrival: formatAlarmTime(alarm.hh * 60 + alarm.mm),
    travelMin: 0,
    days: alarm.days,
    stored: false,
  };
}

/** Сводка для заголовка списка. */
export function alarmSummaryText(meta, now = Date.now()) {
  const m = meta && typeof meta === "object" ? meta : {};
  const count = Number.isFinite(Number(m.count)) ? Math.max(0, Math.floor(Number(m.count))) : 0;
  const active = Number.isFinite(Number(m.active)) ? Math.max(0, Math.floor(Number(m.active))) : 0;
  const next = Number(m.next);
  let nextText = "нет запланированных запусков";
  if (Number.isFinite(next) && next > 0) {
    const date = new Date(next);
    const today = new Date(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const hm = formatAlarmTime(date.getHours() * 60 + date.getMinutes());
    if (date.toDateString() === today.toDateString()) nextText = `сегодня в ${hm}`;
    else if (date.toDateString() === tomorrow.toDateString()) nextText = `завтра в ${hm}`;
    else nextText = `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)} в ${hm}`;
  }
  return `В DF Box: ${count} · включено: ${active} · ближайший запуск: ${nextText}`;
}

/** Понятная сводка режима прогрева будильника (для карточки). */
export function alarmHeatingText(alarm) {
  const a = alarm && typeof alarm === "object" ? alarm : {};
  const temp = Number(a.tempC10) / 10;
  const flowLabels = { 0: "поток не менять", 10: "лицо", 20: "лицо+ноги", 30: "ноги", 40: "ноги+стекло", 50: "лобовое" };
  const parts = [
    Number.isFinite(temp) ? `${temp.toFixed(1).replace(/\.0$/, "")} °C` : "22 °C",
    `${Number(a.durationMin) || 15} мин`,
    `обдув ${Number(a.fan) || 0}`,
    flowLabels[Number(a.flow)] || "поток не менять",
  ];
  if (Number(a.seatMode) === 1 && Number(a.seatLevel) > 0) parts.push(`подогрев сиденья ${a.seatLevel}`);
  else if (Number(a.seatMode) === 2 && Number(a.seatLevel) > 0) parts.push(`вентиляция сиденья ${a.seatLevel}`);
  if (a.acOff) parts.push("A/C выкл");
  return parts.join(" · ");
}

/**
 * Миграция: локальные settings.schedules больше не должны запускаться, иначе
 * они дублировали бы будильники DF Box (и требовали открытого приложения).
 * Возвращает новые записи (все on:false) и число отключённых.
 */
export function retireLegacySchedules(schedules) {
  const list = Array.isArray(schedules) ? schedules : [];
  let disabled = 0;
  const next = list.map((item) => {
    if (!item || !item.on) return item;
    disabled += 1;
    return { ...item, on: false };
  });
  return { schedules: next, disabled };
}
