/**
 * Свежесть последнего состояния автомобиля.
 *
 * BoxButler хранит климат в localStorage, чтобы не терять настройки между
 * запусками. Это не значит, что машина всё ещё в этом состоянии: пока не
 * пришёл новый /status, интерфейс не должен предлагать действия, основанные
 * на старом снимке. После запуска/возврата из фона ждём свежий ответ; если
 * его нет дольше окна, показываем время последних известных данных.
 */
export const STATUS_FRESH_MS = 60_000;

/**
 * @param {object} [input]
 * @param {number} [input.now] текущее время, мс
 * @param {number} [input.observedAt] время последнего /status или no-link, мс
 * @param {number} [input.gateStartedAt] начало ожидания после запуска/возврата,
 *   мс; 0 — ожидания нет
 * @param {number} [input.freshMs]
 * @returns {{level: "fresh"|"checking"|"stale", allowsPower: boolean,
 *   observedAt: number, gateActive: boolean, ageMs: number|null}}
 */
export function statusFreshness({
  now = Date.now(),
  observedAt = 0,
  gateStartedAt = 0,
  freshMs = STATUS_FRESH_MS,
} = {}) {
  const current = Number(now);
  const at = Number(observedAt) > 0 ? Number(observedAt) : 0;
  const gate = Number(gateStartedAt) > 0 ? Number(gateStartedAt) : 0;
  const windowMs = Math.max(0, Number(freshMs) || STATUS_FRESH_MS);

  if (gate) {
    if (current - gate <= windowMs) {
      return { level: "checking", allowsPower: false, observedAt: at, gateActive: true, ageMs: at ? Math.max(0, current - at) : null };
    }
    return { level: "stale", allowsPower: false, observedAt: at, gateActive: true, ageMs: at ? Math.max(0, current - at) : null };
  }
  if (!at) {
    return { level: "stale", allowsPower: false, observedAt: 0, gateActive: false, ageMs: null };
  }
  const ageMs = Math.max(0, current - at);
  if (ageMs > windowMs) {
    return { level: "stale", allowsPower: false, observedAt: at, gateActive: false, ageMs };
  }
  return { level: "fresh", allowsPower: true, observedAt: at, gateActive: false, ageMs };
}
