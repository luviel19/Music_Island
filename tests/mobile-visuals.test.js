'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mobileFrameRate, mobileFrames} = require('../src/mobile-visuals');

function screen(hz, fps) {
  let time = 0, id = 0, frames = 0, visible = true;
  const queue = new Map(), period = 1000 / hz;
  function post(fn, delay) {
    queue.set(++id, {fn, at:time + delay});
    assert.equal(queue.size, 1, 'only one timer or frame can be outstanding');
    return id;
  }
  const clock = {
    performance:{now:() => time},
    requestAnimationFrame:fn => post(fn, (Math.floor(time / period + 1e-8) + 1) * period - time),
    setTimeout:post,
    cancelAnimationFrame:n => queue.delete(n),
    clearTimeout:n => queue.delete(n),
  };
  const refresh = mobileFrames({
    visible:() => visible, rate:() => fps, paint:() => frames++, clock,
  });
  function advance(ms) {
    const end = time + ms;
    while (queue.size) {
      const [n, {fn, at}] = queue.entries().next().value;
      if (at > end) break;
      time = at;
      queue.delete(n);
      fn(time);
    }
    time = end;
    return frames;
  }
  return {advance, refresh, pending:() => queue.size, hide(){visible=false;refresh()},
    show(){visible=true;refresh()}, pause(){fps=0;refresh()}};
}

for (const hz of [60, 90, 120]) {
  test('Android island avoids intermediate frames at ' + hz + ' Hz', () => {
    for (const [view, normal, saver] of [['compact',15,8], ['expanded',24,12], ['stage',24,12]]) {
      for (const saving of [false,true]) {
        const rate = mobileFrameRate({view, playing:true, saving});
        assert.equal(rate, saving ? saver : normal);
        const device = screen(hz, rate);
        device.refresh();
        const frames = device.advance(10000);
        assert.ok(Math.abs(frames - 10 * rate) <= 1, view + ' rendered ' + frames);
      }
    }
  });
}

test('A hidden or paused island cancels both scheduled timeouts and pending frames', () => {
  const device = screen(120, 15);
  device.refresh();
  device.refresh();
  device.hide();
  assert.equal(device.advance(500), 0);
  device.show();
  assert.equal(device.advance(20), 1);
  device.hide();
  assert.equal(device.pending(), 0);
  assert.equal(device.advance(1000), 1);
  device.show();
  device.advance(20);
  device.pause();
  assert.equal(device.advance(10000), 3, 'one last paint at pause');
  assert.equal(device.pending(), 0);
  device.refresh();
  assert.equal(device.advance(10000), 4, 'paused metadata change needs one paint');
  assert.equal(device.pending(), 0);
});

test('Static tabs and paused karaoke need no ticking clock', () => {
  for (const view of ['compact','expanded','stage','karaoke','studio']) {
    assert.equal(mobileFrameRate({view, playing:false, effects:true, ring:true}), 0);
  }
  assert.equal(mobileFrameRate({view:'studio', playing:true}), 0);
  assert.equal(mobileFrameRate({view:'studio', playing:true, look:true}), 12);
  assert.equal(mobileFrameRate({view:'stage', playing:true, remote:true}), 10);
});
