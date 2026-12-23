window.LinkUI=(()=>{
 const phone=!!window.Android,{el,field,btn,section,setSlider}=MI.ui;
 const row=(...nodes)=>{const box=el('div','flex');box.append(...nodes);return box};
 let panel,config={},lastArt='',thumbnail='';
 function artwork(){
   const img=$('#cover');
   if(!img?.naturalWidth||!T.track?.cover)return '';
   if(lastArt!==img.src){
     lastArt=img.src;thumbnail='';
     try{
       const cv=el('canvas');cv.width=cv.height=112;
       const side=Math.min(img.naturalWidth,img.naturalHeight);
       cv.getContext('2d').drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,112,112);
       const src=cv.toDataURL('image/jpeg',.65);
       if(src.length<15500)thumbnail=src;
     }catch{}
   }
   return thumbnail;
 }
 try{config=JSON.parse(localStorage.getItem('island:desktop')||'{}')}catch{}
 const current=()=>MusicLibrary.track(S.source,T.track);
 const same=t=>t&&S.source===t.source&&String(T.track?.id)===String(t.id);
 function snapshot(){
   const track=current();
   if(track&&!track.durationMs)track.durationMs=T.dur||0;
   return {track,playing:T.playing,liked:T.liked,canLike:!!track&&P?.caps.like!==false,canSeek:!!T.dur&&P?.caps.seek!==false,
     ...Lyrics.page(true),art:artwork(),volume:P?.caps.volume===false?null:T.volume,
     currentMs:Math.round(P?.positionMs?.()??posNow()),words:Lyrics.current(),sing:Lyrics.sing(),style:MI.prefs(),
     queue:(P?.localQueue?.items()||[]).slice(1,20).map(t=>MusicLibrary.track(S.source,t)).filter(Boolean)};
 }
 async function transfer(s){
   if(!s?.track)throw Error('Сначала запустите трек');
   const track=await MI.resolve(s.track,s.queue),pid=s.track.source;
   const items=[track,...(track.following||[])];
   delete track.following;
   if(pid==='yt')for(const t of s.queue||[]){
     if(t.source!==pid||items.length===20||!/^[-\w]{11}$/.test(t.id))continue;
     items.push(await MI.resolve(t));
   }
   switchTo(pid);S.mode='';renderControls();T.authNeeded=false;
   await P.open(host,track,items);
   for(let i=0;i<60&&(!same(track)||!T.playing);i++)await new Promise(r=>setTimeout(r,150));
   if(!same(track)||!T.playing)throw Error('Не удалось начать воспроизведение');
   if(s.currentMs>0)await P.seek(s.currentMs);
 }
 async function execute({action,data}){
   if(!P)throw Error('Источник не выбран');
   switch(action){
    case 'toggle':await P.toggle();break;
    case 'like':if(!T.track||P.caps.like===false)throw Error('Лайк недоступен');await toggleLike();break;
    case 'next':await userNext();break;
    case 'prev':await P.prev();break;
    case 'volume':if(P.caps.volume===false)throw Error('Громкость недоступна');setVol(data);break;
    case 'seek':if(!T.dur||P.caps.seek===false)throw Error('Перемотка недоступна');await P.seek(Math.max(0,Math.min(T.dur,data)));break;
    case 'pause':if(same(data)&&T.playing)await P.pause();break;
    case 'transfer':await transfer(data);break;
    case 'insert':if(data.source!==S.source||!P.localQueue?.insert(await MI.resolve(data)))throw Error('Выберите один источник на обоих устройствах');break;
    case 'style':MI.setPrefs(data);if(MI.tab==='look')MI.render(true);break;
   }
 }
 if(!phone)bridge.on('studio:remote',async(id,act)=>{
   try{await execute(act);bridge.send('studio:reply',id,'ok')}
   catch(e){bridge.send('studio:reply',id,String(e.message||'Ошибка').slice(0,120))}
 });
 async function desktop(){
   if(phone)return;
   try{
     const ret=await host.raw('studio:config',{...config,game:MI.options.game,duck:MI.options.duck,output:MI.options.output});
     if(!ret)return;
     config.hotkeys=ret.keys;localStorage.setItem('island:desktop',JSON.stringify(config));return ret;
   }catch(e){MI.notice(e.message)}
 }
 function controls(body,actions){
   section(body,'Горячие клавиши');
   const action=el('select'),key=field('Сочетание');
   for(const [cmd,label] of Object.entries(actions)) action.add(new Option(label,cmd));
   action.ariaLabel='Действие по сочетанию клавиш';
   key.readOnly=true;key.style.width='140px';
   key.onkeydown=e=>{
     e.preventDefault();e.stopPropagation();
     if(e.key==='Escape'){key.blur();return}
     const k=e.code.replace(/^Key|^Digit|^Arrow/,'');
     if(!(e.ctrlKey||e.altKey||e.shiftKey)||!/^([0-9A-Z]|F([1-9]|1[0-2])|Space|Up|Down|Left|Right)$/.test(k))return;
     key.value=[e.ctrlKey&&'Control',e.altKey&&'Alt',e.shiftKey&&'Shift',k].filter(Boolean).join('+');
   };
   action.onchange=()=>key.value=config.hotkeys?.[action.value]||'';action.onchange();
   async function save(value){
     config.hotkeys={...config.hotkeys,[action.value]:value};
     const ret=await desktop();if(!ret)return;
     action.onchange();MI.notice(value===key.value?'Сохранено':'Сочетание уже занято');
   }
   const remove=btn('×',()=>save(''));
   remove.ariaLabel='Снять сочетание';
   const hotkeys=row(action,key,btn('Задать',()=>save(key.value)),remove);
   hotkeys.classList.add('hotkeys');body.append(hotkeys);
   body.append(el('p','muted','Ctrl + колесо над островом меняет громкость. Приглушение срабатывает при активном микрофоне в приложениях связи и браузерах.'));
   section(body,'Discord Rich Presence');
   const id=field('Application ID из Discord',config.id||'');
   body.append(row(id,btn('Сохранить',async()=>{
     const value=id.value.trim();
     if(value&&!/^\d{15,22}$/.test(value))throw Error('Нужен числовой Application ID');
     config.id=value;await desktop();MI.notice(value?'Подключение к Discord…':'Статус отключён');
   })));
   body.append(el('p','muted','Укажите ID своего приложения Discord для показа трека и исполнителя в статусе. Оставьте поле пустым, чтобы отключить.'));
 }
 const here=phone?'Телефон':'Компьютер',there=phone?'Компьютер':'Телефон';
 const destination=phone?'на ПК':'на телефоне';
 const icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"></use></svg>';
 const entry=$('#toDevices');
 const shown=()=>panel?.isConnected&&island.dataset.state==='studio'&&MI.tab==='link';
 const watching=()=>!!(shown()||MI.remoteStage())&&!window.miIdle&&!document.hidden;
 const relay=phone?(...args)=>host.raw('studio:relay',...args):null;
 const link=createIslandLink({phone,raw:host.raw,execute,snapshot,watch:watching,render:draw,notify:MI.notice,relay});
 const ui=link.ui;
 const position=s=>s?Math.min(s.track?.durationMs||86400000,(s.currentMs||0)+(s.playing&&s.at?Math.min(4500,Date.now()-s.at):0)):0;
 let local=false,version='',lastLegacy=0,nextLook=0,display,changing=false;
 const text=t=>el('p','muted',t);
 const label=(title,fn,cls)=>btn(title,async e=>{
   const b=e.currentTarget;
   if(b.disabled)return;
   b.disabled=true;
   try{await fn()}finally{b.disabled=false}
 },cls);
 function square(cells){
   const canvas=el('canvas','pair-qr'),n=cells.length;
   canvas.width=canvas.height=(n+8)*6;const g=canvas.getContext('2d');
   g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);g.fillStyle='black';
   cells.forEach((a,y)=>a.forEach((dark,x)=>{if(dark)g.fillRect((x+4)*6,(y+4)*6,6,6)}));return canvas;
 }
 function pairing(){
   const cloud=ui.mode==='cloud';
   const scan=()=>primary('Сканировать QR-код',()=>bridge.send('mi:scan'),'qr',' scan-code');
   if(ui.phase==='idle'){
     const tabs=row(...[['cloud','Через интернет'],['lan','По Wi-Fi']].map(([m,title])=>{
       const b=btn(title,()=>link.mode(m),'pill'+(ui.mode===m?' selected':''));
       b.setAttribute('aria-pressed',String(ui.mode===m));return b;
     }));
     tabs.classList.add('pair-modes');
     panel.append(tabs,SettingsArt.devices(el,icon,'ready'));
     if(cloud){
       panel.append(el('h3','pair-title',phone?'Связать с компьютером':'Связать с телефоном'));
       if(phone){
         const code=field('8 цифр с компьютера');code.inputMode='numeric';code.autocomplete='off';code.maxLength=9;
         code.classList.add('digits');
         const connect=label('Далее',()=>link.invite(code.value.replace(/\s/g,'')));
         code.oninput=()=>{code.value=code.value.replace(/\D/g,'').slice(0,8)};
         code.onkeydown=e=>{if(e.key==='Enter')connect.click()};
         panel.append(text('На ПК открой «Устройства» → «Показать код».'),scan(),row(code,connect));
       }else{
         panel.append(text('На телефоне открой «Пульт» и отсканируй QR-код. Подойдёт и мобильный интернет.'),primary('Показать код',()=>link.invite(),'qr'));
       }
       panel.append(el('small','endpoint','music.ltunblock.online'));
     }else{
       section(panel,'Одна локальная сеть');
       if(phone)panel.append(text('На ПК выбери «По Wi-Fi» и создай QR-код.'),scan(),btn('Ввести ссылку',()=>bridge.send('mi:pair')));
       else if(ui.ips.length){
         const select=el('select');select.style.width='100%';
         for(const a of ui.ips)select.add(new Option(a.name+' · '+a.ip,a.ip));
         panel.append(select,label('Создать QR для Wi-Fi',()=>link.local(select.value),'main-button'));
       }else panel.append(text('Нет доступных локальных сетей. Проверь подключение ПК.'));
     }
   }else if(ui.phase==='loading')panel.append(SettingsArt.devices(el,icon,'checking'),text('Соединяемся с сервером…'));
   else if(ui.phase==='waiting'){
     const block=el('div','pair'),info=el('div');
     if(ui.qr?.cells)block.append(square(ui.qr.cells));
     info.append(el('b','','Сканируй камерой'));
     if(cloud)info.append(text('Или введи в пульте телефона'),el('strong','pair-code',ui.code.slice(0,4)+' '+ui.code.slice(4)));
     else info.append(text('Телефон должен быть в той же сети.'),btn('Копировать ссылку',async()=>{await host.raw('studio:connect','copy');MI.notice('Скопировано')}));
     info.append(el('p','muted countdown'));block.append(info);panel.append(block);
   }else if(ui.phase==='confirm'){
     const card=el('div','pair-confirm');
     card.append(el('b','','Сверь цифры на двух экранах'),el('strong','pair-code',ui.proof),
       text(phone?'Подтверди подключение на компьютере.':'Разрешай управление только при совпадении цифр.'));
     if(!phone)card.append(label('Цифры совпадают · Подключить',()=>link.approve(),'main-button'));
     panel.append(card);
   }
   if(['waiting','confirm'].includes(ui.phase))panel.append(label('Отменить',()=>link.forget(),'cancel-pair'));
   if(ui.error){const note=text(ui.error);note.classList.add('pair-error');note.setAttribute('role','alert');panel.append(note)}
 }
 async function move(toLocal){
   if(changing)return;
   changing=true;
   try{
     if(toLocal){
       const s=ui.peer;
       if(!s?.track)throw Error('Выбери песню на другом устройстве');
       await transfer({...s,currentMs:position(s)});
       await link.run('pause',s.track);
     }else{
       const s=snapshot();
       if(!s.track)throw Error('Выбери песню здесь');
       await link.run('transfer',s);
       if(T.playing&&same(s.track))await P.pause();
     }
     local=toLocal;version='';draw();MI.notice('Воспроизведение перенесено');
   }finally{changing=false}
 }
 function update(){
   if(!display||!shown())return;
   const s=local?snapshot():ui.peer;
   if(!s)return;
   const {title,artist,line,art,play,like,vol,seek,now,end}=display;
   const text=(node,v)=>{if(node.textContent!==v)node.textContent=v};
   text(title,s.track?.title||'Выбери трек');text(artist,s.track?.artists||'Открой плеер на устройстве');
   text(line,s.words||'Открыть караоке');
   if(s.art!==display.cover){display.cover=s.art;setCover(art,s.art)}
   if(display.playing!==s.playing){
     display.playing=s.playing;play.innerHTML=icon(s.playing?'pause':'play');play.ariaLabel=s.playing?'Пауза':'Играть';
   }
   like.classList.toggle('on',!!s.liked);like.hidden=!s.canLike;
   const pos=position(s),duration=s.track?.durationMs||0;
   setSlider(seek,duration?1000*pos/duration:0);
   text(now,fmt(pos/1000));text(end,fmt(duration/1000));
   seek.disabled=!duration||s.canSeek===false;
   display.volume.hidden=s.volume==null;
   setSlider(vol,Math.round(100*(s.volume||0)));
 }
 function primary(title,fn,glyph,extra=''){
   const button=label(title,fn,'main-button'+extra);
   button.insertAdjacentHTML('afterbegin',icon(glyph));return button;
 }
 function disconnectOptions(){
   const details=el('details','manage-connection');
   const summary=el('summary','',ui.mode==='cloud'?'Соединение через интернет':'Соединение по Wi-Fi');
   summary.insertAdjacentHTML('afterbegin',icon('settings'));
   summary.insertAdjacentHTML('beforeend',icon('chevron'));
   const actions=el('div','unlink-actions');
   const confirm=localOnly=>{
     const title=localOnly?'Забыть на этом устройстве':'Разорвать связь';
     const b=label(title,async()=>{
       if(!b.dataset.armed){
         b.dataset.armed='true';b.textContent=localOnly?'Подтвердить удаление':'Отключить оба устройства';
         return;
       }
       await link.forget(localOnly);
     },'pill danger');
     b.insertAdjacentHTML('afterbegin',icon(localOnly?'trash':'disconnect'));
     return b;
   };
   actions.append(confirm(false));
   if(ui.mode==='cloud'&&ui.error)actions.append(confirm(true));
   details.append(summary,text('После отключения для повторной привязки понадобится новый код.'),actions);
   details.ontoggle=()=>{
     if(details.open)details.scrollIntoView({block:'nearest',behavior:motion?'smooth':'instant'});
   };
   panel.append(details);
 }
 function remotePanel(){
   const names=el('div','device-switch');
   for(const [name,isLocal] of [[here,true],[there,false]]){
     const b=btn('',()=>{local=isLocal;draw()},local===isLocal?'selected':'');
     b.setAttribute('aria-pressed',String(local===isLocal));
     const available=isLocal||ui.online;
     const status=el('small',available?'here':'away',isLocal?'Это устройство':ui.online?'В сети':ui.checking?'Проверка…':ui.error?'Нет связи':'Не в сети');
     b.innerHTML=icon(isLocal===phone?'phone':'monitor');
     b.append(el('b','',name),status);
     names.append(b);
   }
   panel.append(names);
   const other=ui.peer;
   if(!local&&(!ui.online||!other)){
     const pending=ui.online||ui.checking, problem=!!ui.error;
     const title=pending?(ui.online?'Получаю трек…':'Проверяю связь…'):problem?'Восстанавливаю связь':there+' не в сети';
     const tip=problem?ui.error:'Открой Music Island '+destination+'. Пульт появится здесь автоматически.';
     const status=el('div','connection-state');
     status.setAttribute('role','status');
     const button=primary(ui.checking?'Проверяю…':'Проверить связь',()=>link.retry(),'retry');
     button.disabled=ui.checking;
     status.append(SettingsArt.devices(el,icon,pending?'checking':'away'),el('h3','pair-title',title),
       text(pending?'Привязка сохранена. Ждём ответа устройства.':tip),button);
     panel.append(status);
   }else{
     const s=local?snapshot():other;
     const act=(action,data)=>local?execute({action,data}):link.run(action,data);
     const block=el('div','deck'),details=el('div','deck-track'),meta=el('div'),art=el('img'),title=el('b'),artist=el('small');
     art.alt='';meta.append(title,artist);
     const control=(name,glyph,action)=>{
       const b=label('',()=>act(action),'device-key '+action);
       b.ariaLabel=name;b.title=name;b.innerHTML=icon(glyph);return b;
     };
     const like=control('Нравится','heart','like'),play=control('Пауза','pause','toggle');
     details.append(art,meta,like);
     const controls=el('div','remote-transport');
     controls.append(control('Предыдущий трек','next','prev'),play,control('Следующий трек','next','next'));
     const range=(name,max,fn)=>{
       const i=el('input');i.type='range';i.ariaLabel=name;i.min=0;i.max=max;
       i.onchange=()=>Promise.resolve(fn(Number(i.value)/max)).catch(e=>MI.notice(e.message));return i;
     };
     const now=el('small'),end=el('small');
     const seek=range('Перемотка',1000,n=>act('seek',n*((local?T.track:ui.peer?.track)?.durationMs||0)));
     const vol=range('Громкость',100,n=>act('volume',n));
     const volume=el('label','device-volume');volume.innerHTML=icon('vol');volume.append(vol);
     const line=btn('',()=>MI.immersive({sing:true,remote:!local}),'pc-line');
     const times=el('div','deck-time');times.append(now,seek,end);
     block.append(details,times,controls,volume,line);panel.append(block);
     display={title,artist,line,art,play,like,vol,seek,now,end,volume};
     update();
     if(ui.online&&other){
       section(panel,'Перенос музыки');
       const can=t=>t&&MusicLibrary.sources.includes(t.source);
       const transfers=row();
       if(can(other.track))transfers.append(label('Продолжить здесь',()=>move(true)));
       if(can(current()))transfers.append(label('Продолжить '+destination,()=>move(false)));
       if(transfers.childNodes.length)panel.append(transfers);
       else panel.append(text('Перенос доступен в Яндекс Музыке, SoundCloud и YouTube.'));
       if(!local){
         section(panel,'Далее '+destination);
         if(can(current())&&other.track?.source===S.source)panel.append(label('Добавить мой трек следующим',async()=>{await link.run('insert',current());MI.notice('Трек добавлен')}));
         for(const [i,t] of (s.queue||[]).entries())panel.append(text((i+1)+'   '+t.title+' · '+t.artists));
         if(!s.queue?.length)panel.append(text('Нет доступной очереди'));
       }
       section(panel,'Стиль и эквалайзер');
       panel.append(row(btn('Применить здесь',()=>{MI.setPrefs(other.style);MI.notice('Настройки применены')}),label('Отправить '+destination,async()=>{await link.run('style',MI.prefs());MI.notice('Настройки отправлены')})));
     }
   }
   disconnectOptions();
 }
 function draw(){
   entry.classList.toggle('linked',ui.online);entry.classList.toggle('request',ui.phase==='confirm');
   entry.dataset.tip=ui.online?'Управлять · '+there:'Устройства и пульт';
   if(!shown())return;
   const sig=JSON.stringify([ui.mode,ui.phase,ui.online,ui.checking,!!ui.peer,ui.error,ui.qr?.url,ui.code,ui.proof,ui.mode==='lan'?ui.ips:null,local,
     ui.peer?.track?.id,ui.peer?.queue?.map(t=>t.id),ui.phase==='paired'?T.track?.id:null]);
   if(version!==sig){
     const top=version?panel.scrollTop:0;
     const managing=!!$('.manage-connection[open]',panel);
     panel.dataset.phase=ui.phase;
     version=sig;display=null;panel.replaceChildren();
     if(ui.phase==='paired')remotePanel();else pairing();
     const options=$('.manage-connection',panel);
     if(options&&managing)options.open=true;
     panel.scrollTop=top;
   }
   const countdown=$('.countdown',panel);
   if(countdown)countdown.textContent='Осталось '+fmt(Math.max(0,Math.ceil((ui.until-Date.now())/1000)));
   update();
 }
 entry.onclick=()=>MI.open('link');
 window.addEventListener('online',()=>link.resume(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)link.resume()});
 if(!phone)desktop();
 void link.init();
 function loop(){
   try{
     link.step();
     const now=Date.now();
     if(!phone&&P&&(link.activeLan()||config.id)&&now>lastLegacy){
       lastLegacy=now+(link.activeLan()&&link.observing()?650:3200);
       bridge.send('studio:state',snapshot());
     }
     if(watching()&&now>nextLook){nextLook=now+380;draw()}
   }finally{setTimeout(loop,link.fast()?235:1150)}
 }
 loop();
 return {controls,desktop,resume:link.resume,peer:()=>ui.online?ui.peer:null,position,
   send:link.run,lyricMode:()=>link.observing()||(!phone&&link.activeLan()),
   pairEvent:async name=>{try{if(name==='lan'){await link.refresh();MI.open('link')}else await link.scan()}catch(e){MI.notice(e.message)}},
   render(root){panel=root;version='';local=false;draw();link.step()}
 };

})();