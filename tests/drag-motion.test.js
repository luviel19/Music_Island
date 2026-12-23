const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
  let now = 0, id = 0;
  const props = new Map(), frames = new Map();
  const context = {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/drag-motion'), 'utf8'), context);
  const motion = context.createDragMotion({
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
  });
  const advance = (count, interval = 16) => {
    for (let i = 0; i < count; i++) {
      now += interval;
      const batch = [...frames.values()];
      frames.clear();
      batch.forEach((fn) => fn(now));
      assert.ok(frames.size <= 1);
    }
  };
  return { motion, advance, props, frames, value: (key) => parseFloat(props.get(key)) };
}

test('Перенос наклоняет остров по движению, фон смещается в обратную сторону', () => {
  const { motion, advance, value, props, frames } = fixture();
  motion.lift();
  motion.move(48, 24, 16);
  advance(5);
  assert.ok(value('--zoom') > 1);
  assert.ok(value('--lean') > 0);
  assert.ok(value('--pan-x') < 0 && value('--pan-y') < 0);
  for (let i = 0; i < 10; i++) {
    motion.move(-25, 0, 16);
    advance(1);
  }
  assert.ok(value('--lean') < 0 && value('--pan-x') > 0);
  motion.release();
  advance(100);
  assert.equal(props.size, 0);
  assert.equal(frames.size, 0);
});

test('Анимация засыпает при остановке, возобновляется при движении и сбрасывается при отмене', () => {
  const { motion, advance, value, props, frames } = fixture();
  motion.lift();
  advance(100);
  assert.ok(value('--zoom') > 1);
  assert.equal(frames.size, 0);
  motion.move(500, -500, 0);
  advance(1);
  assert.ok(value('--lean') > 0);
  motion.release();
  advance(1, 1500);
  motion.lift();
  motion.move(500, 500, 0);
  advance(3);
  assert.ok(Math.abs(value('--lean')) < 3);
  motion.reset();
  assert.equal(props.size, 0);
  assert.equal(frames.size, 0);
});
