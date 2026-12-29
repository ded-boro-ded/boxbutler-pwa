/**
 * Ревизия локальных желаемых настроек климата.
 *
 * Каждый клик/изменение слайдера увеличивает ревизию. Ответ /status,
 * запрошенный до этого изменения, уже нельзя накладывать на UI: иначе
 * устаревшее состояние машины откатит оптимистично показанную настройку.
 */
export function createLocalRevision() {
  let revision = 0;
  return {
    snapshot() {
      return revision;
    },
    markLocalChange() {
      revision += 1;
      return revision;
    },
    isFresh(snapshot) {
      return snapshot === revision;
    },
    /**
     * Применить ответ только если он снят после последнего локального
     * изменения и для локальных команд не осталось незавершённой работы.
     */
    applyIfFresh(snapshot, apply, { pending = false } = {}) {
      if (pending || snapshot !== revision) return false;
      apply();
      return true;
    },
  };
}

/**
 * Пауза перед подтверждающим /status после отправки команд.
 *
 * Ревизия отбрасывает ответы, запрошенные до клика. Но /status, запрошенный
 * уже после отправки команды, может попасть в окно, пока ГУ ещё применяет
 * последнюю команду: ревизия у него актуальная, а состояние — ещё старое.
 * Поэтому после каждого успешного sendMessage запрещаем запросы статуса на
 * settleMs. Более поздняя отправка продлевает паузу.
 */
export function createStatusSettleGate(settleMs, { perCommandMs = 0, maxExtraMs = 0 } = {}) {
  const delay = Math.max(0, Number(settleMs) || 0);
  const extraPer = Math.max(0, Number(perCommandMs) || 0);
  const extraMax = Math.max(0, Number(maxExtraMs) || 0);
  let readyAt = 0;
  return {
    /**
     * @param {number} [now]
     * @param {number} [burstSize] сколько команд уже отправлено в этой серии
     *   (1 — одиночная команда). ГУ применяет climate.set последовательно по
     *   ~2,5 с, поэтому 5 команд из выбора «Стекло» (auto off + flow + auto off
     *   + flow + fan 8) ещё идут несколько секунд после последней отправки.
     */
    noteCommandSent(now = Date.now(), burstSize = 1) {
      const count = Math.max(1, Math.floor(Number(burstSize) || 1));
      const extra = Math.min(extraMax, (count - 1) * extraPer);
      readyAt = Math.max(readyAt, now + delay + extra);
    },
    allows(now = Date.now()) {
      return now >= readyAt;
    },
  };
}

/**
 * Подходит ли /status-ответ к ожидающему запросу. Ответ не может быть старше
 * запроса; дата Telegram округляет время до секунды, поэтому даём запас 5 с.
 * Нужно после возврата из фона, когда старый pending сбрасывается и уходит
 * новый запрос: запоздавший ответ на старый запрос не должен съесть новый.
 */
export const STATUS_REPLY_SKEW_MS = 5000;
export function statusReplyMatchesRequest(observedAt, requestAt, skewMs = STATUS_REPLY_SKEW_MS) {
  const observed = Number(observedAt);
  const request = Number(requestAt);
  if (!(observed > 0) || !(request > 0)) return false;
  return observed + Math.max(0, Number(skewMs) || 0) >= request;
}
