/**
 * История зарядок высоковольтной батареи BoxButler.
 *
 * Модуль чистый: без DOM, localStorage и таймеров. Вызывающий код передаёт
 * наблюдения {soc, odo, at} и сам сохраняет book в localStorage.
 *
 * Модель:
 *   book = {
 *     v: 1,
 *     last: {soc, odo, at} | null,
 *     active: {id, startedAt, startSoc, endSoc, odo, maxAt} | null,
 *     sessions: [{id, startedAt, endedAt, startSoc, endSoc, odo}]
 *   }
 *
 * Зарядка — это рост SOC между последовательными наблюдениями. Явного
 * сигнала «идёт зарядка» нет, поэтому сессия открывается на первом росте
 * (даже на +1 %) от последнего известного SOC. Начало сессии — SOC из
 * предыдущего наблюдения, а не первый SOC после роста.
 *
 * startedAt — время наблюдения, на котором зафиксирован рост (момент
 * обнаружения зарядки). Предыдущее наблюдение могло быть давно, поэтому
 * дата сессии не относится назад к нему.
 *
 * Сессия завершается:
 *   - падением SOC: endSoc = последний максимум, endedAt = время этого максимума;
 *   - отсутствием роста CHARGE_IDLE_TIMEOUT_MS (60 минут) — для 100 % действует
 *     CHARGE_FULL_IDLE_TIMEOUT_MS (6 часов), потому что машина может долго
 *     стоять на полной батарее.
 *
 * После завершения падением или по таймауту повтор того же SOC новую сессию
 * не открывает; следующий рост откроет новую сессию с этого уровня.
 */

export const CHARGE_DAY_MS = 24 * 60 * 60 * 1000;

/** Сколько SOC может не расти, прежде чем зарядка считается законченной. */
export const CHARGE_IDLE_TIMEOUT_MS = 60 * 60 * 1000;

/** На 100 % зарядка может стоять дольше: ждём 6 часов. */
export const CHARGE_FULL_IDLE_TIMEOUT_MS = 6 * 60 * 60 * 1000;

/**
 * Технический предохранитель от бесконечного localStorage: при обычной
 * эксплуатации 1000 записей хватает на годы. Это не временная привязка.
 */
export const CHARGE_MAX_SESSIONS = 1000;

/** Разумные границы epoch-ms для at (2000-01-01 … 2100-01-01). */
export const CHARGE_MIN_AT = Date.UTC(2000, 0, 1);
export const CHARGE_MAX_AT = Date.UTC(2100, 0, 1);

/** Ёмкость ВВ-батареи Box по умолчанию, кВт·ч. */
export const CHARGE_DEFAULT_CAPACITY_KWH = 42.3;

/** Стартовая оценка потерь при зарядке, %. Уточняется по исправленным кВт·ч. */
export const CHARGE_DEFAULT_LOSS_PCT = 10.5;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Число из number или numeric string. Для остальных типов (включая boolean,
 * null, пустую строку) возвращает NaN, чтобы их можно было отсеять.
 */
function numeric(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}

function toSoc(value) {
  const n = numeric(value);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

function toOdo(value) {
  if (value === null || value === undefined) return null;
  const n = numeric(value);
  return Number.isInteger(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER ? n : null;
}

function toAt(value) {
  const n = numeric(value);
  if (!Number.isFinite(n)) return null;
  const t = Math.trunc(n);
  return t >= CHARGE_MIN_AT && t <= CHARGE_MAX_AT ? t : null;
}

function toId(value) {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return id && id.length <= 200 ? id : null;
}

function normalizeLast(value) {
  if (!isRecord(value)) return null;
  const soc = toSoc(value.soc);
  const at = toAt(value.at);
  if (soc === null || at === null) return null;
  return { soc, odo: toOdo(value.odo), at };
}

function normalizeSession(value) {
  if (!isRecord(value)) return null;
  const id = toId(value.id);
  const startedAt = toAt(value.startedAt);
  const endedAt = toAt(value.endedAt);
  const startSoc = toSoc(value.startSoc);
  const endSoc = toSoc(value.endSoc);
  if (id === null || startedAt === null || endedAt === null) return null;
  if (endedAt < startedAt || startSoc === null || endSoc === null) return null;
  if (endSoc < startSoc) return null;
  return { id, startedAt, endedAt, startSoc, endSoc, odo: toOdo(value.odo) };
}

function normalizeActive(value) {
  if (!isRecord(value)) return null;
  const id = toId(value.id);
  const startedAt = toAt(value.startedAt);
  const startSoc = toSoc(value.startSoc);
  const endSoc = toSoc(value.endSoc);
  if (id === null || startedAt === null || startSoc === null || endSoc === null) return null;
  if (endSoc < startSoc) return null;
  let maxAt = toAt(value.maxAt);
  if (maxAt === null) maxAt = toAt(value.endedAt);
  if (maxAt === null) maxAt = startedAt;
  if (maxAt < startedAt) maxAt = startedAt;
  return { id, startedAt, startSoc, endSoc, odo: toOdo(value.odo), maxAt };
}

function compareNewest(a, b) {
  if (a.startedAt !== b.startedAt) return b.startedAt - a.startedAt;
  if (a.endedAt !== b.endedAt) return b.endedAt - a.endedAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

let chargeIdSeq = 0;

/**
 * ID с временем начала сессии и счётчиком. used проверяет коллизии внутри
 * книги (например, после ручной правки localStorage). После сохранения ID
 * уже не меняется — normalize его только читает.
 */
function newChargeId(at, used) {
  const base = `chg-${Math.max(0, Math.trunc(at)).toString(36)}-`;
  for (let i = 0; i < 10000; i += 1) {
    chargeIdSeq = (chargeIdSeq + 1) % 0x7fffffff;
    const id = `${base}${chargeIdSeq.toString(36)}-${Math.floor(Math.random() * 0x100000).toString(36)}`;
    if (!used.has(id)) return id;
  }
  return `${base}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Новая пустая книга. Возвращает свежие объекты при каждом вызове. */
export function createChargeBook() {
  return { v: 1, last: null, active: null, sessions: [] };
}

function normalizeChargeBookInner(value) {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return createChargeBook();
    }
  }
  if (!isRecord(raw)) return createChargeBook();

  const sessions = [];
  const seen = new Set();
  if (Array.isArray(raw.sessions)) {
    for (const item of raw.sessions) {
      const session = normalizeSession(item);
      if (!session || seen.has(session.id)) continue;
      seen.add(session.id);
      sessions.push(session);
    }
  }
  sessions.sort(compareNewest);

  let active = normalizeActive(raw.active);
  let last = normalizeLast(raw.last);

  // Чиним несогласованные пары last/active после ручных правок или обрыва
  // записи. Активная сессия всегда должна иметь last не ниже её максимума.
  if (active) {
    if (!last) {
      last = { soc: active.endSoc, odo: active.odo, at: active.maxAt };
    } else if (last.at < active.maxAt) {
      last = { soc: active.endSoc, odo: last.odo ?? active.odo, at: active.maxAt };
    } else if (last.soc > active.endSoc) {
      active = { ...active, endSoc: last.soc, maxAt: last.at };
    } else if (last.soc < active.endSoc) {
      last = { soc: active.endSoc, odo: last.odo ?? active.odo, at: active.maxAt };
    }
    if (last.odo === null && active.odo !== null) last = { ...last, odo: active.odo };
    if (seen.has(active.id)) {
      active = { ...active, id: newChargeId(active.startedAt, seen) };
    }
  }

  if (sessions.length > CHARGE_MAX_SESSIONS) sessions.length = CHARGE_MAX_SESSIONS;

  return { v: 1, last, active, sessions };
}

/**
 * Приводит значение из localStorage (объект, JSON-строка, undefined, мусор)
 * к валидной книге. Никогда не бросает и не мутирует вход.
 *
 * Записи по возрасту не удаляются (только чистятся, дедуплицируются по id,
 * сортируются и ограничиваются CHARGE_MAX_SESSIONS).
 */
export function normalizeChargeBook(value) {
  try {
    return normalizeChargeBookInner(value);
  } catch {
    return createChargeBook();
  }
}

/**
 * Применяет лимит и оставляет книгу валидной. Записи по возрасту не
 * удаляются; активная сессия сохраняется всегда. Возвращает новую книгу.
 */
export function pruneChargeBook(book) {
  return normalizeChargeBook(book);
}

function sessionFromActive(active) {
  return {
    id: active.id,
    startedAt: active.startedAt,
    endedAt: active.maxAt,
    startSoc: active.startSoc,
    endSoc: active.endSoc,
    odo: active.odo,
  };
}

/**
 * Принимает одно наблюдение {soc, odo, at}.
 *
 * Возвращает {book, changed, started, ended}:
 *   changed — наблюдение принято (изменилось хотя бы last);
 *   started — этим наблюдением открыта новая активная сессия;
 *   ended   — этим наблюдением завершена активная сессия (падение/таймаут).
 *
 * started и ended могут быть true одновременно: если после таймаута SOC
 * снова вырос, старая сессия закрывается и сразу открывается новая.
 * Входная книга не мутируется. Некорректный sample и наблюдение с at не
 * новее last игнорируются (changed=false).
 */
export function observeCharge(book, sample) {
  const base = normalizeChargeBook(book);
  const ignored = { book: base, changed: false, started: false, ended: false };
  if (!isRecord(sample)) return ignored;

  const soc = toSoc(sample.soc);
  const at = toAt(sample.at);
  if (soc === null || at === null) return ignored;
  if (base.last && at <= base.last.at) return ignored;

  const odo = toOdo(sample.odo);
  const knownOdo = odo !== null ? odo : (base.last ? base.last.odo : null);

  let active = base.active ? { ...base.active } : null;
  const sessions = base.sessions.slice();
  const used = new Set(sessions.map((session) => session.id));
  if (active) used.add(active.id);

  let started = false;
  let ended = false;

  // Сначала закрываем застоявшуюся сессию, потом обрабатываем новое
  // наблюдение относительно last из уже закрытого состояния.
  if (active) {
    const timeout = active.endSoc >= 100
      ? CHARGE_FULL_IDLE_TIMEOUT_MS
      : CHARGE_IDLE_TIMEOUT_MS;
    if (at - active.maxAt >= timeout) {
      sessions.push(sessionFromActive(active));
      active = null;
      ended = true;
    }
  }

  if (active) {
    if (soc > active.endSoc) {
      active = { ...active, endSoc: soc, maxAt: at };
    } else if (soc < active.endSoc) {
      sessions.push(sessionFromActive(active));
      active = null;
      ended = true;
    }
  } else if (base.last && soc > base.last.soc) {
    active = {
      id: newChargeId(at, used),
      startedAt: at,
      startSoc: base.last.soc,
      endSoc: soc,
      odo: base.last.odo !== null ? base.last.odo : odo,
      maxAt: at,
    };
    started = true;
  }

  const next = {
    v: 1,
    last: { soc, odo: knownOdo, at },
    active,
    sessions,
  };

  // normalize заодно сортирует и обрезает по лимиту; по возрасту не удаляет.
  const clean = normalizeChargeBook(next);
  return { book: clean, changed: true, started, ended };
}

/**
 * История для UI: все накопленные завершённые сессии (новые сверху) и текущая
 * активная сессия. Записи по возрасту не удаляются. В возвращаемом active
 * endedAt=null. Ничего не мутирует; для записи очищенной книги в localStorage
 * используйте pruneChargeBook или результат observeCharge.
 */
export function chargeHistory(book) {
  const clean = normalizeChargeBook(book);
  return {
    active: clean.active
      ? {
        id: clean.active.id,
        startedAt: clean.active.startedAt,
        endedAt: null,
        startSoc: clean.active.startSoc,
        endSoc: clean.active.endSoc,
        odo: clean.active.odo,
        maxAt: clean.active.maxAt,
      }
      : null,
    sessions: clean.sessions.map((session) => ({ ...session })),
  };
}

/**
 * Что сохранить в chargeFacts после кнопки «Сохранить» в редакторе зарядки.
 * Тариф сохраняем всегда. Ручные кВт·ч/сумму — только если оператор их
 * действительно вводил: иначе автоматический расчёт замораживался бы на
 * текущем SOC (для идущей зарядки это давало неверную итоговую сумму).
 */
export function chargeFactForSave({
  tariffId,
  manual = false,
  manualKwh,
  manualAmount,
  kwh,
  amount,
} = {}) {
  const fact = { tariffId: String(tariffId || "") };
  const saveKwh = manualKwh === undefined ? manual : Boolean(manualKwh);
  const saveAmount = manualAmount === undefined ? manual : Boolean(manualAmount);
  if (saveKwh && Number.isFinite(Number(kwh)) && Number(kwh) > 0) fact.kwh = Number(kwh);
  if (saveAmount && Number.isFinite(Number(amount)) && Number(amount) >= 0) {
    fact.amount = Number(amount);
  }
  return fact;
}

/**
 * Оценка энергии, принятой ВВ-батареей: разница SOC × ёмкость, кВт·ч.
 * Это расчёт по процентам, без потерь и данных счётчика. Для некорректной
 * сессии или ёмкости возвращает null.
 */
export function chargeEnergyEstimate(session, capacityKwh = CHARGE_DEFAULT_CAPACITY_KWH) {
  if (!isRecord(session)) return null;
  const start = toSoc(session.startSoc);
  const end = toSoc(session.endSoc);
  const capacity = numeric(capacityKwh);
  if (start === null || end === null || end < start) return null;
  if (!Number.isFinite(capacity) || capacity <= 0) return null;
  return ((end - start) / 100) * capacity;
}

/**
 * Оценка стоимости одной зарядки: энергия × цена за кВт·ч.
 * Цена ноль допустима (покажет 0), отрицательная/нечисловая — null.
 */
export function chargeCostEstimate(session, pricePerKwh, capacityKwh = CHARGE_DEFAULT_CAPACITY_KWH) {
  const energy = chargeEnergyEstimate(session, capacityKwh);
  const price = numeric(pricePerKwh);
  if (energy === null || !Number.isFinite(price) || price < 0) return null;
  return energy * price;
}

/**
 * Оценка энергии из сети с учётом потерь: энергия в батарее / (1 − потери%).
 * Потери 0 дают исходную оценку; 100% и выше — null.
 */
export function chargeGridEnergyEstimate(
  session,
  capacityKwh = CHARGE_DEFAULT_CAPACITY_KWH,
  lossPct = CHARGE_DEFAULT_LOSS_PCT
) {
  const energy = chargeEnergyEstimate(session, capacityKwh);
  const loss = numeric(lossPct);
  if (energy === null || !Number.isFinite(loss) || loss < 0 || loss >= 100) return null;
  return energy / (1 - loss / 100);
}

/**
 * Фактические потери по показанию станции: 1 − (энергия в батарее / фактические кВт·ч).
 * Возвращает проценты 0…60 (выход за границы — плохие данные/ошибка ввода).
 */
export function chargeLossPctEstimate(
  session,
  actualKwh,
  capacityKwh = CHARGE_DEFAULT_CAPACITY_KWH
) {
  const base = chargeEnergyEstimate(session, capacityKwh);
  const actual = numeric(actualKwh);
  if (base === null || !Number.isFinite(actual) || actual <= 0) return null;
  const loss = (1 - base / actual) * 100;
  return Math.max(0, Math.min(60, loss));
}

/**
 * Обучаемая оценка потерь по последним замерам (самый свежий — первый).
 * Берёт до трёх значений с весами 1 / 0.5 / 0.25, чтобы реагировать на сезон
 * и не прыгать от одной случайной правки. Без замеров — стартовые 10.5%.
 */
export function chargeLearnedLossPct(samples) {
  if (!Array.isArray(samples)) return CHARGE_DEFAULT_LOSS_PCT;
  const values = samples.slice(0, 3).map(numeric).filter(Number.isFinite);
  if (!values.length) return CHARGE_DEFAULT_LOSS_PCT;
  const weights = [1, 0.5, 0.25];
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i] * weights[i];
    weight += weights[i];
  }
  return Math.max(0, Math.min(60, sum / weight));
}

/** Сумма оценок стоимостей по списку зарядок; нечисловые записи пропускаются. */
export function chargeCostTotal(sessions, pricePerKwh, capacityKwh = CHARGE_DEFAULT_CAPACITY_KWH) {
  if (!Array.isArray(sessions)) return 0;
  let total = 0;
  for (const session of sessions) {
    const cost = chargeCostEstimate(session, pricePerKwh, capacityKwh);
    if (cost !== null) total += cost;
  }
  return total;
}
