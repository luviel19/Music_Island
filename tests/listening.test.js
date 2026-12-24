'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {once}=require('node:events');
const {createRelay}=require('../server/relay');
const {listeningRooms}=require('../server/listening');
global.IslandProtocol=require('../src/connect-protocol');
const createClient=require('../src/connect-client');
const createSession=require('../src/listening');

const song=(id='101',currentMs=20000,playing=true)=>({
  track:{source:'ym',id,title:'Песня '+id,artists:'Тест',durationMs:210000},currentMs,playing});
const rejects=(op,status)=>assert.rejects(op,e=>e.status===status);
async function until(fn){
  for(let i=0;i<200;i++){if(fn())return;await delay(25)}
  assert.fail('timeout '+fn);
}
test('Only public track data is shared. A room cannot be used as a remote or joined by device ID',async t=>{
  const relay=createRelay({store:{find(){return null}},hold:70});
  relay.listen(0,'127.0.0.1');await once(relay,'listening');
  t.after(()=>{relay.close();relay.closeAllConnections()});
  const base='http://127.0.0.1:'+relay.address().port+'/v1/';
  const api=async(op,body={},token)=>{
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const r=await fetch(base+op,{method:'POST',headers,body:JSON.stringify(body)});
    return {status:r.status,...await r.json()};
  };
  const state=song();state.track.url='never';state.track.cookie='never';state.days=['never'];state.playlist='never';
  const h=await api('roomcreate',{state,name:'Alex'});
  assert.match(h.code,/^\d{6}$/);assert.equal(h.status,200);
  assert.equal((await api('roomjoin',{code:h.self})).status,404);
  assert.equal((await api('roomjoin',{code:'12345678'})).status,404);
  const a=await api('roomjoin',{code:h.code,name:'Alex'}),b=await api('roomjoin',{code:h.code,name:'Ben'});
  assert.equal(b.people.length,3);assert.equal(a.code,undefined);
  assert.deepEqual(b.people.map(m=>m.name),['Alex','Alex 2','Ben']);
  assert.ok(!JSON.stringify(b).includes('never'));
  assert.ok(!JSON.stringify(b).includes(h.token));assert.ok(!JSON.stringify(b).includes(a.token));
  assert.equal((await api('run',{action:'next'},a.token)).status,401);
  assert.equal((await api('roomsync',{},a.self)).status,401);
  assert.equal((await api('roomsync',{state,epoch:1,seq:1},a.token)).status,403);
  const pending=api('roomsync',{revision:b.revision},b.token);
  const pause=await api('roomsync',{state:song('101',34567,false),epoch:1,seq:1},h.token);
  assert.deepEqual((await pending).state,pause.state);
  assert.equal((await api('roomsync',{state,epoch:1,seq:1},h.token)).status,409);
  assert.equal((await api('roomleave',{epoch:1},h.token)).status,200);
  assert.equal((await api('roomsync',{},a.token)).status,401);
  assert.equal((await api('roomjoin',{code:h.code})).status,404);
});
test('A handoff needs the selected listener’s consent, preserves the clock and invalidates old writes',async()=>{
  let now=1000;
  const {handle}=listeningRooms({now:()=>now});
  const h=await handle('roomcreate',{state:song()}),a=await handle('roomjoin',{code:h.code}),b=await handle('roomjoin',{code:h.code});
  const propose=()=>handle('roomoffer',{target:a.self,epoch:1},h.token);
  await rejects(handle('roomoffer',{target:b.self,epoch:1},a.token),403);
  const offer=(await propose()).offer.id;
  await rejects(handle('roomanswer',{offer,accept:true},b.token),409);
  assert.equal((await handle('roomanswer',{offer,accept:false},a.token)).leader,h.self);
  const next=(await propose()).offer.id;
  await rejects(handle('roomanswer',{offer,accept:true},a.token),409);
  now+=1900;
  const lead=await handle('roomanswer',{offer:next,accept:true},a.token);
  assert.equal(lead.epoch,2);assert.equal(lead.leader,a.self);
  assert.equal(lead.state.currentMs,21900);assert.equal(lead.code,h.code);
  await rejects(handle('roomsync',{state:song('102'),epoch:1,seq:3},h.token),403);
  await rejects(handle('roomleave',{epoch:1},h.token),409);
  await rejects(handle('roomoffer',{epoch:1,target:b.self},h.token),403);
  await handle('roomsync',{epoch:2,seq:1,state:song('333',2000,false)},a.token);
  now+=2000;
  const view=await handle('roomsync',{},h.token);
  assert.equal(view.state.currentMs,2000);assert.equal(view.state.track.id,'333');
  assert.equal(view.people.length,3);assert.equal(view.code,undefined);
  await handle('roomleave',{epoch:2},h.token);
  assert.equal((await handle('roomsync',{},b.token)).people.length,2);
});
test('Rooms expire without the host, remove stale offers and cap participants',async()=>{
  let now=0;
  const {handle,expire}=listeningRooms({now:()=>now});
  const h=await handle('roomcreate',{}),a=await handle('roomjoin',{code:h.code});
  for(let i=0;i<10;i++)await handle('roomjoin',{code:h.code});
  await rejects(handle('roomjoin',{code:h.code}),409);
  const {offer}=await handle('roomoffer',{target:a.self,epoch:1},h.token);
  now=31000;expire();
  await rejects(handle('roomanswer',{accept:true,offer:offer.id},a.token),409);
  assert.equal((await handle('roomsync',{},a.token)).offer,null);
  now=46000;expire();
  await rejects(handle('roomsync',{},a.token),401);
  await rejects(handle('roomjoin',{code:h.code}),404);
});
test('The listening protocol filters sources, catalogue IDs and payloads',()=>{
  const sanitize=IslandProtocol.listeningState;
  for(const [source,id] of [['media','55'],['sp','s'],['ym','abc'],['sc','http'],['yt','short']])
    assert.throws(()=>sanitize({track:{source,id,title:'unsupported'}}));
  for(const [source,id] of [['yt','abcdefghijk'],['ym','302'],['sc','100']])
    assert.deepEqual(sanitize({playing:true,track:{source,id,title:'test',durationMs:4000,secret:'never'},currentMs:6000}),
      {playing:true,track:{source,id,title:'test',durationMs:4000,artists:''},currentMs:4000});
});
test('A PC and two phone clients follow track changes, seeks and pauses, transfer leadership and keep their original pairing',async t=>{
  const relay=createRelay({store:{},hold:180});
  relay.listen(0,'127.0.0.1');await once(relay,'listening');
  const clients=[];
  const timer=setInterval(()=>clients.forEach(c=>c.session.step()),30);
  t.after(()=>{clearInterval(timer);relay.close();relay.closeAllConnections()});
  function client(phone){
    const player={
      state:{track:null,currentMs:0,playing:false},
      read(){return structuredClone(this.state)},
      async open(track,valid){await delay(25);if(valid())this.state={track,currentMs:0,playing:true}},
      ready(){},seek(ms){this.state.currentMs=ms},pause(){this.state.playing=false},resume(){this.state.playing=true}
    };
    const seen=[];
    async function fetcher(url,opts){
      assert.ok(!JSON.stringify(opts).includes('b'.repeat(64)));
      seen.push(new URL(url).pathname);
      return fetch('http://127.0.0.1:'+relay.address().port+new URL(url).pathname,opts);
    }
    const raw=async(n,op)=>{assert.notEqual(op,'save');assert.notEqual(op,'clear');return op==='read'?'b'.repeat(64):null};
    const transport=async(id,op,token,body)=>{
      if(op==='cancel')return;
      const r=await fetcher('https://example.invalid/v1/'+op,{method:'POST',body,headers:{
        'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}});
      return {status:r.status,body:await r.text()};
    };
    const link=createClient({phone,fetcher,raw,relay:transport,render(){},watch:()=>false});
    const session=createSession({player,api:link.roomApi});
    const c={session,player,link,seen};clients.push(c);return c;
  }
  const h=client(false),a=client(true),b=client(true);
  await Promise.all(clients.map(c=>c.link.init()));
  h.player.state=song();
  await h.session.start('Ведущий');
  const code=h.session.ui.room.code;
  await a.session.start('Аня',code);await b.session.start('Борис',code);
  await until(()=>a.player.state.currentMs>=20000&&b.player.state.currentMs>=20000);
  h.player.state=song('101',74000,false);
  await until(()=>!a.player.state.playing&&!b.player.state.playing&&b.player.state.currentMs===74000);
  h.player.state=song('101',8000,true);
  await until(()=>a.player.state.playing&&b.player.state.playing&&b.player.state.currentMs<9000);
  b.session.suspend();h.player.state=song('102',44000);
  await until(()=>a.player.state.track?.id==='102'&&a.player.state.currentMs>=44000);
  assert.equal(b.player.state.playing,false);
  b.session.listen();await until(()=>b.player.state.track?.id==='102');
  b.session.suspend();
  await h.session.offer(a.session.ui.room.self);
  await until(()=>a.session.ui.room.offer);
  await a.session.answer(true);
  await until(()=>!h.session.leading()&&a.session.leading());
  a.player.state=song('103',51000);
  await until(()=>h.player.state.track?.id==='103'&&b.session.ui.room.state.track.id==='103');
  assert.equal(b.player.state.playing,false);
  assert.equal(b.session.paused(),true);
  b.session.listen();
  await until(()=>b.player.state.track?.id==='103');
  await a.session.leave();
  await until(()=>!h.session.ui.room&&!b.session.ui.room);
  assert.equal(h.player.state.playing,false);
  for(const c of clients){assert.equal(c.link.ui.saved,true);assert.ok(c.seen.every(path=>path.startsWith('/v1/room')))}
});
