// Чистая логика общая для основного процесса, окна и тестов.
const IslandFeatures = (() => {
  function snap(position, area, box, compact, width, distance = 22) {
    // Храним координаты свёрнутого острова, даже если его тянут раскрытым.
    const center = position.x + width / 2;
    const top = position.y + 8;
    const left = center - box.w / 2 - area.x;
    const right = area.x + area.width - center - box.w / 2;
    const bottom = area.y + area.height - top - box.h;
    const next = { ...position };
    if (left <= distance) next.x = area.x - (width - compact.w) / 2;
    else if (right <= distance) next.x = area.x + area.width - (width + compact.w) / 2;
    if (top - area.y <= distance) next.y = area.y - 8;
    else if (bottom <= distance) next.y = area.y + area.height - compact.h - 8;
    return next;
  }

  function words(line, nextTime) {
    const parts = line.s.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return [];
    const start = line.t;
    const weights = parts.map(w => Math.min(10, Math.max(2, w.length)));
    const total = weights.reduce((sum, n) => sum + n, 0);
    const duration = Math.min(nextTime > start ? nextTime - start : Infinity, Math.max(1800, total * 155));
    const exact = line.times?.length === parts.length && line.times.every((t, i, a) =>
      t >= start && (!nextTime || t < nextTime) && (!i || t >= a[i - 1]));
    let sum = 0;
    return parts.map((text, i) => {
      const t = exact ? line.times[i] : start + duration * sum / total;
      sum += weights[i];
      return { text, t };
    });
  }

  function secondsToNext(duration, position, fade = 0) {
    if (!(duration > 0) || !(position >= 0)) return Infinity;
    const left = (duration - position) / 1000;
    return left - (duration > fade * 3000 && left > fade ? fade : 0);
  }
  return { snap, words, secondsToNext };
})();
if (typeof module !== 'undefined') module.exports = IslandFeatures;
