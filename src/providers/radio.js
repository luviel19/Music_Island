// Only these HTTPS streams may be played. History, search and Connect use public IDs.
(() => {
  const streams = new Map();
  const stations = [
    ['paradise','Radio Paradise','Инди и рок','569e78','stream.radioparadise.com/mp3-128','stream-dc1.radioparadise.com/mp3-128'],
    ['europa','Европа Плюс','Поп-музыка','bc586c','emgregion.hostingradio.ru:8064/moscow.europaplus.mp3','ep256.hostingradio.ru:8052/europaplus256.mp3'],
    ['nashe','НАШЕ Радио','Русский рок','884fb2','nashe1.hostingradio.ru/nashe-128.mp3'],
    ['jazz','Радио JAZZ','Джаз','ad6943','nashe1.hostingradio.ru/jazz-128.mp3'],
    ['rock','ROCK FM','Классический рок','514cc1','nashe1.hostingradio.ru/rock-128.mp3'],
    ['best','Best FM','Хиты','a45492','nashe1.hostingradio.ru/best-128.mp3'],
    ['record','Радио Рекорд','Танцевальная музыка','3d7195','radiorecord.hostingradio.ru/rr_main96.aacp'],
    ['chill','Record Chill-Out','Чилаут','484d96','radiorecord.hostingradio.ru/chil96.aacp'],
    ['lofi','Record Lo-Fi','Лоу-фай','198b99','radiorecord.hostingradio.ru/lofi96.aacp'],
    ['culture','Радио Культура','Культура и музыка','93824f','icecast-vgtrk.cdnvideo.ru/kulturafm_mp3_192kbps'],
  ].map(([id,title,genre,color,...urls]) => {
    streams.set(id, urls.map(url=>'https://'+url));
    return {id, title, artists: 'Прямой эфир · ' + genre, genre, durationMs: 0,
    cover: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="#'+color+'"/><g stroke="white" fill="none" stroke-width="8" stroke-linecap="round"><path d="M50 50Q22 80 50 110M110 50Q138 80 110 110M65 64Q49 80 65 96M95 64Q111 80 95 96"/><circle cx="80" cy="80" r="4"/></g></svg>'),
    };
  });
  const saved = new Set(stations.filter(t => localStorage.getItem('radio:like:'+t.id)==='1').map(t=>t.id));
  let host, audio, retry, current = stations.find(t=>t.id===localStorage.getItem('radio:station')) || stations[0];
  const list = () => [...stations].sort((a,b)=>Number(saved.has(b.id))-Number(saved.has(a.id)));
  function queue() { const items = list(); host.setQueue(items, items.indexOf(current)); }
  function stop() {
    clearTimeout(retry);
    const old = audio; audio = null;
    if (old) { old.pause(); old.removeAttribute('src'); old.load(); }
  }
  function select(t, play = true, backup = false) {
    if (!t) return;
    stop(); current = t;
    localStorage.setItem('radio:station', t.id);
    host.setPlaying(false); host.setTrack(t); host.setLiked(saved.has(t.id));
    host.setProgress(0,0); queue();
    if (!play) return;
    const player = audio = new Audio();
    player.volume = T.volume;
    const fail = () => {
      if (audio !== player) return;
      if (!backup && streams.get(t.id)[1]) return select(t,true,true);
      stop(); host.setPlaying(false); host.flash('Нет сигнала. Выберите другую станцию');
    };
    player.onplaying = () => { if (audio===player) { clearTimeout(retry); host.setPlaying(true); } };
    player.onended = player.onerror = fail;
    retry = setTimeout(fail,15000);
    player.src = streams.get(t.id)[Number(backup)];
    player.play().catch(fail);
  }
  function step(delta) { const all=list(); select(all[(all.indexOf(current)+delta+all.length)%all.length]); }
  function pause() { stop(); host.setPlaying(false); }
  Providers.register({
    id:'radio', name:'Интернет-радио', icon:'i-radio', hint:'10 станций в прямом эфире',
    modes:[], caps:{ shuffle:false, seek:false, eq:false, info:false },
    start(h) { host=h; select(current,false); return 'ok'; },
    stop, pause, toggle:()=>audio ? pause() : select(current), pendingPlayback:()=>!!audio,
    next:()=>step(1), prev:()=>step(-1), setVolume(v){if(audio)audio.volume=v;},
    like(on) {
      if (on) saved.add(current.id); else saved.delete(current.id);
      localStorage.setItem('radio:like:'+current.id,on?'1':'0'); queue();
    },
    getQueue:queue, playFromQueue:i=>select(list()[i]),
    search(h,q){return list().filter(t=>(t.title+' '+t.artists+' радио radio').toLowerCase().includes(q.trim().toLowerCase()));},
    open(h,t){host=h;select(stations.find(s=>s.id===t.id));},
    trackUrl:()=>null,
    seek(){}, setMode(){}, toggleShuffle(){},
  });
})();
