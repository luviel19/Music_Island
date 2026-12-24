// Android WebView draws only visible layers. An outstanding timeout waits for the
// next drawing slot without asking a 90/120 Hz panel for every intermediate frame.
function mobileFrameRate({view, playing, saving, remote, look, effects, ring, lyrics}) {
  if (!playing) return 0;
  if (view === 'stage') {
    if (remote || lyrics) return 10;
    return saving ? 12 : 24;
  }
  if (view === 'expanded') return saving ? 12 : 24;
  if (view === 'compact' || view === 'karaoke') return saving ? 8 : 15;
  if (look || effects || ring) return saving ? 6 : 12;
  return 0;
}

function mobileFrames({visible, rate, paint, clock = window}) {
  let timer = null, frame = null, due = 0;
  function request() {
    timer = null;
    if (frame === null && visible()) frame = clock.requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = null;
    if (!visible()) return;
    paint(now);
    const fps = rate();
    if (!fps || !visible() || frame !== null) return;
    const period = 1000 / fps;
    // Keep the cadence stable, but never catch up in bursts after a slow frame.
    due = Math.max(due + period, now + period * .75);
    timer = clock.setTimeout(request, Math.max(0, due - clock.performance.now() - 5));
  }
  return function refresh() {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    due = clock.performance.now();
    if (visible()) request();
    else {
      if (frame !== null) clock.cancelAnimationFrame(frame);
      frame = null;
    }
  };
}
if (typeof module !== 'undefined') module.exports = {mobileFrameRate, mobileFrames};
