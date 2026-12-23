// Цвет берём из маленькой выборки RGBA. В фон попадают только оттенки, без пикселей обложки.
const CoverPalette = (() => {
  const fallback = { accent: [255, 210, 65], primary: [160, 122, 219], secondary: [222, 113, 127] };
  const neutral = { accent: [206, 217, 240], primary: [143, 156, 185], secondary: [114, 118, 143] };

  function fromPixels(pixels) {
    // Группируем похожие оттенки, чтобы контрастные цвета не смешивались в серый.
    const bins = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], alpha = pixels[i + 3];
      const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
      if (alpha < 96 || max < 32 || delta < 20) continue;
      const hue = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
      const key = (Math.round(hue * 2) + 12) % 12;
      const group = bins.get(key) || { key, sum: [0, 0, 0], weight: 0 };
      const weight = delta * alpha;
      group.sum[0] += r * weight;
      group.sum[1] += g * weight;
      group.sum[2] += b * weight;
      group.weight += weight;
      bins.set(key, group);
    }
    if (!bins.size) return neutral;
    const groups = [...bins.values()].sort((a, b) => b.weight - a.weight);
    const first = groups[0];
    const second = groups.find((g) => {
      const d = Math.abs(g.key - first.key);
      return d >= 2 && d <= 10 && g.weight >= first.weight * 0.1;
    });
    const tone = (group) => {
      const peak = Math.max(...group.sum);
      return group.sum.map((v) => Math.round(255 * v / peak));
    };
    const primary = tone(first);
    const secondary = second ? tone(second) : primary.map((v) => Math.round(v * 0.62 + 58));
    // На тёмном фоне даже насыщенный синий должен оставаться читаемым.
    const accent = primary.map((v) => Math.round(v * 0.46 + 255 * 0.54));
    return { accent, primary, secondary };
  }

  return { fallback, fromPixels };
})();

if (typeof module !== 'undefined') module.exports = CoverPalette;
