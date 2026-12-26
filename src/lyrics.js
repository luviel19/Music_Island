// «Караоке»: большое окно со словами, сверху остаётся свёрнутый остров (при наведении он раскрывается).
// Под текст с метками времени отведено 4 строки: прошлая, текущая и две следующие; клик по строке перематывает.
// Если меток времени нет, текст просто листается. Тексты берутся из открытой базы LRCLIB: туда уходят
// название, исполнитель, альбом и длительность трека.
const Lyrics = (() => {
  const body = $('#lyrBody'), win = $('#lyrWin'), btn = $('#toLyrics');
  const [ep, ec, en1, en2] = win.children;
  let key = '', data = null, seq = 0, cur = -2;
  let off = 0, browseT = 0, wheelAcc = 0; // off: на сколько строк пользователь «пролистал» текст от текущей

  const visible = () => island.dataset.state === 'karaoke';
  const line = (i) => (data?.lines[i] ? data.lines[i].s || '♪' : '');

  function note(msg) {
    data = null; cur = -2; off = 0;
    win.hidden = true; body.hidden = false; body.classList.remove('plain');
    const d = document.createElement('div');
    d.className = 'lyr-note'; d.textContent = msg;
    body.replaceChildren(d);
  }

  function show(res) {
    data = res; cur = -2; off = 0;
    if (!res.lines.length) { note('Текст этой песни не найден'); return; }
    if (res.synced) {
      body.hidden = true; win.hidden = false;
      [[ep, -1], [ec, 0], [en1, 1], [en2, 2]].forEach(([el, d]) => { el.onclick = () => { seekTo(center() + d); off = 0; render(); }; });
      return;
    }
    win.hidden = true; body.hidden = false; body.classList.add('plain');
    const frag = document.createDocumentFragment();
    for (const l of res.lines) {
      const d = document.createElement('div');
      d.className = 'll' + (l.s ? '' : ' gap');
      d.textContent = l.s || '♪';
      frag.append(d);
    }
    body.replaceChildren(frag);
    body.scrollTop = 0;
  }

  const center = () => Math.max(0, Math.min(data.lines.length - 1, cur + off));

  // показать окно из 4 строк вокруг текущей (или вокруг выбранной прокруткой)
  function render() {
    if (!data?.synced) return;
    const c = off === 0 ? cur : center();
    ep.textContent = line(c - 1); ec.textContent = c >= 0 ? line(c) : '♪'; en1.textContent = line(c + 1); en2.textContent = line(c + 2);
    win.classList.toggle('browse', off !== 0);
    win.classList.remove('step'); void win.offsetWidth; win.classList.add('step'); // короткая анимация смены строки
  }

  function seekTo(i) {
    const l = data?.lines[i];
    if (l && l.t != null) { try { P.seek?.(l.t); } catch { /* ignore */ } }
  }

  const trackKey = () => T.track ? JSON.stringify([S.source, T.track.id, T.track.title, T.track.artists]) : '';
  async function load() {
    const t = T.track;
    key = trackKey();
    const my = ++seq;
    if (!t) { note('Сейчас ничего не играет'); return; }
    if (S.source === 'radio') { note('Прямой эфир · текст недоступен'); return; }
    note('Ищем текст…');
    try {
      const res = await host.raw('lyrics:get', { title: t.title, artist: t.artists, album: t.album, durationMs: t.durationMs || T.dur });
      if (my === seq) { show(res); syncVisuals(); }
    } catch (e) {
      if (my !== seq) return;
      note(`Не удалось загрузить текст: ${e.message}`);
      syncVisuals();
      setTimeout(() => { if (my === seq) { key = ''; syncVisuals(); } }, 10000); // через 10 секунд пробуем ещё раз
    }
  }

  const mini = $('#miniLine'), strip = $('#miniWords'), miniButton = $('#miniToggle');
  let words = [], highlight = -1;
  function setMini(show) {
    const active = show && !!S.settings.miniLyrics && !!T.track;
    if (island.classList.contains('mini-line') === active) return;
    island.classList.toggle('mini-line', active);
    if (!S.open) syncBox();
  }
  let renderedWords;
  function prepareWords() {
    const row = data?.lines[cur];
    words = row?.s ? IslandFeatures.words(row, data.lines[cur + 1]?.t || T.dur) : [];
    highlight = -1;
  }
  function renderWords(){
    renderedWords=words;
    strip.replaceChildren(...words.map(({ text }) => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    }));
    strip.style.transform = '';
  }
  function follow(pos) {
    let index = -1;
    while (index + 1 < words.length && words[index + 1].t <= pos) index++;
    const active = index >= 0 && pos - words[words.length - 1].t < 3200;
    setMini(active);
    if (!active || S.open || island.classList.contains('next-up')) { highlight = -1; return; }
    if(renderedWords!==words)renderWords();
    if (index === highlight) return;
    highlight = index;
    [...strip.children].forEach((el, i) => {
      el.classList.toggle('sung', i < index);
      el.classList.toggle('now', i === index);
    });
    const word = strip.children[index];
    // Сдвигаем строку целыми словами. При раскрывании ширина ещё меняется.
    const width = mini.clientWidth;
    let first = index;
    while (first > 0 && word.offsetLeft + word.offsetWidth - strip.children[first - 1].offsetLeft <= width - 2) first--;
    strip.style.transform = 'translateX(-' + strip.children[first].offsetLeft + 'px)';
    const edge = strip.children[first].offsetLeft + width;
    for (const span of strip.children) span.style.opacity = span.offsetLeft + span.offsetWidth <= edge + 1 || span === word ? '1' : '0';
  }
  function tick() {
    if (window.Android && (document.hidden||window.miIdle) && !window.LinkUI?.lyricMode()) return;
    const miniOn = !!S.settings.miniLyrics;
    if (miniButton.classList.contains('on') !== miniOn) miniButton.classList.toggle('on', miniOn);
    if (!miniOn) { setMini(false); highlight = -1; }
    if (!visible() && !miniOn && !window.MI?.needsLyrics()) return;
    const id = trackKey();
    if (id !== key) { setMini(false); load(); return; }
    if (!data?.synced) { setMini(false); return; }
    const pos = P?.positionMs?.() ?? posNow();
    let i = cur>=0 && data.lines[cur]?.t<=pos ? cur : -1;
    while(i+1<data.lines.length && data.lines[i+1].t<=pos)i++;
    if (i !== cur) {
      cur = i;
      if (off === 0 && visible()) render();
      prepareWords();
    }
    if (miniOn && !(window.Android && (document.hidden || window.miIdle))) follow(pos);
  }
  new ResizeObserver(() => { highlight = -1; }).observe(mini);
  if (window.Android) {
    // Use the island clock. A linked device can still request lyrics while the display sleeps.
    let last = -Infinity, lastTrack, lastMini;
    onVisualFrame(now => {
      if (T.playing && now - last < 80 && lastTrack === T.track && lastMini === S.settings.miniLyrics) return;
      lastTrack = T.track; lastMini = S.settings.miniLyrics;
      last = now;
      tick();
    });
  } else setInterval(tick, 75);
  miniButton.onclick = guard(async () => {
    await host.setSetting({ miniLyrics: !S.settings.miniLyrics });
    tick();
    if (S.settings.miniLyrics) setOpen(false);
  });

  function toggle() {
    const on = S.sub !== 'karaoke';
    setSub(on ? 'karaoke' : 'expanded');
    if (on) { tick(); if(data?.synced)render(); }
  }
  btn.onclick = () => window.Android&&window.MI ? MI.immersive({sing:true}) : toggle();

  // колесо мыши листает слова (и над раскрытым при наведении островом тоже): у текста с метками времени центральная
  // строка меняется, клик по ней перематывает песню; обычный текст просто прокручивается
  island.addEventListener('wheel', (e) => {
    if (!visible() || !data) return;
    e.preventDefault();
    if (!data.synced) { body.scrollTop += e.deltaY; return; }
    wheelAcc += e.deltaY;
    const steps = Math.trunc(wheelAcc / 90);
    if (!steps) return;
    wheelAcc -= steps * 90;
    const to = Math.max(0, Math.min(data.lines.length - 1, center() + steps));
    off = to - cur;
    render();
    clearTimeout(browseT);
    browseT = setTimeout(() => { off = 0; render(); }, 8000); // через 8 секунд без прокрутки возвращаемся к песне
  }, { passive: false });

  // При наведении на «чёлку» сверху остров раскрывается поверх слов, при уходе курсора сворачивается обратно
  let peekT;
  const setPeek = (on) => { island.classList.toggle('peek', on); btn.classList.toggle('on', on && visible()); };
  document.addEventListener('mousemove', (e) => {
    if (!visible()) { if (island.classList.contains('peek')) setPeek(false); return; }
    const r = island.getBoundingClientRect(), peeking = island.classList.contains('peek');
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const inside = peeking ? (x >= 0 && x <= r.width && y >= 0 && y <= 198) : (x >= r.width / 2 - 120 && x <= r.width / 2 + 120 && y >= 0 && y <= 40);
    clearTimeout(peekT);
    if (inside) { if (!peeking) setPeek(true); } else if (peeking) peekT = setTimeout(() => setPeek(false), 250);
  });
  document.addEventListener('mouseleave', () => { clearTimeout(peekT); peekT = setTimeout(() => setPeek(false), 250); });
  new MutationObserver(() => { if (!visible()) setPeek(false); }).observe(island, { attributes: true, attributeFilter: ['data-state'] });
  function page(remote=false) {
    if (remote && window.Android && window.LinkUI?.lyricMode()) tick();
    if(!data||key!==trackKey())return {lines:[],synced:false,empty:key===trackKey()?body.textContent:'Ищем текст…'};
    const start=remote&&data.synced?Math.max(0,Math.floor(cur/8)*8-8):0;
    return {synced:!!data.synced,lines:remote?data.lines.slice(start,start+23).map(({s,t})=>({s,t})):data.lines,
      sing:data.synced&&cur>=0?{words}:null,words:line(cur)};
  }
  return { toggle, page, sing:()=>key===trackKey()&&data?.synced&&cur>=0?{words:words.slice(0,80)}:null, current: () => key === trackKey() && data?.synced ? line(cur) : '' };
})();
