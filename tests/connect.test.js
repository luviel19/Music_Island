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

