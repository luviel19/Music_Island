// Run from the repository root with Node 24 and Playwright installed.
// Three real renderer pages, local Connect and a silent WAV instead of a paid catalogue.
'use strict';
const {chromium}=require('playwright');
const {createRelay,sqlite}=require('../server/relay');
const {once}=require('node:events');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const out='dist/listening-ui';
fs.mkdirSync(out,{recursive:true});
const errors=[];
function setup(phone){
  localStorage.setItem('music-island:welcome-v1','1');
  // PCM mono, 8 kHz, 120 seconds.
  const length=8000*120,bytes=new Uint8Array(length+44),view=new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF    WAVEfmt '));
  bytes.set(new TextEncoder().encode('data'),36);
  for(const [offset,n] of [[4,length+36],[16,16],[24,8000],[28,8000],[40,length]])view.setUint32(offset,n,true);
  for(const [offset,n] of [[20,1],[22,1],[32,1],[34,8]])view.setUint16(offset,n,true);
  bytes.fill(128,44);
  const wav=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
  const tracks=['Город засыпает','Ветер с моря','Огни'].map((title,i)=>({title,artists:'Север',id:String(i+1),durationMs:120000,available:true}));
  const settings={source:'ym',mode:'wave',alwaysOnTop:true,hoverExpand:true,backdrop:'cover',motion:true};
  const invoke=async(n,...args)=>{
    if(n==='studio:relay')return {ok:true,data:await window.mockPost(...args)};
    if(n==='settings:set')Object.assign(settings,args[0]);
    const data={'settings:get':settings,'settings:set':settings,'ym:status':{authed:true},
      'ym:wave':{tracks,batchId:'test'},'ym:favIds':[],'ym:url':wav,'ym:similar':[],
      'ym:tracks':n==='ym:tracks'?tracks.filter(t=>args[0].includes(t.id)):[],
      'lastfm:status':{user:null},'studio:discordAvailable':true,'lyrics:get':{synced:false,lines:[]}}[n];
    return {ok:true,data};
  };
  if(phone){
    window.__z0=screen.width/460;
    window.Android={postMessage:s=>{
      const m=JSON.parse(s);
      if(m.t==='i')invoke(m.n,...m.a).then(r=>window.__nr(m.id,JSON.stringify(r)));
    }};
  }else window.electronBridge={invoke,send(){},on(){}};
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required']});
  const relay=createRelay({store:sqlite(':memory:'),hold:800});
  relay.listen(0,'127.0.0.1');await once(relay,'listening');
  const base='http://127.0.0.1:'+relay.address().port+'/v1/';
  async function post(id,op,token,body){
    if(op==='cancel')return;
    if(!/^room[a-z]+$/.test(op))throw Error('unexpected operation');
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const resp=await fetch(base+op,{method:'POST',headers,body});
    return {status:resp.status,body:await resp.text()};
  }
  async function pageFor(width,name){
    const phone=width<500;
    const page=await browser.newPage({viewport:{width,height:phone?780:518},hasTouch:phone,isMobile:phone});
    page.setDefaultTimeout(9500);
    page.on('pageerror',err=>errors.push(String(err)));
    await page.route(/^https?:/,async route=>{
      const req=route.request();
      if(!req.url().startsWith('https://music.ltunblock.online/v1/'))return route.abort();
      const r=await post(0,req.url().split('/').pop(),req.headers().authorization?.slice(7),req.postData());
      await route.fulfill({...r,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'}}).catch(()=>{});
    });
    await page.exposeFunction('mockPost',post);
    const bridge=phone?['bridge','blobaudio'].map(n=>fs.readFileSync('android/app/src/main/res/raw/'+n+'.js','utf8')).join('\n'):'';
    await page.addInitScript({content:'('+setup+')('+phone+');\n'+bridge});
    await page.goto(pathToFileURL(path.resolve('src/index.html')).href);
    await page.waitForFunction(()=>window.MI&&window.ListeningUI&&T.track);
    await page.evaluate(()=>{S.over=true;MI.command('studio','room')});
    await page.locator('.room-name').fill(name);
    return page;
  }
  async function shot(page,name){
    await page.waitForTimeout(380);
    const bad=await page.evaluate(()=>[...document.querySelectorAll('.pane,.studio-tabs,.room-member,.room-enter,.room-code,.room-controls,.room-now,.room-pending')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(bad,[]);
    await page.locator('#island').screenshot({omitBackground:true,path:out+'/'+name+'.png'});
  }
  try{
    const [pc,a,b]=await Promise.all([pageFor(560,'Андрей'),pageFor(360,'Лера'),pageFor(320,'Костя')]);
    await shot(a,'welcome');
    await pc.evaluate(()=>P.toggle());
    await pc.waitForFunction(()=>T.playing);
    await pc.evaluate(()=>P.seek(31000));
    await pc.locator('.room-create').click();
    const code=(await pc.locator('.room-code strong').innerText()).replace(/ /g,'');
    for(const guest of [a,b]){
      await guest.locator('.room-enter input').fill(code);
      await guest.locator('.room-join').click();
      await guest.waitForFunction(()=>T.playing&&P.positionMs()>30000);
    }
    await pc.waitForFunction(()=>document.querySelectorAll('.room-pass').length===2);
    await shot(pc,'leader');await shot(b,'guest');
    await pc.locator('.room-action').nth(1).click();
    for(const guest of [a,b])await guest.waitForFunction(()=>!T.playing);
    await pc.locator('.room-action').nth(1).click();
    await b.waitForFunction(()=>T.playing);
    await pc.locator('.room-action').nth(2).click();
    for(const guest of [a,b])await guest.waitForFunction(()=>T.track.id==='2'&&T.playing);
    await b.getByText('Пауза у меня').click();
    await b.waitForFunction(()=>!T.playing);
    assert.ok(await pc.evaluate(()=>T.playing));
    await pc.locator('.room-pass').first().click();
    await a.locator('.room-accept').waitFor();
    await shot(a,'offer');
    await a.locator('.room-accept').click();
    await a.locator('.room-code strong').waitFor();
    assert.equal((await a.locator('.room-code strong').innerText()).replace(/ /g,''),code);
    await pc.locator('.room-code').waitFor({state:'detached'});
    await shot(a,'new-leader');
    assert.equal(await b.evaluate(()=>T.playing),false);
    await b.getByText('Слушать снова').click();
    await b.waitForFunction(()=>T.playing);
    await a.locator('.room-action').nth(1).click();
    await pc.waitForFunction(()=>!T.playing);
    await b.waitForFunction(()=>!T.playing);
    await a.getByText('Завершить комнату').click();
    await a.getByText('Закрыть для всех').click();
    for(const guest of [pc,b])await guest.locator('.room-create').waitFor();
    assert.deepEqual(errors,[]);
    console.log('Room, timing, playback, transfer and end checked');
  }catch(err){
    for(const ctx of browser.contexts())for(const p of ctx.pages())console.error(await p.evaluate(()=>[document.querySelector('#studio')?.innerText?.replace(/\d{3} \d{3}/,'***'),T?.playing,T?.track?.id,P?.positionMs?.()]).catch(()=>null));
    console.error(errors);throw err;
  }finally{await browser.close();relay.close();relay.closeAllConnections()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
