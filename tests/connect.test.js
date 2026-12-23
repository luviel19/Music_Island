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
