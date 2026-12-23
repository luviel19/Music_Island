'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const library=require('../src/library');
const {command,lan,create}=require('../desktop/connect');

test('History excludes paused time, marks skips and contains no stream credentials',()=>{
  let json;
  const store={getItem:()=>json,setItem:(key,data)=>{json=data}};
  const h=library.create(store),a={title:'a',id:10,artists:'test',durationMs:50000,cover:'secret',token:'secret'};
  const now=new Date(2026,1,1,10,5).getTime();
  h.update('ym',a,true,0,now);
  h.update('ym',a,false,3000,now+3000);
  h.update('ym',a,true,3000,now+8000);
  h.skip(now+9800);h.update('ym',{...a,id:11,title:'b'},true,0,now+10000);
  h.save();
  assert.ok(!json.includes('secret'));
  const r=library.stats(library.create(store).all());
  assert.equal(r.time,5000);assert.equal(r.skips,1);assert.equal(r.hours[10],5000);
  assert.deepEqual(r.artists,[['test',5000]]);
  h.clear();assert.deepEqual(library.create(store).all(),[]);
});
test('Queue preserves the playing song and edits only upcoming tracks',()=>{
  const q={base:1,idx:1,queue:[0,1,2,3].map(id=>({id}))};
  const api=library.queue(q,()=>{});
  assert.equal(api.move(0,2),false);assert.equal(api.move(1,2),true);
  assert.deepEqual(api.items().map(t=>t.id),[1,3,2]);
  assert.ok(api.insert({id:2}));assert.deepEqual(api.items().map(t=>t.id),[1,2,3]);
});
test('Connect accepts only local IPv4, allowlisted commands and minimal track data',()=>{
  assert.equal(lan('172.16.0.2'),true);assert.equal(lan('172.32.0.2'),false);assert.equal(lan('10.5.7.8'),true);
  assert.equal(lan('127.0.0.1'),false);
  assert.throws(()=>command({action:'settings:set'}));
  const data={id:'123',source:'ym',title:'a',token:'hello'};
  assert.equal(command({action:'insert',data}).data.token,undefined);
  assert.equal(command({action:'volume',data:100}).data,1);
});
test('Local Connect completes TLS, issues single-use pairing, and requires a session for actions',{skip:process.platform!=='win32'||!require('fs').existsSync('bin/AudioWatch.exe')},async()=>{
  const address='127.0.0.1';
  const actions=[];
  const server=create(require('path').resolve('bin/AudioWatch.exe'),async msg=>{actions.push(msg);return 'ok'},()=>[{ip:address}]);
  try{
    const status=await server.start(address);
    const params=new URL(status.qr.url).searchParams;
    assert.ok(status.qr.cells.length>25);
    const tls=require('node:tls'),https=require('node:https'),crypto=require('node:crypto');
    const {once}=require('node:events');
    const port=Number(params.get('port'));
    const socket=tls.connect({host:address,port,rejectUnauthorized:false});
    await once(socket,'secureConnect');
    const raw=socket.getPeerCertificate().raw;
    socket.end();
    assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),params.get('pin'));
    const ca=new crypto.X509Certificate(raw).toString();
    const post=(path,data,token)=>new Promise((resolve,reject)=>{
      const req=https.request({hostname:address,port,path,method:'POST',agent:false,ca,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}},r=>{
        let text='';r.on('data',d=>text+=d);r.on('end',()=>resolve({status:r.statusCode,...JSON.parse(text)}));
      });req.on('error',reject);req.end(JSON.stringify(data));
    });
    const code=params.get('code');
    assert.equal((await post('/state',{})).status,403);
    const auth=await post('/pair',{code});assert.equal(auth.status,200);assert.ok(auth.token);
    assert.equal((await post('/pair',{code})).status,403);assert.equal(server.status().qr,null);
    server.update({playing:true});assert.ok((await post('/state',{},auth.token)).playing);
    assert.equal((await post('/action',{action:'next'},auth.token)).result,'ok');
    assert.deepEqual(actions,[{action:'next'}]);
    assert.ok((await post('/publish',{data:{playing:true}},auth.token)).ok);
    assert.ok(server.status().peer.state.playing);
    const done=server.ask({action:'next'});
    const {job}=await post('/pulse',{data:{}},auth.token);
    assert.equal(job.action,'next');
    await post('/answer',{data:{id:job.id,result:'ok'}},auth.token);
    assert.equal(await done,'ok');
    global.IslandProtocol=require('../src/connect-protocol');
    const createClient=require('../src/connect-client');
    let watching=true;
    const commands=[];
    const client=createClient({
      phone:true,watch:()=>watching,render(){},
      raw:async(name,msg)=>{
        if(name==='studio:account')return null;
        if(msg.action==='info')return {saved:true,duplex:auth.duplex};
        if(msg.action==='forget')return {};
        const route=['publish','pulse','answer','observe'].includes(msg.action)?msg.action:'action';
        return post('/'+route,msg,auth.token);
      },
      execute:async msg=>commands.push(msg),
      snapshot:()=>({track:{source:'media',id:'phone',title:'Phone'},style:{}})
    });
    await client.init();
    const until=async fn=>{
      for(let attempt=0;attempt<80;attempt++){
        if(fn())return;
        await new Promise(resolve=>setTimeout(resolve,35));
      }
      assert.fail('timeout '+fn);
    };
    server.status(true);
    server.update({track:{source:'ym',id:'pc',title:'Computer'}});
    const interval=setInterval(()=>client.step(),30);
    try{
      await until(()=>client.ui.peer?.track?.id==='pc'&&server.status().peer.state?.track?.id==='phone');
      await client.run('prev');
      assert.equal(actions.at(-1).action,'prev');
      assert.equal(await server.ask({action:'toggle'}),'ok');
      assert.deepEqual(commands,[{action:'toggle'}]);
      watching=false;
      await until(()=>!server.status().peer.watching);
      server.status(false);
      await until(()=>!client.observing());
      assert.equal(await server.ask({action:'next'}),'ok');
      assert.equal(commands.at(-1).action,'next');
    }finally{
      clearInterval(interval);await client.forget(true);
    }
  }finally{server.stop()}
});