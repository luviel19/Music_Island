// Надёжная перемотка Яндекс Музыки на телефоне.
// Плеер WebView ходит за звуком диапазонами (Range) и после перемотки иногда застревает: запрашивает один и тот же кусок по кругу
// и не играет. Поэтому, как только трек целиком скачан приложением, мы забираем его одним обычным запросом и при перемотке (или
// перезапуске после сбоя) играем из локального blob: без сетевых диапазонов перемотка работает мгновенно и не зависает.
(function () {
  var desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  var tdesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  if (!desc || !desc.set || !tdesc || !tdesc.set) return;
  function lg(m) { try { window.electronBridge.send('mi:log', String(m).slice(0, 300)); } catch (e) {} }
  var blobs = {};   // id трека -> blob: адрес
  var order = [];   // порядок появления, чтобы не копить память
  var loading = {};

  function idOf(u) { var m = /[?&]mi_t=([^&]+)/.exec(String(u)); return m && /\/get-mp3/.test(u) ? m[1] : null; }

  function keep(id, url) {
    blobs[id] = url; order.push(id);
    while (order.length > 4) { var old = order.shift(); try { URL.revokeObjectURL(blobs[old]); } catch (e) {} delete blobs[old]; }
  }

  function fetchFull(id, src) {
    if (blobs[id] || loading[id]) return;
    loading[id] = 1;
    var t0 = Date.now();
    fetch(String(src) + '&mi_full=1').then(function (r) { if (!r.ok) { var e = new Error('HTTP ' + r.status); e.quiet = r.status === 429; throw e; } return r.blob(); }).then(function (b) {
      delete loading[id];
      if (b.size < 10000) return;
      keep(id, URL.createObjectURL(b));
      lg('blob ready ' + id + ' ' + b.size + ' in ' + (Date.now() - t0) + 'ms');
    }).catch(function (e) { delete loading[id]; if (!e.quiet) lg('blob fail ' + id + ' ' + e); });
  }

  window.__miFull = fetchFull; // предзагрузчик следующих треков просит забрать и их целиком

  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    configurable: true, enumerable: desc.enumerable, get: desc.get,
    set: function (v) {
      var id = idOf(v);
      this.__miId = id; this.__miSrc = id ? String(v) : null; this.__miBlob = false;
      if (id && blobs[id]) { this.__miBlob = true; lg('src from blob ' + id); desc.set.call(this, blobs[id]); return; }
      desc.set.call(this, v);
      if (id) { var el = this, src = String(v); setTimeout(function () { if (el.__miSrc === src) fetchFull(id, src); }, 1500); }
    },
  });

  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    configurable: true, enumerable: tdesc.enumerable, get: tdesc.get,
    set: function (t) {
      var id = this.__miId;
      // перемотка трека, который уже скачан целиком: переключаемся на blob и ставим позицию после загрузки метаданных
      if (id && blobs[id] && !this.__miBlob && this.__miSrc) {
        var el = this, playing = !el.paused;
        this.__miBlob = true;
        lg('seek via blob ' + id + ' t=' + Math.round(t));
        desc.set.call(el, blobs[id]);
        var go = function () {
          el.removeEventListener('loadedmetadata', go);
          tdesc.set.call(el, t);
          if (playing) { var p = el.play(); if (p && p.catch) p.catch(function () {}); }
        };
        el.addEventListener('loadedmetadata', go);
        return;
      }
      tdesc.set.call(this, t);
    },
  });
})();
