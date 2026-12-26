// Exercise the shared renderer and Android bridge with local audio. This measures
// scheduled work, not temperature or battery drain on a physical Android device.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const root=process.argv[2]||'.';
const baseline=root!=='.';
function setup(){
  localStorage.setItem('music-island:welcome-v1','1');
  window.__z0=screen.width/460;
  const counts=window.counts={raf:0,eq:0,grid:0,wave:0,cells:0,layoutReads:0,fft:0};
  const repeat=setInterval.bind(window),clearRepeat=clearInterval.bind(window);
  const timers=new Map();
  window.shortTimers=()=>[...timers.values()].filter(ms=>ms<60000).sort((a,b)=>a-b);
  window.setInterval=(cb,ms,...args)=>{
    const id=repeat(cb,ms,...args);
    timers.set(id,ms);
    return id;
  };
  window.clearInterval=id=>{timers.delete(id);clearRepeat(id)};
  const frame=requestAnimationFrame.bind(window);
  window.requestAnimationFrame=fn=>frame(ts=>{counts.raf++;fn(ts)});
  const proto=CanvasRenderingContext2D.prototype;
  const clear=proto.clearRect,fill=proto.fillRect;
  proto.clearRect=function(...a){
    const id=this.canvas.id;
    if(id==='eq'||id==='wave')counts[id]++;
    if(id==='bgeq'&&a[2]===this.canvas.width)counts.grid++;
    return clear.apply(this,a);
  };
  proto.fillRect=function(...a){if(this.canvas.id==='bgeq')counts.cells++;return fill.apply(this,a)};
  const fft=AnalyserNode.prototype.getByteFrequencyData;
  AnalyserNode.prototype.getByteFrequencyData=function(...a){counts.fft++;return fft.apply(this,a)};
  const width=Object.getOwnPropertyDescriptor(Element.prototype,'scrollWidth');
  Object.defineProperty(Element.prototype,'scrollWidth',{...width,get(){
    if(['cTitle','title','artist'].includes(this.id))counts.layoutReads++;
    return width.get.call(this);
  }});
  window.audioContexts=[];
  const Original=window.AudioContext;
  window.AudioContext=class extends Original{constructor(...a){super(...a);audioContexts.push(this)}};
  const len=8000*110,wav=new Uint8Array(len+44),view=new DataView(wav.buffer);
  wav.set(new TextEncoder().encode('RIFF    WAVEfmt '));
  wav.set(new TextEncoder().encode('data'),36);
  for(const [offset,n] of [[4,len+36],[16,16],[24,8000],[28,8000],[40,len]])view.setUint32(offset,n,true);
  for(const [offset,n] of [[20,1],[22,1],[32,1],[34,8]])view.setUint16(offset,n,true);
  for(let i=44;i<wav.length;i++)wav[i]=128+Math.round(30*Math.sin(i*.09));
  const audio=window.testWav=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
  const settings={source:'ym',mode:'wave',motion:true,pulse:true,backdrop:'cover'};
  const tracks=['Лето','Волна'].map((title,i)=>({title,artists:'Юг',id:String(i+1),durationMs:110000,available:true}));
  window.Android={postMessage:s=>{
    const m=JSON.parse(s);
    if(m.t!=='i')return;
    if(m.n==='settings:set')Object.assign(settings,m.a[0]);
    const data={'settings:get':settings,'settings:set':settings,'ym:status':{authed:true},
      'ym:wave':{tracks,batchId:'test'},'ym:favIds':[],'ym:url':audio,'ym:similar':[],
      'lastfm:status':{user:null},'studio:discordAvailable':true,
      'lyrics:get':{synced:true,lines:[{t:0,s:'Есть музыка'},{t:100000,s:'Финал'}]}}[m.n];
    queueMicrotask(()=>window.__nr(m.id,JSON.stringify({ok:true,data})));
  }};
}
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  const page=await browser.newPage({viewport:{width:392,height:850},deviceScaleFactor:2.75,isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',err=>errors.push(String(err)));
  await page.route(/^https?:/,r=>r.abort());
  const bridge=['bridge','blobaudio'].map(n=>fs.readFileSync(path.join(root,'android/app/src/main/res/raw/'+n+'.js'),'utf8')).join('\n');
  // Keep the Android preloader but route service calls to the local catalogue.
  const local=fs.readFileSync(path.join(root,'android/app/src/main/res/raw/local.js'),'utf8');
  await page.addInitScript({content:'('+setup+')();\n'+bridge+
    '\nvar fakeInvoke=electronBridge.invoke;\n'+local+'\nelectronBridge.invoke=fakeInvoke;'});
  await page.goto(pathToFileURL(path.resolve(root,'src/index.html')).href);
  await page.waitForFunction(()=>window.MI&&T.track);
  const measure=async(label,wait=700)=>{
    await page.waitForTimeout(wait);
    await page.evaluate(()=>{for(const k in counts)counts[k]=0;window.began=performance.now()});
    await page.waitForTimeout(2100);
    const out=await page.evaluate(()=>{
      const seconds=(performance.now()-window.began)/1000;
      const rates=Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,Math.round(v*10/seconds)/10]));
      return {...rates,context:audioContexts[0]?.state,state:island.dataset.state,timers:shortTimers()};
    });
    console.log(label,JSON.stringify(out));
    return out;
  };
  await page.evaluate(()=>{S.over=true;setOpen(false);return P.toggle()});
  await page.waitForFunction(()=>T.playing&&P.positionMs()>100);
  const compact=await measure('compact',1200);
  await page.evaluate(()=>setOpen(true));
  const expanded=await measure('expanded');
  await page.evaluate(()=>{setOpen(false);P.pause()});
  await page.waitForFunction(()=>!T.playing);
  const paused=await measure('paused',2300);
  await page.evaluate(()=>P.toggle());
  await page.waitForFunction(()=>T.playing&&audioContexts[0].state==='running');
  await page.evaluate(()=>MI.command('drawing','off'));
  const start=await page.evaluate(()=>P.positionMs());
  const asleep=await measure('screen off',120);
  assert.ok(await page.evaluate(()=>P.positionMs())>start+1100);
  assert.equal(asleep.raf,0);
  await page.evaluate(()=>MI.command('drawing','on'));
  if(!baseline){
    assert.ok(compact.eq>1&&compact.eq<=17&&compact.raf<=19);
    assert.ok(expanded.grid>1&&expanded.grid<=27&&expanded.wave>0);
    assert.ok(expanded.cells<1500);
    assert.equal(paused.raf,0);
    assert.equal(paused.context,'suspended');
    assert.deepEqual(paused.timers,[]);
    assert.deepEqual(compact.timers,[1000,2000]);
    assert.deepEqual(asleep.timers,[1000,2000]);
    assert.equal(compact.layoutReads,0);
    await page.evaluate(()=>window.__ne('cmd',JSON.stringify(['energy:save'])));
    const eco=await measure('power save');
    assert.ok(eco.eq>0&&eco.eq<11);
    await page.evaluate(()=>setOpen(true));
    const expandedEco=await measure('expanded power save');
    assert.ok(expandedEco.grid>0&&expandedEco.grid<=14);
    await page.evaluate(()=>{MI.command('energy','normal');MI.open('player')});
    const setting=page.getByRole('button',{name:'Экономия заряда',exact:true});
    await setting.click();
    await page.evaluate(()=>{MI.command('energy','save');MI.command('energy','normal')});
    assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('energy-saving')&&
      JSON.parse(localStorage.getItem('island:style')).savePower&&!('savePower' in MI.prefs())));
    await setting.click();
    assert.ok(await page.evaluate(()=>!document.documentElement.classList.contains('energy-saving')));
    await page.evaluate(()=>{setOpen(false);host.setTrack({...T.track,title:'Очень длинное название песни, которое не помещается на экране'})});
    await page.waitForFunction(()=>document.querySelector('#cTitle').scrollLeft>0);
    await page.evaluate(()=>{setOpen(true);P.next()});
    await page.waitForFunction(()=>T.playing&&T.track.id==='2');
    await page.evaluate(()=>AudioFx.set({on:true,bands:[2,-2]}));
    await page.waitForFunction(()=>AudioFx.spectrum(new Float32Array(20))?.some(n=>n>0));
    await page.evaluate(()=>{AudioFx.set({on:false});return audioContexts[0].suspend()});
    await page.waitForFunction(()=>audioContexts[0].state==='running'&&AudioFx.spectrum(new Float32Array(20))?.some(n=>n>0));
    // Simulate overlapping tracks, then release the last source.
    await page.evaluate(async()=>{
      window.incoming=new Audio();
      AudioFx.attach(incoming);
      incoming.src=testWav;
      await incoming.play();
      P.pause();
    });
    await page.waitForFunction(()=>!T.playing&&incoming.currentTime>1.6);
    assert.equal(await page.evaluate(()=>audioContexts[0].state),'running');
    await page.evaluate(()=>{incoming.pause();MI.immersive({sing:true})});
    await page.waitForFunction(()=>audioContexts[0].state==='suspended');
    const stage=await measure('paused karaoke');
    assert.equal(stage.raf,0);
    assert.deepEqual(stage.timers,[]);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
