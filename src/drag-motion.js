// Пружина управляет только оформлением. Координаты окна всегда задаёт основной процесс.
function createDragMotion(el) {
  const x = { value: 0, speed: 0 };
  const y = { value: 0, speed: 0 };
  const lift = { value: 0, speed: 0 };
  let targetX = 0, targetY = 0, held = false;
  let frame = 0, last = 0, inputAt = 0;
  const props = ['--lean', '--zoom', '--sink', '--pan-x', '--pan-y', '--light-x', '--light-y'];
  const write = (key, value, unit) => el.style.setProperty(key, value.toFixed(4) + unit);

  function reset() {
    cancelAnimationFrame(frame);
    frame = last = targetX = targetY = 0;
    held = false;
    for (const axis of [x, y, lift]) axis.value = axis.speed = 0;
    for (const key of props) el.style.removeProperty(key);
  }

  function spring(axis, target, dt) {
    // Малые шаги не дают пружине раскачаться после пропуска кадров.
    const stiffness = held ? 410 : 315;
    const damping = held ? 28 : 19;
    axis.speed += ((target - axis.value) * stiffness - damping * axis.speed) * dt;
    axis.value += axis.speed * dt;
  }
  const settled = (axis, target) => Math.abs(axis.value - target) < .001 && Math.abs(axis.speed) < .02;

  function tick(now) {
    frame = 0;
    let dt = Math.max(0, Math.min(50, now - last)) / 1000;
    last = now;
    if (now - inputAt > 58) targetX = targetY = 0;
    while (dt > 0) {
      const step = Math.min(dt, 1 / 120);
      spring(x, targetX, step);
      spring(y, targetY, step);
      spring(lift, held ? 1 : 0, step);
      dt -= step;
    }
    const dx = x.value, dy = y.value, z = lift.value;
    write('--lean', dx * 2.15, 'deg');
    write('--zoom', 1 + .037 * z + .009 * Math.hypot(dx, dy), '');
    write('--sink', 4 * z - 2 * dy, 'px');
    write('--pan-x', -dx * 14, 'px');
    write('--pan-y', -dy * 10, 'px');
    write('--light-x', 50 + dx * 45, '%');
    write('--light-y', 15 + dy * 68, '%');
    if (!targetX && !targetY && settled(x, 0) && settled(y, 0) && settled(lift, held ? 1 : 0)) {
      if (!held) reset();
      return;
    }
    frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  return {
    lift() { held = true; wake(); },
    move(dx, dy, elapsed) {
      if (!held || (!dx && !dy)) return;
      const factor = 1.65 / Math.max(4, elapsed);
      targetX = Math.tanh(dx * factor);
      targetY = Math.tanh(dy * factor);
      inputAt = performance.now();
      wake();
    },
    release() {
      if (!held) return;
      held = false;
      targetX = targetY = 0;
      lift.speed = -4;
      wake();
    },
    reset,
  };
}

if (typeof module !== 'undefined') module.exports = createDragMotion;
