// Бегущая строка, полоска прогресса и смена трека.
(function () {
  document.addEventListener('DOMContentLoaded', function () {
    var isl = document.getElementById('island'); if (!isl) return;

    // ── анимация смены трека ──
    var title = document.getElementById('title'), lastTitle = title ? title.textContent : '', cd = null;
    function changed() {
      if (!title || title.textContent === lastTitle) return;
      var was = lastTitle; lastTitle = title.textContent;
      if (!was || was === '—' || lastTitle === '—' || isl.classList.contains('entering') || document.documentElement.classList.contains('still')) return; // первый показ и пустое состояние без анимации
      isl.classList.remove('mi-chg'); void isl.offsetWidth; isl.classList.add('mi-chg');
      clearTimeout(cd); cd = setTimeout(function () { isl.classList.remove('mi-chg'); }, 900);
    }
    if (title) new MutationObserver(changed).observe(title, { childList: true, characterData: true, subtree: true });

    // ── полоска прогресса ──
    var comp = isl.querySelector('.l-compact');
    var prog = document.createElement('div'); prog.id = 'miProg'; prog.innerHTML = '<i></i>';
    if (comp) comp.appendChild(prog);
    var bar = prog.firstChild;
    function secs(t) {
      var m = /^(?:(\d+):)?(\d+):(\d\d)$/.exec((t || '').trim());
      return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) : 0;
    }
    var cur = document.getElementById('tCur'), dur = document.getElementById('tDur');
    function progress() {
      if (isl.dataset.state !== 'compact' && isl.dataset.state !== 'karaoke') return;
      var d = secs(dur && dur.textContent), c = secs(cur && cur.textContent);
      var value = d > 0 ? Math.min(1, c / d) : 0;
      if (window.Android) bar.style.transform = 'scaleX(' + value + ')';
      else bar.style.width = value * 100 + '%';
    }
    if (window.Android) {
      // The clock already publishes a text change once per second.
      var clock = new MutationObserver(progress);
      clock.observe(cur, {childList:true});
      clock.observe(dur, {childList:true});
      clock.observe(isl, {attributes:true, attributeFilter:['data-state']});
      progress();
    } else setInterval(progress, 500);

    // ── бегущая строка: длинное название ползёт по кругу, без остановки на конце ──
    // Второй экземпляр текста рисуется псевдоэлементом (.mq::after), поэтому textContent не меняется: его читают уведомление и Last.fm
    var items = {}, GAP = '\u2003\u2003\u2022\u2003\u2003';
    ['cTitle', 'title', 'artist'].forEach(function (id) { items[id] = { text: null, on: false, until: 0, last: 0, period: 0 }; });
    var names = Object.keys(items);
    if (window.Android) {
      var layout = new ResizeObserver(function (entries) {
        for (var entry of entries) items[entry.target.id].dirty = true;
        syncVisuals();
      });
      var changes = new MutationObserver(function (entries) {
        for (var entry of entries) items[entry.target.id].dirty = true;
        syncVisuals();
      });
      names.forEach(function (id) {
        var node = document.getElementById(id);
        layout.observe(node);
        changes.observe(node, {childList:true});
      });
    }
    onVisualFrame(function (now) {
      names.forEach(function (id) {
        if (window.Android && (document.hidden || window.miIdle || (id==='cTitle' ? isl.dataset.state!=='compact' : isl.dataset.state!=='expanded'))) return;
        var el = document.getElementById(id), s = items[id];
        if (!el || (!window.Android && !el.offsetParent)) return;
        if (window.Android && (!T.playing || s.dirty)) {
          if (s.on) { s.on = false; el.classList.remove('mq'); el.style.textOverflow = ''; el.scrollLeft = 0; }
          s.text = null;
          if (!T.playing) return;
        }
        if (id === 'cTitle' && isl.dataset.state === 'compact' && isl.classList.contains('mini-line')) {
          if (s.on) { s.text = null; s.on = false; el.classList.remove('mq'); el.style.textOverflow = ''; el.scrollLeft = 0; } return;
        }
        if (document.documentElement.classList.contains('still')) {
          s.text = null;
          if (s.on) { s.on = false; el.classList.remove('mq'); el.style.textOverflow = ''; el.scrollLeft = 0; }
          return;
        }
        if (window.Android && !s.dirty && s.text !== null && !s.on) return;
        s.dirty = false;
        if (el.textContent !== s.text) { // новое название: возвращаем строку в начало
          s.text = el.textContent; s.on = false; s.until = now + 1600;
          el.classList.remove('mq'); el.style.textOverflow = ''; el.scrollLeft = 0;
        }
        if (!s.on) {
          if (el.scrollWidth - el.clientWidth <= 2) return;
          var textW = el.scrollWidth;
          el.dataset.mq = GAP + s.text; el.classList.add('mq'); el.style.textOverflow = 'clip';
          s.period = el.scrollWidth - textW; s.offset = 0; s.on = true; s.last = now;
        }
        if (now < s.until) { s.last = now; return; }
        s.offset += Math.min(window.Android ? 160 : 60, now - s.last) * 0.035; s.last = now;
        if (s.period > 0) s.offset %= s.period;
        el.scrollLeft = s.offset;
      });
    }, 40);
  });
})();
