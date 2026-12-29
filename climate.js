/**
 * Климат: состояние, команды, симулятор — без DOM, чтобы тестировать в Node.
 * Те же правила, что в Python-версии: 16…30 °C, обдув 0…8, подогрев/вентиляция 0…3.
 */

export const MIN_TARGET = 16;
export const MAX_TARGET = 30;
export const TARGET_STEP = 0.5;
export const MAX_FAN = 8;
export const MAX_SEAT = 3;
export const MAX_VENT = 3;

/**
 * Какие быстрые режимы сейчас подтверждаются состоянием климата.
 * Параметры взяты со штатных сценариев ГУ (21.12.2026):
 *  «Быстрый прогрев» — 26°, ноги+стекло, A/C выкл, наружная рециркуляция,
 *  подогрев сиденья 2; в BoxButler дополнительно максимальный обдув 8
 *  (штатный замер скорость не менял, но для прогрева так логичнее);
 *  «Быстрое охлаждение» — 16°, в лицо, обдув 8, A/C вкл, рециркуляция
 *  салона, подогрев сиденья выкл (вентиляцию сиденья не трогает).
 */
export function quickModeFlags(state = {}) {
  const power = Boolean(state.power);
  const target = Number(state.target);
  const fan = Number(state.fan);
  return {
    heat: power && target === 26 && state.airflow === "feet_glass" && fan === MAX_FAN
      && Number(state.seat) === 2 && state.ac === false && state.recirc === false,
    cool: power && target === MIN_TARGET && state.airflow === "face" && fan === MAX_FAN
      && state.ac === true && state.recirc === true && Number(state.seat) === 0,
  };
}

export const AIRFLOWS = [
  { id: "face", label: "Лицо", short: "лицо" },
  { id: "feet", label: "Ноги", short: "ноги" },
  { id: "glass", label: "Стекло", short: "лобовое" },
  { id: "face_feet", label: "Лицо + ноги", short: "лицо и ноги" },
  { id: "feet_glass", label: "Ноги + стекло", short: "ноги и лобовое" },
];

export const AIRFLOW_LABEL = Object.fromEntries(AIRFLOWS.map((a) => [a.id, a.label]));

export class ClimateError extends Error {}

export class NeedsPower extends ClimateError {
  constructor() {
    super("Сначала включите климат");
  }
}

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function roundHalf(value) {
  return Math.round(value * 2) / 2;
}

export function fmtTemp(value) {
  return Number(value).toFixed(1).replace(/\.0$/, "");
}

export function defaultState(overrides = {}) {
  return {
    power: false,
    target: 22,
    cabin: 18.4,
    outside: null,
    outsideSource: null,
    fan: 0,
    seat: 0,
    vent: 0,
    airflow: "face_feet",
    auto: false,
    ac: true,
    recirc: false,
    autoOffAt: null,
    updatedAt: Date.now(),
    ...overrides,
  };
}

export function autoFan(state) {
  const delta = Math.abs(state.target - state.cabin);
  return clamp(Math.round(delta * 1.1 + 0.6), 1, MAX_FAN);
}

/**
 * Применить команду. Возвращает { state, note } либо бросает ClimateError.
 */
export function applyCommand(state, kind, value = null) {
  const next = { ...state };
  let note = null;

  switch (kind) {
    case "power_on": {
      if (next.power) return { state: next, note: null };
      const fan = next.fan || (next.auto ? autoFan(next) : 2);
      next.power = true;
      next.fan = clamp(fan, 1, MAX_FAN);
      next.autoOffAt = Date.now() + 30 * 60 * 1000;
      note = "Климат включён";
      break;
    }
    case "power_off":
    case "power_off_car": {
      if (!next.power) return { state: next, note: null };
      next.power = false;
      next.fan = 0;
      next.seat = 0;
      next.vent = 0;
      next.autoOffAt = null;
      note = kind === "power_off_car" ? "Машина выключена" : "Климат выключен";
      break;
    }
    case "set_target": {
      const target = clamp(roundHalf(Number(value)), MIN_TARGET, MAX_TARGET);
      if (target === next.target) return { state: next, note: null };
      next.target = target;
      if (next.power && next.auto) next.fan = autoFan(next);
      note = `Цель ${fmtTemp(target)} °C`;
      break;
    }
    case "step_target": {
      return applyCommand(next, "set_target", next.target + Number(value || 0));
    }
    case "set_fan": {
      const fan = clamp(Math.round(Number(value || 0)), 0, MAX_FAN);
      if (fan > 0 && !next.power) throw new NeedsPower();
      if (fan === next.fan && !next.auto) return { state: next, note: null };
      next.fan = fan;
      next.auto = false;
      note = fan === 0 ? "Обдув выключен" : `Обдув ${fan}/${MAX_FAN}`;
      break;
    }
    case "set_seat": {
      const seat = clamp(Math.round(Number(value || 0)), 0, MAX_SEAT);
      if (seat > 0 && !next.power) throw new NeedsPower();
      if (seat === next.seat && next.vent === 0) return { state: next, note: null };
      next.seat = seat;
      next.vent = 0;
      note = seat === 0 ? "Подогрев сиденья выключен" : `Подогрев сиденья ${seat}/${MAX_SEAT}`;
      break;
    }
    case "clear_seat_heat": {
      // «Быстрое охлаждение» снимает подогрев, но не выключает уже включённую
      // вентиляцию сиденья (так делает штатный сценарий ГУ).
      if (next.seat === 0) return { state: next, note: null };
      next.seat = 0;
      note = "Подогрев сиденья выключен";
      break;
    }
    case "set_vent": {
      const vent = clamp(Math.round(Number(value || 0)), 0, MAX_VENT);
      if (vent > 0 && !next.power) throw new NeedsPower();
      if (vent === next.vent && next.seat === 0) return { state: next, note: null };
      next.vent = vent;
      next.seat = 0;
      note = vent === 0 ? "Вентиляция сиденья выключена" : `Вентиляция сиденья ${vent}/${MAX_VENT}`;
      break;
    }
    case "set_ac": {
      const on = Boolean(value);
      if (on === next.ac) return { state: next, note: null };
      next.ac = on;
      note = on ? "A/C включён" : "A/C выключен";
      break;
    }
    case "set_recirc": {
      const inside = Boolean(value);
      if (inside === next.recirc) return { state: next, note: null };
      next.recirc = inside;
      note = inside ? "Рециркуляция: салон" : "Рециркуляция: наружный воздух";
      break;
    }
    case "set_airflow": {
      if (value === "face_glass") value = "feet_glass";
      if (!AIRFLOW_LABEL[value]) throw new ClimateError("Неизвестное направление обдува");
      if (value === next.airflow) return { state: next, note: null };
      // Направление обдува не должно менять скорость вентилятора: 8 ступеней
      // доступны в любом режиме (лицо, ноги, стекло, комбинации).
      next.airflow = value;
      next.auto = false; // ручной выбор режима выключает авто-обдув
      note = `Поток: ${AIRFLOW_LABEL[value].toLowerCase()}`;
      break;
    }
    case "set_auto": {
      const auto = Boolean(value);
      if (auto && !next.power) throw new NeedsPower();
      if (auto === next.auto) return { state: next, note: null };
      next.auto = auto;
      if (auto && next.power) next.fan = autoFan(next);
      note = auto ? "Авто-обдув включён" : "Авто-обдув выключен";
      break;
    }
    case "set_outside": {
      next.outside = clamp(Number(value), -30, 50);
      next.outsideSource = "manual";
      note = null;
      break;
    }
    default:
      throw new ClimateError("Неизвестная команда");
  }

  next.updatedAt = Date.now();
  return { state: next, note };
}

/**
 * Шаг симулятора. dt — секунды. Возвращает { state, note }.
 * Мутирует переданный объект только через копию.
 */
export function stepState(state, dt) {
  const next = { ...state };
  let note = null;
  let changed = false;

  if (next.power && next.auto) {
    const fan = autoFan(next);
    if (fan !== next.fan) {
      next.fan = fan;
      changed = true;
    }
  }

  if (next.power && next.autoOffAt && Date.now() >= next.autoOffAt) {
    next.power = false;
    next.fan = 0;
    next.seat = 0;
    next.vent = 0;
    next.autoOffAt = null;
    note = "Климат выключен автоматически (страховка по таймеру)";
    changed = true;
  }

  if (next.power) {
    if (next.fan > 0) {
      const k = 0.01 + 0.07 * (next.fan / MAX_FAN);
      const delta = next.target - next.cabin;
      const tick = delta * (1 - Math.exp(-k * dt));
      if (Math.abs(tick) > 0.0005) {
        next.cabin += tick;
        changed = true;
      }
    }
    if (Math.abs(next.target - next.cabin) < 0.02 && next.cabin !== next.target) {
      next.cabin = next.target;
      changed = true;
    }
  } else if (next.outside !== null && next.outside !== undefined
          && Math.abs(next.cabin - next.outside) > 0.02) {
    next.cabin += (next.outside - next.cabin) * (1 - Math.exp(-0.0015 * dt));
    changed = true;
  }

  if (changed) next.updatedAt = Date.now();
  return { state: next, note, changed };
}

export function remainingAutoOff(state) {
  if (!state.power || !state.autoOffAt) return 0;
  return Math.max(0, Math.floor((state.autoOffAt - Date.now()) / 1000));
}

export function isCooling(state) {
  return state.target < state.cabin - 0.15;
}

export function isHeating(state) {
  return state.target > state.cabin + 0.15;
}

/**
 * Направление теплопотока по разнице температуры салона и цели.
 * "cool" — цель ниже салона, "heat" — выше, "neutral" — в пределах допуска.
 */
export function airFlowTone(state) {
  if (isCooling(state)) return "cool";
  if (isHeating(state)) return "heat";
  return "neutral";
}

export function statusText(state) {
  const lines = [];
  if (state.power) {
    lines.push(`🚗 Климат включён · ${isCooling(state) ? "охлаждение" : "нагрев"}`);
  } else {
    lines.push("🚗 Климат выключен");
  }
  lines.push(`🌡 В салоне ${fmtTemp(state.cabin)} °C · цель ${fmtTemp(state.target)} °C`);
  if (state.power) {
    const auto = state.auto ? " · авто" : "";
    lines.push(`🌀 Обдув ${state.fan}/${MAX_FAN}${auto} · ${AIRFLOW_LABEL[state.airflow]}`);
    if (state.seat) lines.push(`🔥 Подогрев сиденья ${state.seat}/${MAX_SEAT}`);
    else if (state.vent) lines.push(`❄️ Вентиляция сиденья ${state.vent}/${MAX_VENT}`);
    else lines.push("🪑 Сиденье: без подогрева и вентиляции");
    const left = remainingAutoOff(state);
    if (left) lines.push(`⏳ Автоотключение через ${Math.max(1, Math.ceil(left / 60))} мин`);
  } else {
    lines.push("🌀 Обдув выключен · 🪑 Сиденье выключено");
  }
  return lines.join("\n");
}
