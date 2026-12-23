window.LinkUI=(()=>{
 const phone=!!window.Android,{el,field,btn,section}=MI.ui;
 const row=(...nodes)=>{const box=el('div','flex');box.append(...nodes);return box};
 const remote=(action,data)=>host.raw('studio:remote',{action,data});
 let active=false,paired=false,panel,version='',last,loading=false,refreshAt=0,config={},ip='';
 try{config=JSON.parse(localStorage.getItem('island:desktop')||'{}')}catch{}
 const current=()=>MusicLibrary.track(S.source,T.track);
 const same=t=>t&&S.source===t.source&&String(T.track?.id)===String(t.id);
 function snapshot(){
   const track=current();
   return {track,playing:T.playing,volume:P?.caps.volume===false?null:T.volume,
     currentMs:Math.round(P?.positionMs?.()??posNow()),words:Lyrics.current(),sing:Lyrics.sing(),style:MI.prefs(),
     queue:(P?.localQueue?.items()||[]).slice(1).map(t=>MusicLibrary.track(S.source,t)).filter(Boolean)};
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
    case 'next':await userNext();break;
    case 'prev':await P.prev();break;
    case 'volume':if(P.caps.volume===false)throw Error('Громкость недоступна');setVol(data);break;
    case 'seek':await P.seek(data);break;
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
   const action=el('select'),key=field('Нажмите сочетание');
   for(const [cmd,label] of Object.entries(actions)) action.add(new Option(label,cmd));
   key.readOnly=true;key.style.width='140px';
   key.onkeydown=e=>{
     e.preventDefault();e.stopPropagation();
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
   body.append(row(action,key,btn('Задать',()=>save(key.value)),btn('×',()=>save(''))));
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
 function displayPc(s){
   active=!!s.active;paired=!!s.paired;
   const next=JSON.stringify([active,paired,!!s.qr,s.expires,s.ips]);
   if(!panel?.isConnected||version===next)return;
   version=next;panel.replaceChildren();
   const text=t=>el('p','muted',t);
   if(paired)panel.append(el('h3','','Телефон подключён'),text('Управление и передача музыки доступны в вашей сети. Сеанс завершится при выходе из Music Island.'));
   else if(s.qr){
     const root=el('div','pair'),canvas=el('canvas'),info=el('div');
     const c=s.qr.cells,n=c.length;
     canvas.width=canvas.height=(n+8)*6;const g=canvas.getContext('2d');
     g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);g.fillStyle='black';
     c.forEach((a,y)=>a.forEach((dark,x)=>{if(dark)g.fillRect((x+4)*6,(y+4)*6,6,6)}));
     info.append(el('b','','Сканируйте камерой'),text('Подключите телефон к той же сети и откройте ссылку в Music Island. Код действует 3 минуты.'),btn('Копировать ссылку',async()=>{await host.raw('studio:connect','copy');MI.notice('Ссылка скопирована')}));
     root.append(canvas,info);panel.append(root);
   }else{
     const ips=el('select');ips.style.width='100%';
     for(const a of s.ips)ips.add(new Option(a.name+' · '+a.ip,a.ip));
     if(s.ips.some(a=>a.ip===ip))ips.value=ip;
     panel.append(el('h3','','Управляйте компьютером с телефона'),text('Выберите домашнюю сеть. Любой, у кого есть действующий код, сможет управлять плеером и видеть текущий трек и очередь.'));
     if(s.ips.length)panel.append(ips,btn('Создать QR-код',async e=>{e.target.disabled=true;try{ip=ips.value;displayPc(await host.raw('studio:connect','start',ip))}finally{e.target.disabled=false}},'main-button'));
     else panel.append(text('Подключитесь к локальной сети для создания кода.'));
   }
   if(active)panel.append(btn('Отключить Connect',async()=>displayPc(await host.raw('studio:connect','stop')),'main-button'));
 }
 async function send(action,data){
   const answer=await remote(action,data);
   if(answer.result!=='ok')throw Error(answer.result||'Команда не выполнена');
 }
 function displayPhone(s){
   if(!panel?.isConnected)return;
   paired=!!s?.track||!!s?.style;last=s;
   const next=paired?JSON.stringify([s.track,s.queue,s.volume===null]):'offline';
   if(version!==next){
     version=next;panel.replaceChildren();
     if(!paired){
       panel.append(el('h3','','Подключить этот телефон'),el('p','muted','Откройте ••• → Connect на ПК. Сканируйте QR-код системной камерой или вставьте ссылку, скопированную на компьютере.'),btn('Ввести ссылку',()=>bridge.send('mi:pair'),'main-button'));
     }else{
       const block=el('div','remote'),line=el('p'),play=btn('',()=>send('toggle')),seek=el('input');
       line.id='pcLine';play.id='pcPlay';seek.type='range';seek.min=0;seek.max=1000;seek.id='pcSeek';
       seek.onchange=()=>send('seek',seek.value/1000*last.track.durationMs).catch(e=>MI.notice(e.message));
       block.append(el('small','','ИГРАЕТ НА ПК'),el('h3','',s.track?.title||'Пауза'),el('span','',s.track?.artists),line);
       if(s.track?.durationMs)block.append(seek);
       block.append(row(btn('Назад',()=>send('prev')),play,btn('Дальше',()=>send('next'))));
       if(s.volume!=null)block.append(row(btn('−',()=>send('volume',last.volume-.06)),el('span','pcVol'),btn('+',()=>send('volume',last.volume+.06))));
       panel.append(block);
       section(panel,'Продолжить с этого момента');
       panel.append(row(btn('На телефоне',async()=>{const t=last;await transfer(t);await send('pause',t.track);MI.notice('Играет на телефоне')}),btn('На компьютере',async()=>{
         const snap=snapshot();if(!snap.track)throw Error('Выберите трек на телефоне');
         await send('transfer',snap);if(T.playing&&same(snap.track))await P.pause();MI.notice('Играет на ПК');
       })));
       section(panel,'Очередь на ПК');
       panel.append(btn('Добавить текущий трек телефона',async()=>{const t=current();if(!t)throw Error('Сначала выберите трек');await send('insert',t);MI.notice('Трек добавлен следующим')}));
       for(const [i,t] of (s.queue||[]).entries())panel.append(el('p','muted',(i+1)+'   '+t.title+' · '+t.artists));
       section(panel,'Тема, мини-режим, спектр и эквалайзер');
       panel.append(row(btn('Взять с ПК',()=>{MI.setPrefs(last.style);MI.notice('Настройки применены')}),btn('Отправить на ПК',async()=>{await send('style',MI.prefs());MI.notice('Настройки отправлены')})));
     }
     if(s?.saved||paired)panel.append(btn('Забыть подключение',async()=>{await remote('forget');displayPhone(null)},'main-button'));
   }
   if(!paired)return;
   const line=$('#pcLine');
   if(s.sing?.words?.length){
     if(line.dataset.words!==s.words){
       line.replaceChildren(...s.sing.words.map(w=>el('span','',w.text+' ')));
       line.dataset.words=s.words;
     }
     const now=s.currentMs;
     let cursor=-1;
     s.sing.words.forEach((w,i)=>{if(w.t<=now)cursor=i});
     [...line.children].forEach((w,i)=>w.classList.toggle('now',i===cursor));
   }else{delete line.dataset.words;line.textContent=s.words||fmt(s.currentMs/1000)}
   $('#pcPlay').textContent=s.playing?'Пауза':'Играть';
   if($('#pcSeek')&&!$('#pcSeek').matches(':active'))$('#pcSeek').value=1000*s.currentMs/s.track.durationMs;
   if($('.pcVol'))$('.pcVol').textContent='Громкость '+Math.round(s.volume*100)+'%';
 }
 async function poll(){
   const visible=panel?.isConnected&&island.dataset.state==='studio'&&MI.tab==='link';
   if(!phone&&P&&(active||config.id))bridge.send('studio:state',snapshot());
   if(loading||Date.now()<refreshAt||(!visible&&(phone||!active)))return;
   loading=true;
   try{
     if(phone)displayPhone(await remote('state'));
     else {displayPc(await host.raw('studio:connect','status'));refreshAt=Date.now()+650}
   }catch(e){if(phone)displayPhone({saved:true});else MI.notice(e.message);refreshAt=Date.now()+2200}
   finally{loading=false}
 }
 if(!phone)desktop();
 setInterval(poll,phone?350:240);
 return {controls,desktop,lyricMode:()=>!phone&&active,render(root){
   panel=root;version='';refreshAt=0;root.append(el('p','muted','Проверяем подключение…'));poll();
 }};
})();