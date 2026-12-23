// Панель острова. Настройки оформления остаются локальными до явной синхронизации.
window.MI = (() => {
  const phone=!!window.Android, panel=$('#studio'), full=$('#immersive'), library=MusicLibrary.create(localStorage);
  document.documentElement.classList.toggle('mobile',phone);
  const defaults={theme:'cover',viz:'bars',minimal:false,haptic:true,ring:false,history:true,game:false,duck:false,output:true};
  const pref={...defaults};
  try { Object.assign(pref,JSON.parse(localStorage.getItem('island:style')||'{}')); } catch {}
  const bands=new Float32Array(28), rim=document.createElement('canvas'), dust=document.createElement('canvas');
  rim.width=rim.height=210;rim.id='artRing';$('.top').prepend(rim);
  dust.width=460;dust.height=220;dust.id='dust';$('.ambience').append(dust);
  const record=()=>{if(pref.history)library.update(S.source,T.track,T.playing,posNow())};
  setInterval(record,1000); window.addEventListener('pagehide',()=>{record();library.save()});
  const skip=()=>library.skip();
  let tab='look', period=7, filter='', query='', timer=0, fade=1, duck=1, game=false, mirror=false, preview=null;
  let suppress=0,volumeTimer,master=false,immersiveH=484,vizTime=0;
  const $el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
  const btn=(title,fn,cls='pill')=>{const b=$el('button',cls,title);b.type='button';b.onclick=async e=>{try{await fn(e)}catch(err){notice(err.message)}};return b};
  const icon=id=>'<svg><use href="#i-'+id+'"/></svg>';
  const safe=(n,a,b)=>Math.max(a,Math.min(b,n));
  const prefs=()=>({theme:pref.theme,viz:pref.viz,minimal:pref.minimal,eq:Fx.normState(S.settings.eq)});
  let msgTimer;
  function notice(msg) {
    const node=$('#studioNote'); if (!node || island.dataset.state!=='studio'){flash(msg);return}
    node.textContent=String(msg).slice(0,160);node.hidden=false;clearTimeout(msgTimer);
    msgTimer=setTimeout(()=>node.hidden=true,3200);
  }
  function apply(save=true) {
    if(!Object.hasOwn(SoundArt.themes,pref.theme))pref.theme='cover';
    if(!Object.hasOwn(SoundArt.modes,pref.viz))pref.viz='bars';
    island.dataset.skin=pref.theme;island.dataset.viz=pref.viz;
    island.classList.toggle('minimal',!!pref.minimal || game);
    island.classList.toggle('gaming',game);
    if(save)localStorage.setItem('island:style',JSON.stringify(pref));
    if(!S.open)syncBox();
    if(phone) bridge.send('mi:ring',!!pref.ring);
  }
  function setPrefs(p) {
    if (p?.theme in SoundArt.themes)pref.theme=p.theme;
    if (p?.viz in SoundArt.modes)pref.viz=p.viz;
    if(typeof p?.minimal==='boolean')pref.minimal=p.minimal;
    if (p?.eq)eqApply(Fx.normState(p.eq));
    apply();
  }
  apply(false);
  function visual(g,levels,w,h,now) {
    if(pref.viz==='bars')return false;
    if(pref.viz==='ring'){
      const ctx=rim.getContext('2d');ctx.clearRect(0,0,210,210);
      SoundArt.paint(ctx,'ring',levels,210,210,now,ACC);return true;
    }
    SoundArt.paint(g,pref.viz,levels,w,h,motion?now:0,ACC);
    return true;
  }
  function ambient(now) {
    if(pref.theme!=='particles'||!motion||!T.playing)return;
    const g=dust.getContext('2d');g.clearRect(0,0,460,220);
    for(let i=0;i<60;i++){
      const a=i*13.72,b=bands[i%28],x=(i*172.1+17*Math.cos(a+now/1500))%460;
      const y=220-(i*87.7+now*(.009+.007*(i%4)))%230;
      g.fillStyle='rgba('+ACC+','+(.18+b*.7)+')';g.beginPath();g.arc(x,y,.75+b*1.9,0,7);g.fill();
    }
  }
  function sample() {
    const active=T.playing && P?.caps?.eq!==false && window.AudioFx?.spectrum?.(bands);
    if(!active) for(let j=0;j<28;j++) bands[j]=T.playing?.16+.52*Math.abs(Math.sin(j*.47+performance.now()/480)*Math.cos(j*.8+performance.now()/330)):.016;
  }
  const header={look:'Оформление',player:'Управление',stats:'Статистика',history:'История',link:'Устройства'};
  function open(which='look') {
    tab=which;
    setOpen(true); setSub('studio'); render();
  }
  function state(st) {
    if(st!=='studio') {
      preview=null;
      if(panel.contains(document.activeElement))document.activeElement.blur();
      if(panel.childNodes.length)panel.replaceChildren();
    }
    const overlay=!!screen && (st==='studio'||st==='queue');
    island.classList.toggle('stage-stack',overlay);
    full.inert=overlay;
    if(st!=='stage' && !overlay && full.childNodes.length) {
      screen=null;stageRemote=false;singing=false;
      full.replaceChildren();
      if(phone) bridge.send('mi:full',false);
    }
    if(st!=='compact')island.classList.remove('vol-hud');
  }
  function field(placeholder,value=''){
    const input=$el('input','studio-field');input.placeholder=placeholder;input.value=value;
    input.onfocus=()=>{S.busy=true;bridge.send('win:focusable',true)};
    input.onpointerdown=()=>bridge.send('win:focusable',true);
    input.onblur=()=>{S.busy=false;bridge.send('win:focusable',false)};
    input.onkeydown=e=>{if(e.key==='Escape')input.blur()};
    return input;
  }
  function section(root,text){root.append($el('h4','',text))}
  function toggle(root,name,value,on) {
    const b=btn(name,async()=>{value=!value;await on(value);b.setAttribute('aria-pressed',String(value))},'opt');
    b.setAttribute('aria-pressed',String(!!value));b.append($el('i'));root.append(b);
  }
  function render(keep=false) {
    if(island.dataset.state!=='studio')return;
    const top=keep?$('.pane',panel)?.scrollTop||0:0;
    if(panel.contains(document.activeElement))document.activeElement.blur();
    preview=null;
    const bar=$el('div','studio-bar'),goBack=btn('',()=>back()||setSub('expanded'),'ib');goBack.innerHTML=icon('back');goBack.title='К плееру';
    const close=btn('×',()=>{if(!back())setOpen(false)},'ib close-studio');close.title='Свернуть';
    bar.append(goBack,$el('b','',header[tab]),close);
    const tabs=$el('div','studio-tabs');
    for(const [id,t] of Object.entries({look:'Стиль',player:'Плеер',stats:'Итоги',history:'История',link:'Пульт'})) tabs.append(btn(t,()=>{tab=id;render()},id===tab?'sel':''));
    const body=$el('div','pane'),msg=$el('div');msg.id='studioNote';msg.hidden=true;
    panel.replaceChildren(bar,tabs,body,msg);
    if(tab==='look')look(body);
    if(tab==='player')options(body);
    if(tab==='stats')summary(body);
    if(tab==='history')history(body);
    if(tab==='link')window.LinkUI?.render(body);
    body.scrollTop=top;
  }
  function look(body) {
    const themes=$el('div','styles');
    for(const [k,v] of Object.entries(SoundArt.themes)){
      const opt=btn(v,()=>{pref.theme=k;apply();render(true)},k===pref.theme?'chosen':'');
      const pic=$el('i');pic.dataset.sample=k;
      if(k==='cover'&&T.track?.cover){const im=$el('img');im.src=T.track.cover;pic.append(im)}
      opt.prepend(pic); themes.append(opt);
    }
    body.append(themes);
    section(body,'Визуализатор');
    const strip=$el('div','viz-list');preview=[];
    for (const [k,v] of Object.entries(SoundArt.modes)){
      const opt=btn(v,()=>{pref.viz=k;apply();render(true)},k===pref.viz?'chosen':'');
      const cv=$el('canvas');cv.width=184;cv.height=70;
      preview.push([cv,k]);opt.prepend(cv);strip.append(opt);
    }
    body.append(strip);
    toggle(body,'Только обложка и спектр',pref.minimal,on=>{pref.minimal=on;apply()});
    if(phone)toggle(body,'Свет вокруг камеры',pref.ring,on=>{pref.ring=on;apply()});
    toggle(body,'Мини-караоке',S.settings.miniLyrics,on=>host.setSetting({miniLyrics:on}));
  }
  function fmtTime(ms){const secs=Math.floor(ms/1000);return secs<60?secs+' с':(secs>=3600?Math.floor(secs/3600)+' ч ':'')+Math.floor(secs/60%60)+' мин'}
  function setTimer(mins) {
    timer=mins?Date.now()+mins*60000:0;fade=1;applyGain();render(true);
  }
  function applyGain(){
    if(!P||P.caps.volume===false)return;
    S.volHold=Date.now()+1800;
    guard(()=>P.setVolume(T.volume*fade*duck,T.volume))();
  }
  function clock() {
    if(!timer)return;
    const left=timer-Date.now(),readout=$('#remaining');
    if(readout)readout.textContent='Осталось '+fmt(Math.ceil(Math.max(0,left)/1000));
    if(left<=0) {
      timer=0;
      if (T.playing||P?.pendingPlayback?.())guard(()=>P.pause())();
      fade=1;setTimeout(applyGain,300);
      if(tab==='player')render(true);
    }else if(left<=20000){fade=left/20000;applyGain()}
  }
  setInterval(clock,300);
  const actions={toggle:'Пауза',next:'Дальше',prev:'Назад',like:'Лайк',queue:'Очередь',mini:'Мини-караоке',full:'Большой плеер',stats:'Итоги',volumeUp:'Громче',volumeDown:'Тише',sleep:'Таймер 30 мин',history:'История',look:'Оформление'};
  function options(body) {
    body.append(btn(phone?'Полноэкранный плеер':'Открыть большой плеер',immersive,'main-button'));
    section(body,'Таймер сна');
    const row=$el('div','flex');
    for(const m of [10,20,30,45,60])row.append(btn(m+' мин',()=>setTimer(m)));
    body.append(row);
    if(timer){const b=btn('Отменить',()=>setTimer(0)),time=$el('span');time.id='remaining';const box=$el('div','flex');box.append(time,b);body.append(box)}
    else body.append($el('p','muted','За 20 секунд звук плавно стихнет, если источник поддерживает регулировку громкости.'));
    if(phone){
      toggle(body,'Вибрация при управлении',pref.haptic,on=>{pref.haptic=on;apply();vibrate()});
      body.append(btn('Узнать песню рядом',()=>bridge.send('mi:recognize'),'main-button'));
      body.append($el('p','muted','Смахни обложку влево или вправо, чтобы сменить трек. Два касания ставят лайк, удержание открывает очередь.'));
    } else {
      toggle(body,'Игровой режим в полноэкранных окнах',pref.game,on=>{pref.game=on;apply();window.LinkUI?.desktop()});
      toggle(body,'Приглушать при разговоре',pref.duck,on=>{pref.duck=on;apply();window.LinkUI?.desktop()});
      toggle(body,'Показывать громкость Windows',pref.output,on=>{pref.output=on;apply();window.LinkUI?.desktop()});
      toggle(body,'Поверх всех окон',S.settings.alwaysOnTop,on=>host.setSetting({alwaysOnTop:on}));
      body.append(btn('Выбрать экран для плеера',()=>host.raw('studio:screen'),'main-button'));
      window.LinkUI?.controls(body,actions);
    }
    section(body,'Данные на этом устройстве');
    toggle(body,'История и статистика',pref.history,on=>{pref.history=on;apply();library.update(S.source,null,false,0)});
    const clear=btn('Очистить историю',()=>{if(!clear.dataset.armed){clear.textContent='Подтвердить очистку';clear.dataset.armed='1';return}library.clear();render(true);notice('История очищена')});
    body.append(clear);
  }
  function summary(body){
    record();
    const options=$el('div','flex');
    const periods={1:'Сегодня',7:'7 дней',30:'30 дней',0:'За всё время'};
    for(const n of [1,7,30,0])options.append(btn(periods[n],()=>{period=n;render()},period===n?'pill selected':'pill'));
    const date=new Date();date.setHours(0,0,0,0);date.setDate(date.getDate()+1-period);
    const rows=library.all().filter(r=>r.ms>=1000&&(!period||r.start>=+date));
    const s=MusicLibrary.stats(rows);
    body.append(options);
    if(!rows.length){body.append($el('p','muted',pref.history?'Включи песню. Здесь появятся минуты, любимые треки и активность по часам.':'История отключена во вкладке «Плеер».'));return}
    const big=$el('div','big-stat');
    big.append($el('b','',fmtTime(s.time)),$el('span','','Прослушиваний '+rows.length+'  ·  Пропусков '+s.skips));
    const bars=$el('div','hours'),max=Math.max(...s.hours);
    s.hours.forEach((v,i)=>{const a=$el('i');a.style.height=Math.max(4,100*v/max)+'%';a.title=i+' ч · '+fmtTime(v);bars.append(a)});
    const labels=$el('div','hour-axis');for(const h of ['00','06','12','18','24'])labels.append($el('span','',h));
    body.append(big,bars,labels);
    body.append(btn(phone?'Поделиться карточкой':'Копировать карточку',async()=>{
      await host.raw('studio:share',SoundArt.card(rows,periods[period],ACC));notice(phone?'Выбери приложение':'Карточка скопирована');
    },'main-button'));
    for(const [name,list] of [['На повторе',s.songs],['Исполнители',s.artists]]){
      section(body,name);
      for(const [i,[k,v]] of list.entries()){
        const row=$el('div','rank');row.append($el('i','',String(i+1).padStart(2,'0')),$el('span','',k),$el('b','',list===s.artists?fmtTime(v):v+'×'));body.append(row);
      }
    }
    const week=MusicLibrary.stats(library.all().filter(r=>Date.now()-r.start<7*86400000));
    if(week.songs[0]){section(body,'Трек недели');body.append($el('p','',week.songs[0][0]))}
  }
  async function resolve(item,following=[]) {
    const provider=Providers.get(item.source);
    if(!MusicLibrary.sources.includes(item.source)||!provider?.search)throw Error('Источник не поддерживает перенос');
    if(item.source==='ym'&&/^\d{1,20}$/.test(item.id)){
      const ids=[item,...following].filter(t=>t?.source==='ym'&&/^\d{1,20}$/.test(t.id)).slice(0,20).map(t=>t.id);
      const tracks=await host.raw('ym:tracks',ids);
      const found=tracks.find(t=>t.available!==false&&String(t.id)===String(item.id));
      if(!found)throw Error('Трек недоступен на этом устройстве');
      return {...found,source:item.source,following:tracks.filter(t=>t!==found&&t.available!==false)};
    }
    if(item.source==='yt'&&/^[\w-]{11}$/.test(item.id))return {...item,cover:'https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg'};
    const items=await provider.search(host,[item.title,item.artists].join(' ').trim().slice(0,180));
    const found=items.find(t=>String(t.id)===String(item.id));
    if(!found)throw Error('На устройстве трек недоступен');
    return {...found,source:item.source};
  }
  function history(body){
    const row=$el('div','flex find'),input=field('Трек или исполнитель',query),date=field('Дата',filter);date.type='date';
    const list=$el('div','library-list');row.append(input,date);body.append(row,list);
    function show(){
      const items=library.all().filter(r=>(!filter||MusicLibrary.day(r.start)===filter)&&[r.title,r.artists].join(' ').toLowerCase().includes(query.toLowerCase()));
      list.replaceChildren();let visible=0,day='';
      if(!items.length)list.append($el('p','muted','Нет прослушиваний за этот период.'));
      function more(){
        for(const item of items.slice(visible,visible+60)){
          const d=new Date(item.start);
          if(day!==MusicLibrary.day(d)){day=MusicLibrary.day(d);section(list,d.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}))}
          const b=btn('',async()=>{
            if(!MusicLibrary.sources.includes(item.source)){notice('Запусти этот трек в исходном плеере');return}
            const t=await resolve(item);await playResult(item.source,t,[t]);
          },'history-item');
          const info=$el('div');info.append($el('b','',item.title),$el('small','',item.artists));
          b.append($el('time','',d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})),info,$el('small','',fmtTime(item.ms)));list.append(b);
        }
        visible+=60;
        if(items.length>visible){const next=btn('Ещё',()=>{next.remove();more()});list.append(next)}
      }
      more();
    }
    input.oninput=()=>{query=input.value;show()};date.onchange=()=>{filter=date.value;show()};show();
  }
  let stageRemote=false,singing=false,screen=null;
  function back(){
    if(!screen)return false;
    if(S.sub!=='stage'){setSub('stage');drawStage(true);screen?.sing.reflow();return true}
    if(stageRemote){screen=null;open('link')}
    else setSub('expanded');
    return true;
  }
  function stageError(e){
    if(!screen)return;
    const msg=screen.msg;msg.textContent=e?.message||String(e);msg.hidden=false;
    clearTimeout(msgTimer);msgTimer=setTimeout(()=>msg.hidden=true,2500);
  }
  function stageAction(action,data){
    if(stageRemote)return LinkUI.send(action,data);
    if(action==='prev')return P.prev();
    if(action==='toggle')return P.toggle();
    if(action==='next')return userNext();
    if(action==='like')return toggleLike();
    if(action==='seek')return P.seek(data);
    if(action==='volume')return setVol(data);
  }
  function perform(action,data){return Promise.resolve().then(()=>stageAction(action,data)).catch(stageError)}
  function showLyrics(v){
    singing=v;full.classList.toggle('is-singing',v);
    screen.lyrics.classList.toggle('selected',v);screen.lyrics.textContent=v?'Обложка':'Караоке';
    screen.size.hidden=!v;screen.mode.textContent=stageRemote?(v?'Караоке':'Пульт')+(phone?' · ПК':' · Телефон'):v?'Караоке':'Сейчас играет';
    if(v)screen.sing.resume();
    drawStage(true);
  }
  function immersive(opts={}){
    const wasOpen=!!screen;
    stageRemote=opts.remote===true;
    setOpen(true);setSub('stage');
    if(island.dataset.state!=='stage')return;
    full.innerHTML='<div class="stage-head"><button aria-label="Выйти из плеера">'+icon('back')+'</button><b></b><button aria-label="Размер текста" class="sing-size">Аа</button><button aria-label="Настройки">•••</button></div><div class="record"><img alt=""><canvas width="460" height="128"></canvas></div><div class="stage-meta"><b></b><small></small></div><button class="stage-lyric"></button><div class="sing-box"></div><div class="stage-seek"><input type="range" min="0" max="1000" value="0" aria-label="Перемотка"><div class="stage-times"><span></span><span></span></div></div><div class="stage-controls"></div><div class="stage-options"></div><div class="stage-message" hidden></div>';
    const get=sel=>$(sel,full),tools=get('.stage-controls');
    const transport=[];
    for(const [id,title,action] of [['heart','Лайк','like'],['next','Предыдущий трек','prev'],['play','Пауза','toggle'],['next','Следующий трек','next'],['list','Очередь','queue']]){
      const b=btn('',()=>action==='queue'?(stageRemote?open('link'):setSub('queue')):perform(action));
      b.ariaLabel=title;b.innerHTML=icon(id);tools.append(b);transport.push(b);
    }
    const seek=get('.stage-seek input'),lyrics=btn('Караоке',()=>showLyrics(!singing));
    const controls=get('.stage-options');
    const volume=$el('input');volume.type='range';volume.ariaLabel='Громкость плеера';volume.min=0;volume.max=100;
    volume.oninput=()=>{if(!stageRemote)perform('volume',+volume.value/100)};
    volume.onchange=()=>{if(stageRemote)perform('volume',+volume.value/100)};
    const speaker=$el('label');speaker.innerHTML=icon('vol');speaker.append(volume);
    controls.append(lyrics,speaker,btn('Устройства',()=>open('link')));
    screen={seek,volume,speaker,lyrics,transport,img:get('img'),title:get('.stage-meta b'),artist:get('.stage-meta small'),
      line:get('.stage-lyric'),pos:get('.stage-times span'),dur:get('.stage-times span:last-child'),mode:get('.stage-head b'),
      msg:get('.stage-message'),ctx:get('canvas').getContext('2d'),size:get('.sing-size'),play:$('use',transport[2]),
      sing:singPanel(get('.sing-box'),ms=>perform('seek',ms))};
    get('.stage-head button').onclick=back;
    get('.stage-head button:last-child').onclick=()=>open('player');
    screen.size.onclick=()=>screen.sing.larger();
    screen.line.onclick=()=>showLyrics(true);
    seek.oninput=()=>{screen.pos.textContent=fmt(screen.duration*seek.value/1000000)};
    seek.onchange=()=>{if(screen.duration)perform('seek',screen.duration*seek.value/1000)};
    if(phone&&!wasOpen)bridge.send('mi:full',true);
    showLyrics(opts.sing===true);
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&screen&&!e.target.closest('input')){e.preventDefault();e.stopImmediatePropagation();back()}
  },true);
  function drawStage(change=false){
    if(!screen||S.sub!=='stage')return;
    const view=screen, r=stageRemote?LinkUI.peer():null, lost=stageRemote&&!r;
    const t=stageRemote?r?.track:T.track, id=(t?.id||'')+'|'+t?.title;
    const label=(el,v)=>{if(el.textContent!==v)el.textContent=v};
    const playing=stageRemote?r?.playing:T.playing;
    const cover=stageRemote?r?.art:t?.cover;
    if(change||view.id!==id||view.cover!==cover){
      view.id=id;view.cover=cover;setCover(view.img,cover);
      label(view.title,t?.title||(lost?'Устройство не в сети':'Выбери песню'));
      label(view.artist,t?.artists||(stageRemote?'':P?.name||'Music Island'));
    }
    const duration=stageRemote?r?.track?.durationMs||0:T.dur||0;view.duration=duration;
    const pos=stageRemote?LinkUI.position(r):P?.positionMs?.()??posNow();
    const lyricData=stageRemote?r||{}:Lyrics.page();
    if(singing)view.sing.update(lyricData,pos,id);
    else label(view.line,lyricData.words||'Показать текст песни');
    const ctl=view.transport,vol=stageRemote?r?.volume:P?.caps.volume===false?null:T.volume;
    view.speaker.hidden=vol==null;
    if(vol!=null&&!view.volume.matches(':active'))view.volume.value=Math.round(vol*100);
    ctl[0].disabled=stageRemote?!r?.canLike:!t||P?.caps.like===false;
    ctl[0].classList.toggle('favorite',!!(stageRemote?r?.liked:T.liked));
    ctl[4].disabled=!stageRemote&&P?.caps.queue===false;
    for(const i of [1,2,3])ctl[i].disabled=lost;
    if(change||view.playing!==playing){
      view.playing=playing;view.play.setAttribute('href',playing?'#i-pause':'#i-play');
      ctl[2].ariaLabel=playing?'Пауза':'Играть';
    }
    view.seek.disabled=!duration||lost||(stageRemote&&!r?.canSeek);
    if(!view.seek.matches(':active')){
      view.seek.value=Math.round(1000*pos/(duration||1));label(view.pos,fmt(pos/1000));
    }
    label(view.dur,fmt(duration/1000));
    if(!singing&&!stageRemote&&(change||playing||view.paintedPlaying!==playing)){
      view.paintedPlaying=playing;
      view.ctx.clearRect(0,0,460,128);
      SoundArt.paint(view.ctx,pref.viz,bands,460,128,performance.now(),ACC);
    }
  }
  function volume(v,system=false) {
    if(S.open||(!system&&P.caps.volume===false))return;
    master=system;
    $('.volume-pill small').textContent=system?'ПК':'Музыка';
    $('#quickVolume').value=Math.round(v*100);$('.volume-pill b').textContent=Math.round(v*100)+'%';
    island.classList.add('vol-hud');syncBox();clearTimeout(volumeTimer);
    volumeTimer=setTimeout(()=>{island.classList.remove('vol-hud');syncBox()},1550);
  }
  function adjust(v) {
    if(master){const n=Math.round(safe(v,0,1)*100);bridge.send('studio:output',n);volume(n/100,true)}
    else setVol(v);
  }
  $('.volume-pill').addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();adjust(+$('#quickVolume').value/100+(e.deltaY<0?.02:-.02))},{passive:false});
  $('#quickVolume').oninput=e=>adjust(+e.target.value/100);
  $('#quickVolume').onpointerdown=()=>clearTimeout(volumeTimer);
  $('#quickVolume').onpointerup=()=>volume(+$('#quickVolume').value/100,master);
  function vibrate(){if(phone&&pref.haptic)bridge.send('mi:vibrate')}
  let gesture,lastTap=0;
  const zone=e=>e.target.closest('.l-compact,.l-expanded .top,.record,.stage-meta')&&!e.target.closest('button,input');
  if(phone) {
    function stop(){clearTimeout(gesture?.timer);gesture=null}
    island.addEventListener('touchstart',e=>{
      stop(); if(stageRemote||!zone(e)||e.touches.length!==1)return;
      const t=e.touches[0];
      gesture={x:t.clientX,y:t.clientY,hold:false};
      gesture.timer=setTimeout(()=>{
        if(!gesture)return;
        gesture.hold=true;suppress=Date.now()+650;
        if(P.caps.queue!==false){setOpen(true);setSub('queue');vibrate()}else open('history');
      },520);
    },{passive:true});
    island.addEventListener('touchmove',e=>{
      if(!gesture)return;
      if(Math.hypot(e.touches[0].clientX-gesture.x,e.touches[0].clientY-gesture.y)>9)clearTimeout(gesture.timer);
    },{passive:true});
    island.addEventListener('touchcancel',stop);
    island.addEventListener('touchend',e=>{
      if(!gesture)return;
      if(stageRemote){stop();if(e.cancelable)e.preventDefault();return}
      const t=e.changedTouches[0],x=t.clientX-gesture.x,y=t.clientY-gesture.y,held=gesture.hold;
      stop();if(e.cancelable)e.preventDefault();suppress=Date.now()+520;
      if(held)return;
      if(Math.abs(x)>39&&Math.abs(x)>Math.abs(y)*1.25){
        clearTimeout(lastTap);lastTap=0;vibrate();guard(()=>x<0?userNext():P.prev())();return;
      }
      if(Math.abs(y)>30){if(y>0)immersive();else setOpen(false);vibrate();return}
      if(lastTap){clearTimeout(lastTap);lastTap=0;if(P.caps.like!==false)$('#like').click();else guard(()=>P.toggle())();vibrate();return}
      const cover=!!e.target.closest('#cover');const closed=!S.open;
      lastTap=setTimeout(()=>{lastTap=0;if(closed){setOpen(true);vibrate()}else if(cover)immersive()},260);
    },{passive:false});
    island.addEventListener('click',e=>{if(e.target.closest('button'))vibrate()},true);
  }else{
    $('#cover').title='Большой плеер';$('#cover').addEventListener('click',e=>{if(!justDragged){e.stopPropagation();immersive()}});
  }
  let dragEnd=0;
  function draggable(row,i) {
    if(!P.localQueue||i<=T.qCur)return;
    const handle=$el('button','grip','⠿');handle.title='Перетащите для изменения порядка';row.append(handle);
    row.dataset.index=i;
    handle.onclick=e=>e.stopPropagation();
    handle.onpointerdown=e=>{
      if(e.button!==0)return;
      const list=row.parentElement,first=T.queue[i];let over;
      e.stopPropagation();handle.setPointerCapture(e.pointerId);row.classList.add('moving');
      handle.onpointermove=ev=>{
        const r=list.getBoundingClientRect();
        if(ev.clientY<r.top+24)list.scrollTop-=14;
        if(ev.clientY>r.bottom-24)list.scrollTop+=14;
        over?.classList.remove('drop');
        over=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.qitem[data-index]');
        if(over!==row)over?.classList.add('drop');
      };
      handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=ev=>{
        handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
        row.classList.remove('moving');over?.classList.remove('drop');dragEnd=Date.now()+250;
        if(ev.type==='pointerup'&&over&&T.queue[i]===first)P.localQueue?.move(i,+over.dataset.index);
      };
    };
  }
  function command(name,arg){
    if(name==='join'||name==='lan'){window.LinkUI?.pairEvent(name);return true}
    if(name==='drawing'){window.miIdle=arg==='off';document.documentElement.classList.toggle('sleeping',window.miIdle);return true}
    if(name==='studio'){open(arg);return true}
    if(name==='full'){immersive();return true}
    if(name==='volumeUp'||name==='volumeDown'){if(P.caps.volume!==false)setVol(T.volume+(name==='volumeUp'?.05:-.05));return true}
    if(name==='like'){if(P.caps.like!==false)$('#like').click();return true}
    if(name==='mini'){guard(()=>host.setSetting({miniLyrics:!S.settings.miniLyrics}))();return true}
    if(name==='queue'){if(P.caps.queue!==false){setOpen(true);setSub('queue')}return true}
    if(name==='sleep'){setTimer(timer?0:30);return true}
    if(name==='look'||name==='history'||name==='stats'){open(name);return true}
    if(name==='game'){
      game=arg==='on'&&pref.game;if(game&&S.open&&S.sub!=='studio'&&!screen)setOpen(false);apply(false);return true;
    }
    if(name==='duck'){
      duck=arg==='on'&&pref.duck?.24:1;applyGain();return true;
    }
    if(name==='output'){if(pref.output&&!$('#quickVolume').matches(':active'))volume(safe(+arg/100,0,1),true);return true}
    if(name==='mirror'){mirror=arg==='on';return true}
    if(name==='height'&&phone&&+arg>=450){
      immersiveH=+arg;island.style.setProperty('--screen-h',immersiveH+'px');if(screen){syncBox();if(singing)screen.sing.reflow()}return true;
    }
    return false;
  }
  $('#toStudio').onclick=()=>open();
  setInterval(()=>{
    if(!P||(phone&&(window.miIdle||document.hidden)))return;
    const now=performance.now(),st=island.dataset.state;
    const show=!!preview||st==='stage'||mirror||pref.theme==='particles'||(phone&&pref.ring);
    if(!show || (!T.playing&&!(stageRemote&&LinkUI.peer()?.playing)&&now-vizTime<300))return;
    vizTime=now;
    if(preview||mirror||(st==='stage'&&!singing&&!stageRemote)||pref.theme==='particles'||pref.ring)sample();
    if(preview)for(const [cv,k] of preview){
      const ctx=cv.getContext('2d');ctx.clearRect(0,0,184,70);SoundArt.paint(ctx,k,bands,184,70,motion?now:0,ACC);
    }
    if(st==='stage')drawStage(false);
    if(mirror)bridge.send('studio:mirror',{title:T.track?.title,artist:T.track?.artists,cover:T.track?.cover,words:Lyrics.current(),
      bands:Array.from(bands),color:ACC,mode:pref.viz,playing:T.playing,position:posNow(),duration:T.dur});
    ambient(now);
    if(phone&&pref.ring)bridge.send('mi:beat',String(ACC),bands[1]*.5+bands[2]*.5);
  },phone?95:65);
  return {state,open,back,remoteStage:()=>stageRemote&&S.sub==='stage',render,record,skip,command,volume,draggable,visual,notice,resolve,immersive,
    pinned:()=>S.open&&(!!screen||S.sub==='studio'),moved:()=>Date.now()<dragEnd,consumeClick:e=>phone&&Date.now()<suppress&&!!zone(e),
    needsLyrics:()=>mirror||S.sub==='stage'||window.LinkUI?.lyricMode(),prefs,setPrefs,
    gain:()=>duck*fade, options:pref, ui:{btn,section,toggle,el:$el,field}, get tab(){return tab}};
})();
