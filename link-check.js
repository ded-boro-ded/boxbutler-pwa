/**
 * «Проверка связи» BoxButler: чистые функции без DOM, сети и таймеров.
 *
 * Принимает уже известные приложению состояния Telegram-релея, ответов /status,
 * /screen и /ip и превращает их в человеческие карточки: что работает, что нет,
 * почему и что сделать. Время передаётся снаружи, поэтому тесты офлайн
 * детерминированы (`node --test mobile/test/link-check.test.mjs`).
 */

/** Минимальные версии, с которыми совместим актуальный экран ГУ BoxButler. */
export const LINK_CHECK_MIN_DFBOX_APP = "1.5.50";
export const LINK_CHECK_MIN_FIRMWARE = "1.4.21";

/** Сколько ждём ответ на служебный запрос, прежде чем сказать об этом. */
export const LINK_CHECK_REPLY_TIMEOUT_MS = 30000;

/** Версия из ответа модуля на /ip: строка «Версия: 1.4.21». */
export function parseFirmwareVersion(text) {
  const match = String(text ?? "").match(/Версия:\s*v?(\d+(?:\.\d+)+(?:[-+][0-9A-Za-z.-]+)?)/i);
  return match ? match[1] : "";
}

/** Ответ именно на /ip (а не стартовое сообщение бота с той же строкой «Версия:»). */
export function looksLikeIpReply(text) {
  return /^\s*Модуль\s+\S/.test(String(text ?? ""));
}

/** Сравнение версий по числовым компонентам: 1.4.21 >= 1.4.21, 1.4.9 < 1.4.21. */
export function versionAtLeast(version, minimum) {
  const parts = (value) =>
    String(value ?? "")
      .replace(/^v/i, "")
      .split(/[+-]/)[0]
      .split(".")
      .map((part) => Number(part) || 0);
  const a = parts(version);
  const b = parts(minimum);
  if (!a.length || !b.length) return false;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return true;
}

/** «12 с назад», «3 мин назад» — так же, как в остальном интерфейсе. */
export function linkAgeText(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return "нет данных";
  const sec = Math.max(0, Math.floor(Number(ms) / 1000));
  if (sec < 15) return "только что";
  if (sec < 60) return `${sec} с назад`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  return `${Math.round(hours / 24)} дн назад`;
}

export function linkClockText(ts) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return "—";
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function whenText(ts, now) {
  const value = Number(ts);
  if (!Number.isFinite(value) || value <= 0) return "время неизвестно";
  return `${linkClockText(value)} · ${linkAgeText(now - value)}`;
}

/** Конкретная подсказка по тексту ошибки Telegram-релея. */
export function relayErrorHint(error) {
  const text = String(error ?? "");
  if (/webhook|409/i.test(text)) {
    return "У бота BoxButler включён webhook — снимите его или используйте другого бота, затем нажмите «Проверить сейчас».";
  }
  if (/токен|401|403|BotFather/i.test(text)) {
    return "Проверьте токен бота BoxButler у @BotFather в Настройках → Связь и сохраните его.";
  }
  if (/429/.test(text)) {
    return "Telegram временно ограничил отправку — подождите несколько минут и повторите.";
  }
  if (/400|ID канала|ID темы|ID канала\/группы|чат/i.test(text)) {
    return "Проверьте ID канала/группы и ID темы в Настройках → Связь.";
  }
  if (/404/.test(text)) {
    return "Проверьте токен и ID канала/группы в Настройках → Связь.";
  }
  if (/интернет|сет|timeout|тайм|вовремя|fetch|Network|ECONN|ENOTFOUND|abort|Telegram не принял запрос|Telegram не ответил/i.test(text)) {
    return "Проверьте интернет на телефоне и повторите. Если сеть есть, Telegram может быть временно недоступен.";
  }
  return "Нажмите «Проверить сейчас». Если ошибка повторяется, откройте Настройки → Связь и проверьте токен, ID канала и бота машины.";
}

function statusErrorHint(error) {
  const text = String(error ?? "");
  if (/Telegram|токен|webhook|401|403|409|429|400|404/i.test(text)) return relayErrorHint(text);
  if (/не ответил|нет ответа|за 25 с|timeout|тайм/i.test(text)) {
    return "ГУ не ответило на /status. Проверьте, что DF Box Связь запущен, бот машины в сети и телефон имеет интернет; затем нажмите «Проверить сейчас».";
  }
  return "Нажмите «Проверить сейчас». Если ошибка повторяется, проверьте DF Box Связь и настройки релея.";
}

const SCREEN_ACTION =
  "Проверьте: DF Box Связь 1.5.50+, прошивка модуля 1.4.21+, машина не спит и ГУ на связи. Затем нажмите «Проверить сейчас».";

/**
 * Собрать модель экрана «Проверка связи».
 *
 * @param {object} input состояния, которые приложение уже знает:
 *   now, relayEnabled, configProblem, relayError, relayErrorAt, lastPollAt,
 *   lastStatusAt (последний успешный /status с данными ГУ), lastStatusReplyAt,
 *   lastStatusReplyKind ("status" | "no-link"), statusPending, statusRequestAt,
 *   statusError, statusErrorAt, asleep, noLinkAt, firmwareVersion, firmwareAt,
 *   firmwareError, firmwareErrorAt, firmwarePending, firmwareRequestAt,
 *   hasScreen, screenAuto, screenAt, screenRequested, screenRequestAt, screenError,
 *   screenErrorAt.
 * @returns {{generatedAt:number, overall:{level:string,title:string,text:string},
 *   items:Array<{id:string,title:string,level:string,label:string,lines:string[],action:string}>}}
 */
export function buildLinkCheck(input = {}) {
  const now = Number(input.now) || Date.now();
  const relayEnabled = Boolean(input.relayEnabled);
  const configProblem = String(input.configProblem ?? "");
  const relayError = String(input.relayError ?? "");
  const relayErrorAt = Number(input.relayErrorAt) || 0;
  const lastPollAt = Number(input.lastPollAt) || 0;
  const lastStatusAt = Number(input.lastStatusAt) || 0;
  const lastStatusReplyAt = Number(input.lastStatusReplyAt) || 0;
  const lastStatusReplyKind = String(input.lastStatusReplyKind ?? "");
  const statusPending = Number(input.statusPending) || 0;
  const statusRequestAt = Number(input.statusRequestAt) || 0;
  const statusError = String(input.statusError ?? "");
  const statusErrorAt = Number(input.statusErrorAt) || 0;
  const asleep = Boolean(input.asleep);
  const noLinkAt = Number(input.noLinkAt) || 0;
  const firmwareVersion = String(input.firmwareVersion ?? "");
  const firmwareAt = Number(input.firmwareAt) || 0;
  const firmwareError = String(input.firmwareError ?? "");
  const firmwareErrorAt = Number(input.firmwareErrorAt) || 0;
  const firmwarePending = Number(input.firmwarePending) || 0;
  const firmwareRequestAt = Number(input.firmwareRequestAt) || 0;
  const hasScreen = Boolean(input.hasScreen);
  const screenAuto = input.screenAuto !== false;
  const screenAt = Number(input.screenAt) || 0;
  const screenRequested = Boolean(input.screenRequested);
  const screenRequestAt = Number(input.screenRequestAt) || 0;
  const screenError = String(input.screenError ?? "");
  const screenErrorAt = Number(input.screenErrorAt) || 0;

  const relayReady = relayEnabled && !configProblem;
  const timeout = LINK_CHECK_REPLY_TIMEOUT_MS;

  /* ------------------------------------------------------- Telegram-релей */
  let relay;
  if (!relayEnabled) {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "idle",
      label: "выключен",
      lines: [
        "Управление через Telegram-канал или группу сейчас выключено.",
        ...(configProblem ? [`Настройки: ${configProblem}`] : []),
      ],
      action:
        "Включите «Управлять через Telegram-канал или группу» в Настройках → Связь и заполните поля.",
    };
  } else if (configProblem) {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "error",
      label: "не настроен",
      lines: [configProblem],
      action: "Откройте Настройки → Связь и исправьте поля релея: токен, ID канала/группы и бота машины.",
    };
  } else if (relayError) {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "error",
      label: "ошибка",
      lines: [
        `Настройки заполнены, но Telegram недоступен${relayErrorAt ? ` (${whenText(relayErrorAt, now)})` : ""}: ${relayError}`,
      ],
      action: relayErrorHint(relayError),
    };
  } else if (!lastPollAt) {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "idle",
      label: "ожидание",
      lines: ["Настройки заполнены. Жду первый ответ от Telegram — обычно это занимает пару секунд."],
      action: "Если ожидание затянулось, нажмите «Проверить сейчас».",
    };
  } else if (now - lastPollAt > 120000) {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "warn",
      label: "нет свежих данных",
      lines: [
        `Настройки заполнены. Последний ответ Telegram был ${whenText(lastPollAt, now)}.`,
        "Сейчас опрос не идёт: приложение в фоне или открыты настройки.",
      ],
      action: "Вернитесь в приложение и нажмите «Проверить сейчас».",
    };
  } else {
    relay = {
      id: "relay",
      title: "Telegram-релей",
      level: "ok",
      label: "работает",
      lines: [`Настройки заполнены, Telegram отвечает. Последняя проверка: ${whenText(lastPollAt, now)}.`],
      action: "",
    };
  }

  /* ------------------------------------------------------------ Модуль/ГУ */
  let module;
  if (!relayReady) {
    module = {
      id: "module",
      title: "Модуль и ГУ",
      level: "idle",
      label: "не проверяется",
      lines: [
        relayEnabled
          ? "Проверка модуля и ГУ начнётся после того, как будут заполнены настройки релея."
          : "Telegram-релей выключен — ответы модуля не запрашиваются.",
      ],
      action: relayEnabled
        ? "Исправьте настройки в Настройках → Связь."
        : "Включите Telegram-релей в Настройках → Связь.",
    };
  } else if (asleep) {
    module = {
      id: "module",
      title: "Модуль и ГУ",
      level: "warn",
      label: "ГУ не в сети",
      lines: [
        `Модуль ответил ${whenText(noLinkAt || lastStatusReplyAt, now)}: «Связи с приложением нет» — машина спит или ГУ не на связи.`,
        "Это нормально для спящей машины, но управлять климатом сейчас нельзя.",
      ],
      action: "Разбудите машину кнопкой питания или командой /relay в приложении, затем нажмите «Проверить сейчас».",
    };
  } else if (lastStatusAt && now - lastStatusAt <= 120000) {
    module = {
      id: "module",
      title: "Модуль и ГУ",
      level: "ok",
      label: "на связи",
      lines: [`Последний успешный /status: ${whenText(lastStatusAt, now)}.`],
      action: "",
    };
  } else if (lastStatusAt) {
    module = {
      id: "module",
      title: "Модуль и ГУ",
      level: "warn",
      label: "давно нет данных",
      lines: [`Последний успешный /status был ${whenText(lastStatusAt, now)}.`],
      action:
        "Нажмите «Проверить сейчас». Если ответа нет — проверьте, что DF Box Связь запущен, бот машины в сети и телефон имеет интернет.",
    };
  } else {
    module = {
      id: "module",
      title: "Модуль и ГУ",
      level: "warn",
      label: "нет данных",
      lines: ["Ответ /status от модуля ещё не получен — связь с ГУ пока не подтверждена."],
      action:
        "Нажмите «Проверить сейчас». Проверьте, что бот машины в сети и DF Box Связь запущен на ГУ.",
    };
  }

  /* ------------------------------------------------------------ Прошивка */
  let firmware;
  if (!relayReady) {
    firmware = {
      id: "firmware",
      title: "Прошивка DF Box Bridge",
      level: "idle",
      label: "неизвестна",
      lines: [
        "Версию прошивки модуль сообщает в ответ на /ip. Без включённого и настроенного Telegram-релея её не получить.",
      ],
      action: relayEnabled
        ? "Исправьте настройки в Настройках → Связь и нажмите «Проверить сейчас»."
        : "Включите Telegram-релей в Настройках → Связь, затем нажмите «Проверить сейчас».",
    };
  } else if (firmwarePending) {
    if (firmwareRequestAt && now - firmwareRequestAt > timeout) {
      firmware = {
        id: "firmware",
        title: "Прошивка DF Box Bridge",
        level: "error",
        label: "не ответил",
        lines: [`/ip отправлен ${whenText(firmwareRequestAt, now)}, но модуль не ответил за ${Math.round(timeout / 1000)} с.`],
        action:
          "Нажмите «Проверить сейчас». Если снова нет ответа — модуль не в сети или прошивка не поддерживает /ip; проверьте DF Box Связь 1.5.50+ и интернет на модуле.",
      };
    } else {
      firmware = {
        id: "firmware",
        title: "Прошивка DF Box Bridge",
        level: "idle",
        label: "запрашиваю…",
        lines: [`/ip отправлен${firmwareRequestAt ? ` ${whenText(firmwareRequestAt, now)}` : ""}; жду ответ модуля.`],
        action: "",
      };
    }
  } else if (firmwareVersion) {
    const compatible = versionAtLeast(firmwareVersion, LINK_CHECK_MIN_FIRMWARE);
    firmware = compatible
      ? {
          id: "firmware",
          title: "Прошивка DF Box Bridge",
          level: "ok",
          label: `${firmwareVersion} · совместима`,
          lines: [
            `Версия получена из ответа /ip${firmwareAt ? ` (${whenText(firmwareAt, now)})` : ""}.`,
            `Для BoxButler нужна прошивка ${LINK_CHECK_MIN_FIRMWARE}+.`,
          ],
          action: "",
        }
      : {
          id: "firmware",
          title: "Прошивка DF Box Bridge",
          level: "warn",
          label: `${firmwareVersion} · устарела`,
          lines: [
            `Версия получена из ответа /ip${firmwareAt ? ` (${whenText(firmwareAt, now)})` : ""}.`,
            `Нужна ${LINK_CHECK_MIN_FIRMWARE}+: на старых прошивках экран ГУ и часть команд не работают.`,
          ],
          action: "Обновите DF Box Связь и прошивку модуля — ссылки на релизы есть в «О программе».",
        };
  } else if (firmwareError) {
    firmware = {
      id: "firmware",
      title: "Прошивка DF Box Bridge",
      level: "error",
      label: "не удалось узнать",
      lines: [`${firmwareError}${firmwareErrorAt ? ` (${whenText(firmwareErrorAt, now)})` : ""}`],
      action:
        "Нажмите «Проверить сейчас». Если модуль снова не ответил — он не в сети или прошивка не поддерживает /ip; проверьте DF Box Связь 1.5.50+.",
    };
  } else {
    firmware = {
      id: "firmware",
      title: "Прошивка DF Box Bridge",
      level: "idle",
      label: "неизвестна",
      lines: ["Модуль ещё не ответил на /ip — версия прошивки пока неизвестна."],
      action: "Нажмите «Проверить сейчас»: приложение отправит /ip и покажет версию из ответа.",
    };
  }

  /* ------------------------------------------------------- Последний /status */
  let status;
  if (!relayReady) {
    status = {
      id: "status",
      title: "Последний /status",
      level: "idle",
      label: "не запрашивался",
      lines: ["Релей выключен или не настроен — команда /status не отправляется."],
      action: relayEnabled
        ? "Исправьте настройки в Настройках → Связь."
        : "Включите Telegram-релей в Настройках → Связь.",
    };
  } else if (statusPending) {
    if (statusRequestAt && now - statusRequestAt > 25000) {
      status = {
        id: "status",
        title: "Последний /status",
        level: "error",
        label: "нет ответа",
        lines: [`/status отправлен ${whenText(statusRequestAt, now)}, но ГУ не ответило за 25 с.`],
        action: statusErrorHint("не ответил"),
      };
    } else {
      status = {
        id: "status",
        title: "Последний /status",
        level: "idle",
        label: "ждём ответ",
        lines: [`/status отправлен${statusRequestAt ? ` ${whenText(statusRequestAt, now)}` : ""}.`],
        action: "",
      };
    }
  } else if (statusError) {
    status = {
      id: "status",
      title: "Последний /status",
      level: "error",
      label: "ошибка",
      lines: [
        `${statusError}${statusErrorAt ? ` (${whenText(statusErrorAt, now)})` : ""}`,
        ...(lastStatusReplyAt
          ? [`До этого был ответ ${whenText(lastStatusReplyAt, now)}.`]
          : []),
      ],
      action: statusErrorHint(statusError),
    };
  } else if (lastStatusReplyAt && lastStatusReplyKind === "no-link") {
    status = {
      id: "status",
      title: "Последний /status",
      level: "warn",
      label: "ГУ не в сети",
      lines: [
        `Ответ модуля ${whenText(lastStatusReplyAt, now)}: «Связи с приложением нет» — машина спит.`,
      ],
      action: "Разбудите машину кнопкой питания или /relay, затем нажмите «Проверить сейчас».",
    };
  } else if (lastStatusReplyAt) {
    const fresh = now - lastStatusReplyAt <= 120000;
    status = {
      id: "status",
      title: "Последний /status",
      level: fresh ? "ok" : "warn",
      label: fresh ? "успешен" : "устарел",
      lines: [`Ответ получен ${whenText(lastStatusReplyAt, now)}.`],
      action: fresh
        ? ""
        : "Нажмите «Проверить сейчас». Если ответа нет — проверьте DF Box Связь и интернет на модуле.",
    };
  } else {
    status = {
      id: "status",
      title: "Последний /status",
      level: "idle",
      label: "не запрашивался",
      lines: ["/status ещё не запрашивался."],
      action: "Нажмите «Проверить сейчас»: приложение попросит модуль прислать состояние машины.",
    };
  }

  /* ------------------------------------------------------ Снимок экрана ГУ */
  const screenWaiting =
    screenRequested && (!screenRequestAt || !hasScreen || screenAt < screenRequestAt);
  const screenTimedOut = screenWaiting && screenRequestAt > 0 && now - screenRequestAt > timeout;
  const screenErrorFresh = screenError && (!screenErrorAt || screenErrorAt >= screenRequestAt);
  let screen;
  if (!screenAuto) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: "ok",
      label: "стандартный",
      lines: ["Включён стандартный экран — снимки с ГУ не запрашиваются."],
      action: "",
    };
  } else if (!relayReady) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: "idle",
      label: hasScreen ? "есть (прежний)" : "нет",
      lines: [
        hasScreen
          ? `Сохранён прежний снимок${screenAt ? ` от ${whenText(screenAt, now)}` : ""}; новый не запрашивается.`
          : "Релей выключен или не настроен — команда /screen не отправляется.",
      ],
      action: relayEnabled
        ? "Исправьте настройки в Настройках → Связь."
        : "Включите Telegram-релей в Настройках → Связь.",
    };
  } else if (screenErrorFresh) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: "error",
      label: hasScreen ? "прежний, обновление не удалось" : "не получен",
      lines: [
        `Не удалось получить снимок: ${screenError}${screenErrorAt ? ` (${whenText(screenErrorAt, now)})` : ""}.`,
        ...(hasScreen
          ? [`Показан прежний снимок${screenAt ? ` от ${whenText(screenAt, now)}` : " (время неизвестно)"}.`]
          : []),
      ],
      action: SCREEN_ACTION,
    };
  } else if (screenTimedOut) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: hasScreen ? "warn" : "error",
      label: hasScreen ? "прежний, не обновился" : "не получен",
      lines: [
        ...(hasScreen
          ? [`Показан снимок${screenAt ? ` от ${whenText(screenAt, now)}` : ""}.`]
          : []),
        `/screen отправлен ${whenText(screenRequestAt, now)}, но снимок не пришёл за ${Math.round(timeout / 1000)} с.`,
      ],
      action: SCREEN_ACTION,
    };
  } else if (screenWaiting) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: hasScreen ? "ok" : "idle",
      label: hasScreen ? "есть · обновляется" : "запрашивается…",
      lines: [
        ...(hasScreen
          ? [`Показан снимок${screenAt ? ` от ${whenText(screenAt, now)}` : ""}; запрошен свежий — жду ответ ГУ.`]
          : [`/screen отправлен${screenRequestAt ? ` ${whenText(screenRequestAt, now)}` : ""}; жду снимок от ГУ.`]),
      ],
      action: "",
    };
  } else if (hasScreen) {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: "ok",
      label: "есть",
      lines: [
        `Последний снимок получен ${screenAt ? whenText(screenAt, now) : "— время неизвестно"}.`,
        "Свежий снимок запрашивается автоматически при возврате в приложение.",
      ],
      action: "",
    };
  } else {
    screen = {
      id: "screen",
      title: "Снимок экрана ГУ",
      level: "idle",
      label: "нет",
      lines: ["Снимок экрана ГУ ещё не получен."],
      action: "Нажмите «Проверить сейчас»: приложение отправит /screen и покажет снимок на фото салона.",
    };
  }

  const items = [relay, module, firmware, status, screen];
  const hasError = items.some((item) => item.level === "error");
  const hasWarn = items.some((item) => item.level === "warn");
  const hasOk = items.some((item) => item.level === "ok");

  let overall;
  if (hasError) {
    overall = {
      level: "error",
      title: "Есть проблемы со связью",
      text: "Посмотрите карточки ниже: в каждой указаны причина и что сделать.",
    };
  } else if (!relayReady) {
    overall = {
      level: "idle",
      title: relayEnabled ? "Релей не настроен" : "Telegram-релей выключен",
      text: relayEnabled
        ? "Заполните токен, ID канала/группы и бота машины в Настройках → Связь."
        : "Проверка связи начнётся после включения Telegram-релея в Настройках → Связь.",
    };
  } else if (hasWarn) {
    overall = hasOk
      ? {
          level: "warn",
          title: "Связь работает с замечаниями",
          text: "Часть проверок не прошла — смотрите подсказки «Что сделать» ниже.",
        }
      : {
          level: "idle",
          title: "Идёт проверка связи",
          text: "Ждём первые ответы Telegram и модуля. Обычно это занимает несколько секунд.",
        };
  } else if (hasOk && items.every((item) => item.level === "ok")) {
    overall = {
      level: "ok",
      title: "Связь в порядке",
      text: "Telegram-релей отвечает, модуль и ГУ на связи, прошивка совместима.",
    };
  } else if (hasOk) {
    overall = {
      level: "idle",
      title: "Идёт проверка связи",
      text: "Основные проверки уже отвечают; ждём оставшиеся данные — обычно это занимает несколько секунд.",
    };
  } else {
    overall = {
      level: "idle",
      title: "Идёт проверка связи",
      text: "Ждём ответы Telegram и модуля. Можно нажать «Проверить сейчас».",
    };
  }

  return { generatedAt: now, overall, items };
}
