'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {once}=require('node:events');
const {createRelay,sqlite}=require('../server/relay');
global.IslandProtocol=require('../src/connect-protocol');
const createClient=require('../src/connect-client');
// The Windows CI runtime has no node:sqlite. Node 24 runs the same tests
// against the real, migrated database.
function fakeStore(){
  const {randomUUID}=require('node:crypto'),devices=new Map();
  const list=groupId=>[...devices.values()].filter(d=>d.groupId===groupId);
  return {
    find:hash=>devices.get(hash),list:team=>list(team).map(({id,kind,name})=>({id,kind,name})),
    add:p=>{
      const groupId=p.owner?.groupId||randomUUID();
      const add=(hash,kind)=>devices.set(hash,{id:randomUUID(),groupId,kind,name:kind+devices.size});
      if(!p.owner)add(p.host,p.kind);
      add(p.guest,p.guestKind);
      return groupId;
    },
    save:(d,days)=>{d.days=days;return true},
    others:d=>list(d.groupId).filter(m=>d!==m&&m.days).map(({id,days})=>({id,days})),
    rename:(d,name)=>{d.name=name},
    remove:(d,id)=>{
      const all=list(d.groupId);
      for(const [key,device] of devices)if(device.groupId===d.groupId&&(device.id===id||all.length<=2))devices.delete(key);
      return list(d.groupId);
    }
  };
}
async function server(t,ttl){
  const store=Number(process.versions.node.split('.')[0])>=24?sqlite(':memory:'):fakeStore();
  const relay=createRelay({store,ttl,hold:160});
  relay.listen(0,'127.0.0.1');
  await once(relay,'listening');
  t.after(()=>{relay.close();relay.closeAllConnections()});
  const base='http://127.0.0.1:'+relay.address().port;
  return (url,options)=>fetch(base+new URL(url,base).pathname,options);
}
async function until(fn){
  for(let i=0;i<180;i++){if(fn())return;await delay(35)}
  assert.fail('timeout: '+String(fn));
}
test('Connect requires approval, rejects reuse, bad origin, expired codes and invalid actions',async t=>{
  const fetcher=await server(t,1200);
  const api=async(op,body={},token='',origin='https://appassets.androidplatform.net')=>{
    const r=await fetcher('/v1/'+op,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
    return {status:r.status,...await r.json()};
  };
  assert.equal((await api('create',{},'','https://invalid.example')).status,403);
  const pc=await api('create');
  const ph=await api('join',{code:pc.code});
  assert.match(ph.proof,/^\d{4}$/);
  assert.equal((await api('join',{code:pc.code})).status,404);
  assert.equal((await api('poll',{},ph.token)).status,403);
  assert.equal((await api('approve',{proof:ph.proof},ph.token)).status,403);
  assert.equal((await api('approve',{proof:'bad'},pc.token)).status,403);
  assert.equal((await api('approve',{proof:ph.proof},pc.token)).status,200);
  assert.equal((await api('run',{action:'settings:set'},pc.token)).status,400);
  const expired=await api('create');
  await delay(1210);
  assert.equal((await api('join',{code:expired.code})).status,404);
  assert.equal((await api('status',{},expired.token)).status,410);
});
test('Both clients pair, skip both ways, stop publishing while idle and revoke access',async t=>{
  const fetcher=await server(t);
  const shared=[];
  function make(phone){
    const session={sent:0,watch:true,account:''};
    const track={id:phone?'1':'2',title:'Тест',source:'ym',durationMs:67000,secret:'never'};
    const client=createClient({phone,fetcher,watch:()=>session.watch,
      raw:async(n,op,value)=>{
        if(n==='studio:account'){
          if(op==='read')return session.account;
          if(op==='save'){session.account=value;return true}
          if(op==='clear')session.account='';
        }
      },render(){},execute:async cmd=>{
        shared.push([phone,cmd]);
        if(cmd.action==='presence')return cmd.data?'phone':'idle';
      },
      snapshot:()=>{session.sent++;return {track,playing:true,style:{},currentMs:7000,synced:true,lines:[{t:0,s:'Строка'}]}}
    });
    return Object.assign(client,{session});
  }
  const pc=make(false),ph=make(true);
  await Promise.all([pc.init(),ph.init()]);
  const interval=setInterval(()=>{pc.step();ph.step()},20);
  t.after(()=>clearInterval(interval));
  await pc.invite();await ph.invite(pc.ui.code);
  await until(()=>pc.ui.phase==='confirm');
  assert.equal(pc.ui.proof,ph.ui.proof);
  await pc.approve();
  await until(()=>pc.ui.peer&&ph.ui.peer);
  assert.equal(pc.ui.peer.track.id,'1');
  assert.equal(ph.ui.peer.track.id,'2');
  assert.equal(ph.ui.peer.track.secret,undefined);
  assert.equal(ph.ui.peer.lines[0].s,'Строка');
  await pc.run('next');await ph.run('prev');await pc.run('toggle');await ph.run('seek',42000);
  assert.deepEqual(shared,[[true,{action:'next'}],[false,{action:'prev'}],[true,{action:'toggle'}],[false,{action:'seek',data:42000}]]);
  const status=await ph.run('presence',{source:'ym',id:'41',title:'Тест',artists:'Песня',currentMs:1234,durationMs:60000,token:'secret'});
  assert.equal(status,'phone');
  assert.equal(shared.at(-1)[1].data.url,'https://music.yandex.ru/track/41');
  assert.equal('token' in shared.at(-1)[1].data,false);
  assert.equal(await ph.run('presence',null),'idle');
  pc.session.watch=ph.session.watch=false;
  await until(()=>!pc.observing()&&!ph.observing());
  const sent=pc.session.sent+ph.session.sent;
  await delay(820);
  assert.equal(sent,pc.session.sent+ph.session.sent);
  await pc.run('prev');
  assert.equal(shared.at(-1)[1].action,'prev');
  await pc.forget();
  await until(()=>ph.ui.phase==='idle');
  assert.equal(pc.session.account+ph.session.account,'');
});

function androidClient(relay,fetcher){
  return createClient({phone:true,relay,fetcher,render(){},watch:()=>true,raw:async()=>null,execute:async()=>{},snapshot:()=>({style:{}})});
}
test('Android joins through the native HTTPS channel and preserves a leading zero',async()=>{
  const requests=[];
  const client=androidClient(async(id,op,token,body)=>{
    requests.push({id,op,token,body});
    return {status:200,body:JSON.stringify({token:'a'.repeat(64),proof:'0071',expiresIn:180000})};
  },()=>assert.fail('unexpected browser request'));
  await client.invite('01234567');
  assert.equal(client.ui.phase,'confirm');
  assert.equal(client.ui.proof,'0071');
  assert.deepEqual(requests,[{id:1,op:'join',token:'',body:'{"code":"01234567"}'}]);
});
test('Android retries in WebView only before sending the one-time pairing code',async()=>{
  let sends=0;
  const fetcher=async(url,options)=>{
    sends++;
    assert.equal(url,'https://music.ltunblock.online/v1/join');
    assert.equal(options.body,'{"code":"01234567"}');
    return Response.json({token:'a'.repeat(64),proof:'0456',expiresIn:10000});
  };
  const failed=androidClient(async()=>({failure:'timeout',unsent:false}),fetcher);
  await failed.invite('01234567');
  assert.equal(sends,0);assert.match(failed.ui.error,/вовремя/);
  const retry=androidClient(async()=>({failure:'dns',unsent:true}),fetcher);
  await retry.invite('01234567');
  assert.equal(sends,1);assert.equal(retry.ui.proof,'0456');
});
test('Android reports expired codes, TLS and proxy failures separately',async()=>{
  const cases=[
    [{failure:'api',status:404},/Код истёк/],
    [{failure:'gateway',status:526},/526/],
    [{failure:'tls',unsent:true},/сертификат/],
    [{failure:'api',status:429},/Слишком много/],
    [{status:200,body:'<html>not JSON</html>'},/Неожиданный ответ/]
  ];
  for(const [result,expected] of cases){
    const client=androidClient(async()=>result,()=>assert.fail('no retry'));
    await client.invite('01234567');
    assert.equal(client.ui.phase,'idle');assert.match(client.ui.error,expected);
  }
});
test('Android cancels a held poll on closing the remote and keeps the pairing',async()=>{
  const calls=[];
  let watching=true,finish;
  const client=createClient({phone:true,watch:()=>watching,render(){},raw:async(n,op)=>op==='read'?'a'.repeat(64):null,
    relay:async(id,op)=>{
      calls.push([id,op]);
      if(op==='poll')return new Promise(resolve=>{finish=resolve});
      if(op==='cancel')finish({failure:'aborted'});
    }});
  await client.init();
  client.step();
  watching=false;client.step();
  await delay(10);
  assert.deepEqual(calls,[[1,'poll'],[1,'cancel']]);
  assert.equal(client.ui.phase,'paired');
  assert.equal(client.ui.error,'');
});

test('Connect restores an unchanged paused track after a timeout without pairing again', async()=>{
  const polls=[], track={id:'45',title:'Пауза',source:'ym'};
  const client=createClient({phone:true,watch:()=>true,render(){},
    raw:async(n,op)=>{assert.equal(op,'read');return '1'.repeat(64)},
    relay:async(id,op,token,payload)=>{
      assert.equal(op,'poll');
      const body=JSON.parse(payload);
      polls.push(body);
      if(polls.length===2)return {failure:'timeout'};
      return {status:200,body:JSON.stringify({online:true,watching:false,stamp:'same',
        state:body.stamp==='same'?undefined:{track,playing:false}})};
    }});
  await client.init();client.step();
  await until(()=>client.ui.peer);
  client.step();
  await until(()=>client.ui.error);
  assert.equal(client.ui.phase,'paired');
  assert.doesNotMatch(client.ui.error,/код/);
  client.retry();
  await until(()=>client.ui.peer);
  assert.equal(client.ui.peer.track.id,track.id);
  assert.equal(polls[2].stamp,'');
  assert.equal(client.ui.checking,false);
  assert.equal(client.ui.error,'');
});

test('a network change replaces the held poll, never replays commands and ignores late replies',async()=>{
  let finish, polls=0,commands=0;
  const client=createClient({phone:false,watch:()=>true,render(){},
    raw:async()=> '2'.repeat(64),execute:async()=>{commands++},
    fetcher:async(url,{body})=>{
      assert.match(url,/\/poll$/);
      if(++polls===1)return new Promise(resolve=>{finish=resolve});
      assert.equal(JSON.parse(body).stamp,'');
      return Response.json({stamp:'new',online:true,state:{playing:true}});
    }});
  await client.init();client.step();client.resume(true);
  finish(Response.json({stamp:'old',online:false,job:{action:'next'}}));
  await delay(10);client.step();
  await until(()=>client.ui.online);
  assert.equal(polls,2);
  assert.equal(commands,0);
  assert.equal(client.ui.peer.playing,true);
});


test('two paired clients automatically recover both directions through the v1 relay after network loss',async t=>{
  const request=await server(t),received=[];
  let offline=false, saves=0;
  const make=phone=>createClient({
    phone,watch:()=>true,render(){},
    raw:async(n,op)=>{
      if(n==='studio:account'&&op==='save'){saves++;return true}
      if(n==='studio:account'&&op==='clear')assert.fail('lost pairing');
    },
    fetcher:(url,options)=>{
      if(offline&&url.endsWith('/poll'))throw TypeError('network offline');
      return request(url,options);
    },
    execute:async cmd=>received.push([phone,cmd.action]),
    snapshot:()=>({track:{source:'ym',id:phone?'1':'2'},playing:false,currentMs:23000,style:{}})
  });
  const pc=make(false),phone=make(true);
  await Promise.all([pc.init(),phone.init()]);
  const tick=setInterval(()=>{pc.step();phone.step()},30);
  t.after(()=>clearInterval(tick));
  await pc.invite();await phone.invite(pc.ui.code);
  await until(()=>pc.ui.phase==='confirm');
  await pc.approve();
  await until(()=>pc.ui.peer&&phone.ui.peer);
  offline=true;
  await until(()=>pc.ui.error&&phone.ui.error);
  assert.equal(pc.ui.peer,null);
  assert.equal(phone.ui.peer,null);
  offline=false;
  await until(()=>pc.ui.peer&&phone.ui.peer);
  assert.equal(pc.ui.peer.track.id,'1');
  assert.equal(phone.ui.peer.track.id,'2');
  assert.equal(pc.ui.peer.currentMs,23000);
  assert.equal(saves,2);
  await pc.run('next');await phone.run('prev');
  assert.deepEqual(received,[[true,'next'],[false,'prev']]);
});


const library=require('../src/library');
const hour=3600000;
const plays=n=>n?[{ms:n*hour,start:Date.now(),hours:{12:n*hour},title:'Личное',artists:'Автор',skipped:true}]:[];

test('Two PCs and two phones keep independent controls, approvals and additive listening totals',async t=>{
  const fetcher=await server(t),clients=[],calls=[];
  function make(phone,hours,name){
    const session={token:'',reports:[],hours};
    const client=createClient({
      phone,watch:()=>true,render(){},fetcher,
      raw:async(channel,op,data)=>{
        if(channel!=='studio:account')return;
        if(op==='read')return session.token;
        if(op==='save'){session.token=data;return true}
        if(op==='clear')session.token='';
      },
      execute:async({action})=>{calls.push([name,action])},
      snapshot:()=>({track:{source:'ym',id:name,title:name},style:{}}),
      statistics:()=>library.totals(plays(session.hours)),
      received:r=>session.reports=r
    });
    clients.push(client);
    return Object.assign(client,{session,summary:()=>library.combined(plays(session.hours),session.reports)});
  }
  const pc=make(false,2,'PC1'),phone=make(true,5,'PHONE1'),pc2=make(false,0,'PC2'),phone2=make(true,0,'PHONE2');
  await Promise.all(clients.map(c=>c.init()));
  const timer=setInterval(()=>clients.forEach(c=>c.step()),25);
  t.after(()=>clearInterval(timer));
  await pc.invite();await phone.invite(pc.ui.code);
  await until(()=>pc.ui.proof);
  await pc.approve();
  await until(()=>pc.summary().time===7*hour&&phone.summary().time===7*hour);
  const old=pc.session.token;
  await pc.add();await pc.cancelAdd();
  assert.equal(pc.session.token,old);
  assert.equal(pc.ui.phase,'paired');
  async function add(host,guest,n){
    await host.add();
    await guest.invite(host.ui.extra.code);
    await until(()=>host.ui.extra?.proof);
    assert.equal(host.ui.extra.proof,guest.ui.proof);
    assert.equal(guest.session.token,'');
    assert.equal(host.ui.devices.length,n-1);
    await host.approveAdd();
    await until(()=>guest.ui.devices.length===n&&pc.ui.devices.length===n);
  }
  await add(pc,pc2,3);
  await add(phone,phone2,4);
  await until(()=>clients.every(c=>c.ui.devices.length===4&&c.ui.devices.every(d=>d.online)));
  assert.equal(pc.session.token,old);
  assert.equal(new Set(clients.map(c=>c.session.token)).size,4);
  assert.deepEqual(pc.ui.devices.map(d=>d.kind),['pc','phone','pc','phone']);
  assert.ok(pc.ui.devices.every(d=>!('hash' in d)&&!('token' in d)&&!('groupId' in d)));
  await phone2.rename('Карман');
  await until(()=>pc.ui.devices.some(d=>d.name==='Карман'));
  pc.select(pc2.ui.self);phone.select(phone2.ui.self);
  await until(()=>pc.ui.peer?.track?.id==='PC2'&&phone.ui.peer?.track?.id==='PHONE2');
  await pc.run('next');await phone.run('like');
  phone2.select(pc2.ui.self);
  await until(()=>phone2.ui.peer?.track?.id==='PC2');
  await phone2.run('prev');
  assert.deepEqual(calls,[['PC2','next'],['PHONE2','like'],['PC2','prev']]);
  clients.forEach(c=>{c.retry();c.refreshStats()});
  await until(()=>clients.every(c=>c.summary().time===7*hour&&c.session.reports.length===3));
  assert.equal(pc.summary().hours[12],7*hour);
  assert.equal(pc.summary().count,2);
  assert.equal(pc.summary().skips,2);
  phone.session.hours=0;phone.refreshStats();
  await until(()=>clients.every(c=>c.summary().time===2*hour));
  const removed=pc2.ui.self;
  await pc.removeDevice(removed);
  await until(()=>pc2.ui.phase==='idle'&&phone2.ui.devices.length===3);
  assert.equal(pc2.session.token,'');
  await assert.rejects(pc.run('toggle',undefined,removed),/не в сети/);
  assert.equal(calls.length,3);
  assert.equal(pc.ui.phase,'paired');
  assert.equal(pc.session.token,old);
});

test('Daily reports contain only numeric counters, preserve old hours and respect calendar filters',()=>{
  const now=new Date(2026,1,1,12),rows=Array.from({length:42},(_,i)=>({
    start:new Date(2026,1,1-i,12).getTime(),hours:{12:hour},ms:hour,title:'Private',artists:'Secret'
  }));
  const days=IslandProtocol.totals(library.totals(rows,+now));
  assert.equal(days.length,32);
  assert.doesNotMatch(JSON.stringify(days),/Private|Secret/);
  const others=[{id:'p',days}];
  assert.equal(library.combined([],others).time,42*hour);
  assert.equal(library.combined([],others,+new Date(2026,0,26)).time,7*hour);
  assert.throws(()=>IslandProtocol.totals([...days.slice(0,1),days[0]]));
  assert.throws(()=>IslandProtocol.totals([['*',1,1,0,...Array(24).fill(0)]]));
  assert.throws(()=>IslandProtocol.totals([['*',-1,1,0,...Array(24).fill(0)]]));
});

test('Upgrade migrates existing credentials once and preserves per-device totals through restart',
  {skip:Number(process.versions.node.split('.')[0])<24},t=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'music-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'relay.sqlite');
  const db=new (require('node:sqlite').DatabaseSync)(file);
  db.exec("CREATE TABLE pairs(pc TEXT PRIMARY KEY,phone TEXT UNIQUE NOT NULL); INSERT INTO pairs VALUES('abc','def'),('ghi','jkl')");
  db.close();
  let store=sqlite(file);
  const a=store.find('abc'),b=store.find('def');
  assert.equal(a.groupId,b.groupId);
  assert.notEqual(a.groupId,store.find('jkl').groupId);
  assert.throws(()=>store.remove(a,store.find('ghi').id));
  const days=library.totals(plays(5));
  assert.ok(store.save(b,days));
  assert.ok(!store.save(b,days));
  store.close();store=sqlite(file);
  assert.equal(store.list(a.groupId).length,2);
  assert.equal(store.find('abc').id,a.id);
  assert.deepEqual(store.others(a),[{id:b.id,days}]);
  assert.deepEqual(store.others(b),[]);
  assert.deepEqual(store.others(store.find('ghi')),[]);
  store.remove(a,b.id);store.close();
  store=sqlite(file);
  assert.equal(store.find('abc'),undefined);
  assert.equal(store.find('def'),undefined);
  store.close();
});
