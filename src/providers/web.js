// The site owns sign-in, library and playback. The island controls its Windows media session.
if (!window.Android) for (const [id, name] of [['apple', 'Apple Music'], ['deezer', 'Deezer']]) {
  let h, epoch = 0, timer, visible, trackKey, running = false;
  const invoke = (method, data) => h.raw(id + ':' + method, data);
  async function show() {
    visible = await invoke('show');
    if (!visible) throw Error('Веб-плеер ещё запускается');
  }
  async function poll(run) {
    if (run !== epoch) return;
    try {
      const st = await invoke('state');
      if (run !== epoch) return;
      visible = st.visible;
      if (st.proc === 'off' || st.error) {
        running = false;
        h.setPlaying(false);
        h.setTrack(null, 'Откройте ' + name + ' ещё раз');
        return;
      }
      const m = st.media;
      const key = m?.active && m.title ? [m.title, m.artist, m.cover].join('|') : '';
      if (trackKey !== key || (!key && T.status !== (st.notice || 'Выберите трек в ' + name))) {
        trackKey = key;
        h.setTrack(key ? { id: m.title + '|' + m.artist, title: m.title, artists: m.artist || name,
          album: m.album || '', cover: m.cover || null, durationMs: m.durMs || 0, app: name } : null,
          st.notice || 'Выберите трек в ' + name);
      }
      h.setPlaying(!!(key && m.playing));
      if (key) h.setProgress(m.posMs || 0, m.durMs || 0);
      if (typeof st.volume === 'number') h.setVolume(st.volume);
    } catch (e) { if (run === epoch) h.flash(e.message); }
    if (run === epoch) timer = setTimeout(() => poll(run), 1000);
  }
  async function start(host, mode, reveal = true) {
    const run = ++epoch;
    clearTimeout(timer);
    h = host; trackKey = null; running = false;
    h.setTrack(null, 'Загрузка ' + name + '…');
    await invoke('start');
    for (let i = 0; i < 80 && run === epoch; i++) {
      const st = await invoke('state');
      if (run !== epoch) return;
      if (st.error || st.proc === 'off') throw Error('Не удалось запустить ' + name + '. Проверьте WebView2');
      if (st.proc === 'ready') {
        running = true;
        if (reveal) await show();
        void poll(run);
        return 'ok';
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (run === epoch) throw Error('Веб-плеер долго не отвечает');
  }
  const cmd = (type, value) => h.raw('media:cmd', {type, value});
  const open = () => running ? show() : start(h);
  Providers.register({
    id, name, icon: 'i-' + id, hint: 'Официальный веб-плеер', modes: [], webPlayer: true,
    caps: {shuffle: false, like: false, queue: false, info: false, eq: false, panel: true, search: 'web'},
    start,
    stop() {
      ++epoch; clearTimeout(timer); running = visible = false;
      if (h) { invoke('stop').catch(() => {}); h.raw('media:stop').catch(() => {}); }
    },
    async togglePanel() { if (visible) { await invoke('hide'); visible = false; } else await open(); },
    toggle: () => trackKey ? cmd('toggle') : open(), pause: () => cmd('pause'),
    next: () => cmd('next'), prev: () => cmd('prev'), seek: ms => cmd('seek', ms),
    setVolume: v => invoke('volume', {v}), searchWeb: q => invoke('search', {q}),
    trackUrl: () => null, setMode() {}, toggleShuffle() {}, getQueue() {}, playFromQueue() {},
  });
}
