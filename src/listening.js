// One transient listening session. No account or pairing state is read or written.
function createListeningSession({api,player,render=()=>{},notify=()=>{},now=Date.now}){
  let secret='',generation=0,controller=null,pending=false,next=0,seq=0,lastSent,lastSeen=0;
  let loading=false,localPause=false,previous='',retryAt=0,seekAt=0,followId=0;
  const ui={room:null,busy:false,error:'',sync:'',offline:false};
  const leading=()=>!!ui.room&&ui.room.self===ui.room.leader;
  const key=s=>s?.track?s.track.source+':'+s.track.id:'';
  const position=(s,at=now())=>s?Math.min(s.track?.durationMs||86400000,
    s.currentMs+(s.playing?Math.max(0,at-s.at):0)):0;
  function message(e,entering=false){
    if(entering&&[401,403,410].includes(e.status))return 'На сервере нужен Connect 0.3.7 или новее.';
    if(e.status===404)return 'Комната не найдена. Проверь код у ведущего.';
    if(e.status===409)return entering?'Комната заполнена. В ней могут быть 12 человек.':'Участник вышел или приглашение уже недействительно.';
    if(e.status===429)return 'Слишком много попыток. Подожди минуту.';
    return 'Нет связи с комнатой. Проверь интернет.';
  }
  function showSync(value){
    if(ui.sync!==value){ui.sync=value;render()}
  }
  function resetFollower(){
    followId++;previous='';retryAt=seekAt=0;localPause=false;ui.sync='';
  }
  function pauseOwn(){
    if(player.read().playing||player.pending?.()||loading)Promise.resolve(player.pause()).catch(()=>{});
  }
  function clear(reason){
    if(!leading()&&ui.room&&!localPause)pauseOwn();
    controller?.abort();controller=null;
    generation++;secret='';pending=false;refreshRole=false;lastSent=null;seq=next=0;
    resetFollower();
    ui.room=null;ui.offline=false;ui.error=reason;ui.busy=false;render();
    if(reason)notify(reason);
  }
  function apply(data,began){
    const old=ui.room;
    if(old&&old.revision>data.revision)return;
    const wasLeader=leading();
    const state=IslandProtocol.listeningState(data.state);
    // Subtract server-side waiting time before estimating one-way network delay.
    const lag=Math.min(500,Math.max(0,now()-began-(data.waited||0))/2);
    state.at=now()-lag;
    ui.room={self:data.self,leader:data.leader,epoch:data.epoch,revision:data.revision,
      people:data.people,code:data.code,offer:data.offer,state};
    lastSeen=now();ui.offline=false;ui.error='';
    if(!old||old.epoch!==data.epoch){
      // A third party's handoff must never undo a listener's local pause.
      if(!old||leading()!==wasLeader)resetFollower();
      lastSent=null;seq=next=0;
      if(old&&leading()!==wasLeader)notify(leading()?'Теперь ты ведущий':'Теперь ты слушатель');
    }
    if(!wasLeader&&data.offer?.target===data.self&&old?.offer?.id!==data.offer.id)
      notify('Тебе предлагают стать ведущим. Открой «Комнату».');
    render();
  }
  async function start(name,code){
    if(ui.room||ui.busy)return;
    const joining=code!==undefined;
    if(joining&&!/^\d{6}$/.test(code)){ui.error='Введи шесть цифр кода комнаты.';render();return}
    const g=++generation,began=now();
    ui.busy=true;ui.error='';render();
    try{
      const data=await api(joining?'roomjoin':'roomcreate',joining?{name,code}:{name,state:player.read()},undefined,'');
      if(g!==generation)return;
      if(!/^[a-f0-9]{64}$/.test(data.token))throw Error('session');
      secret=data.token;
      apply(data,began);
      if(joining&&!ui.room.state.playing)pauseOwn();
    }catch(e){if(g===generation)ui.error=message(e,true)}
    finally{if(g===generation){ui.busy=false;render();step()}}
  }
  async function action(op,body){
    if(!ui.room||ui.busy)return;
    const g=generation,start=now();
    ui.busy=true;render();
    try{
      const data=await api(op,{...body,epoch:ui.room.epoch},undefined,secret);
      if(g!==generation)return;
      apply(data,start);
    }catch(e){
      if(g!==generation)return;
      if([401,410].includes(e.status))clear('Комната закрыта.');
      else {ui.error=message(e);notify(ui.error)}
    }finally{
      if(g===generation){ui.busy=false;next=0;render();step()}
    }
  }
  function leave(){
    if(!ui.room)return;
    // Disconnect immediately even if the relay is unreachable. The server
    // expires abandoned members, and a missing host closes the room.
    const epoch=ui.room.epoch,credential=secret;
    clear('');
    return api('roomleave',{epoch},undefined,credential).catch(()=>{});
  }
  function suspend(){
    if(!ui.room||leading())return;
    localPause=true;followId++;previous='';pauseOwn();
    showSync('Пауза только у тебя');
  }
  function listen(){
    if(!ui.room||leading())return;
    resetFollower();render();step();
  }
  async function follow(){
    if(loading||localPause||now()<retryAt)return;
    const wanted=ui.room.state,track=key(wanted);
    const current=player.read();
    const id=followId;
    const valid=()=>id===followId&&ui.room&&!leading()&&key(ui.room.state)===track&&!localPause;
    if(!wanted.playing){
      if(current.playing)pauseOwn();
      if(track&&track===key(current)&&Math.abs(current.currentMs-wanted.currentMs)>300&&now()>=seekAt){
        seekAt=now()+1200;
        Promise.resolve(player.seek(wanted.currentMs)).catch(()=>{});
      }
      previous='';
      showSync(track?'Ведущий поставил на паузу':'Ждём трек ведущего');
      return;
    }
    if(previous===track&&(!current.playing||key(current)!==track)){
      // Do not undo a listener's local pause (especially headphone disconnect).
      if(wanted.track.durationMs&&position(wanted)>=wanted.track.durationMs-1200)return;
      suspend();return;
    }
    loading=true;
    try{
      const open=key(current)!==track;
      if(open||!current.playing){
        showSync('Подключаемся к треку…');
        const live=()=>valid()&&ui.room.state.playing;
        if(open){
          if(current.playing)await player.pause();
          if(!live())return;
          await player.open(wanted.track,live);
        }else await player.resume();
        if(!live())return;
        await player.ready(track,live);
        if(!live())return;
      }
      const local=player.read();
      if(!valid()||!ui.room.state.playing||key(local)!==track||!local.playing)return;
      const at=position(ui.room.state);
      if((!previous||now()>=seekAt)&&Math.abs(at-local.currentMs)>(previous?850:240)){
        seekAt=now()+1700;
        await player.seek(at);
      }
      if(valid()){previous=track;showSync('Вместе с ведущим')}
    }catch(e){
      if(valid()){
        retryAt=now()+12000;
        showSync('Трек недоступен. Проверь вход в сервис или дождись следующего трека.');
      }
    }finally{
      loading=false;
      if(!leading()&&id===followId&&ui.room&&(!ui.room.state.playing||key(ui.room.state)!==track))pauseOwn();
    }
  }
  async function sync(body){
    const g=generation,began=now(),c=controller=new AbortController();
    pending=true;
    try{
      const data=await api('roomsync',body,c.signal,secret);
      if(g!==generation)return;
      const before=key(ui.room.state);
      apply(data,began);
      if(before!==key(ui.room.state)){previous='';retryAt=0}
      next=now()+(leading()?0:40);
    }catch(e){
      if(g!==generation)return;
      if(e.status===401||e.status===410){clear('Комната закрыта.');return}
      if(e.status===403||e.status===409){
        // A handoff can overtake an in-flight publish. Fetch the new role.
        refreshRole=true;lastSent=null;next=now()+200;
      }else{
        ui.offline=true;next=now()+(e.status===429?15000:2000);render();
      }
    }finally{if(g===generation){pending=false;controller=null}}
  }
  let refreshRole=false;
  function step(){
    if(!ui.room)return;
    if(now()-lastSeen>45000){clear('Связь с комнатой потеряна. Войди снова.');return}
    if(!leading()&&!ui.offline)void follow();
    if(pending||ui.busy||now()<next)return;
    const r=ui.room;
    if(!leading()||refreshRole){
      refreshRole=false;
      void sync({revision:leading()?undefined:r.revision});return;
    }
    const state=player.read(),time=now();
    if(lastSent&&key(lastSent)===key(state)&&state.playing===lastSent.playing&&
      Math.abs(state.currentMs-position(lastSent,time))<350&&time-lastSent.at<2000)return;
    lastSent={...state,at:time};
    void sync({epoch:r.epoch,seq:++seq,state});
  }
  return {ui,start,step,leading,leave,suspend,listen,position,paused:()=>localPause,
    offer:target=>action('roomoffer',{target,offer:ui.room?.offer?.id}),
    answer:accept=>action('roomanswer',{accept,offer:ui.room?.offer?.id})};
}
if(typeof module!=='undefined')module.exports=createListeningSession;
