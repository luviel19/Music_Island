const test = require('node:test');
const assert = require('node:assert/strict');
const { snap, words, secondsToNext } = require('../src/island-features');
const { parseLrc } = require('../lyrics');
const { sanitizeStored } = require('../security');

test('Позиция у края сохраняется относительно компактного острова на дополнительном мониторе', () => {
  const workArea = { x: -1920, y: -70, width: 1920, height: 1040 };
  const full = { w: 460, h: 198 }, compact = { w: 240, h: 38 };
  const dock = point => snap(point, workArea, full, compact, 560);
  assert.deepEqual(dock({ x: -1950, y: -58 }), { x: -2080, y: -78 });
  assert.deepEqual(dock({ x: -530, y: 747 }), { x: -400, y: 924 });
  assert.deepEqual(dock({ x: -1200, y: 200 }), { x: -1200, y: 200 });
});

test('Метки слов LRC следуют за каждым повтором строки, конечная метка не создаёт слово', () => {
  const lines = parseLrc('[00:01.00][00:13.00]<00:01.00>По <00:01.60>волнам <00:02.30>');
  assert.equal(lines[0].s, 'По волнам');
  assert.deepEqual(words(lines[0], 3000), [{ text: 'По', t: 1000 }, { text: 'волнам', t: 1600 }]);
  assert.deepEqual(lines[1].times, [13000, 13600]);
});

test('Время слов без разметки остаётся в пределах строки', () => {
  const list = words({ s: 'Два   слова и точка', t: 4000 }, 5100);
  assert.equal(list.length, 4);
  assert.equal(list[0].t, 4000);
  assert.ok(list.every((w, i) => w.t < 5100 && (!i || list[i - 1].t < w.t)));
  assert.deepEqual(words({ s: ' ', t: 1000 }), []);
});

test('Предпросмотр учитывает сведение, неизвестную длительность и короткие записи', () => {
  assert.equal(secondsToNext(210000, 202000), 8);
  assert.equal(secondsToNext(210000, 196000, 6), 8);
  assert.equal(secondsToNext(210000, 195999, 6) > 8, true);
  assert.equal(secondsToNext(12000, 4000, 6), 8);
  assert.equal(secondsToNext(0, 0), Infinity);
});

test('Параметры управления сохраняются, посторонняя команда отклоняется', () => {
  const settings = { magnetic: false, miniLyrics: true, pauseOnUnplug: false, pulse: false, previewNext: true, doubleClick: 'like' };
  assert.deepEqual(sanitizeStored(settings, []), { ...settings, x: null, y: null });
  assert.deepEqual(sanitizeStored({ doubleClick: 'logout', magnetic: 1, pulse: null }, []), { x: null, y: null });
});
