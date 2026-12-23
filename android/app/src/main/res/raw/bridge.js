// Подставляет интерфейсу острова то, что на ПК даёт Electron (preload.js): window.electronBridge.
// Сообщения идут в Kotlin через WebMessageListener, который разрешён только для нашего адреса.
(function () {
  if (window.electronBridge) return;
  var pending = {}, seq = 0, handlers = {};
  function post(o) { Android.postMessage(JSON.stringify(o)); }
  window.__nr = function (id, text) {
    var p = pending[id]; if (!p) return; delete pending[id];
    try { p(JSON.parse(text)); } catch (e) { p({ ok: false, error: 'bad reply' }); }
  };
  window.__ne = function (name, text) {
    var args = []; try { args = JSON.parse(text); } catch (e) {}
    (handlers[name] || []).forEach(function (cb) { try { cb.apply(null, args); } catch (e) {} });
  };
  window.electronBridge = {
    invoke: function (name) {
      var args = Array.prototype.slice.call(arguments, 1);
      return new Promise(function (res) { var id = ++seq; pending[id] = res; post({ t: 'i', id: id, n: name, a: args }); });
    },
    send: function (name) { post({ t: 's', n: name, a: Array.prototype.slice.call(arguments, 1) }); },
    on: function (name, cb) { (handlers[name] = handlers[name] || []).push(cb); }
  };
  // Как на ПК: проверяем после запуска, затем раз в шесть часов.
  function checkUpdate() {
    window.electronBridge.invoke('update:check').then(function (reply) {
      if (reply.ok && reply.data) window.__ne('update', JSON.stringify([reply.data]));
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(checkUpdate, 8000);
    setInterval(checkUpdate, 6 * 3600 * 1000);
  });
  // касание вне острова = «курсор ушёл»: остров сворачивается так же, как при уходе мыши на ПК
  window.__outside = function () { document.dispatchEvent(new Event('mouseleave')); };
  // масштаб: интерфейс рассчитан на 460 px в ширину, на узком экране его надо уменьшить
  // Страница в окне масштаба z: body делается в 1/z раз больше окна и сжимается обратно, чтобы остров занимал окно целиком.
  var zoomK = window.__z0 || 1;
  // Размер тела считает сам браузер из размера окна (vw/vh): так при смене размера окна нет кадра с устаревшей шириной
  function fit() {
    var d = document.documentElement; if (!d) return;
    d.style.setProperty('--mi-z', String(zoomK));
    if (!document.getElementById('mi-fit')) {
      var st = document.createElement('style'); st.id = 'mi-fit';
      st.textContent = 'body{transform-origin:0 0!important;width:calc(100vw / var(--mi-z,1))!important;height:calc(100vh / var(--mi-z,1))!important;transform:scale(var(--mi-z,1))!important}';
      (document.head || d).appendChild(st);
    }
  }
  window.__safeArea = function (top, bottom) {
    var root = document.documentElement.style;
    root.setProperty('--safe-top', top + 'px');
    root.setProperty('--safe-bottom', bottom + 'px');
  };
  window.__zoom = function (z) { zoomK = z || 1; fit(); };
  document.addEventListener('DOMContentLoaded', fit);
  fit();
  // Меню площадок выпадает под островом, за его рамкой: пока оно открыто, окно растягивается вниз до его края
  document.addEventListener('DOMContentLoaded', function () {
    var m = document.getElementById('menu'); if (!m) return;
    var last = -1;
    function report() {
      var bottom = 0;
      if (m.classList.contains('show')) bottom = Math.ceil(m.getBoundingClientRect().bottom / zoomK) + 4;
      if (bottom !== last) { last = bottom; window.electronBridge.send('win:extra', bottom); }
    }
    new MutationObserver(function () { report(); setTimeout(report, 120); }).observe(m, { attributes: true, childList: true });
  });
})();
// Касание считается наведением: на телефоне нет мыши, а остров раскрывается по mousemove над ним
document.addEventListener('touchstart', function (e) {
  var t = e.touches[0]; if (!t || !e.target || !e.target.dispatchEvent) return;
  e.target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: t.clientX, clientY: t.clientY }));
}, { capture: true, passive: true });
// Масштаб страницы заблокирован: иначе при сужении окна WebView сам «отдаляет» страницу, и свёрнутый остров выглядит мелким
(function () {
  function lock() {
    if (!document.head || document.querySelector('meta[name=viewport]')) return !!document.head;
    var m = document.createElement('meta'); m.name = 'viewport';
    m.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no';
    document.head.appendChild(m); return true;
  }
  if (!lock()) new MutationObserver(function (_, o) { if (lock()) o.disconnect(); }).observe(document, { childList: true, subtree: true });
})();
// На телефоне нет «ухода курсора»: раскрытый остров сворачивается сам, если к нему не прикасались 8 секунд
(function () {
  var t = null;
  function arm() {
    clearTimeout(t);
    t = setTimeout(function () { window.__outside && window.__outside(); }, 8000);
  }
  ['touchstart', 'touchmove', 'touchend', 'keydown', 'input'].forEach(function (n) { document.addEventListener(n, arm, true); });
})();

// Страница не должна ни прокручиваться, ни подсвечиваться при касании: иначе остров «дёргается» от каждого нажатия
(function () {
  function css() {
    if (!document.head) return false;
    var st = document.createElement('style');
    st.textContent = 'html,body{overflow:hidden!important;overscroll-behavior:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}';
    document.head.appendChild(st); return true;
  }
  if (!css()) new MutationObserver(function (_, o) { if (css()) o.disconnect(); }).observe(document, { childList: true, subtree: true });
  window.addEventListener('scroll', function () { scrollTo(0, 0); }, true);
})();

// Лёгкие эффекты: тень и размытие перерисовываются на каждом кадре анимации, на телефоне это даёт тормоза
(function () {
  function css() {
    if (!document.head) return false;
    var st = document.createElement('style');
    st.textContent = '#island{box-shadow:none!important}*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}' +
      '#dust{filter:none!important}';
    document.head.appendChild(st); return true;
  }
  if (!css()) new MutationObserver(function (_, o) { if (css()) o.disconnect(); }).observe(document, { childList: true, subtree: true });
})();
// Под палец: подсказок нет, «поверх всех окон» на телефоне не нужно, кнопки и полосы крупнее, ползунки не отдают жесты странице
(function () {
  function css() {
    if (!document.head) return false;
    var st = document.createElement('style');
    st.textContent =
      '#tip,#pin{display:none!important}' +
      '.bar,#bar,#vbar{touch-action:none!important}' +
      '.tools .ib{width:23px!important;height:40px!important}' +
      '.transport .ib{height:44px!important}' +
      '.top .ib{width:38px!important;height:38px!important}' +
      '.src,.seg .ib{height:34px!important}' +
      '.bar::before{top:-9px!important;bottom:-9px!important;left:-4px!important;right:-4px!important}' +
      '.volrow .bar::before{top:-14px!important;bottom:-14px!important}' +
      '.volrow .bar::after{height:8px!important;border-radius:4px!important}' +
      '.volrow .fill{height:8px!important;border-radius:4px!important}' +
      '.volrow #mute{width:40px!important;height:40px!important}' +
      '.volrow span{font-size:13px!important}';
    document.head.appendChild(st); return true;
  }
  if (!css()) new MutationObserver(function (_, o) { if (css()) o.disconnect(); }).observe(document, { childList: true, subtree: true });
})();

// Что играет сейчас: сообщаем приложению, чтобы оно держало фоновый плеер (уведомление, кнопки наушников)
document.addEventListener('DOMContentLoaded', function () {
  var isl = document.getElementById('island'), ti = document.getElementById('title'), ar = document.getElementById('artist'), cv = document.getElementById('cover');
  if (!isl || !ti || !window.electronBridge) return;
  var last = '', timer = null;
  function report() {
    timer = null;
    var dm = /^(?:(\d+):)?(\d+):(\d\d)$/.exec(((document.getElementById('tDur') || {}).textContent || '').trim());
    var d = dm ? (+(dm[1] || 0)) * 3600 + (+dm[2]) * 60 + (+dm[3]) : 0;
    var o = { d: d, t: (ti.textContent || '').replace(/^\u2014$/, '').trim(), a: (ar.textContent || '').replace(/\u00a0/g, ' ').trim(), c: (cv && cv.getAttribute('src')) || '', p: isl.classList.contains('playing'), w: isl.classList.contains('waiting-for-audio') };
    var k = JSON.stringify(o); if (k === last) return; last = k;
    window.electronBridge.send('mi:state', o);
  }
  function soon() { if (!timer) timer = setTimeout(report, 250); }
  var mo = new MutationObserver(soon);
  mo.observe(ti, { childList: true, characterData: true, subtree: true });
  mo.observe(ar, { childList: true, characterData: true, subtree: true });
  if (cv) mo.observe(cv, { attributes: true, attributeFilter: ['src'] });
  mo.observe(isl, { attributes: true, attributeFilter: ['class'] });
  soon();
});
// Караоке: палец вместо колеса мыши. Свайп вверх/вниз листает слова (страница слушает 'wheel'), нажатие на строку перематывает
(function () {
  var y0 = null;
  function css() {
    if (!document.head) return false;
    var st = document.createElement('style');
    st.textContent = '#lyrBody,#lyrWin,#lyrWin>div{touch-action:none!important}';
    document.head.appendChild(st); return true;
  }
  if (!css()) new MutationObserver(function (_, o) { if (css()) o.disconnect(); }).observe(document, { childList: true, subtree: true });
  document.addEventListener('touchstart', function (e) {
    var isl = document.getElementById('island'), t = e.touches[0];
    y0 = (isl && isl.dataset.state === 'karaoke' && t && e.target.closest && e.target.closest('#lyrWin,#lyrBody')) ? t.clientY : null;
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) {
    if (y0 === null) return;
    var t = e.touches[0], isl = document.getElementById('island'); if (!t || !isl) return;
    var dy = y0 - t.clientY; y0 = t.clientY;
    if (dy) isl.dispatchEvent(new WheelEvent('wheel', { deltaY: dy * 1.5, bubbles: true, cancelable: true }));
  }, { capture: true, passive: true });
  document.addEventListener('touchend', function () { y0 = null; }, { capture: true, passive: true });
})();

// Журнал сбоев страницы: ошибки и смена статуса воспроизведения уходят в файл приложения
(function () {
  function lg(m) { try { window.electronBridge.send('mi:log', String(m).slice(0, 300)); } catch (e) {} }
  window.addEventListener('error', function (e) { lg('error ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { lg('reject ' + (e.reason && (e.reason.message || e.reason))); });
  document.addEventListener('DOMContentLoaded', function () {
    var st = document.getElementById('playbackStatus'), last = '';
    if (st) new MutationObserver(function () { var t = st.hidden ? '' : st.textContent; if (t !== last) { last = t; lg('status: ' + (t || 'ok')); } })
      .observe(st, { attributes: true, childList: true, characterData: true, subtree: true });
    var a = document.querySelector('audio');
    document.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'AUDIO') lg('audio error code=' + (e.target.error && e.target.error.code) + ' t=' + Math.round(e.target.currentTime)); }, true);
    document.addEventListener('stalled', function (e) { if (e.target && e.target.tagName === 'AUDIO') lg('audio stalled t=' + Math.round(e.target.currentTime)); }, true);
    document.addEventListener('waiting', function (e) { if (e.target && e.target.tagName === 'AUDIO') lg('audio waiting t=' + Math.round(e.target.currentTime)); }, true);
  });
  lg('page start');
})();

// Звук без звука: Web Audio-контекст эквалайзера система может приостановить (экран, другой плеер). Следим и будим его.
(function () {
  function lg(m) { try { window.electronBridge.send('mi:log', String(m).slice(0, 300)); } catch (e) {} }
  var Orig = window.AudioContext, all = [];
  if (Orig) {
    var Wrapped = function (o) {
      var c = new Orig(o); all.push(c);
      c.addEventListener('statechange', function () { lg('ctx ' + c.state); if (c.state !== 'running') c.resume().catch(function () {}); });
      return c;
    };
    Wrapped.prototype = Orig.prototype;
    window.AudioContext = Wrapped;
    setInterval(function () {
      all.forEach(function (c) { if (c.state !== 'running') { lg('ctx wake from ' + c.state); c.resume().catch(function () {}); } });
    }, 1500);
  }
  ['ended', 'pause', 'playing', 'emptied', 'abort', 'seeking', 'error', 'stalled', 'waiting'].forEach(function (n) {
    document.addEventListener(n, function (e) {
      var a = e.target; if (!a || a.tagName !== 'AUDIO') return;
      lg('audio ' + n + ' t=' + Math.round(a.currentTime * 10) / 10 + '/' + Math.round(a.duration || 0) + ' rs=' + a.readyState + (all[0] ? ' ctx=' + all[0].state : ''));
    }, true);
  });
})();

// События звука не всплывают до document у элемента вне страницы: подписываемся на сам элемент при первом play()
(function () {
  function lg(m) { try { window.electronBridge.send('mi:log', String(m).slice(0, 300)); } catch (e) {} }
  var play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    var a = this;
    window.__miAudio = a;
    if (!a.__mi) {
      a.__mi = 1;
      ['ended', 'pause', 'emptied', 'abort', 'error', 'stalled', 'waiting'].forEach(function (n) {
        a.addEventListener(n, function () {
          lg('el ' + n + ' t=' + Math.round(a.currentTime * 10) / 10 + '/' + Math.round(a.duration || 0) + ' rs=' + a.readyState + ' ns=' + a.networkState + (a.error ? ' err=' + a.error.code + ' ' + (a.error.message || '') : ''));
        });
      });
    }
    return play.apply(this, arguments);
  };
})();

// После обрыва связи плеер Яндекса ждёт событие «online»; в WebView оно приходит не всегда, поэтому напоминаем ему сами
setInterval(function () {
  var st = document.getElementById('playbackStatus');
  if (st && !st.hidden && /Ожидаем/.test(st.textContent) && navigator.onLine !== false) window.dispatchEvent(new Event('online'));
}, 8000);
