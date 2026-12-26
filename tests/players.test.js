'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const { sanitizePatch, INVOKE } = require('../security');

function loadProvider(file, android = false) {
  const sources = [], store = new Map(), players = [];
  class Audio {
    constructor() { players.push(this); }
    play() { this.onplaying(); return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute(k) { delete this[k]; }
    load() {}
  }
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../src/providers',file+'.js'),'utf8'), {
    window: { Android: android }, Providers: { register:p=>sources.push(p) },
    Audio, localStorage: {getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    T: { volume:0.3 }, setTimeout, clearTimeout
  });
  return { sources, players, store };
}

test('Windows registers both web players, Android keeps system playback, radio needs no IPC',()=>{
  const front = loadProvider('web').sources;
  assert.deepEqual(front.map(p=>p.id),['apple','deezer']);
  assert.deepEqual(loadProvider('web',true).sources,[]);
  const providers = require('../providers')({});
  for (const id of ['apple','deezer','radio']) {
    assert.equal(sanitizePatch({source:id},providers.map(p=>p.id)).source,id);
    const {handlers} = providers.find(p=>p.id===id);
    for(const action of Object.keys(handlers)) assert.ok(INVOKE.test(id+':'+action));
    for(const action of ['queue','queuePlay','nav','diag']) assert.equal(handlers[action],undefined);
  }
  assert.equal(INVOKE.test('radio:open'),false);
});

test('Radio switches streams, ignores stale errors and never accepts arbitrary URLs',()=>{
  const {sources:[radio],players,store}=loadProvider('radio',true);
  let current, queue, playing;
  const h={setPlaying:on=>playing=on,setTrack:t=>current=t,setQueue:list=>queue=list,
    setProgress(){},setLiked(){},flash(){}};
  radio.start(h);
  assert.equal(queue.length,10);
  assert.equal(players.length,0);
  assert.equal(radio.caps.seek,false);
  radio.open(h,{id:'https://example.com/stream'});
  assert.equal(players.length,0);
  radio.toggle();
  const first=players[0];
  assert.ok(playing);
  assert.equal(first.volume,.3);
  first.onerror();
  assert.notEqual(players[1].src,first.src);
  assert.ok(players[1].src.startsWith('https://stream-dc1.radioparadise.com/'));
  const rock=radio.search(h,'русский рок')[0];
  radio.open(h,{...rock,url:'https://example.com/stream'});
  assert.equal(players[2].src,'https://nashe1.hostingradio.ru/nashe-128.mp3');
  first.onerror();
  assert.equal(players.length,3);
  assert.equal(current.id,rock.id);
  radio.like(true);
  assert.equal(queue[0].id,current.id);
  assert.equal(store.get('radio:station'),rock.id);
  assert.ok([...store.values()].every(s=>!s.includes('https:')));
  radio.pause();
  assert.equal(playing,false);
  assert.equal(players[2].paused,true);
  assert.equal(players[2].src,undefined);
});

test('Closing a web source during startup prevents a late panel or polling loop',async()=>{
  for(const p of loadProvider('web').sources){
    const calls=[];
    let resolve;
    const h={raw:async(n)=>{
      calls.push(n);
      if(n===p.id+':state') return new Promise(r=>resolve=r);
    },setTrack(){}};
    const pending=p.start(h);
    await new Promise(r=>setImmediate(r));
    p.stop();
    resolve({proc:'ready'});
    await pending;
    assert.deepEqual(calls,[p.id+':start',p.id+':state',p.id+':stop','media:stop']);
  }
});
