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
export function createStatusSettleGate(settleMs) {
  const delay = Math.max(0, Number(settleMs) || 0);
  let readyAt = 0;
  return {
    noteCommandSent(now = Date.now()) {
      readyAt = Math.max(readyAt, now + delay);
    },
    allows(now = Date.now()) {
      return now >= readyAt;
    },
  };
}
