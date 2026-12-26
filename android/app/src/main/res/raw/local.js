// Площадки, которые на ПК живут в main-процессе (providers/*.js), здесь работают прямо в интерфейсе:
// их логика перенесена на JS, а сетевые запросы идут через мост Kotlin (net:fetch, только разрешённые адреса).
(function () {
  var bridge = window.electronBridge, raw = bridge.invoke, local = {};
  bridge.invoke = function (name) {
    var fn = local[name];
    if (!fn) return raw.apply(bridge, arguments);
    var args = Array.prototype.slice.call(arguments, 1);
    return Promise.resolve().then(function () { return fn.apply(null, args); })
      .then(function (d) { return { ok: true, data: d === undefined ? null : d }; },
            function (e) { return { ok: false, error: (e && e.message) || String(e) }; });
  };
  function fetchText(url, o) {
    o = o || {};
    return raw.call(bridge, 'net:fetch', { url: url, method: o.method || 'GET', headers: o.headers || {}, body: o.body || null, auth: o.auth || '' }).then(function (r) {
      if (!r.ok) throw new Error(r.error || 'сеть недоступна');
      return r.data;
    });
  }

  // ───────────── YouTube ─────────────
  var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  var CTX = { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'ru', gl: 'RU' } };
  var YTM = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: 'ru', gl: 'RU' } };
  function ytPost(host, endpoint, context, body) {
    var b = { context: context }; for (var k in body) b[k] = body[k];
    return fetchText('https://' + host + '/youtubei/v1/' + endpoint + '?prettyPrint=false', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Origin: 'https://' + host }, body: JSON.stringify(b),
    }).then(function (r) {
      if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
      return JSON.parse(r.text);
    });
  }
  var post = function (e, b) { return ytPost('www.youtube.com', e, CTX, b); };
  var ytm = function (b) { return ytPost('music.youtube.com', 'browse', YTM, b); };
  function collect(o, key, out) {
    out = out || [];
    if (!o || typeof o !== 'object') return out;
    if (o[key]) out.push(o[key]);
    for (var k in o) collect(o[k], key, out);
    return out;
  }
  var txt = function (o) { return (o && o.simpleText) || ((o && o.runs) || []).map(function (r) { return r.text; }).join('') || ''; };
  var dur = function (s) { return s ? s.split(':').map(Number).reduce(function (a, b) { return a * 60 + b; }, 0) * 1000 : 0; };
  var track = function (id, title, artist, length) {
    return { id: id, title: title, artists: artist, album: '', year: '', genre: '', cover: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg', durationMs: dur(length), available: true };
  };
  var isSong = function (t) { return t.durationMs >= 90000 && t.durationMs <= 9 * 60000; };

  function search(query) {
    return post('search', { query: query, params: 'EgIQAQ%3D%3D' }).then(function (s) {
      var out = [];
      (function walk(o) {
        if (!o || typeof o !== 'object') return;
        if (o.videoRenderer && o.videoRenderer.videoId) {
          var v = o.videoRenderer;
          out.push(track(v.videoId, txt(v.title), txt(v.ownerText), txt(v.lengthText)));
        }
        for (var k in o) walk(o[k]);
      })(s);
      return out.filter(isSong);
    });
  }
  function mix(videoId, playlistId) {
    return post('next', { videoId: videoId, playlistId: playlistId || 'RD' + videoId }).then(function (n) {
      var pl = n && n.contents && n.contents.twoColumnWatchNextResults && n.contents.twoColumnWatchNextResults.playlist;
      var list = (pl && pl.playlist && pl.playlist.contents) || [];
      return list.map(function (c) { return c.playlistPanelVideoRenderer; }).filter(Boolean)
        .map(function (v) { return track(v.videoId, txt(v.title), txt(v.longBylineText).split(' • ')[0], txt(v.lengthText)); })
        .filter(isSong);
    });
  }
  var moodCache = null;
  function moods() {
    if (moodCache) return Promise.resolve(moodCache);
    return ytm({ browseId: 'FEmusic_moods_and_genres' }).then(function (j) {
      var groups = collect(j, 'gridRenderer').map(function (g) {
        var h = g.header && g.header.gridHeaderRenderer;
        return {
          label: txt(h && h.title) || 'Подборки',
          options: collect(g.items, 'musicNavigationButtonRenderer').map(function (b) {
            var e = b.clickCommand && b.clickCommand.browseEndpoint;
            return { id: e && e.params, label: txt(b.buttonText) };
          }).filter(function (o) { return o.id && o.label; }),
        };
      }).filter(function (g) { return g.options.length; });
      if (!groups.length) throw new Error('YouTube Music не отдал подборки');
      return (moodCache = groups);
    });
  }
  function moodTracks(params) {
    return ytm({ browseId: 'FEmusic_moods_and_genres_category', params: params }).then(function (j) {
      var lists = collect(j, 'musicTwoRowItemRenderer').map(function (x) {
        var e = x.navigationEndpoint && x.navigationEndpoint.browseEndpoint; return e && e.browseId;
      }).filter(function (id) { return id && id.indexOf('VL') === 0; }).map(function (id) { return id.slice(2); });
      if (!lists.length) throw new Error('В подборке нет плейлистов');
      var pick = lists.slice().sort(function () { return Math.random() - 0.5; }).slice(0, 2);
      return Promise.all(pick.map(function (pl) { return mix('', pl).catch(function () { return []; }); }));
    }).then(function (parts) {
      var seen = {};
      return [].concat.apply([], parts).filter(function (t) { return !seen[t.id] && (seen[t.id] = 1); })
        .sort(function () { return Math.random() - 0.5; });
    });
  }
  function parseLink(text) {
    var v = /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([\w-]{11})/.exec(text); var l = /[?&]list=([\w-]+)/.exec(text);
    return { v: v && v[1], list: l && l[1] };
  }

  local['yt:port'] = function () { return '/app/providers/yt-frame.html'; }; // плеер отдаёт сам Android (WebViewAssetLoader)
  local['yt:search'] = function (q) { return search(String(q).slice(0, 100)).then(function (r) { return r.slice(0, 20); }); };
  local['yt:logout'] = function () { return true; };
  local['yt:moods'] = moods;
  local['yt:more'] = function (a) { return a && a.lastId ? mix(a.lastId) : []; };
  local['yt:load'] = function (a) {
    if (a.mode === 'trend' && a.mood) {
      return moodTracks(String(a.mood)).then(function (tracks) {
        if (!tracks.length) throw new Error('В подборке нет песен');
        return { tracks: tracks };
      });
    }
    if (a.mode === 'trend') {
      return search('official music video new songs').then(function (r) {
        if (!r.length) throw new Error('YouTube ничего не вернул');
        return { tracks: r.slice(0, 12) };
      });
    }
    if (a.mode === 'link') {
      return raw.call(bridge, 'clip:read').then(function (c) { return parseLink(c.ok ? String(c.data || '') : ''); }).then(function (p) {
        if (!p.v && !p.list) throw new Error('В буфере нет ссылки на YouTube');
        return mix(p.v || '', p.list && p.list.indexOf('RD') !== 0 ? p.list : undefined).catch(function () { return []; }).then(function (tracks) {
          var has = p.v && tracks.some(function (t) { return t.id === p.v; });
          if (p.v && !has) tracks.unshift(track(p.v, p.v, '', ''));
          if (!tracks.length) throw new Error('Не удалось открыть ссылку');
          return { tracks: tracks };
        });
      });
    }
    throw new Error('unknown mode');
  };

  // ───────────── Яндекс Музыка (неофициальный API) ─────────────
  // Токен хранит и подставляет приложение (auth: 'ym'), здесь его нет.
  var YM_STATION = 'user:onyourwave';
  function ymApi(pathname, o) {
    o = o || {};
    var url = new URL('https://api.music.yandex.net' + pathname);
    for (var k in (o.query || {})) url.searchParams.set(k, o.query[k]);
    var headers = { 'X-Yandex-Music-Client': 'YandexMusicAndroid/24023231', 'User-Agent': 'Yandex-Music-API' };
    var body = null;
    if (o.form) { body = new URLSearchParams(o.form).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (o.json) { body = JSON.stringify(o.json); headers['Content-Type'] = 'application/json'; }
    return fetchText(url.toString(), { method: o.method || 'GET', headers: headers, body: body, auth: 'ym' }).then(function (r) {
      if (r.status === 401) throw new Error('auth');
      if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
      return JSON.parse(r.text).result;
    });
  }
  var ymUid = null;
  function ymGetUid() {
    if (ymUid) return Promise.resolve(ymUid);
    return ymApi('/account/status').then(function (s) { return (ymUid = s.account.uid); });
  }
  function ymNorm(t) {
    var al = (t.albums || [])[0] || {};
    var cover = t.coverUri || al.coverUri;
    return {
      id: String(t.id),
      albumId: al.id != null ? String(al.id) : null,
      title: t.title + (t.version ? ' (' + t.version + ')' : ''),
      artists: (t.artists || []).map(function (a) { return a.name; }).join(', '),
      album: al.title || '', year: al.year || '', genre: al.genre || '',
      cover: cover ? 'https://' + cover.replace('%%', '400x400') : null,
      durationMs: t.durationMs || 0,
      available: t.available !== false,
    };
  }
  function ymHmac(msg) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode('kzqU4XhfCaY6B6JTHODeq5'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { return crypto.subtle.sign('HMAC', k, enc.encode(msg)); })
      .then(function (buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/=+$/, ''); });
  }
  function ymDirectUrl(trackId) {
    var ts = Math.floor(Date.now() / 1000), quality = 'nq', codecs = 'mp3', transports = 'encraw';
    return ymHmac(String(ts) + trackId + quality + codecs.replace(',', '') + transports).then(function (sign) {
      return ymApi('/get-file-info', { query: { ts: ts, trackId: trackId, quality: quality, codecs: codecs, transports: transports, sign: sign } });
    }).then(function (r) {
      if (r && r.downloadInfo && r.downloadInfo.url) return r.downloadInfo.url;
      throw new Error('нет ссылки');
    }).catch(function (e) {
      if (e && e.message === 'auth') throw e;
      // запасной путь: download-info + md5
      return ymApi('/tracks/' + trackId + '/download-info').then(function (infos) {
        var best = infos.filter(function (i) { return i.codec === 'mp3'; }).sort(function (a, b) { return b.bitrateInKbps - a.bitrateInKbps; })[0];
        if (!best) throw new Error('Нет доступного потока');
        return fetchText(best.downloadInfoUrl + '&format=json', { headers: { 'User-Agent': 'Yandex-Music-API' } }).then(function (r) {
          var host, p, ts2, s;
          try { var j = JSON.parse(r.text); host = j.host; p = j.path; ts2 = j.ts; s = j.s; } catch (x) {
            var g = function (n) { var m = new RegExp('<' + n + '>([^<]+)</' + n + '>').exec(r.text); return m && m[1]; };
            host = g('host'); p = g('path'); ts2 = g('ts'); s = g('s');
          }
          return raw.call(bridge, 'crypto:md5', 'XGRlBW9FXlekgbPrRHuSiA' + p.slice(1) + s).then(function (m) {
            return 'https://' + host + '/get-mp3/' + m.data + '/' + ts2 + p;
          });
        });
      });
    });
  }

  var YM_ANY = { id: '', label: 'Любое' };
  function ymOpts(pairs, key) { return [YM_ANY].concat(pairs.map(function (x) { return { id: key + ':' + x[0], label: x[1] }; })); }
  var YM_FALLBACK = [
    { id: 'diversity', label: 'Характер', options: ymOpts([['favorite', 'Любимое'], ['discover', 'Незнакомое'], ['popular', 'Популярное']], 'settingDiversity') },
    { id: 'moodEnergy', label: 'Настроение', options: ymOpts([['active', 'Бодрое'], ['fun', 'Весёлое'], ['calm', 'Спокойное'], ['sad', 'Грустное']], 'settingMoodEnergy') },
    { id: 'language', label: 'Язык', options: ymOpts([['russian', 'Русский'], ['not-russian', 'Иностранный']], 'settingLanguage') },
  ];
  var YM_LABELS = { diversity: 'Характер', moodEnergy: 'Настроение', language: 'Язык', activity: 'Занятие' };
  function ymParseSettings(r) {
    var groups = [], restr = (r && r.settingRestrictions) || {};
    Object.keys(restr).forEach(function (key) {
      var v = restr[key], vals = v && v.possibleValues;
      if (!Array.isArray(vals) || !vals.length) return;
      var opts = vals.map(function (p) {
        return { id: p.unspecified ? '' : p.serializedSeed || ('setting' + key[0].toUpperCase() + key.slice(1) + ':' + p.value), label: String(p.name || p.value) };
      });
      if (!opts.some(function (o) { return o.id === ''; })) opts.unshift(YM_ANY);
      groups.push({ id: key, label: YM_LABELS[key] || v.name || key, options: opts });
    });
    var ctxOpts = [];
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      var seeds = Array.isArray(o.seeds) ? o.seeds : o.seed ? [o.seed] : null, title = o.title || o.name;
      if (seeds && seeds.length && typeof title === 'string') {
        var id = seeds.map(function (x) { return typeof x === 'string' ? x : x && x.type && x.tag ? x.type + ':' + x.tag : x && x.value; }).filter(Boolean).join(',');
        if (id && id !== YM_STATION && !ctxOpts.some(function (c) { return c.id === id; })) ctxOpts.push({ id: id, label: title });
        return;
      }
      for (var k in o) walk(o[k]);
    })(r && r.blocks);
    if (ctxOpts.length) groups.unshift({ id: 'activity', label: 'Занятие', options: [YM_ANY].concat(ctxOpts.slice(0, 16)) });
    return groups;
  }
  function ymSeeds(value) {
    var out = [YM_STATION];
    Object.keys(value || {}).forEach(function (k) { if (value[k]) out = out.concat(String(value[k]).split(',')); });
    return out;
  }
  function ymSessionNew(seeds, queue) {
    return ymApi('/rotor/session/new', { method: 'POST', json: { seeds: seeds, queue: queue || [], includeTracksInResponse: true } }).then(function (r) {
      if (!r || !r.radioSessionId) throw new Error('Не удалось запустить волну');
      return r;
    });
  }
  var ymTracks = function (seq) { return (seq || []).map(function (s) { return ymNorm(s.track); }); };
  var ymEvent = function (type, trackId, seconds) {
    var ev = { type: type, timestamp: new Date().toISOString() };
    if (trackId) ev.trackId = trackId;
    if (seconds != null) ev.totalPlayedSeconds = seconds;
    return ev;
  };
  var ymAlbumCover = function (c) { return c ? 'https://' + c.replace('%%', '400x400') : null; };

  local['ym:status'] = function () {
    return ymApi('/account/status').then(function (st) {
      ymUid = st.account.uid; return { authed: true, name: st.account.login || st.account.displayName };
    }, function (e) {
      if (e.message === 'auth') return { authed: false };
      throw e;
    });
  };
  local['ym:paste'] = function () {
    return raw.call(bridge, 'clip:read').then(function (c) {
      var t = String((c.ok && c.data) || '').trim(), m = /access_token=([^&\s]+)/.exec(t);
      if (m) t = m[1];
      if (!t || /\s/.test(t) || t.length < 20) throw new Error('В буфере обмена нет токена');
      return raw.call(bridge, 'secret:set', 'ym', t);
    }).then(function () { ymUid = null; return ymGetUid(); }).then(function () { return true; }, function (e) {
      raw.call(bridge, 'secret:clear', 'ym');
      throw new Error(e && e.message === 'В буфере обмена нет токена' ? e.message : 'Токен не подошёл');
    });
  };
  local['ym:logout'] = function () { ymUid = null; return raw.call(bridge, 'secret:clear', 'ym').then(function () { return true; }); };
  local['ym:wave'] = function (lastTrackId) {
    return ymApi('/rotor/station/' + YM_STATION + '/tracks', { query: Object.assign({ settings2: 'true' }, lastTrackId ? { queue: lastTrackId } : {}) })
      .then(function (r) { return { batchId: r.batchId, tracks: ymTracks(r.sequence) }; });
  };
  local['ym:feedback'] = function (a) {
    return ymApi('/rotor/station/' + YM_STATION + '/feedback', {
      method: 'POST', query: a.batchId ? { 'batch-id': a.batchId } : {},
      json: Object.assign(ymEvent(a.type, a.trackId, a.seconds), a.type === 'radioStarted' ? { from: 'radio-mobile-user-onyourwave-default' } : {}),
    }).then(function () { return true; });
  };
  local['ym:waveSettings'] = function () {
    return ymApi('/rotor/wave/settings', { query: { seeds: YM_STATION } }).then(ymParseSettings, function () { return []; }).then(function (groups) {
      var known = {}; groups.forEach(function (g) { known[g.id] = 1; });
      return groups.concat(YM_FALLBACK.filter(function (g) { return !known[g.id]; }));
    });
  };
  local['ym:tunedWave'] = function (a) {
    if (a.seeds && a.seeds.length) return ymSessionNew(a.seeds.map(String), a.queue).then(function (r) { return { sessionId: r.radioSessionId, batchId: r.batchId, tracks: ymTracks(r.sequence) }; });
    return ymSessionNew(ymSeeds(a.value), a.queue).catch(function (e) {
      if (e.message === 'auth' || !(a.value && a.value.activity)) throw e;
      return ymSessionNew(ymSeeds(Object.assign({}, a.value, { activity: '' })), a.queue);
    }).then(function (r) { return { sessionId: r.radioSessionId, batchId: r.batchId, tracks: ymTracks(r.sequence) }; });
  };
  local['ym:tunedMore'] = function (a) {
    return ymApi('/rotor/session/' + encodeURIComponent(a.sessionId) + '/tracks', { method: 'POST', json: { queue: a.queue || [] } })
      .then(function (r) { return { batchId: r.batchId, tracks: ymTracks(r.sequence) }; });
  };
  local['ym:tunedFeedback'] = function (a) {
    return ymApi('/rotor/session/' + encodeURIComponent(a.sessionId) + '/feedback', {
      method: 'POST', json: Object.assign({ event: ymEvent(a.type, a.trackId, a.seconds) }, a.batchId ? { batchId: a.batchId } : {}),
    }).then(function () { return true; });
  };
  local['ym:favIds'] = function () {
    return ymGetUid().then(function (uid) { return ymApi('/users/' + uid + '/likes/tracks'); })
      .then(function (r) { return r.library.tracks.map(function (t) { return String(t.id); }); });
  };
  local['ym:tracks'] = function (ids) {
    return ymApi('/tracks', { method: 'POST', form: { 'track-ids': ids.join(',') } }).then(function (r) {
      var by = {}; r.forEach(function (t) { by[String(t.id)] = ymNorm(t); });
      return ids.map(function (id) { return by[String(id)]; }).filter(Boolean);
    });
  };
  local['ym:search'] = function (q) {
    return ymApi('/search', { query: { text: String(q).slice(0, 100), type: 'track', page: 0, nocorrect: 'false' } }).then(function (r) {
      return ((r.tracks && r.tracks.results) || []).map(ymNorm).filter(function (t) { return t.available; }).slice(0, 20);
    });
  };
  local['ym:searchAlbums'] = function (q) {
    return ymApi('/search', { query: { text: String(q).slice(0, 100), type: 'album', page: 0, nocorrect: 'false' } }).then(function (r) {
      return ((r.albums && r.albums.results) || []).filter(function (a) { return a.available !== false; }).slice(0, 20).map(function (a) {
        return {
          id: String(a.id), title: a.title + (a.version ? ' (' + a.version + ')' : ''),
          artists: (a.artists || []).map(function (x) { return x.name; }).join(', '),
          year: a.year || '', trackCount: a.trackCount || 0, cover: ymAlbumCover(a.coverUri),
        };
      });
    });
  };
  local['ym:album'] = function (id) {
    id = String(id);
    if (!/^\d{1,12}$/.test(id)) throw new Error('bad id');
    return ymApi('/albums/' + id + '/with-tracks').then(function (r) {
      return [].concat.apply([], r.volumes || []).map(function (t) { return ymNorm(t.albums && t.albums.length ? t : Object.assign({}, t, { albums: [r] })); })
        .filter(function (t) { return t.available; });
    });
  };
  local['ym:similar'] = function (id) {
    return ymApi('/tracks/' + encodeURIComponent(id) + '/similar').then(function (r) { return (r.similarTracks || []).map(ymNorm).filter(function (t) { return t.available; }); });
  };
  // ссылка помечается номером трека: приложение по нему узнаёт заранее скачанный трек, хотя адрес у Яндекса каждый раз новый
  function ymMark(u, id, extra) { return u + (u.indexOf('?') < 0 ? '?' : '&') + 'mi_t=' + encodeURIComponent(id) + (extra || ''); }
  local['ym:url'] = function (id) { id = String(id); return ymDirectUrl(id).then(function (u) { return ymMark(u, id); }); };
  // Предзагрузка следует за timeupdate активной песни. Без музыки нет таймеров.
  var ymPre = new Map(), ymPreBusy = false, nextPreload = 0;
  window.__miPreload = function (a) {
    if (window.miSaver || ymPreBusy || a.paused || a.currentTime < 4 || !window.__ymUpcoming ||
        (window.ListeningUI && window.ListeningUI.following()) || performance.now() < nextPreload ||
        String(a.__miSrc || a.src).indexOf('/get-mp3') < 0) return;
    nextPreload = performance.now() + 3000;
    var ids = window.__ymUpcoming(3).filter(Boolean).map(String);
    ids.slice(0, 2).forEach(function (id) {
      var url = ymPre.get(id);
      if (url && window.__miFull) window.__miFull(id, url);
    });
    var id = ids.find(function (id) { return !ymPre.has(id); });
    if (!id) return;
    ymPreBusy = true;
    ymDirectUrl(id).then(function (u) {
      if (window.miSaver || a.paused || window.__miAudio !== a ||
          (window.ListeningUI && window.ListeningUI.following()) ||
          !window.__ymUpcoming(3).map(String).includes(id)) return;
      var im = new Image();
      ymPre.set(id, ymMark(u, id));
      if (ymPre.size > 30) ymPre.delete(ymPre.keys().next().value);
      im.onerror = function () { ymPre.delete(id); };
      im.src = ymMark(u, id, '&mi_pf=1');
    }).catch(function () {}).finally(function () { ymPreBusy = false; });
  };
  local['ym:like'] = function (a) {
    return ymGetUid().then(function (uid) {
      return ymApi('/users/' + uid + '/likes/tracks/' + (a.like ? 'add-multiple' : 'remove'), { method: 'POST', form: { 'track-ids': a.id } });
    }).then(function () { return true; });
  };

  local['lastfm:state'] = function () { return false; }; // скробблинг на телефоне делает само приложение
  local['ym:dislike'] = function (a) {
    return ymGetUid().then(function (uid) {
      return ymApi('/users/' + uid + '/dislikes/tracks/' + (a.on === false ? 'remove' : 'add-multiple'), { method: 'POST', form: { 'track-ids': a.id } });
    }).then(function () { return true; });
  };

  // ───────────── SoundCloud (неофициальный api-v2) ─────────────
  // Запросы идут из страницы soundcloud.com (ScPage.kt): так их принимает защита DataDome. Токен подставляет приложение.
  var SC_API = 'https://api-v2.soundcloud.com';
  var scCidCache = null;
  function scRaw(url, o) {
    o = o || {};
    return raw.call(bridge, 'sc:fetch', { url: url, method: o.method || 'GET', headers: { Accept: 'application/json' }, auth: !!o.auth }).then(function (r) {
      if (!r.ok) throw new Error(r.error || 'сеть недоступна');
      return r.data;
    });
  }
  function scHasToken() { return raw.call(bridge, 'secret:has', 'sc').then(function (r) { return !!(r.ok && r.data); }); }
  function scCid(force) {
    if (scCidCache && !force) return Promise.resolve(scCidCache);
    return scRaw('https://soundcloud.com/').then(function (hr) {
      var urls = [], re = /<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g, m;
      while ((m = re.exec(hr.text))) urls.push(m[1]);
      urls.reverse();
      function next(i) {
        if (i >= urls.length) throw new Error(urls.length ? 'Не удалось получить ключ SoundCloud' : 'SoundCloud ответил странно (HTTP ' + hr.status + '): страница не отдала скрипты');
        return fetchText(urls[i]).then(function (r) {
          var k = /client_id\s*[:=]\s*"([a-zA-Z0-9]{32})"/.exec(r.text);
          if (k) return (scCidCache = k[1]);
          return next(i + 1);
        }, function () { return next(i + 1); });
      }
      return next(0);
    });
  }
  function scApi(p, o) {
    o = o || {};
    var method = o.method || 'GET', asked = false;
    function attempt(n) {
      var url = new URL(p.indexOf('http') === 0 ? p : SC_API + p);
      for (var k in (o.query || {})) url.searchParams.set(k, o.query[k]);
      return Promise.all([scCid(n > 0 && !asked), o.auth ? scHasToken() : false]).then(function (v) {
        url.searchParams.set('client_id', v[0]);
        var hasTok = v[1];
        return scRaw(url.href, { method: method, auth: hasTok }).then(function (r) {
          var status = r.status;
          if (status === 401 || status === 403) {
            var link = '';
            if (status === 403 && /captcha-delivery\.com/.test(r.text)) { try { link = JSON.parse(r.text).url; } catch (e) {} }
            if (link && !asked) {
              asked = true;
              return raw.call(bridge, 'sc:captcha', link).then(function (c) {
                if (c.ok && c.data) return attempt(n + 1);
                throw new Error('Нужно пройти проверку SoundCloud, чтобы поставить лайк');
              });
            }
            if (link) throw new Error('SoundCloud просит пройти проверку, попробуйте ещё раз');
            if (n === 0) return attempt(1); // возможно, протух client_id
            throw new Error(hasTok && (method === 'GET' || status === 401) ? 'auth' : 'HTTP ' + status);
          }
          if (status < 200 || status >= 300) throw new Error('HTTP ' + status);
          if (status === 204) return null;
          try { return JSON.parse(r.text); } catch (e) { return null; }
        });
      });
    }
    return attempt(0);
  }
  // SoundCloud всё чаще отдаёт только HLS: берём progressive, иначе HLS с mp3, иначе HLS с AAC (без шифрования)
  function scPick(t) {
    var list = (t.media && t.media.transcodings) || [];
    var mime = function (x) { return (x.format && x.format.mime_type) || ''; };
    var proto = function (x) { return x.format && x.format.protocol; };
    var aac = list.filter(function (x) { return proto(x) === 'hls' && /mp4a/.test(mime(x)); });
    return list.filter(function (x) { return proto(x) === 'progressive'; })[0]
      || list.filter(function (x) { return proto(x) === 'hls' && mime(x) === 'audio/mpeg'; })[0]
      || aac.filter(function (x) { return x.preset === 'aac_160k'; })[0] || aac[0];
  }
  function scNorm(t) {
    var tc = scPick(t);
    if (!t.title || !tc) return null;
    var art = (t.artwork_url || (t.user && t.user.avatar_url) || '').replace('-large.', '-t500x500.');
    return {
      id: String(t.id), title: t.title, artists: (t.user && t.user.username) || '',
      album: '', year: (t.created_at || '').slice(0, 4), genre: t.genre || '',
      cover: art || null, durationMs: t.duration || t.full_duration || 0, available: true,
      tc: tc.url, tf: tc.format.protocol === 'progressive' ? 'p' : /mp4a/.test(tc.format.mime_type) ? 'a' : 'm',
      ta: t.track_authorization || '', url: t.permalink_url || null,
      waveUrl: (t.waveform_url || '').replace(/\.png$/, '.json') || null, liked: false,
    };
  }
  var scList = function (arr) { return arr.map(scNorm).filter(Boolean); };
  // HLS: плейлист → сегменты → один буфер (mp3 и fMP4-сегменты склеиваются как есть)
  function scHls(playlistUrl, mime) {
    return fetch(playlistUrl).then(function (r) { return r.text(); }).then(function (text) {
      if (/#EXT-X-KEY:(?!METHOD=NONE)/.test(text)) throw new Error('Трек зашифрован, его нельзя воспроизвести');
      var urls = [], map = /#EXT-X-MAP:URI="([^"]+)"/.exec(text);
      if (map) urls.push(new URL(map[1], playlistUrl).href);
      text.split(/\r?\n/).forEach(function (line) { if (line && line.charAt(0) !== '#') urls.push(new URL(line.trim(), playlistUrl).href); });
      if (!urls.length) throw new Error('Пустой плейлист SoundCloud');
      var parts = new Array(urls.length), next = 0;
      function worker() {
        if (next >= urls.length) return Promise.resolve();
        var i = next++;
        return fetch(urls[i]).then(function (r) {
          if (!r.ok) throw new Error('Сегмент недоступен (HTTP ' + r.status + ')');
          return r.arrayBuffer();
        }).then(function (b) { parts[i] = new Uint8Array(b); return worker(); });
      }
      return Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]).then(function () {
        var total = parts.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), off = 0;
        parts.forEach(function (p) { out.set(p, off); off += p.length; });
        return { bytes: out, mime: mime };
      });
    });
  }
  function scHydrate(items) {
    var stubs = items.filter(function (t) { return !t.title && t.id; }), chunks = [];
    for (var i = 0; i < stubs.length; i += 30) chunks.push(stubs.slice(i, i + 30));
    return chunks.reduce(function (p, c) {
      return p.then(function (acc) {
        return scApi('/tracks', { query: { ids: c.map(function (s) { return s.id; }).join(',') } }).then(function (r) { return acc.concat(r || []); });
      });
    }, Promise.resolve([])).then(function (full) {
      var by = {}; full.forEach(function (t) { by[t.id] = t; });
      return items.map(function (t) { return t.title ? t : by[t.id]; }).filter(Boolean);
    });
  }
  function scMyId() {
    try { var u = localStorage.getItem('sc_uid'); if (u) return Promise.resolve(u); } catch (e) {}
    return scApi('/me', { auth: true }).then(function (me) { try { localStorage.setItem('sc_uid', String(me.id)); } catch (e) {} return me.id; });
  }
  var scPage = function (j, pick) { return { tracks: scList((j.collection || []).map(pick).filter(Boolean)), next: j.next_href || null }; };

  local['sc:status'] = function () { return scHasToken().then(function (a) { return { authed: a }; }); };
  local['sc:profile'] = function () {
    return scApi('/me', { auth: true }).then(function (me) {
      return { authed: !!me.id, name: me.username || me.full_name || '' };
    });
  };
  local['sc:logout'] = function () { try { localStorage.removeItem('sc_uid'); } catch (e) {} return raw.call(bridge, 'secret:clear', 'sc').then(function () { return true; }); };
  local['sc:load'] = function (a) {
    if (a.mode === 'trend' && a.tag) {
      return scApi('/search/tracks', { query: { q: '*', 'filter.genre_or_tag': String(a.tag).slice(0, 40), limit: 40 } }).then(function (j) { return scPage(j, function (c) { return c; }); });
    }
    if (a.mode === 'trend') {
      // самый первый ответ после получения ключа приходит без mp3-потоков: повторяем при пустом результате
      var go = function (n) {
        return scApi('/charts', { query: { kind: 'trending', genre: 'soundcloud:genres:all-music', limit: 40 } }).then(function (j) {
          var r = scPage(j, function (c) { return c.track; });
          return r.tracks.length || n >= 2 ? r : go(n + 1);
        });
      };
      return go(0);
    }
    if (a.mode === 'likes') {
      return scMyId().then(function (uid) { return scApi('/users/' + uid + '/track_likes', { auth: true, query: { limit: 50 } }); }).then(function (j) {
        var r = scPage(j, function (c) { return c.track; });
        r.tracks.forEach(function (t) { t.liked = true; });
        r.liked = true;
        return r;
      });
    }
    if (a.mode === 'link') {
      return raw.call(bridge, 'clip:read').then(function (c) {
        var m = /https?:\/\/(?:on\.|m\.|www\.)?soundcloud\.com\/\S+/i.exec(c.ok ? String(c.data || '') : '');
        if (!m) throw new Error('В буфере нет ссылки на SoundCloud');
        return scApi('/resolve', { query: { url: m[0].replace(/[)\].,;]+$/, '') } });
      }).then(function (o) {
        if (o.kind === 'track') {
          return scApi('/tracks/' + o.id + '/related', { query: { limit: 30 } }).catch(function () { return { collection: [] }; }).then(function (rel) {
            return { tracks: scList([o]).concat(scList(rel.collection || [])), next: null };
          });
        }
        if (o.kind === 'playlist' || o.kind === 'system-playlist') return scHydrate(o.tracks || []).then(function (l) { return { tracks: scList(l), next: null }; });
        if (o.kind === 'user') return scApi('/users/' + o.id + '/tracks', { query: { limit: 50 } }).then(function (j) { return { tracks: scList(j.collection || []), next: j.next_href || null }; });
        throw new Error('Эту ссылку не удалось открыть');
      });
    }
    throw new Error('unknown mode');
  };
  local['sc:more'] = function (a) {
    if (!a.next) return { tracks: [], next: null };
    return scApi(a.next, { auth: !!a.liked }).then(function (j) {
      var r = scPage(j, function (c) { return c.track || (c.title ? c : null); });
      if (a.liked) r.tracks.forEach(function (t) { t.liked = true; });
      return r;
    });
  };
  local['sc:search'] = function (q) {
    q = String(q).slice(0, 100);
    var go = function (n) { // первый ответ после получения ключа бывает без mp3-потоков
      return scApi('/search/tracks', { query: { q: q, limit: 25 } }).then(function (j) {
        var t = scList(j.collection || []);
        return t.length || n >= 1 ? t.slice(0, 20) : go(n + 1);
      });
    };
    return go(0);
  };
  local['sc:related'] = function (a) {
    return scApi('/tracks/' + encodeURIComponent(a.id) + '/related', { query: { limit: 30 } }).then(function (j) { return scList(j.collection || []); });
  };
  local['sc:url'] = function (a) {
    return scHasToken().then(function (tok) { return scApi(a.tc, { query: { track_authorization: a.ta }, auth: tok }); }).then(function (j) {
      if (!j || !j.url) throw new Error('Трек недоступен');
      if (a.tf === 'p' || !a.tf) return j.url;
      return scHls(j.url, a.tf === 'a' ? 'audio/mp4' : 'audio/mpeg');
    });
  };
  local['sc:wave'] = function (url) {
    if (!/^https:\/\/wave\.sndcdn\.com\//.test(url)) throw new Error('bad url');
    return fetchText(url).then(function (r) { var j = JSON.parse(r.text); return { samples: j.samples, height: j.height }; });
  };
  local['sc:like'] = function (a) {
    return scMyId().then(function (uid) { return scApi('/users/' + uid + '/track_likes/' + a.id, { auth: true, method: a.like ? 'PUT' : 'DELETE' }); }).then(function () { return true; });
  };
})();
