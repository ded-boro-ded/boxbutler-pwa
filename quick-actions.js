/**
 * Quick Settings BoxButler — JavaScript-клей для нативных плиток Android.
 *
 * Настройки Telegram-релея BoxButler живут в localStorage WebView. Нативная
 * плитка (QuickHeatTileService / QuickCoolTileService / QuickStopTileService)
 * не может читать localStorage, поэтому этот модуль при загрузке приложения и
 * при каждом изменении настроек релея передаёт их в приватные
 * SharedPreferences через Capacitor-плагин QuickActions. После этого плитки
 * работают без открытия приложения: нативный JobService сам отправляет
 * команды в Telegram Bot API.
 *
 * Токен и chat id никогда не логируются. В PWA/браузере модуль ничего не
 * делает: там нет Capacitor-плагина QuickActions.
 *
 * Подключение (одной строкой в mobile/app.js рядом с другими импортами):
 *   import "./quick-actions.js";
 * Или тегом <script type="module" src="quick-actions.js"></script>.
 */

import {
  RELAY_BOT_INVALID,
  RELAY_CHAT_EMPTY,
  RELAY_CHAT_INVALID,
  RELAY_THREAD_INVALID,
  RELAY_TOKEN_EMPTY,
  RELAY_TOKEN_INVALID,
  normalizeBotUsername,
  normalizeRelayChat,
  normalizeRelayThread,
  relayOnMinutes,
  relayTokenLooksValid,
  withBotMention,
} from "./tgrelay.js";

/** Те же ключи localStorage, что и в mobile/app.js (Ключи/сохранение настроек). */
export const QUICK_ACTION_KEYS = Object.freeze({
  enabled: "butler.tgrelay.enabled",
  token: "butler.tgrelay.token",
  chat: "butler.tgrelay.chat",
  thread: "butler.tgrelay.thread",
  bot: "butler.tgrelay.bot",
  autoOff: "butler.autoOff",
});

/**
 * Пресеты плиток. Совпадают с кнопками BoxButler «Прогрев» и «Снежинка»
 * (quickHeat / quickSnow в app.js) и с quickModeFlags в climate.js.
 * «Стоп» — это только выключение климата (/climoff), а не машины.
 */
export const QUICK_ACTION_PRESETS = Object.freeze({
  heat: Object.freeze({
    label: "Прогрев",
    target: 26,
    fan: 8,
    flow: 40, // ноги + стекло
    seat: 2,
    ac: false,
    recirc: false, // наружный воздух
  }),
  cool: Object.freeze({
    label: "Охлаждение",
    target: 16,
    fan: 8,
    flow: 10, // лицо
    seat: 0,
    ac: true,
    recirc: true, // рециркуляция салона
  }),
  stop: Object.freeze({ label: "Стоп климата" }),
});

/** Коды причин, которые понимает нативная сторона (QuickActionConfig). */
export const QUICK_ACTION_REASONS = Object.freeze([
  "disabled",
  "token_empty",
  "token_invalid",
  "chat_empty",
  "chat_invalid",
  "thread_invalid",
  "bot_invalid",
  "not_synced",
]);

function readValue(storage, key) {
  try {
    return storage && typeof storage.getItem === "function" ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function text(value) {
  return String(value ?? "").trim();
}

/** Как settings.autoOffMin в app.js: null → 30; 0..60; мусор → 30. */
export function readQuickActionAutoOffMin(storage) {
  const raw = readValue(storage, QUICK_ACTION_KEYS.autoOff);
  if (raw === null) return 30;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 30;
  return Math.min(60, Math.round(n));
}

/** Сырые значения релея из localStorage. */
export function readRelaySettings(storage) {
  return {
    enabled: readValue(storage, QUICK_ACTION_KEYS.enabled) === "1",
    token: text(readValue(storage, QUICK_ACTION_KEYS.token)),
    chat: text(readValue(storage, QUICK_ACTION_KEYS.chat)),
    thread: text(readValue(storage, QUICK_ACTION_KEYS.thread)),
    bot: text(readValue(storage, QUICK_ACTION_KEYS.bot)),
  };
}

/** Та же проверка, что tgRelayConfigProblem() в app.js. Возвращает код причины. */
export function quickActionsProblemCode(storage) {
  const s = readRelaySettings(storage);
  if (!s.enabled) return "disabled";
  if (!s.token) return "token_empty";
  if (!relayTokenLooksValid(s.token)) return "token_invalid";
  if (!s.chat) return "chat_empty";
  if (!normalizeRelayChat(s.chat)) return "chat_invalid";
  if (s.thread && !normalizeRelayThread(s.thread)) return "thread_invalid";
  if (!normalizeBotUsername(s.bot)) return "bot_invalid";
  return "";
}

/**
 * Данные для нативного плагина QuickActions.sync().
 * Если релей выключен или настроен неверно, передаётся enabled=false без
 * токена/чата — нативная сторона не должна хранить старый готовый конфиг.
 */
export function readQuickActionsSyncPayload(storage) {
  const s = readRelaySettings(storage);
  const reason = quickActionsProblemCode(storage);
  const ready = !reason;
  return {
    enabled: ready,
    token: ready ? s.token : "",
    chat: ready ? normalizeRelayChat(s.chat) : "",
    thread: ready ? normalizeRelayThread(s.thread) : "",
    bot: ready ? normalizeBotUsername(s.bot) : "",
    autoOffMin: readQuickActionAutoOffMin(storage),
    reason: ready ? "" : reason,
  };
}

/** Человеческие причины для справки/тестов; совпадают с нативными подсказками. */
export function quickActionsProblemText(code) {
  switch (code) {
    case "disabled":
      return "Telegram-релей выключен в BoxButler";
    case "token_empty":
      return RELAY_TOKEN_EMPTY;
    case "token_invalid":
      return RELAY_TOKEN_INVALID;
    case "chat_empty":
      return RELAY_CHAT_EMPTY;
    case "chat_invalid":
      return RELAY_CHAT_INVALID;
    case "thread_invalid":
      return RELAY_THREAD_INVALID;
    case "bot_invalid":
      return RELAY_BOT_INVALID;
    case "not_synced":
      return "Плитки ещё не получали настройки — откройте BoxButler.";
    default:
      return "";
  }
}

/**
 * Команды Telegram-релея для действия плитки. Возвращает массив исходящих
 * текстов (с @упоминанием бота машины, если username задан). Неизвестное
 * действие → пустой массив. Это точный аналог QuickActionProtocol.java:
 * при изменении синхронизировать оба файла и тесты.
 */
export function buildQuickActionCommands(action, { autoOffMin = 30, bot = "" } = {}) {
  const minutes = relayOnMinutes(autoOffMin);
  const mention = bot => command => withBotMention(command, bot);
  const map = mention(bot);
  if (action === "heat") {
    return [
      "/auto off",
      "/temp 26",
      "/flow 40",
      "/fan 8",
      "/seat 2",
      "/ac off",
      "/recirc out",
      `/on ${minutes}`,
    ].map(map);
  }
  if (action === "cool") {
    return [
      "/auto off",
      "/temp 16",
      "/flow 10",
      "/fan 8",
      "/seat 0",
      "/ac on",
      "/recirc in",
      `/on ${minutes}`,
    ].map(map);
  }
  if (action === "stop") return [map("/climoff")];
  return [];
}

function isRelevantStorageKey(key) {
  if (key === null || key === undefined) return true;
  const name = String(key);
  return name.startsWith("butler.tgrelay.") || name === QUICK_ACTION_KEYS.autoOff;
}

/**
 * Подключить синхронизацию localStorage → QuickActions.sync().
 * Возвращает { syncNow, stop } или null вне окна/без storage.
 *
 * Надёжность: синхронизация запускается при загрузке, при каждом изменении
 * ключей релея/автоотключения (перехват Storage.prototype.setItem/removeItem/
 * clear), по событию видимости/фокуса/страницы и раз в секунду, пока
 * документ видим (страховка на случай, если app.js сохранит настройки иным
 * способом). Лишние вызовы отсекаются сравнением с последним отправленным
 * снимком. Токен не выводится в console и не попадает в ошибки.
 */
export function installQuickActions(options = {}) {
  const win = options.window ?? (typeof window !== "undefined" ? window : null);
  const storage = options.storage ?? (win && win.localStorage) ?? null;
  if (!win || !storage) return null;
  const doc = win.document || null;
  const timers = options.timers || {
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: id => globalThis.clearInterval(id),
  };
  const pollMs = Number(options.pollMs) > 0 ? Number(options.pollMs) : 1000;

  let lastKey = "";
  let stopped = false;
  let timerId = null;
  let restoreStorage = null;

  const getPlugin = () => {
    if (typeof options.getPlugin === "function") return options.getPlugin();
    const cap = win.Capacitor;
    return cap && cap.Plugins ? cap.Plugins.QuickActions : null;
  };

  const syncNow = () => {
    if (stopped) return false;
    let payload;
    try {
      payload = readQuickActionsSyncPayload(storage);
    } catch {
      return false;
    }
    const key = JSON.stringify(payload);
    if (key === lastKey) return true;
    const plugin = getPlugin();
    if (!plugin || typeof plugin.sync !== "function") return false;
    lastKey = key;
    try {
      const result = plugin.sync(payload);
      if (result && typeof result.catch === "function") {
        result.catch(() => {
          if (lastKey === key) lastKey = "";
        });
      }
    } catch {
      if (lastKey === key) lastKey = "";
      return false;
    }
    return true;
  };

  syncNow();

  if (doc && typeof doc.addEventListener === "function") {
    doc.addEventListener("visibilitychange", () => {
      if (!doc.hidden) syncNow();
    });
  }
  if (typeof win.addEventListener === "function") {
    win.addEventListener("pageshow", syncNow);
    win.addEventListener("focus", syncNow);
    win.addEventListener("pagehide", syncNow);
    win.addEventListener("resume", syncNow);
  }
  if (timers && typeof timers.setInterval === "function") {
    timerId = timers.setInterval(() => {
      if (!doc || !doc.hidden) syncNow();
    }, pollMs);
  }

  const proto =
    options.storagePrototype ??
    (typeof Storage !== "undefined" ? Storage.prototype : null);
  if (
    proto &&
    typeof proto.setItem === "function" &&
    typeof proto.removeItem === "function" &&
    typeof proto.clear === "function" &&
    !proto.__boxbutlerQuickActionsPatched
  ) {
    const originalSet = proto.setItem;
    const originalRemove = proto.removeItem;
    const originalClear = proto.clear;
    const installedSet = function setItem(key, value) {
      const result = originalSet.call(this, key, value);
      if (isRelevantStorageKey(key)) {
        try {
          syncNow();
        } catch {
          /* никогда не ломаем сохранение настроек из-за плитки */
        }
      }
      return result;
    };
    const installedRemove = function removeItem(key) {
      const result = originalRemove.call(this, key);
      if (isRelevantStorageKey(key)) {
        try {
          syncNow();
        } catch {
          /* ignore */
        }
      }
      return result;
    };
    const installedClear = function clear() {
      const result = originalClear.call(this);
      try {
        syncNow();
      } catch {
        /* ignore */
      }
      return result;
    };
    try {
      proto.setItem = installedSet;
      proto.removeItem = installedRemove;
      proto.clear = installedClear;
      Object.defineProperty(proto, "__boxbutlerQuickActionsPatched", {
        value: true,
        configurable: true,
        enumerable: false,
        writable: true,
      });
      restoreStorage = () => {
        try {
          if (proto.setItem === installedSet && proto.removeItem === installedRemove && proto.clear === installedClear) {
            proto.setItem = originalSet;
            proto.removeItem = originalRemove;
            proto.clear = originalClear;
            delete proto.__boxbutlerQuickActionsPatched;
          }
        } catch {
          /* ignore */
        }
      };
    } catch {
      /* некоторые WebView запрещают менять Storage.prototype — работает опрос */
      restoreStorage = null;
    }
  }

  return {
    syncNow,
    stop() {
      if (stopped) return;
      stopped = true;
      if (timerId !== null && timers && typeof timers.clearInterval === "function") {
        timers.clearInterval(timerId);
        timerId = null;
      }
      if (restoreStorage) restoreStorage();
    },
  };
}

function isNativeCapacitor(win) {
  const cap = win && win.Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === "function") return Boolean(cap.isNativePlatform());
  if (typeof cap.getPlatform === "function") return cap.getPlatform() !== "web";
  return Boolean(cap.Plugins && cap.Plugins.QuickActions);
}

let autoInstance = null;

/** Автоподключение в Android WebView (в браузере/PWA ничего не делает). */
export function autoInstallQuickActions(win = typeof window !== "undefined" ? window : null) {
  if (autoInstance || !win || !win.document) return autoInstance;
  if (isNativeCapacitor(win)) {
    autoInstance = installQuickActions({ window: win });
    return autoInstance;
  }
  if (!win.Capacitor) {
    let tries = 0;
    const probe = globalThis.setInterval(() => {
      tries += 1;
      if (isNativeCapacitor(win)) {
        globalThis.clearInterval(probe);
        if (!autoInstance) autoInstance = installQuickActions({ window: win });
      } else if (tries >= 60) {
        globalThis.clearInterval(probe);
      }
    }, 250);
  }
  return null;
}

autoInstallQuickActions();
