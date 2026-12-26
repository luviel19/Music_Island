// Панель острова. Настройки оформления остаются локальными до явной синхронизации.
window.MI = (() => {
  const phone=!!window.Android, panel=$('#studio'), full=$('#immersive'), library=MusicLibrary.create(localStorage);
  document.documentElement.classList.toggle('mobile',phone);
  const defaults={theme:'cover',viz:'bars',minimal:false,haptic:true,ring:false,history:true,syncStats:true,game:false,duck:false,output:true};
  const pref={...defaults};
  try { Object.assign(pref,JSON.parse(localStorage.getItem('island:style')||'{}')); } catch {}
  const bands=new Float32Array(28), rim=document.createElement('canvas'), dust=document.createElement('canvas');
  rim.width=rim.height=210;rim.id='artRing';$('.top').prepend(rim);
  dust.width=460;dust.height=220;dust.id='dust';$('.ambience').append(dust);
  let reports=[];
  function receiveStats(next){
    const changed=JSON.stringify(next)!==JSON.stringify(reports);
    reports=next;
    if(changed&&tab==='stats')render(true);
  }
  const statistics=()=>pref.history&&pref.syncStats?MusicLibrary.totals(library.all()):null;
  let recordTimer;
  function record(){
    if(pref.history)library.update(S.source,T.track,T.playing,posNow());
    if(pref.history&&T.playing&&T.track){
      if(!recordTimer)recordTimer=setInterval(record,1000);
    }else{
      clearInterval(recordTimer);recordTimer=null;
    }
  }
  window.addEventListener('pagehide',()=>{record();library.save()});
  const skip=()=>library.skip();
  let tab='look', period=7, filter='', query='', timer=0, fade=1, duck=1, game=false, mirror=false, preview=null;
  let suppress=0,volumeTimer,master=false,vizTime=0,reportTime=0;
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
  // Keep the manual choice local to this phone. System power/temperature
  // changes never overwrite it or get copied to a paired player.
  let systemSaving=false;
  function applyPower(){
    if(!phone)return;
    const saving=systemSaving||!!pref.savePower;
    window.miSaver=saving;
    document.documentElement.classList.toggle('energy-saving',saving);
    bridge.send('mi:ring',!!pref.ring&&!saving);
    syncVisuals();
  }
  function apply(save=true) {
    if(!Object.hasOwn(SoundArt.themes,pref.theme))pref.theme='cover';
    if(!Object.hasOwn(SoundArt.modes,pref.viz))pref.viz='bars';
    island.dataset.skin=pref.theme;island.dataset.viz=pref.viz;
    island.classList.toggle('minimal',!!pref.minimal || game);
    island.classList.toggle('gaming',game);
    if(save)localStorage.setItem('island:style',JSON.stringify(pref));
    if(!S.open)syncBox();
    applyPower();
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
  const header={look:'Оформление',player:'Настройки плеера',stats:'Итоги',history:'История',link:'Устройства',room:'Комната'};
  let showDiscordFirst=false;
  function open(which='look') {
    if(S.setup)return;
    showDiscordFirst=which==='discord';
    tab=showDiscordFirst?'player':Object.hasOwn(header,which)?which:'look';
    S.open=true;setSub('studio');render();
  }
  function state(st) {
    if(st!=='studio') {
      delete panel.dataset.page;
      preview=null;
      if(panel.contains(document.activeElement))document.activeElement.blur();
      if(panel.childNodes.length)panel.replaceChildren();
    }
    const overlay=!!screen && (st==='studio'||st==='queue');
    island.classList.toggle('stage-stack',overlay);
    if(phone){
      const root=document.documentElement,fullMode=st==='stage'||overlay;
      if(fullMode!==root.classList.contains('full-island')){
        root.classList.toggle('full-island',fullMode);
        bridge.send('mi:full',fullMode);
      }
    }
    full.inert=overlay;
    if(st!=='stage' && !overlay && full.childNodes.length) {
      screen=null;stageRemote=false;singing=false;
      full.replaceChildren();
    }
    if(st!=='compact')island.classList.remove('vol-hud');
  }
  function field(placeholder,value=''){
    const input=$el('input','studio-field');input.placeholder=placeholder;input.ariaLabel=placeholder;input.value=value;
    input.onfocus=()=>{S.busy=true;bridge.send('win:focusable',true)};
    input.onpointerdown=()=>bridge.send('win:focusable',true);
    input.onblur=()=>{S.busy=false;bridge.send('win:focusable',false)};
    input.onkeydown=e=>{if(e.key==='Escape')input.blur()};
    return input;
  }
  function section(root,text,glyph){
    const h=$el('h4','',text);
    if(glyph)h.insertAdjacentHTML('afterbegin',icon(glyph));
    root.append(h);
  }
  function toggle(root,name,value,on) {
    const b=btn(name,async()=>{
      if(b.disabled)return;
      b.disabled=true;
      try{
        const next=b.getAttribute('aria-pressed')!=='true';
        await on(next);
        b.setAttribute('aria-pressed',String(next));
        preview?.sync(0,bands,true);
      }finally{b.disabled=false}
    },'opt');
    b.setAttribute('aria-pressed',String(!!value));b.append($el('i'));root.append(b);return b;
  }
  function setting(root,name,key,initial=true){
    const b=toggle(root,name,S.settings[key]??initial,on=>host.setSetting({[key]:on}));
    b.dataset.setting=key;
  }
  function choose(root,name,key,choices,initial) {
    const row=$el('label','setting-choice',name), select=$el('select');
    for(const [id,title] of Object.entries(choices))select.add(new Option(title,id));
    select.dataset.setting=key;
    select.value=S.settings[key]??initial;
    select.onchange=async()=>{
      select.disabled=true;
      try{await host.setSetting({[key]:select.value})}
      catch(e){select.value=S.settings[key]??initial;notice(e.message)}
      finally{select.disabled=false}
    };
    row.append(select);root.append(row);
  }
  function actionButton(title,fn,glyph,cls='action-row'){
    const b=btn(title,fn,cls);
    b.insertAdjacentHTML('afterbegin',icon(glyph));
    if(cls==='action-row')b.insertAdjacentHTML('beforeend',icon('chevron'));
    return b;
  }
  const pages={look:'Стиль',player:'Плеер',stats:'Итоги',history:'История',link:'Пульт',room:'Комната'};
  function render(keep=false) {
    if(island.dataset.state!=='studio')return;
    const top=keep?$('.pane',panel)?.scrollTop||0:0;
    const changed=panel.dataset.page!==tab;
    if(panel.contains(document.activeElement))document.activeElement.blur();
    preview=null;
    const bar=$el('div','studio-bar'),goBack=btn('',()=>back()||setSub('expanded'),'ib');
    goBack.innerHTML=icon('back');goBack.title=goBack.ariaLabel='К плееру';
    const close=btn('',()=>setOpen(false),'ib close-studio');
    close.innerHTML=icon('close');close.title=close.ariaLabel='Свернуть остров';
    const title=$el('b','',header[tab]);title.id='studio-heading';
    bar.append(goBack,title,close);
    const tabs=$el('nav','studio-tabs');
    tabs.ariaLabel='Разделы настроек';
    for(const [id,t] of Object.entries(pages)){
      const b=btn(t,e=>{
        if(tab===id){$('.pane',panel).scrollTo({top:0,behavior:motion?'smooth':'instant'});return}
        showDiscordFirst=false;tab=id;render();
        if(e.detail===0)$('.sel',panel).focus({preventScroll:true});
      },id===tab?'sel':'');
      b.dataset.page=id;
      if(tab===id)b.setAttribute('aria-current','page');
      b.insertAdjacentHTML('afterbegin',icon(id==='link'?'devices':id));tabs.append(b);
    }
    const body=$el('div',changed&&motion?'pane reveal-page':'pane'),msg=$el('div');
    body.setAttribute('role','region');body.setAttribute('aria-labelledby',title.id);
    msg.id='studioNote';msg.hidden=true;msg.setAttribute('role','status');
    panel.dataset.page=tab;
    panel.replaceChildren(bar,body,tabs,msg);
    if(tab==='look')look(body);
    if(tab==='player')options(body);
    if(tab==='stats')summary(body);
    if(tab==='history')history(body);
    if(tab==='link')window.LinkUI?.render(body);
    if(tab==='room')window.ListeningUI?.mount(body);
    window.ListeningUI?.badge();
    body.scrollTop=top;
    syncVisuals();
  }
  function look(body) {
    preview=SettingsArt.preview(body,pref,$el);
    const addChoices=(title,key,list,cls)=>{
      section(body,title);
      const group=$el('div',cls);
      group.setAttribute('role','group');group.ariaLabel=title;
      for(const [id,label] of Object.entries(list)){
        const opt=btn(label,()=>{
          pref[key]=id;
          apply();
          for(const node of group.children)node.setAttribute('aria-pressed',String(node===opt));
          preview?.sync(performance.now(),bands,true);
        },'sample-choice');
        opt.setAttribute('aria-pressed',String(pref[key]===id));
        opt.dataset.value=id;
        if(key==='theme'){
          const pic=$el('i');pic.dataset.sample=id;
          if(id==='cover')pic.append(preview.themeCover);
          opt.prepend(pic);
        }else opt.prepend(SettingsArt.sample(id));
        group.append(opt);
      }
      body.append(group);
    };
    addChoices('Тема острова','theme',{cover:'Обложка',glass:'Стекло',neon:'Неон',amoled:'AMOLED',aurora:'Аврора',vinyl:'Винил',particles:'Искры'},'styles');
    addChoices('Визуализатор','viz',SoundArt.modes,'viz-list');
    sample();preview.sync(0,bands,true);
    const more=actionButton('Фон и эффекты',()=>{
      body.scrollTo({top:body.scrollHeight,behavior:motion?'smooth':'instant'});
      $('.backdrops [aria-pressed=true]',body)?.focus({preventScroll:true});
    },'chevron','jump-effects');
    $('h4',body).append(more);
    section(body,'Фон');
    const backgrounds=$el('div','flex backdrops');
    for(const [id,title] of Object.entries({cover:'Обложка',colors:'Палитра',graphite:'Графит',black:'Чёрный'})){
      const opt=btn(title,async()=>{
        await host.setSetting({backdrop:id});
        syncSettings(S.settings);
      });
      opt.dataset.backdropChoice=id;
      opt.setAttribute('aria-pressed',String((S.settings.backdrop||'cover')===id));
      backgrounds.append(opt);
    }
    body.append(backgrounds);
    section(body,'Эффекты и текст');
    toggle(body,'Только обложка и спектр',pref.minimal,on=>{pref.minimal=on;apply()});
    if(phone)toggle(body,'Свет вокруг камеры',pref.ring,on=>{pref.ring=on;apply()});
    setting(body,'Мини-караоке','miniLyrics',false);
    setting(body,'Пульсация под бас','pulse');
    setting(body,'Анимации острова','motion');
    if(phone)toggle(body,'Анимация Face ID при любой разблокировке',Welcome.unlockEnabled(),Welcome.setUnlock);
    body.append(btn('Мастер первого запуска',()=>Welcome.open()));
  }
  function syncSettings(settings){
    if(island.dataset.state!=='studio')return;
    for(const item of panel.querySelectorAll('[data-setting]')){
      const value=settings[item.dataset.setting];
      if(value===undefined)continue;
      if(item.tagName==='SELECT')item.value=value;
      else item.setAttribute('aria-pressed',String(value));
    }
    for(const item of panel.querySelectorAll('[data-backdrop-choice]')){
      item.setAttribute('aria-pressed',String(item.dataset.backdropChoice===(settings.backdrop||'cover')));
    }
  }
  function fmtTime(ms){const secs=Math.floor(ms/1000);return secs<60?secs+' с':(secs>=3600?Math.floor(secs/3600)+' ч ':'')+Math.floor(secs/60%60)+' мин'}
  let sleepInterval;
  function setTimer(mins) {
    clearInterval(sleepInterval);
    if(mins)sleepInterval=setInterval(clock,300);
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
      timer=0;clearInterval(sleepInterval);
      if (T.playing||P?.pendingPlayback?.())guard(()=>P.pause())();
      fade=1;setTimeout(applyGain,300);
      if(tab==='player')render(true);
    }else if(left<=20000){fade=left/20000;applyGain()}
  }
  const actions={toggle:'Пауза',next:'Дальше',prev:'Назад',like:'Лайк',queue:'Очередь',mini:'Мини-караоке',full:'Большой плеер',stats:'Итоги',volumeUp:'Громче',volumeDown:'Тише',sleep:'Таймер 30 мин',history:'История',look:'Оформление'};
  function options(body) {
    if(showDiscordFirst)window.LinkUI?.discordControls(body);
    if(!screen)body.append(actionButton(phone?'Полноэкранный плеер':'Открыть большой плеер',()=>immersive(),'expand'));
    const sleep=$el('div','sleep-panel');
    section(sleep,'Таймер сна','moon');
    const row=$el('div','flex');
    for(const m of [10,20,30,45,60])row.append(btn(m+' мин',()=>setTimer(m)));
    sleep.append(row);
    if(timer){
      const b=btn('Отменить',()=>setTimer(0)),time=$el('span');time.id='remaining';
      time.textContent='Осталось '+fmt(Math.ceil(Math.max(0,timer-Date.now())/1000));
      const box=$el('div','flex');box.append(time,b);sleep.append(box)
    }else if(P?.caps.volume!==false)sleep.append($el('p','muted','За 20 секунд до паузы громкость плавно снизится.'));
    body.append(sleep);
    section(body,'Воспроизведение');
    setting(body,'Следующий трек за 8 секунд','previewNext');
    if(phone){
      toggle(body,'Экономия заряда',!!pref.savePower,on=>{pref.savePower=on;apply()});
      body.append($el('p','muted','Снижает частоту анимаций и отключает световые эффекты. При нагреве или системном энергосбережении включается автоматически.'));
      toggle(body,'Вибрация при управлении',pref.haptic,on=>{pref.haptic=on;apply();vibrate()});
      body.append(actionButton('Узнать песню рядом',()=>bridge.send('mi:recognize'),'mic'));
      body.append(actionButton('Скрыть остров на 10 с для снимка',()=>bridge.send('mi:hideForShot'),'moon'));
      section(body,'Жесты');
      body.append($el('p','muted','Смахни обложку вбок для смены трека. Два касания ставят лайк, удержание открывает очередь.'));
    } else {
      setting(body,'Пауза при отключении наушников','pauseOnUnplug');
      toggle(body,'Приглушать при разговоре',pref.duck,on=>{pref.duck=on;apply();window.LinkUI?.desktop()});
      toggle(body,'Громкость Windows на острове',pref.output,on=>{pref.output=on;apply();window.LinkUI?.desktop()});
      section(body,'Окно и управление');
      choose(body,'Двойной клик','doubleClick',{toggle:'Пауза или пуск',next:'Следующий трек',prev:'Предыдущий трек',like:'Лайк',queue:'Очередь',mini:'Мини-караоке',none:'Без действия'},'toggle');
      toggle(body,'Игровой режим в полноэкранных окнах',pref.game,on=>{pref.game=on;apply();window.LinkUI?.desktop()});
      setting(body,'Поверх всех окон','alwaysOnTop');
      setting(body,'Притягивать к краям экрана','magnetic');
      setting(body,'Раскрывать при наведении','hoverExpand');
      setting(body,'Закрепить положение','lockPosition',false);
      body.append(actionButton('Выбрать экран для плеера',()=>host.raw('studio:screen'),'monitor'));
      window.LinkUI?.controls(body,actions);
    }
    if(!showDiscordFirst)window.LinkUI?.discordControls(body);
    section(body,'Данные на этом устройстве');
    toggle(body,'История и статистика',pref.history,on=>{pref.history=on;apply();library.update(S.source,null,false,0);record();window.LinkUI?.refreshStats()});
    toggle(body,'Общие итоги в Connect',pref.syncStats,on=>{
      pref.syncStats=on;apply();window.LinkUI?.refreshStats();
    });
    body.append($el('p','muted','Связанные устройства суммируют время, прослушивания и пропуски. В Connect хранятся числа по дням и часам. Список треков остаётся здесь.'));
    const clear=actionButton('Очистить историю',()=>{if(!clear.dataset.armed){clear.textContent='Подтвердить очистку';clear.dataset.armed='1';return}library.clear();window.LinkUI?.refreshStats();render(true);notice('История очищена')},'trash','pill danger');
    body.append(clear);
  }
  function empty(root,glyph,title,text){
    const box=$el('div','empty-view');
    box.innerHTML=icon(glyph);box.append($el('b','',title),$el('p','muted',text));root.append(box);
  }
  function summary(body){
    record();
    const options=$el('div','flex');
    const periods={1:'Сегодня',7:'7 дней',30:'30 дней',0:'За всё время'};
    for(const n of [1,7,30,0])options.append(btn(periods[n],()=>{period=n;render()},period===n?'pill selected':'pill'));
    const date=new Date();date.setHours(0,0,0,0);date.setDate(date.getDate()+1-period);
    const rows=library.all().filter(r=>r.ms>=1000&&(!period||r.start>=+date));
    const remote=pref.syncStats&&pref.history?reports:[];
    const s=MusicLibrary.combined(rows,remote,period?+date:0);
    body.append(options);
    if(!s.count){empty(body,'stats','Пока нет статистики',pref.history?'Включи музыку, чтобы увидеть время прослушивания и любимые треки.':'Включи историю во вкладке «Плеер».');return}
    const big=$el('div','big-stat');
    big.append($el('b','',fmtTime(s.time)),$el('span','','Прослушиваний '+s.count+'  ·  Пропусков '+s.skips));
    const bars=$el('div','hours'),max=Math.max(...s.hours);
    s.hours.forEach((v,i)=>{const a=$el('i');a.style.height=Math.max(4,100*v/max)+'%';a.title=i+' ч · '+fmtTime(v);bars.append(a)});
    const labels=$el('div','hour-axis');for(const h of ['00','06','12','18','24'])labels.append($el('span','',h));
    const chart=$el('div','activity-chart');chart.append(big,bars,labels);body.append(chart);
    if(remote.length){
      section(body,'По устройствам');
      const own=s.time-s.devices.reduce((sum,d)=>sum+d.time,0);
      for(const device of [{id:null,time:own},...s.devices]){
        const row=$el('div','rank');
        row.append($el('span','',device.id?LinkUI.deviceName(device.id):'Это устройство'),$el('b','',fmtTime(device.time)));
        body.append(row);
      }
    }
    if(window.LinkUI?.statsError())body.append($el('p','muted','Не удалось обновить общие итоги. Повторим автоматически.'));
    body.append(btn(phone?'Поделиться карточкой':'Копировать карточку',async()=>{
      await host.raw('studio:share',SoundArt.card(rows,periods[period],ACC,s));notice(phone?'Выбери приложение':'Карточка скопирована');
    },'main-button'));
    if(remote.length){
      if(!rows.length)return;
      body.append($el('p','muted','Рейтинги треков и исполнителей на этом устройстве'));
    }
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
      if(!items.length)empty(list,'history',filter||query?'Ничего не найдено':'История пуста',filter||query?'Проверь название или выбери другую дату.':pref.history?'Здесь появятся треки, которые ты слушаешь.':'Включи историю во вкладке «Плеер».');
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
    stageRemote=opts.remote===true;
    S.open=true;setSub('stage');
    if(island.dataset.state!=='stage')return;
    full.innerHTML='<div class="stage-head"><button aria-label="Выйти из плеера">'+icon('back')+'</button><b></b><button aria-label="Размер текста" class="sing-size">Аа</button><button aria-label="Настройки">'+icon('settings')+'</button></div><div class="record"><img alt=""><canvas width="460" height="128"></canvas></div><div class="stage-meta"><b></b><small></small></div><button class="stage-lyric"></button><div class="sing-box"></div><div class="stage-seek"><input type="range" min="0" max="1000" value="0" aria-label="Перемотка"><div class="stage-times"><span></span><span></span></div></div><div class="stage-controls"></div><div class="stage-options"></div><div class="stage-message" hidden></div>';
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
    showLyrics(opts.sing===true);
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&screen&&!e.target.closest('input')){e.preventDefault();e.stopImmediatePropagation();back()}
  },true);
  function setSlider(input,value){
    if(value!=null&&input.valueAsNumber!==value&&!input.matches(':active'))input.value=value;
    const fill=(100*Number(input.value)/Number(input.max)).toFixed(2)+'%';
    if(input.style.getPropertyValue('--fill')!==fill)input.style.setProperty('--fill',fill);
  }
  island.addEventListener('input',e=>{
    if(e.target.matches('.deck input[type=range],.l-stage input[type=range]'))setSlider(e.target);
  });
  function setDisabled(button,value){if(button.disabled!==value)button.disabled=value}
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
    if(view.speaker.hidden!==(vol==null))view.speaker.hidden=vol==null;
    if(vol!=null)setSlider(view.volume,Math.round(vol*100));
    setDisabled(ctl[0],stageRemote?!r?.canLike:!t||P?.caps.like===false);
    ctl[0].classList.toggle('favorite',!!(stageRemote?r?.liked:T.liked));
    setDisabled(ctl[4],!stageRemote&&P?.caps.queue===false);
    for(const i of [1,2,3])setDisabled(ctl[i],lost);
    if(change||view.playing!==playing){
      view.playing=playing;view.play.setAttribute('href',playing?'#i-pause':'#i-play');
      ctl[2].ariaLabel=playing?'Пауза':'Играть';
    }
    setDisabled(view.seek,!duration||lost||(stageRemote&&!r?.canSeek));
    if(!view.seek.matches(':active')){
      setSlider(view.seek,Math.round(1000*pos/(duration||1)));label(view.pos,fmt(pos/1000));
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
    if(name==='energy'&&phone){systemSaving=arg==='save';applyPower();return true}
    if(name==='network'){window.LinkUI?.resume(true);return true}
    if(name==='drawing'){window.miIdle=arg==='off';syncVisuals();document.documentElement.classList.toggle('sleeping',window.miIdle);if(!window.miIdle)window.LinkUI?.resume();return true}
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
    return false;
  }
  window.addEventListener('resize',()=>{if(singing)screen?.sing.reflow()});
  $('#toStudio').onclick=()=>open();
  onVisualFrame(now=>{
    if(!P)return;
    const st=island.dataset.state;
    const ring=phone&&pref.ring&&!screen&&!window.miSaver;
    const effects=pref.theme==='particles'&&st!=='studio'&&motion&&!window.miSaver;
    const show=!!preview||st==='stage'||mirror||effects||ring;
    if(!show || (!phone&&!T.playing&&!(stageRemote&&LinkUI.peer()?.playing)&&now-vizTime<300))return;
    vizTime=now;
    const report=!phone||!T.playing||now-reportTime>=94;
    if(preview||(st==='stage'&&!singing&&!stageRemote)||effects||((ring||mirror)&&report))sample();
    if(preview)preview.sync(motion?now:0,bands);
    if(st==='stage')drawStage(false);
    if(effects)ambient(now);
    if(!report)return;
    reportTime=now;
    if(mirror)bridge.send('studio:mirror',{title:T.track?.title,artist:T.track?.artists,cover:T.track?.cover,words:Lyrics.current(),
      bands:Array.from(bands),color:ACC,mode:pref.viz,playing:T.playing,position:posNow(),duration:T.dur});
    if(ring)bridge.send('mi:beat',String(ACC),bands[1]*.5+bands[2]*.5);
  },65);
  return {state,open,back,syncSettings,statistics,receiveStats,remoteStage:()=>stageRemote&&S.sub==='stage',render,record,skip,command,volume,draggable,visual,notice,resolve,immersive,
    pinned:()=>S.open&&(!!screen||S.sub==='studio'),moved:()=>Date.now()<dragEnd,consumeClick:e=>phone&&Date.now()<suppress&&!!zone(e),
    needsLyrics:()=>mirror||S.sub==='stage'||window.LinkUI?.lyricMode(),prefs,setPrefs,
    gain:()=>duck*fade, options:pref, ui:{btn,section,toggle,el:$el,field,setSlider}, get tab(){return tab}};
})();
