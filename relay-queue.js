/**
 * Очередь Telegram-релея BoxButler.
 *
 * Команды уходят строго по одной и в порядке постановки. Временная ошибка
 * (429, 5xx, сеть/таймаут) не выбрасывает ни текущую, ни следующие команды:
 * текущая остаётся в голове очереди и повторяется с backoff/retry_after —
 * всего не больше двух попыток и только внутри окна автоповтора от первой
 * неудачи. Постоянная ошибка, исчерпание попыток или окна убирает ровно одну
 * команду; остальные задания продолжают доставляться.
 *
 * Пока идёт пауза перед повтором, новая команда или свежий статус/подтверждение
 * отменяют этот повтор: устаревшая команда не должна уйти после более новой.
 */

export const RELAY_RETRY_BASE_MS = 1000;
export const RELAY_RETRY_MAX_MS = 30000;
export const RELAY_RETRY_MAX_ATTEMPTS = 2;
/** Сколько времени от первой неудачи разрешено автоматически повторять команду. */
export const RELAY_RETRY_WINDOW_MS = 90000;

/** Быстрый повтор /status после сетевой ошибки: 2 с → 4 с → 8 с → 12 с. */
export const RELAY_STATUS_RETRY_BASE_MS = 2000;
export const RELAY_STATUS_RETRY_MAX_MS = 12000;
export const RELAY_STATUS_RETRY_WINDOW_MS = 90000;

/** Можно ли повторить sendMessage, не меняя порядок очереди. */
export function isTransientRelayError(result) {
  if (!result || result.ok) return false;
  if (result.retryable === true) return true;
  const status = Number(result.status) || 0;
  if (status === 429 || (status >= 500 && status <= 599)) return true;
  return status === 0 && (result.kind === "network" || result.kind === "timeout");
}

/**
 * Временная ли это ошибка опроса/отправки статуса.
 *
 * tgrelayPollUpdates() возвращает status: 0 без kind для сетевых сбоев и
 * таймаутов; явные ошибки настроек/токена/ID повтором не лечим.
 */
export function isTransientStatusError(result) {
  if (!result || result.ok) return false;
  if (isTransientRelayError(result)) return true;
  const status = Number(result.status) || 0;
  if (status !== 0) return false;
  const error = String(result.error || "");
  if (/webhook|токен|BotFather|не задан|не задано|Пустая команда|ID канала|ID темы/i.test(error)) {
    return false;
  }
  return true;
}

/** Telegram присылает задержку в секундах: parameters.retry_after. */
export function relayRetryAfterMs(result) {
  const raw = result && ((result.data && result.data.parameters && result.data.parameters.retry_after)
    ?? result.retryAfter);
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.ceil(seconds * 1000);
}

/** Задержка перед повтором: экспоненциальный backoff, но не раньше retry_after. */
export function relayRetryDelayMs(
  result,
  attempt,
  { baseMs = RELAY_RETRY_BASE_MS, maxMs = RELAY_RETRY_MAX_MS } = {}
) {
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  const backoff = Math.min(maxMs, baseMs * 2 ** (n - 1));
  return Math.max(backoff, relayRetryAfterMs(result));
}

/**
 * Расписание ускоренного повтора /status после обрыва сети.
 *
 * Обычный интервал опроса — 15 с. После временной ошибки первый повтор можно
 * сделать через 2 с, затем 4/8/12 с (backoff), но только внутри окна 90 с от
 * первой неудачи. Успешный ответ или отправленный запрос сбрасывают расписание
 * — дальше снова работает обычный интервал.
 */
export class RelayStatusRetry {
  constructor({
    baseMs = RELAY_STATUS_RETRY_BASE_MS,
    maxMs = RELAY_STATUS_RETRY_MAX_MS,
    windowMs = RELAY_STATUS_RETRY_WINDOW_MS,
  } = {}) {
    this._baseMs = Math.max(1, Number(baseMs) || RELAY_STATUS_RETRY_BASE_MS);
    this._maxMs = Math.max(this._baseMs, Number(maxMs) || RELAY_STATUS_RETRY_MAX_MS);
    this._windowMs = Math.max(0, Number(windowMs) || 0);
    this._nextAt = 0;
    this._windowUntil = 0;
    this._failures = 0;
  }

  get nextAt() {
    return this._nextAt;
  }

  get failures() {
    return this._failures;
  }

  get windowUntil() {
    return this._windowUntil;
  }

  reset() {
    this._nextAt = 0;
    this._windowUntil = 0;
    this._failures = 0;
  }

  /**
   * Запланировать ускоренный повтор после временной ошибки.
   * Возвращает задержку в мс или 0, если окно уже исчерпано/повтор не нужен.
   */
  fail(result, now = Date.now()) {
    if (!isTransientStatusError(result)) return 0;
    const t = Number(now) || 0;
    const windowUntil = this._windowUntil || (this._windowMs > 0 ? t + this._windowMs : 0);
    if (!windowUntil || t >= windowUntil) {
      // Окно закрыто: до успешного ответа/отправки (reset) ускорять опрос
      // больше не будем, иначе серия сбоев бесконечно открывала бы новые окна.
      this._nextAt = 0;
      return 0;
    }
    const failures = Math.max(1, this._failures + 1);
    const backoff = Math.min(this._maxMs, this._baseMs * 2 ** Math.min(failures - 1, 16));
    const delay = Math.max(backoff, relayRetryAfterMs(result));
    if (t + delay > windowUntil) {
      // Быстрый повтор уже не помещается в окно — возвращаемся к обычному интервалу.
      this._nextAt = 0;
      return 0;
    }
    this._failures = failures;
    this._windowUntil = windowUntil;
    this._nextAt = t + delay;
    return delay;
  }

  /**
   * Когда отправлять следующий /status: обычный интервал или более ранний
   * запланированный повтор. lastRequestAt = 0 означает «ещё не запрашивали».
   */
  nextRequestAt(lastRequestAt, intervalMs = 15000) {
    if (!(lastRequestAt > 0)) return 0;
    const normal = lastRequestAt + Math.max(0, Number(intervalMs) || 0);
    if (!this._nextAt) return normal;
    return Math.min(normal, this._nextAt);
  }
}

function resultError(result) {
  return (result && result.error) || "Telegram не принял команду";
}

export class RelayOutbox {
  constructor({
    send,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = () => Date.now(),
    gapMs = 350,
    debounceMs = 250,
    retryBaseMs = RELAY_RETRY_BASE_MS,
    retryMaxMs = RELAY_RETRY_MAX_MS,
    maxAttempts = RELAY_RETRY_MAX_ATTEMPTS,
    retryWindowMs = RELAY_RETRY_WINDOW_MS,
    onSent = () => {},
    onFailed = () => {},
    onRetry = () => {},
  } = {}) {
    if (typeof send !== "function") throw new TypeError("RelayOutbox: нужна функция send");
    this._send = send;
    this._wait = wait;
    this._now = now;
    this._gapMs = gapMs;
    this._debounceMs = debounceMs;
    this._retryBaseMs = retryBaseMs;
    this._retryMaxMs = retryMaxMs;
    this._maxAttempts = Math.max(1, Math.floor(Number(maxAttempts) || 1));
    this._retryWindowMs = Math.max(0, Number(retryWindowMs) || 0);
    this._onSent = onSent;
    this._onFailed = onFailed;
    this._onRetry = onRetry;
    this._items = [];
    this._sending = false;
    this._timer = null;
    this._inFlight = "";
    this._pendingRetry = null;
    this._lastSent = "";
    this._lastSentAt = 0;
  }

  get lastSent() {
    return this._lastSent;
  }

  get lastSentAt() {
    return this._lastSentAt;
  }

  /** Пауза перед повтором уже идёт (повтор можно отменить новой командой/статусом). */
  get retryPending() {
    return Boolean(this._pendingRetry);
  }

  /**
   * Отменить запланированный повтор. Причина попадает в onFailed:
   * "new-command" (ушла другая команда) или "status"/"reply" (свежий статус/подтверждение).
   */
  cancelPendingRetry(reason = "cancelled") {
    // Отменять можно не только паузу перед повтором, но и попытку, которая
    // ещё выполняется (await _send). Сам запрос не обрываем — лишь помечаем
    // задание, чтобы после его ошибки повтор уже не планировался.
    const job =
      this._pendingRetry ||
      (this._sending && this._inFlight ? this._items[0] : null);
    if (!job) return false;
    if (job.retryCancelReason) return true;
    job.retryCancelReason = String(reason || "cancelled");
    return true;
  }

  /** В очереди или в процессе отправки/повтора есть работа. */
  hasPending() {
    return this._items.length > 0 || this._sending;
  }

  isDuplicate(text, windowMs = 1200) {
    if (this._inFlight === text) return true;
    const tail = this._items[this._items.length - 1];
    if (tail && tail.text === text) return true;
    return this._lastSent === text && this._now() - this._lastSentAt < windowMs;
  }

  _schedule(delay) {
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      void this.flush();
    }, Math.max(0, delay));
  }

  enqueue(text, { resolve = null, schedule = true, meta = null } = {}) {
    if (!text) return false;
    // Новая команда важнее недоставленной старой: её отложенный повтор отменяем.
    this.cancelPendingRetry("new-command");
    this._items.push({ text, resolve, meta });
    if (schedule) this._schedule(this._debounceMs);
    return true;
  }

  schedule(delay = this._debounceMs) {
    this._schedule(delay);
  }

  flushSoon() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this._items.length && !this._sending) this._schedule(0);
  }

  async flush() {
    if (this._sending || !this._items.length) return;
    this._sending = true;
    try {
      while (this._items.length) {
        const job = this._items[0];
        this._inFlight = job.text;
        let attempts = 0;
        let ok = false;
        let result = null;

        while (attempts < this._maxAttempts) {
          attempts += 1;
          try {
            result = await this._send({ text: job.text, attempt: attempts });
          } catch (err) {
            result = {
              ok: false,
              status: 0,
              kind: "network",
              error: (err && err.message) || "Нет связи с Telegram",
            };
          }
          if (result && result.ok) {
            ok = true;
            break;
          }
          result = result || { ok: false, status: 0, error: "Telegram не ответил" };
          if (isTransientRelayError(result) && attempts < this._maxAttempts) {
            const failedAt = this._now();
            const windowStart = job.firstFailedAt === undefined ? failedAt : job.firstFailedAt;
            const remaining = this._retryWindowMs - (failedAt - windowStart);
            const delay = relayRetryDelayMs(result, attempts, {
              baseMs: this._retryBaseMs,
              maxMs: this._retryMaxMs,
            });
            if (job.retryCancelReason) {
              result = { ...result, cancelled: job.retryCancelReason };
              break;
            }
            if (remaining <= 0 || delay > remaining) {
              // В окно автоповтора не помещаемся: не планируем повторы «через час».
              result = { ...result, retryWindowExceeded: true };
              break;
            }
            job.firstFailedAt = windowStart;
            this._onRetry(job, result, attempts, delay);
            this._pendingRetry = job;
            await this._wait(delay);
            this._pendingRetry = null;
            if (job.retryCancelReason) {
              // Пока ждали паузу, ушла другая команда или пришёл свежий статус.
              result = { ...result, cancelled: job.retryCancelReason };
              break;
            }
            continue;
          }
          break;
        }

        // Снимаем ровно один job: при ошибке остальная очередь сохраняется.
        this._items.shift();
        this._inFlight = "";

        if (ok) {
          this._lastSent = job.text;
          this._lastSentAt = this._now();
          this._onSent(job);
          job.resolve?.({ ok: true });
        } else {
          const error = resultError(result);
          this._onFailed(job, result, attempts);
          job.resolve?.({ ok: false, error });
        }

        if (this._items.length) await this._wait(this._gapMs);
      }
    } finally {
      this._inFlight = "";
      this._sending = false;
      if (this._items.length) this._schedule(0);
    }
  }
}
