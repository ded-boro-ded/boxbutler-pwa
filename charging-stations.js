/**
 * Зарядные станции рядом с автомобилем и справочные тарифы операторов.
 *
 * Модуль чистый: без DOM, сети и таймеров. Каталог — снимок OpenStreetMap
 * (ODbL 1.0), который приложение читает локально. Координаты автомобиля
 * приходят с ГУ в /status; телефонная геолокация и чужие аккаунты не нужны.
 *
 * Важно: сумма в BoxButler — оценка. SOC, ёмкость и потери батареи не
 * заменяют счётчик станции. Тарифы операторов справочные и могут зависеть
 * от акций, мощности, времени и условий подключения.
 */

export const STATION_AUTO_MATCH_RADIUS_M = 80;
export const STATION_SEARCH_RADIUS_M = 1000;

const CONNECTOR_INFO = {
  type2: { label: "Type 2 (AC)", current: "ac" },
  type2_cable: { label: "Type 2 (AC)", current: "ac" },
  type1: { label: "Type 1 (AC)", current: "ac" },
  type3: { label: "Type 3 (AC)", current: "ac" },
  schuko: { label: "Schuko (AC)", current: "ac" },
  type2_combo: { label: "CCS2 (DC)", current: "dc" },
  type1_combo: { label: "CCS1 (DC)", current: "dc" },
  chademo: { label: "CHAdeMO (DC)", current: "dc" },
  gb_dc: { label: "GB/T DC", current: "dc" },
  gbt: { label: "GB/T DC", current: "dc" },
  nacs: { label: "NACS", current: null },
};

const OPERATOR_ALIASES = [
  {
    key: "malanka",
    label: "Маланка / Белоруснефть",
    short: "Маланка",
    pattern: /(?:маланк|malank|белоруснефт|belorusneft|belorusneft)/i,
  },
  {
    key: "batteryfly",
    label: "BatteryFly",
    short: "BatteryFly",
    pattern: /(?:battery\s*fly|batteryfly|электрохиз)/i,
  },
  {
    key: "evika",
    label: "Evika! (Белтелеком)",
    short: "Evika!",
    pattern: /(?:evika|evica|белтелеком|белтэлекам|beltelecom)/i,
  },
  {
    key: "forevo",
    label: "ForEVo",
    short: "ForEVo",
    pattern: /(?:forevo|чопперплюс)/i,
  },
  {
    key: "zaryadka",
    label: "Зарядка",
    short: "Зарядка",
    pattern: /(?:^|\s)(?:зарядка|zaryadka)(?:\.by)?(?:\s|$)/i,
  },
  {
    key: "iskra",
    label: "ISKRA",
    short: "ISKRA",
    pattern: /\biskra\b/i,
  },
  {
    key: "chargepoint",
    label: "ChargePoint",
    short: "ChargePoint",
    pattern: /\bchargepoint\b/i,
  },
];

/**
 * Справочные базовые тарифы. Это не биллинг оператора: акции, скидки и
 * динамические тарифы могут отличаться. Даты проверки и ссылки показываются
 * в интерфейсе рядом с рекомендацией.
 */
const TARIFF_GUIDES = {
  malanka: {
    checkedAt: "2026-12-26",
    sourceUrl: "https://malankabn.by/price",
    plans: [
      { id: "ac", label: "AC", connector: "ac", price: 0.55, unit: "kwh" },
      { id: "dc", label: "DC", connector: "dc", price: 0.73, unit: "kwh" },
    ],
    notes: [
      "Базовые дневные цены с 10.03.2026. Плата за простой коннектора после 20 минут и возможные ночные акции не входят в расчёт — уточняйте в приложении.",
    ],
  },
  evika: {
    checkedAt: "2026-12-26",
    sourceUrl: "https://evika.by/payment/",
    plans: [
      { id: "ac", label: "AC", connector: "ac", price: 0.54, unit: "kwh" },
      { id: "dc", label: "DC", connector: "dc", price: 0.72, unit: "kwh" },
    ],
    notes: [
      "Для физических лиц с НДС. Плата за занятие порта после 30 минут не входит в расчёт.",
    ],
  },
  batteryfly: {
    checkedAt: "2026-12-26",
    sourceUrl: "https://batteryfly.by/",
    plans: [
      { id: "ac", label: "AC", connector: "ac", price: 0.46, unit: "kwh" },
      { id: "dc", label: "DC", connector: "dc", price: 0.65, unit: "kwh", maxPowerBelowKw: 175 },
      {
        id: "dc-high",
        label: "DC от 175 кВт",
        connector: "dc",
        price: 0.73,
        unit: "kwh",
        minPowerKw: 175,
      },
    ],
    notes: [
      "Базовые цены. Скидки, AI-, ночные и партнёрские тарифы могут изменить стоимость — уточняйте в приложении BatteryFly.",
    ],
  },
  forevo: {
    checkedAt: "2026-12-26",
    sourceUrl: "https://forevo.by/prices/",
    plans: [
      { id: "ac", label: "AC", connector: "ac", price: 0.6, unit: "kwh" },
    ],
    ranges: [
      {
        id: "dc-range",
        label: "DC",
        connector: "dc",
        min: 0.55,
        max: 0.73,
        unit: "kwh",
      },
    ],
    notes: [
      "DC: 0,55–0,73 BYN/кВт·ч — зависит от станции и времени; ночные условия и исключения уточняйте в приложении forEVo.",
    ],
  },
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const n = Number(String(value).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function validLatLon(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon)
    && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    && !(lat === 0 && lon === 0);
}

function cleanText(value, max = 160) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function safeHttpUrl(value) {
  const raw = cleanText(value, 500);
  return /^https?:\/\/[^\s]+$/i.test(raw) ? raw : "";
}

function powerKw(value) {
  const raw = String(value ?? "").trim().replace(",", ".");
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : null;
}

function socketCount(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || raw === "no") return null;
  if (raw === "yes") return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 64 ? n : null;
}

function resolveOperator(rawOperator, rawBrand, network, placeName = "") {
  const combined = [rawOperator, rawBrand, network].filter(Boolean).join(" · ");
  for (const alias of OPERATOR_ALIASES) {
    if (alias.pattern.test(combined)) return alias;
  }
  // У части станций в OSM заполнено только name. Не угадываем оператора по
  // произвольным словам, но известные бренды в названии распознаём.
  for (const alias of OPERATOR_ALIASES) {
    if (placeName && alias.pattern.test(placeName)) return alias;
  }
  const label = cleanText(rawOperator || rawBrand, 100);
  return { key: "", label, short: label };
}

function connectorList(tags) {
  const byKind = new Map();
  for (const [tag, value] of Object.entries(tags)) {
    const match = tag.match(/^socket:([a-z0-9_]+)$/i);
    if (!match) continue;
    const rawKind = match[1].toLowerCase();
    const kind = rawKind === "type2_cable" ? "type2" : rawKind;
    if (!CONNECTOR_INFO[kind]) continue;
    const count = socketCount(value);
    if (count === null) continue;
    const existing = byKind.get(kind);
    if (existing) {
      existing.count = Math.max(existing.count, count);
      continue;
    }
    byKind.set(kind, {
      kind,
      label: CONNECTOR_INFO[kind].label,
      current: CONNECTOR_INFO[kind].current,
      count,
      powerKw: powerKw(tags[`socket:${rawKind}:output`]),
    });
  }
  return [...byKind.values()];
}

function stationAddress(tags) {
  const full = cleanText(tags["addr:full"], 240);
  if (full) return full;
  const street = cleanText(tags["addr:street"], 120);
  const number = cleanText(tags["addr:housenumber"], 30);
  const city = cleanText(tags["addr:city"], 80);
  const streetLine = [street, number].filter(Boolean).join(" ");
  const parts = [city, streetLine].filter(Boolean);
  if (parts.length) return parts.join(", ").slice(0, 240);
  return cleanText(tags["addr:place"], 240);
}

/**
 * Приводит объект станции к безопасному компактному виду. Возвращает null
 * для записей без валидных координат. Не добавляет никаких сетевых полей.
 */
export function normalizeStation(raw) {
  if (!isRecord(raw)) return null;
  const lat = finiteNumber(raw.lat);
  const lon = finiteNumber(raw.lon);
  if (!validLatLon(lat, lon)) return null;
  const id = cleanText(raw.id, 120);
  if (!id) return null;
  const operator = cleanText(raw.operator, 100);
  const operatorKey = cleanText(raw.operatorKey, 60).toLowerCase();
  const connectors = [];
  if (Array.isArray(raw.connectors)) {
    for (const item of raw.connectors) {
      if (!isRecord(item)) continue;
      const kind = cleanText(item.kind, 40).toLowerCase();
      const info = CONNECTOR_INFO[kind];
      if (!info) continue;
      const count = Math.max(1, Math.min(64, Math.trunc(finiteNumber(item.count) || 1)));
      const kw = finiteNumber(item.powerKw);
      connectors.push({
        kind,
        label: cleanText(item.label, 40) || info.label,
        current: info.current,
        count,
        powerKw: kw !== null && kw > 0 && kw <= 1000 ? kw : null,
      });
    }
  }
  const connectorMax = Math.max(0, ...connectors.map((item) => item.powerKw || 0));
  const rawMax = finiteNumber(raw.maxPowerKw);
  const maxPowerKw = Math.max(connectorMax, rawMax !== null && rawMax > 0 && rawMax <= 1000 ? rawMax : 0);
  return {
    id,
    name: cleanText(raw.name, 160) || cleanText(raw.operator, 100) || "Зарядная станция",
    operator,
    operatorKey,
    address: cleanText(raw.address, 240),
    lat,
    lon,
    connectors,
    hasAc: connectors.some((item) => item.current === "ac"),
    hasDc: connectors.some((item) => item.current === "dc"),
    maxPowerKw: maxPowerKw > 0 ? maxPowerKw : null,
    openingHours: cleanText(raw.openingHours, 100),
    access: cleanText(raw.access, 40),
    website: safeHttpUrl(raw.website),
    updatedAt: cleanText(raw.updatedAt, 40),
  };
}

/** Строит станцию из элемента Overpass (node/way/relation с lat/lon или center). */
export function stationFromOsmElement(element) {
  if (!isRecord(element) || !isRecord(element.tags)) return null;
  const lat = finiteNumber(element.lat ?? (element.center && element.center.lat));
  const lon = finiteNumber(element.lon ?? (element.center && element.center.lon));
  if (!validLatLon(lat, lon)) return null;
  const tags = element.tags;
  const identity = resolveOperator(tags.operator, tags.brand, tags.network, tags.name);
  const connectors = connectorList(tags);
  const topPower = powerKw(tags["charging_station:output"]);
  const maxPowerKw = Math.max(
    topPower || 0,
    ...connectors.map((item) => item.powerKw || 0)
  );
  const name = cleanText(tags["name:ru"], 160)
    || cleanText(tags.name, 160)
    || cleanText(tags["name:be"], 160)
    || cleanText(tags["brand:ru"], 160)
    || cleanText(tags.brand, 160)
    || identity.short
    || "Зарядная станция";
  return normalizeStation({
    id: `${element.type || "node"}/${element.id}`,
    name,
    operator: identity.label,
    operatorKey: identity.key,
    address: stationAddress(tags),
    lat,
    lon,
    connectors,
    maxPowerKw: maxPowerKw > 0 ? maxPowerKw : null,
    openingHours: tags.opening_hours,
    access: tags.access,
    website: tags.website || tags["contact:website"],
    updatedAt: tags.check_date,
  });
}

/**
 * Нормализует весь каталог. Строку JSON тоже принимает (удобно для тестов и
 * будущего импорта). При повреждённом корне возвращает null.
 */
export function normalizeStationCatalog(raw) {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isRecord(value) || !Array.isArray(value.stations)) return null;
  const stations = [];
  const seen = new Set();
  for (const item of value.stations) {
    const station = normalizeStation(item);
    if (!station || seen.has(station.id)) continue;
    seen.add(station.id);
    stations.push(station);
  }
  const meta = isRecord(value.meta) ? { ...value.meta } : {};
  return {
    meta,
    stations,
  };
}

export function catalogFromOsm(elements, { osmTimestamp = "", fetchedAt = "", area = "Беларусь" } = {}) {
  const stations = [];
  const seen = new Set();
  for (const element of Array.isArray(elements) ? elements : []) {
    const station = stationFromOsmElement(element);
    if (!station || seen.has(station.id)) continue;
    seen.add(station.id);
    stations.push(station);
  }
  stations.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  return {
    meta: {
      schema: 1,
      source: "OpenStreetMap",
      sourceUrl: "https://www.openstreetmap.org/copyright",
      license: "ODbL-1.0",
      licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
      area,
      count: stations.length,
      osmTimestamp,
      fetchedAt,
      attribution: "Данные © участники OpenStreetMap, ODbL 1.0",
    },
    stations,
  };
}

/** Расстояние по большой окружности (формула гаверсинуса), метры. */
export function distanceMeters(a, b) {
  if (!isRecord(a) || !isRecord(b)) return null;
  const lat1 = finiteNumber(a.lat);
  const lon1 = finiteNumber(a.lon);
  const lat2 = finiteNumber(b.lat);
  const lon2 = finiteNumber(b.lon);
  if (!validLatLon(lat1, lon1) || !validLatLon(lat2, lon2)) return null;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/**
 * Станции в радиусе, ближайшие первыми. Возвращает новые объекты с distanceM;
 * исходный каталог не мутирует. radiusM = 0 отключает ограничение радиуса.
 */
export function nearbyStations(stations, point, { radiusM = STATION_SEARCH_RADIUS_M, limit = 8 } = {}) {
  if (!Array.isArray(stations)) return [];
  const max = Number.isFinite(Number(radiusM)) && Number(radiusM) > 0 ? Number(radiusM) : Infinity;
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(50, Math.trunc(Number(limit)))) : 8;
  const found = [];
  for (const station of stations) {
    const distance = distanceMeters(station, point);
    if (distance === null || distance > max) continue;
    found.push({ ...station, distanceM: Math.round(distance) });
  }
  found.sort((a, b) => a.distanceM - b.distanceM
    || String(a.name).localeCompare(String(b.name), "ru")
    || String(a.id).localeCompare(String(b.id), "en"));
  return found.slice(0, cap);
}

/**
 * Автоматически выбирает станцию, только если она единственная в тесном
 * радиусе. Две станции рядом (например, AC и DC на одной парковке) требуют
 * выбора пользователя — угадывать по названию нельзя.
 */
export function pickAutoStation(stations, point, { radiusM = STATION_AUTO_MATCH_RADIUS_M } = {}) {
  const found = nearbyStations(stations, point, { radiusM, limit: 2 });
  return found.length === 1 ? found[0] : null;
}

function guideFor(operatorKey) {
  return operatorKey && Object.prototype.hasOwnProperty.call(TARIFF_GUIDES, operatorKey)
    ? TARIFF_GUIDES[operatorKey]
    : null;
}

function connectorAllowed(station, connector) {
  if (!connector) return true;
  if (connector === "ac") return station.hasAc || !station.hasDc;
  if (connector === "dc") return station.hasDc || !station.hasAc;
  return true;
}

function powerFilter(plan, maxPowerKw) {
  if (!plan.minPowerKw && !plan.maxPowerBelowKw) return true;
  if (maxPowerKw === null || maxPowerKw === undefined) return true;
  if (plan.minPowerKw && maxPowerKw < plan.minPowerKw) return false;
  if (plan.maxPowerBelowKw && maxPowerKw >= plan.maxPowerBelowKw) return false;
  return true;
}

/**
 * Справочные тарифы, подходящие выбранной станции. Точные планы можно
 * применить к оценке; диапазоны показываются только текстом. Для станции с
 * неизвестной мощностью BatteryFly оба DC-плана остаются вариантами — цена
 * не угадывается.
 */
export function stationTariffAdvice(station) {
  const normalized = normalizeStation(station);
  if (!normalized) return null;
  const guide = guideFor(normalized.operatorKey);
  if (!guide) return null;
  const plans = [];
  for (const plan of Array.isArray(guide.plans) ? guide.plans : []) {
    if (!connectorAllowed(normalized, plan.connector)) continue;
    if (!powerFilter(plan, normalized.maxPowerKw)) continue;
    plans.push({ ...plan });
  }
  const ranges = [];
  for (const range of Array.isArray(guide.ranges) ? guide.ranges : []) {
    if (!connectorAllowed(normalized, range.connector)) continue;
    ranges.push({ ...range });
  }
  if (!plans.length && !ranges.length) return null;
  const short = (OPERATOR_ALIASES.find((item) => item.key === normalized.operatorKey) || {}).short
    || normalized.operator;
  return {
    operatorKey: normalized.operatorKey,
    operator: normalized.operator || short,
    checkedAt: guide.checkedAt,
    sourceUrl: guide.sourceUrl,
    notes: Array.isArray(guide.notes) ? [...guide.notes] : [],
    plans: plans.map((plan) => ({
      ...plan,
      name: `${short} · ${plan.label}`,
    })),
    ranges,
  };
}

/**
 * Однозначный тариф для автоматического применения. Не применяем, если
 * разъёмы неизвестны (AC и DC оба false), станция поддерживает оба типа или
 * у оператора остаётся диапазон/несколько вариантов. Иначе ошибка на одной
 * неподтверждённой станции молча занизила бы или завысила сумму.
 */
export function autoOperatorPlan(station) {
  const normalized = normalizeStation(station);
  if (!normalized || normalized.hasAc === normalized.hasDc) return null;
  const advice = stationTariffAdvice(normalized);
  if (!advice || advice.plans.length !== 1 || advice.ranges.length !== 0) return null;
  return advice.plans[0];
}

/** Имя для нового пользовательского тарифа из справочного плана. */
export function operatorPlanName(operator, planLabel) {
  return `${cleanText(operator, 60) || "Оператор"} · ${cleanText(planLabel, 40) || "тариф"}`.slice(0, 80);
}

/**
 * Длительность сессии. Для завершённой — endedAt. Для активной — до
 * последнего подтверждённого роста SOC (maxAt), а не до текущих часов: иначе
 * стоянка на 100 % или после остановки зарядки начисляла бы минуты простоя.
 * Если maxAt нет (старые/упрощённые данные), используется now.
 */
export function chargeSessionDurationMs(session, now = Date.now()) {
  if (!isRecord(session)) return null;
  const startedAt = finiteNumber(session.startedAt);
  if (startedAt === null || startedAt < 0) return null;
  const endedRaw = session.endedAt;
  const active = endedRaw === null || endedRaw === undefined || Number(endedRaw) === 0;
  const lastGrowthRaw = finiteNumber(session.maxAt);
  const endedAt = active
    ? (lastGrowthRaw !== null && lastGrowthRaw >= startedAt ? lastGrowthRaw : finiteNumber(now))
    : finiteNumber(endedRaw);
  if (endedAt === null || endedAt < startedAt) return null;
  return endedAt - startedAt;
}

/** Человеческая длительность: «1 ч 20 мин», «45 мин», «меньше минуты». */
export function formatChargeDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 60000) return "меньше минуты";
  const totalMinutes = Math.floor(n / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} мин`;
  return minutes ? `${hours} ч ${minutes} мин` : `${hours} ч`;
}

/** Оценка стоимости по минутному тарифу. Некорректные значения → null. */
export function chargeMinuteCost(durationMs, pricePerMinute) {
  const ms = finiteNumber(durationMs);
  const price = finiteNumber(pricePerMinute);
  if (ms === null || ms < 0 || price === null || price < 0) return null;
  return (ms / 60000) * price;
}
