window.ListeningUI=(()=>{
  const {el,btn,field}=MI.ui;
  const icon=id=>'<svg aria-hidden="true"><use href="#i-'+id+'"/></svg>';
  const trackKey=t=>t?t.source+':'+t.id:'';
  const player={
    read(){
      try{
        const track=MusicLibrary.track(S.source,T.track);
        if(track)track.durationMs=T.dur||track.durationMs;
        return IslandProtocol.listeningState({track,playing:T.playing,currentMs:P?.positionMs?.()??posNow()});
      }catch{return IslandProtocol.listeningState(null)}
    },
    async open(track,valid){
      const item=await MI.resolve(track);
      if(!valid())return;
      switchTo(track.source);S.mode='';renderControls();T.authNeeded=false;
      await P.open(host,item,[item]);
    },
    async ready(key,valid){
      for(let i=0;i<100&&valid();i++){
        const s=player.read();
        if(trackKey(s.track)===key&&s.playing)return;
        await new Promise(done=>setTimeout(done,120));
      }
      if(valid())throw Error('timeout');
    },
    pending:()=>P?.pendingPlayback?.(),
    pause:()=>P?.pause?.(),
    resume:()=>P?.toggle(),
    seek:ms=>P?.seek(ms)
  };
  let panel,signature='',code='',name='',confirmEnd=false,clock=null,interval;
  try{name=localStorage.getItem('island:room-name')||''}catch{}
  const session=createListeningSession({api:LinkUI.roomApi,player,render:draw,
    notify(text){
      if(MI.tab!=='room'||island.dataset.state!=='studio')MI.notice(text);
    }});
  const {ui}=session;
  function badge(){
    const tab=document.querySelector('.studio-tabs [data-page="room"]');
    if(!tab)return;
    const invited=ui.room&&ui.room.offer?.target===ui.room.self;
    tab.classList.toggle('room-live',!!ui.room);
    tab.classList.toggle('room-invited',!!invited);
    tab.ariaLabel=invited?'Комната · тебе предлагают стать ведущим':'Комната';
  }
  function time(){
    if(!clock?.isConnected||!ui.room?.state?.track)return;
    const s=ui.room.state;
    const value=fmt(session.position(s)/1000)+(s.track.durationMs?' / '+fmt(s.track.durationMs/1000):'');
    if(clock.textContent!==value)clock.textContent=value;
  }
  function start(join){
    try{localStorage.setItem('island:room-name',name.trim())}catch{}
    return session.start(name.trim(),join?code:undefined);
  }
  function welcome(){
    const intro=el('div','room-intro'),glyph=el('span','room-mark'),text=el('div');
    glyph.innerHTML=icon('room');
    text.append(el('b','','Слушайте вместе'),el('small','','Один ведущий и до 11 слушателей'));
    intro.append(glyph,text);
    const user=field('Твоё имя',name);user.maxLength=22;user.autocomplete='nickname';
    user.classList.add('room-name');user.oninput=()=>{name=user.value};
    const create=btn('Создать комнату',()=>start(false),'main-button room-create');
    create.insertAdjacentHTML('afterbegin',icon('plus'));
    const invite=el('div','room-enter');
    const input=field('Код комнаты',code);
    input.inputMode='numeric';input.maxLength=7;input.autocomplete='off';
    input.oninput=()=>{input.value=code=input.value.replace(/\D/g,'').slice(0,6)};
    const join=btn('Войти',()=>start(true),'pill room-join');
    input.onkeydown=e=>{if(e.key==='Enter')join.click();if(e.key==='Escape')input.blur()};
    invite.append(input,join);
    panel.append(intro,user,create,el('div','room-divider','или по коду'),invite);
    panel.append(el('p','muted','Ведущий выбирает музыку и может передать роль. У каждого должен быть доступ к треку в том же сервисе.'),
      el('small','room-sources','Яндекс Музыка · SoundCloud · YouTube'));
  }
  function titleOf(r,id){return r.people.find(m=>m.id===id)?.name||'Участник'}
  function showRoom(r){
    const lead=session.leading(),state=r.state;
    const banner=el('div','room-banner');
    const status=el('div','room-status');
    status.append(el('b','',lead?'Ты ведущий':'Ведущий · '+titleOf(r,r.leader)),el('small','',r.people.length+' / 12'));
    banner.append(status);
    if(lead){
      const line=el('div','room-code');
      const copy=btn('Копировать',async()=>{
        await host.raw('studio:roomCode',r.code);MI.notice('Код комнаты скопирован');
      });
      line.append(el('strong','',r.code.slice(0,3)+' '+r.code.slice(3)),copy);
      banner.append(line);
    }
    const now=el('div','room-now'),meta=el('div'),mark=el('span','room-mark');
    mark.innerHTML=icon(state.track?.source||'room');
    const sub=state.track?[state.track.artists,state.playing?'Играет':'На паузе'].filter(Boolean).join(' · '):
      lead?'Яндекс Музыка, SoundCloud или YouTube':'Когда ведущий включит музыку, она заиграет здесь';
    meta.append(el('b','',state.track?.title||(lead?'Выбери трек в плеере':'Ждём трек ведущего')),el('small','',sub));
    clock=el('time');now.append(mark,meta,clock);banner.append(now);
    panel.append(banner);
    if(r.offer?.target===r.self){
      const box=el('div','room-offer'),buttons=el('div','flex');
      box.append(el('b','','Стать ведущим?'),el('p','muted','Участники услышат трек из твоего плеера.'));
      buttons.append(btn('Принять',()=>session.answer(true),'pill selected room-accept'),
        btn('Отказаться',()=>session.answer(false),'pill room-decline'));
      box.append(buttons);panel.append(box);
    }
    if(ui.offline)panel.append(el('p','room-error','Восстанавливаем связь с комнатой…'));
    if(lead){
      const buttons=el('div','room-controls');
      const action=(glyph,title,fn)=>{
        const b=btn('',fn,'room-action');b.title=b.ariaLabel=title;
        b.innerHTML=icon(glyph);buttons.append(b);
      };
      if(state.track){
        action('next','Предыдущий трек',()=>P.prev());
        action(state.playing?'pause':'play',state.playing?'Пауза':'Играть',()=>P.toggle());
        action('next','Следующий трек',()=>userNext());
      }
      buttons.append(btn('К плееру',()=>MI.back()||setSub('expanded')));
      panel.append(buttons);
      if(r.offer){
        const row=el('div','room-pending');
        row.append(el('small','','Ждём ответ от '+titleOf(r,r.offer.target)),btn('Отменить',()=>session.offer(null)));
        panel.append(row);
      }
    }else{
      const row=el('div','room-pending');
      row.append(el('small','',ui.sync||'Синхронизация…'));
      const retry=session.paused()||ui.sync.startsWith('Трек недоступен');
      row.append(btn(retry?'Слушать снова':'Пауза у меня',retry?session.listen:session.suspend));
      panel.append(row);
    }
    const heading=el('h4','','Участники');
    panel.append(heading);
    const ordered=[...r.people].sort((a,b)=>Number(b.id===r.leader)-Number(a.id===r.leader));
    for(const m of ordered){
      const own=m.id===r.self,hostRole=m.id===r.leader;
      const row=el('div','room-member'+(hostRole?' is-leader':''));
      const avatar=el('span','room-avatar',Array.from(m.name)[0].toUpperCase());
      const label=el('b','',m.name+(own?' · ты':''));
      row.append(avatar,label);
      if(lead&&!own&&!r.offer){
        const offer=btn('Передать роль',()=>session.offer(m.id),'pill room-pass');
        offer.ariaLabel='Предложить роль ведущего · '+m.name;row.append(offer);
      }else row.append(el('small','',hostRole?'Ведущий':m.id===r.offer?.target?'Предложена роль':'Слушатель'));
      panel.append(row);
    }
    const exits=el('div','room-exits');
    if(lead&&confirmEnd){
      exits.append(btn('Закрыть для всех',()=>session.leave(),'pill danger'),btn('Отмена',()=>{confirmEnd=false;draw()}));
    }else exits.append(btn(lead?'Завершить комнату':'Выйти из комнаты',()=>{
      if(lead){confirmEnd=true;draw()}else return session.leave();
    },'pill danger'));
    panel.append(exits);
  }
  function draw(){
    const r=ui.room;
    if(r&&!interval)interval=setInterval(()=>{session.step();time()},200);
    if(!r&&interval){clearInterval(interval);interval=null;code='';confirmEnd=false}
    badge();
    if(!panel?.isConnected||MI.tab!=='room')return;
    if(!session.leading())confirmEnd=false;
    const next=JSON.stringify([r?.self,r?.leader,r?.people,r?.offer,r?.state.track,r?.state.playing,ui.sync,ui.error,ui.offline,ui.busy,confirmEnd]);
    if(next===signature)return;
    signature=next;
    const reset=panel.dataset.self!==(r?.self||'')||r?.offer?.target===r?.self;
    const scroll=reset?0:panel.scrollTop;
    panel.dataset.self=r?.self||'';
    if(panel.contains(document.activeElement))document.activeElement.blur();
    panel.replaceChildren();
    if(r)showRoom(r);else welcome();
    if(ui.error){
      const msg=el('p','room-error',ui.error);msg.setAttribute('role','alert');
      panel.prepend(msg);
    }
    if(ui.busy)for(const e of panel.querySelectorAll('button,input'))e.disabled=true;
    panel.scrollTop=ui.error?0:scroll;
    time();
  }
  window.addEventListener('pagehide',()=>{if(ui.room)void session.leave()});
  return {mount(node){panel=node;signature='';confirmEnd=false;draw()},badge,
    following:()=>!!ui.room&&!session.leading(),suspend:session.suspend};
})();
