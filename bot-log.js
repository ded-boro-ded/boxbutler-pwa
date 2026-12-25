/**
 * Журнал входящих сообщений Telegram-ботов.
 *
 * DOM-список живёт только до закрытия WebView, поэтому записи хранятся здесь
 * в виде простых { at, text } и сериализуются в localStorage приложением.
 */

export const BOT_LOG_LIMIT = 100;
export const BOT_LOG_TEXT_LIMIT = 2000;

/** Разобрать сохранённый журнал, отбросив битые записи. Новые записи идут первыми. */
export function parseBotLog(raw, limit = BOT_LOG_LIMIT) {
  if (!raw) return [];
  let rows;
  try {
    rows = JSON.parse(String(raw));
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    if (!row || typeof row.text !== "string" || !row.text) continue;
    const at = Number(row.at);
    out.push({
      at: Number.isFinite(at) && at > 0 ? at : 0,
      text: row.text.slice(0, BOT_LOG_TEXT_LIMIT),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Добавить запись в начало и оставить не больше limit штук. */
export function appendBotLog(rows, text, at = Date.now(), limit = BOT_LOG_LIMIT) {
  if (!text) return Array.isArray(rows) ? rows.slice(0, limit) : [];
  const next = [
    { at: Number.isFinite(at) && at > 0 ? at : Date.now(), text: String(text).slice(0, BOT_LOG_TEXT_LIMIT) },
    ...(Array.isArray(rows) ? rows : []),
  ];
  return next.slice(0, limit);
}

/** Время записи; у старых записей показываем ещё и дату. */
export function formatBotLogTime(at, now = Date.now()) {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return "--:--:--";
  const pad = (n) => String(n).padStart(2, "0");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const n = new Date(now);
  if (d.getFullYear() === n.getFullYear()
      && d.getMonth() === n.getMonth()
      && d.getDate() === n.getDate()) {
    return time;
  }
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${time}`;
}
