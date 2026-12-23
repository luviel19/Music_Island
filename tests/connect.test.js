'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {once}=require('node:events');
const {createRelay,sqlite}=require('../server/relay');
global.IslandProtocol=require('../src/connect-protocol');
const createClient=require('../src/connect-client');
async function server(t,ttl){
  let pair=null;
  const store=Number(process.versions.node.split('.')[0])>=24?sqlite(':memory:'):{
    add:p=>{pair={pc:p.pc,phone:p.phone}},remove:()=>{pair=null},
    find:id=>[pair?.pc,pair?.phone].includes(id)?pair:null
  };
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
      },render(){},execute:async cmd=>shared.push([phone,cmd]),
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
