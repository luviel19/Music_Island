// The only public endpoint. A connection is initiated explicitly, then resumed from native storage.
function createIslandLink({phone,raw,execute,snapshot,watch,render,notify,fetcher=fetch,relay=null,statistics=null,received=()=>{},preferences=null}) {
  const ui={mode:'cloud',phase:'idle',online:false,peer:null,qr:null,code:'',proof:'',error:'',checking:false,ips:[],saved:false,devices:[],self:null,target:null,extra:null,host:false,statsError:false};
  const base='https://music.ltunblock.online/v1/';
  let token='',generation=0,controller=null,stamp='',online=false,watching=false,observing=false;
  let activeLan=false,duplex=false,tickTime=0,nextStatus=0,busy=false,polling=false;
  let posting=false,lastSig='',lastSent=0,retry=0,nextPoll=0,lastPosition=0;
  let probe=true,shortUntil=0,started=0;
  let extraToken='',extraBusy=false,nextExtra=0;
  let statsVersion='',lastStats='',nextStats=0,nextUpload=0,statsBusy=false,statsDirty=true;
  const remote=(action,data)=>raw('studio:remote',{action,data});
  const fault=(failure,status=0)=>Object.assign(Error('Connect'),{failure,status});
  function errorMsg(e){
    if(ui.mode==='lan')return 'Проверь Wi-Fi и плеер на ПК.';
    switch(e.failure){
      case 'storage':return 'Связь подтверждена, но Android не сохранил привязку. Открой приложение снова.';
      case 'dns':return 'Не удалось найти music.ltunblock.online. Проверь DNS или смени сеть.';
      case 'tls':return 'Не удалось проверить сертификат Connect. Проверь дату и время на устройстве.';
      case 'timeout':return ui.saved?'Connect не ответил вовремя. Пульт подключится автоматически, привязка сохранена.':'Connect не ответил вовремя. Повтори попытку. Если ПК уже ждёт подтверждения, покажи новый код.';
      case 'gateway':return 'Прокси вернул HTTP '+e.status+'. Проверь доступ к music.ltunblock.online в этой сети.';
      case 'response':return 'Неожиданный ответ Connect. Проверь, что сеть не требует входа.';
      case 'bridge':return 'Android не смог выполнить запрос Connect. Перезапусти остров.';
      case 'busy':return 'Подожди завершения подключения.';
    }
    if(e.status===409)return 'Группа заполнена. Можно привязать до 12 устройств.';
    if(e.status===429)return 'Слишком много попыток. Подожди минуту.';
    if(e.status===404)return 'Код истёк или уже использован. Запроси новый на другом устройстве.';
    if(e.status===401||e.status===410)return 'Сеанс завершён. Подключись заново.';
    if(e.status===403)return 'Проверь код подтверждения.';
    if(e.status===400)return 'Действие недоступно для этого источника.';
    if(e.status)return 'Connect вернул HTTP '+e.status+'. Повтори попытку позже.';
    if(ui.saved)return 'Проверь интернет на обоих устройствах. Пульт подключится автоматически.';
    return 'Не удалось подключиться к music.ltunblock.online. Проверь сеть и повтори попытку.';
  }
  let requestId=0;
  async function androidApi(op,payload,signal,credential){
    const id=++requestId;
    let timer,cancel;
    try{
      const stopped=new Promise((_,reject)=>{
        cancel=()=>{
          reject(fault(signal?.aborted?'aborted':'timeout'));
          void relay(id,'cancel').catch(()=>{});
        };
        timer=setTimeout(cancel,op==='poll'?19000:op==='run'?39000:32000);
        signal?.addEventListener('abort',cancel,{once:true});
      });
      const result=await Promise.race([relay(id,op,credential,payload).catch(()=>{throw fault('bridge')}),stopped]);
      if(!result)throw fault('bridge');
      if(result.failure){
        const err=fault(result.failure,result.status);
        // Only fall back when the request body could not have reached the server.
        err.unsent=result.unsent===true;
        throw err;
      }
      if(result.status!==200)throw fault('gateway',result.status);
      try{return JSON.parse(result.body)}catch{throw fault('response')}
    }finally{
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
    }
  }
  async function api(op,body={},signal,credential=token){
    if(signal?.aborted)throw fault('aborted');
    const payload=JSON.stringify(body);
    if(phone&&relay){
      try{return await androidApi(op,payload,signal,credential)}
      catch(e){
        if(!e.unsent||signal?.aborted||!['dns','network','connect','timeout'].includes(e.failure))throw e;
        // A browser with its own resolver may still be able to reach Connect.
        try{return await webApi(op,payload,signal,credential)}catch(fallback){throw fallback.status?fallback:e}
      }
    }
    return webApi(op,payload,signal,credential);
  }
  async function webApi(op,payload,signal,credential){
    const c=new AbortController(),abort=()=>c.abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,op==='poll'?19000:op==='run'?26000:18000);
    try {
      const headers={'Content-Type':'application/json'};
      if(credential)headers.Authorization='Bearer '+credential;
      const response=await fetcher(base+op,{method:'POST',headers,body:payload,credentials:'omit',
        redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:c.signal});
      if(!response.ok){
        const json=response.headers?.get('content-type')?.includes('application/json');
        throw fault(json?'api':'gateway',response.status);
      }
      return await response.json();
    }catch(e){
      if(c.signal.aborted)throw fault(signal?.aborted?'aborted':'timeout');
      if(e instanceof SyntaxError)throw fault('response');
      throw e;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  }
  // The transport can be shared, the saved pairing credential cannot.
  function roomApi(op,body,signal,roomToken=''){
    if(!['roomcreate','roomjoin','roomsync','roomoffer','roomanswer','roomleave'].includes(op))throw Error('room');
    return api(op,body,signal,roomToken);
  }
  function stop(){
    ++generation;controller?.abort();controller=null;polling=false;posting=false;
    token='';stamp='';lastSig='';activeLan=false;duplex=false;
    probe=true;shortUntil=started=0;ui.checking=false;
    online=watching=observing=false;retry=nextStatus=nextPoll=lastSent=0;
    extraToken=statsVersion=lastStats='';nextStats=nextUpload=nextExtra=0;statsBusy=extraBusy=false;statsDirty=true;
    received([]);
    Object.assign(ui,{version:null,devices:[],self:null,target:null,extra:null,host:false,statsError:false,phase:'idle',online:false,peer:null,qr:null,proof:'',code:'',error:'',saved:false});
  }
  function paired(){
    ui.phase='paired';ui.qr=null;ui.code='';ui.proof='';ui.saved=true;ui.error='';retry=nextPoll=0;probe=true;
  }
  async function save(){
    const saved=await raw('studio:account','save',token).catch(()=>false);
    if(!saved)throw fault('storage');
    paired();
  }
  async function forget(local=false){
    try{
      if(ui.mode==='cloud'){
        if(!local&&token){
          try{await api('revoke')}catch(e){if(![401,410].includes(e.status))throw e}
        }
        await raw('studio:account','clear');
      }else if(phone)await remote('forget');
      else await raw('studio:connect','stop');
    }catch(e){if(![401,410].includes(e.status)&&ui.saved&&!local)throw Error(errorMsg(e))}
    stop();render();
  }
  async function invite(code){
    if(ui.saved||ui.phase!=='idle')throw Error('Сначала завершите текущее подключение');
    const joining=code!==undefined;
    if(joining&&!/^\d{8}$/.test(code))throw Error('Введите 8 цифр с другого устройства');
    ui.host=!joining;
    ui.mode='cloud';ui.phase='loading';ui.error='';render();
    const g=++generation;
    try{
      const data=await api(joining?'join':'create',joining?(phone?{code}:{code,kind:'pc'}):{kind:phone?'phone':'pc'});
      if(g!==generation)return;
      if(!/^[a-f0-9]{64}$/.test(data.token))throw Error('session');
      token=data.token;ui.code=data.code||'';ui.proof=data.proof||'';
      ui.until=Date.now()+data.expiresIn;ui.phase=joining?'confirm':'waiting';
      if(!phone&&!joining)ui.qr=await raw('studio:qr',ui.code);
      nextStatus=Date.now()+900;
    }catch(e){if(g===generation){stop();ui.error=errorMsg(e)}}
    render();
  }
  async function approve(){
    if(ui.phase!=='confirm'||!ui.host||!ui.proof)return;
    const g=generation;
    try{
      await api('approve',{proof:ui.proof});if(g!==generation)return;
      await save();render();
    }catch(e){throw Error(e.status?errorMsg(e):'Не удалось подтвердить связь. Проверьте подключение.')}
  }
  // A second invitation has its own temporary credential. It never replaces
  // the saved one and does not suspend playback, incoming commands or polling.
  async function add(){
    if(ui.mode!=='cloud'||!ui.self||ui.extra)return;
    const invitation=ui.extra={phase:'loading'};
    render();
    try{
      const data=await api('invite');
      if(invitation!==ui.extra)return;
      extraToken=data.token;
      Object.assign(invitation,{phase:'waiting',code:data.code,until:Date.now()+data.expiresIn});
      nextExtra=Date.now()+900;
      if(!phone)invitation.qr=await raw('studio:qr',data.code);
    }catch(e){
      if(invitation===ui.extra){ui.extra=null;extraToken='';render();throw Error(errorMsg(e))}
    }
    render();
  }
  async function cancelAdd(){
    const secret=extraToken;
    ui.extra=null;extraToken='';render();
    if(secret)await api('revoke',{},undefined,secret).catch(()=>{});
  }
  async function extraStatus(){
    const item=ui.extra;
    if(!item||!extraToken||extraBusy||Date.now()<nextExtra)return;
    extraBusy=true;nextExtra=Date.now()+1100;
    try{
      const data=await api('status',{},undefined,extraToken);
      if(ui.extra===item)Object.assign(item,{phase:data.phase,proof:data.proof,error:''});
    }catch(e){
      if(ui.extra!==item)return;
      if([401,410].includes(e.status)||Date.now()>=item.until){
        ui.extra=null;extraToken='';reconnect();
      }else item.error=errorMsg(e);
    }finally{extraBusy=false;render()}
  }
  async function approveAdd(){
    const item=ui.extra;
    if(!item?.proof||!extraToken)return;
    try{await api('approve',{proof:item.proof},undefined,extraToken)}
    catch(e){throw Error(errorMsg(e))}
    if(ui.extra===item){ui.extra=null;extraToken='';reconnect();render()}
  }
  async function removeDevice(target){
    if(!target||target===ui.self||!ui.devices.some(d=>d.id===target))return;
    const g=generation;
    let result;
    try{result=await api('revoke',{target})}catch(e){throw Error(errorMsg(e))}
    if(g!==generation)return;
    if(result.closed)return forget(true);
    ui.devices=ui.devices.filter(d=>d.id!==target);
    ui.peer=null;online=ui.online=false;
    statsDirty=true;nextStats=0;
    reconnect();render();
  }
  async function rename(name){
    if(!ui.self)return;
    try{await api('rename',{name});reconnect()}
    catch(e){throw Error(e.status===409?'Это имя уже занято':errorMsg(e))}
  }
  function select(target){
    if(target===ui.target||target===ui.self||!ui.devices.some(d=>d.id===target))return;
    ui.target=target;ui.peer=null;ui.online=online=false;
    try{preferences?.setItem('island:target',target)}catch{}
    reconnect();render();
  }
  async function syncStats(){
    if(!statistics||!ui.self||statsBusy||Date.now()<nextStats)return;
    const g=generation;
    statsBusy=true;nextStats=Date.now()+15000;
    try{
      // A peer changing its numbers should only trigger a read. Otherwise
      // several active players can continually provoke each other to upload.
      const upload=Date.now()>=nextUpload;
      const days=upload?statistics():undefined;
      const sig=upload?JSON.stringify(days):lastStats;
      if(upload)nextUpload=Date.now()+15000;
      if(!statsDirty&&sig===lastStats)return;
      statsDirty=false;
      const result=await api('stats',sig===lastStats?{}:{days});
      if(g!==generation)return;
      const reports=result.reports.filter(d=>d.id!==ui.self).map(d=>({id:d.id,days:IslandProtocol.totals(d.days)}));
      lastStats=sig;statsVersion=result.version;ui.statsError=false;
      received(sig==='null'?[]:reports);
      if(!statsDirty)nextStats=nextUpload;
    }catch{
      if(g===generation){statsDirty=true;ui.statsError=true;nextUpload=0;nextStats=Date.now()+15000}
    }finally{if(g===generation)statsBusy=false}
  }
  function refreshStats(){
    statsDirty=true;nextStats=nextUpload=0;
    if(ui.phase==='paired')void syncStats();
  }
  function receive(peer){
    if(Array.isArray(peer.devices)&&peer.self){
      if(ui.target!==peer.target)ui.peer=null;
      ui.devices=peer.devices;ui.self=peer.self;ui.target=peer.target;
      ui.version=peer.version;
      if(statsVersion!==peer.version&&!statsDirty){
        statsDirty=true;nextStats=Math.min(nextStats,Date.now()+750);
      }
    }
    online=ui.online=!!peer.online;ui.error='';ui.checking=false;retry=0;
    if(!online)ui.peer=null;
    else if(peer.state)ui.peer={...IslandProtocol.state(peer.state),at:Date.now()};
    if(peer.watching&&!watching)lastSig='';
    watching=!!peer.watching;
    stamp=peer.stamp||'';
  }
  async function action(job,g){
    let result='ok';
    try{
      const cmd=IslandProtocol.command(job);
      const response=await execute(cmd,job.sender);
      if(cmd.action==='presence')result=response;
    }
    catch(e){result=e.message==='auth'?'Войдите в музыкальный сервис':'Плеер не смог выполнить команду'}
    if(g===generation){
      const reply={id:job.id,result};
      try{await (ui.mode==='cloud'?api('reply',reply):remote('answer',reply))}catch{}
      lastSig='';lastSent=0;
    }
  }
  async function poll(){
    if(polling||ui.phase!=='paired'||Date.now()<nextPoll)return;
    const lan=ui.mode==='lan';
    if(lan&&(!phone||!duplex))return;
    const g=generation,c=new AbortController();controller=c;polling=true;
    // A v1 poll without a previously known online flag returns immediately.
    // Probe after resume and use brief polls while a network drops long requests.
    started=Date.now();
    const short=!lan&&started<shortUntil;
    const body={watch:observing,stamp,online:!lan&&(probe||short)?undefined:online,watching};
    if(!lan){body.version=ui.version;if(ui.target)body.target=ui.target}
    probe=false;
    try {
      const msg=await (lan?remote('pulse',body):api('poll',body,c.signal));
      if(g!==generation||c.signal.aborted)return;
      if(!msg?.stamp)throw Error('poll');
      receive(msg);
      if(short&&!msg.job)nextPoll=Date.now()+(observing?1050:2200);
      if(msg.job)void action(msg.job,g);
      render();
    }catch(e){
      if(g!==generation||c.signal.aborted)return;
      if(e.failure==='api'&&(e.status===401||e.status===410)){await forget(true);ui.error=errorMsg(e);render();return}
      // Invalidate the cursor together with the cached state. Otherwise a
      // paused track can remain absent until the next change on the peer.
      stamp='';probe=true;lastSig='';lastSent=0;
      if(!lan&&e.status!==429)shortUntil=Date.now()+60000;
      ui.online=online=false;watching=false;ui.peer=null;ui.checking=false;ui.error=errorMsg(e);
      nextPoll=Date.now()+(e.status===429?60000:Math.min(12000,500*2**Math.min(5,retry++)));render();
    }finally{
      if(g===generation){polling=false;controller=null}
    }
  }
  async function push(){
    const g=generation;
    if(posting||ui.phase!=='paired'||!watching||(!duplex&&ui.mode==='lan'))return;
    const now=Date.now();
    if(now-lastSent<(ui.mode==='lan'?950:400))return;
    const s=snapshot();
    const sig=JSON.stringify([s.track?.source,s.track?.id,s.track?.durationMs,s.playing,s.liked,s.volume,s.words,s.lines?.length,s.queue?.[0]?.id,s.queue?.length,s.style.theme,s.style.viz,s.art?.length]);
    const drift=s.currentMs-lastPosition-(s.playing?now-lastSent:0);
    if(sig===lastSig&&Math.abs(drift)<900&&now-lastSent<(s.playing?3600:11000))return;
    posting=true;lastSent=now;lastPosition=s.currentMs;
    try{
      await (ui.mode==='cloud'?api('state',s):remote('publish',s));
      if(g===generation)lastSig=sig;
    }catch{if(g===generation)lastSent=Date.now()+1800}
    finally{if(g===generation)posting=false}
  }
  function lanStatus(s){
    if(!s)return;
    ui.ips=s.ips||[];activeLan=!!s.active;
    if(!s.active){if(ui.mode==='lan'&&!phone)ui.phase='idle';return}
    ui.mode='lan';ui.qr=s.qr;ui.until=s.expires;
    if(s.paired){paired();receive(s.peer||{})}
    else ui.phase=s.qr?'waiting':'idle';
  }
  async function status(){
    const g=generation;
    if(busy||Date.now()<nextStatus)return;
    busy=true;nextStatus=Date.now()+1100;
    try{
      if(ui.mode==='cloud'&&token&&ui.phase!=='paired'){
        const data=await api('status');if(g!==generation)return;
        if(data.phase==='paired'){if(!ui.saved)await save();else paired()}
        else {ui.phase=data.phase;ui.proof=data.proof||'';ui.until=Date.now()+data.expiresIn}
        ui.error='';render();
      }else if(!token&&!phone&&ui.mode==='lan'&&(activeLan||watch())){
        const data=await raw('studio:connect','status',observing);if(g!==generation||token)return;
        lanStatus(data);if(watch()||activeLan)render();
      }else if(phone&&activeLan&&!duplex&&watch()){
        const s=await remote('state');if(g!==generation)return;
        if(s?.track||s?.style)receive({state:s,online:true});render();
      }
    }catch(e){
      if(g===generation){
        if((e.failure==='api'&&[401,410].includes(e.status))||Date.now()>ui.until){await forget(true)}
        ui.error=errorMsg(e);ui.online=false;nextStatus=Date.now()+3200;render();
      }
    }finally{busy=false}
  }
  async function init(){
    const g=generation;
    try{
      const saved=await raw('studio:account','read');
      if(g!==generation)return;
      if(typeof saved==='string'&&/^[a-f0-9]{64}$/.test(saved)){
        token=saved;ui.mode='cloud';paired();
        try{ui.target=preferences?.getItem('island:target')||null}catch{}
      }else if(!phone){
        const lan=await raw('studio:connect','status',false);
        if(g===generation&&lan?.active)lanStatus(lan);
      }else{
        const info=await remote('info');
        if(g!==generation)return;
        if(info?.saved){ui.mode='lan';activeLan=true;duplex=!!info.duplex;paired()}
      }
      if(phone)await scan();
    }catch(e){ui.error=e.message}
    render();
  }
  async function scan(){
    const code=await raw('studio:account','invite');
    if(!/^\d{8}$/.test(code))return;
    MI.open('link');await invite(code);
  }
  function step(){
    const visible=watch();
    if(visible!==observing){
      if(visible&&ui.phase==='paired'){nextPoll=0;probe=true}
      observing=visible;stamp='';nextStatus=0;
      if(ui.mode==='cloud')controller?.abort();
      else if(phone&&duplex)void remote('observe',visible).catch(()=>{});
    }
    if(ui.phase==='paired'){
      void poll();
      if(ui.mode==='cloud'){
        if(ui.extra)void extraStatus();
        if(statistics&&ui.self&&Date.now()>=nextStats)void syncStats();
      }
      if(Date.now()>tickTime){tickTime=Date.now()+380;void push()}
    }
    if((token&&ui.phase!=='paired')||(!token&&ui.mode==='lan'&&(!phone||!duplex)&&(visible||activeLan)))void status();
  }
  function reconnect(){
    if(ui.phase!=='paired')return;
    if(ui.mode==='cloud'){
      if(!ui.online){ui.checking=true;render()}
      controller?.abort();
      stamp='';probe=true;lastSig='';lastSent=0;
    }
    nextPoll=nextStatus=0;
    step();
  }
  function resume(networkChanged=false){
    if(ui.mode!=='cloud'||ui.phase!=='paired')return;
    if(networkChanged||!polling||Date.now()-started>15000)reconnect();
  }
  async function run(action,data,target=ui.target){
    const available=ui.self?ui.devices.some(d=>d.id===target&&d.id!==ui.self&&d.online):ui.online;
    if(!available||ui.error)throw Error('Устройство не в сети');
    let body;
    try{body=IslandProtocol.command({action,data})}catch{throw Error('Источник не поддерживает это действие')}
    if(ui.self&&target)body.target=target;
    let reply;
    try{
      reply=await (ui.mode==='cloud'?api('run',body):phone?remote(action,body.data):raw('studio:peer',body));
    }catch(e){throw Error(errorMsg(e))}
    if(action==='presence'&&['off','idle','pc','phone','waiting','sending','error'].includes(reply?.result))return reply.result;
    if(reply?.result!=='ok')throw Error(reply?.result||'Нет ответа от плеера');
  }
  return {ui,roomApi,init,step,run,approve,invite,forget,scan,add,rename,approveAdd,cancelAdd,removeDevice,select,refreshStats,activeLan:()=>activeLan,
    observing:()=>watching,fast:()=>!!token||activeLan||watch(),
    waiting:()=>polling&&!observing&&!watching&&!ui.extra,
    mode(value){if(ui.phase==='idle'){ui.error='';ui.mode=value;nextStatus=0;render()}},
    async local(ip){lanStatus(await raw('studio:connect','start',ip));render()},
    async refresh(){stop();await init()},
    retry:reconnect,resume
  };
}
if(typeof module!=='undefined')module.exports=createIslandLink;
