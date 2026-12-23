const test = require('node:test');
const assert = require('node:assert/strict');
const { fromPixels } = require('../src/palette');
const { sanitizeStored } = require('../security');

test('Палитра разделяет контрастные цвета и игнорирует прозрачные пиксели', () => {
  const result = fromPixels(Uint8ClampedArray.from([
    255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 0,
  ]));
  assert.deepEqual(result.primary, [255, 0, 0]);
  assert.deepEqual(result.secondary, [0, 0, 255]);
  assert.ok(result.accent.every((n) => n >= 137 && n <= 255));
});

test('Однотонная обложка даёт два оттенка без постороннего цвета', () => {
  const { primary, secondary } = fromPixels([0, 0, 128, 255]);
  assert.deepEqual(primary, [0, 0, 255]);
  assert.ok(secondary[2] > secondary[1] && secondary[0] === secondary[1]);
  assert.notDeepEqual(secondary, primary);
});

test('Чёрные, белые и прозрачные обложки получают нейтральную палитру', () => {
  for (const value of [0, 128, 255]) {
    assert.deepEqual(fromPixels([value, value, value, 255]), fromPixels([]));
  }
  assert.deepEqual(fromPixels([255, 0, 0, 0]), fromPixels([]));
});

test('После перезапуска сохраняются только известные фоны и флаг анимации', () => {
  for (const backdrop of ['cover', 'colors', 'graphite', 'black']) {
    const settings = sanitizeStored({ backdrop, motion: false }, []);
    assert.equal(settings.backdrop, backdrop);
    assert.equal(settings.motion, false);
  }
  assert.deepEqual(sanitizeStored({ backdrop: 'unknown', visualizer: 'false', motion: 'false' }, []), { x: null, y: null });
});

test('Обновление с первой беты возвращает обложку и не блокирует визуализатор', () => {
  for (const backdrop of ['auto', 'spectrum']) {
    const saved = sanitizeStored({ backdrop, motion: false, visualizer: false }, []);
    assert.equal(saved.backdrop, 'cover');
    assert.equal(saved.visualizer, undefined);
  }
});
