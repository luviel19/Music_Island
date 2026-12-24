'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {createDiscord} = require('../desktop/discord');
const protocol = require('../src/connect-protocol');
const Discord = require('../src/discord');

const song = {
  source:'ym',id:'204',title:'Лунная станция', artists:'Океан',
  cover:'https://avatars.yandex.net/get-music-content/123/artist/400x400',
  durationMs:220000,currentMs:20000
};
const now = 1761000000000;
const icons = 'https://luviel19.github.io/Music_Island/discord/';
function packet(object,op=1) {
  const b=Buffer.from(JSON.stringify(object));
  const header=Buffer.alloc(8);
  header.writeUInt32LE(op);header.writeUInt32LE(b.length,4);
  return Buffer.concat([header,b]);
}
function mock() {
  const sockets=[],messages=[],statuses=[],timers=new Set();
  let time=now;
  const rpc=createDiscord({
    clock:()=>time,changed:e=>statuses.push(e),
    schedule(fn,ms){ const timer={fn,at:time+ms};timers.add(timer);return timer; },
    unschedule:t=>timers.delete(t),
    connect(name){
      assert.match(name,/discord-ipc-\d$/);
      const socket=new EventEmitter();
      sockets.push(socket);
      socket.writable=true;
      socket.write=b=>messages.push([b.readUInt32LE(),JSON.parse(b.subarray(8).toString())]);
      socket.destroy=socket.end=()=>{socket.writable=false;socket.emit('close')};
      return socket;
    }
  });
  const advance=ms=>{
    time+=ms;
    for(const timer of Array.from(timers))if(timer.at<=time&&timers.delete(timer))timer.fn();
  };
  const ready=()=>{
    const s=sockets.at(-1);
    s.emit('connect');
    const data=packet({evt:'READY'});
    s.emit('data',data.subarray(0,6));
    s.emit('data',data.subarray(6));
    return s;
  };
  const last=()=>messages.at(-1)[1];
  return {rpc,sockets,messages,statuses,advance,ready,last};
}

test('Presence is opt-in. The public application ID is lossless, and activity clears on stop and disable',()=>{
  const {rpc,ready,messages,sockets,last,advance}=mock();
  assert.equal(rpc.update(song),'off');
  assert.equal(sockets.length,0);
  rpc.set(true);rpc.update(song);
  const s=ready();
  assert.deepEqual(messages[0],[0,{v:1,client_id:'1585242571557568556'}]);
  assert.equal(last().cmd,'SET_ACTIVITY');
  assert.deepEqual(last().args.activity,{
    type:2,details:song.title,state:'Играет · '+song.artists,
    timestamps:{start:now/1000-20,end:now/1000+200},
    assets:{large_image:song.cover,small_image:icons+'ym.png',small_text:'Яндекс Музыка'},
    buttons:[{label:'Открыть трек',url:'https://music.yandex.ru/track/204'},{label:'Скачать Music Island',url:Discord.download}]
  });
  s.emit('data',packet({cmd:'SET_ACTIVITY',nonce:last().nonce}));
  assert.equal(rpc.status(),'pc');
  advance(10000);rpc.update({...song,currentMs:30200});
  assert.equal(messages.length,2);
  rpc.update({...song,currentMs:110000});
  assert.equal(last().args.activity.timestamps.start,now/1000-100);
  rpc.update(null);
  assert.equal(last().args.activity,null);
  rpc.update(song);
  rpc.set(false);
  assert.equal(last().args.activity,null);
  assert.equal(rpc.status(),'off');
  advance(30000);assert.equal(sockets.length,1);
});

test('Local audio wins, phone resumes with its original timeline, old disconnected sessions expire',()=>{
  const {rpc,ready,last,advance}=mock();
  rpc.set(true);ready();
  rpc.update({...song,title:'Телефон'},true);
  const start=last().args.activity.timestamps.start;
  rpc.update(song);
  assert.equal(last().args.activity.details,song.title);
  advance(12000);
  rpc.update(null);
  assert.equal(last().args.activity.details,'Телефон');
  assert.equal(last().args.activity.timestamps.start,start);
  advance(15000);
  assert.equal(last().args.activity,null);
});

test('RPC reconnects after desktop restart and ignores replies from stale clients',()=>{
  const {rpc,ready,last,advance,sockets}=mock();
  rpc.set(true);const old=ready();rpc.update(song);
  old.destroy();advance(5100);assert.equal(sockets.length,2);
  const s=ready();assert.equal(last().args.activity.details,song.title);
  old.emit('data',packet({evt:'ERROR'}));assert.equal(rpc.status(),'sending');
  s.emit('data',packet({cmd:'SET_ACTIVITY',nonce:last().nonce}));assert.equal(rpc.status(),'pc');
  s.emit('data',packet({ping:'abc'},3));assert.deepEqual(last(),{ping:'abc'});
  rpc.set(false);
});

test('A rejected status can recover on the next heartbeat and stale replies cannot confirm it',()=>{
  const {rpc,ready,messages,advance,last}=mock();
  rpc.set(true);const s=ready();rpc.update(song);
  const nonce=last().nonce;
  s.emit('data',packet({evt:'ERROR',nonce}));
  assert.equal(rpc.status(),'error');
  assert.equal(messages.length,2);
  advance(10000);rpc.update({...song,currentMs:30000});
  assert.notEqual(last().nonce,nonce);
  s.emit('data',packet({cmd:'SET_ACTIVITY',nonce}));
  assert.equal(rpc.status(),'sending');
  s.emit('data',packet({cmd:'SET_ACTIVITY',nonce:last().nonce}));
  assert.equal(rpc.status(),'pc');
  rpc.set(false);
});

test('RPC reconnects when the status acknowledgement never arrives',()=>{
  const {rpc,ready,sockets,advance}=mock();
  rpc.set(true);ready();rpc.update(song);
  advance(15001);
  assert.equal(rpc.status(),'waiting');
  advance(5100);assert.equal(sockets.length,2);
  ready();assert.equal(rpc.status(),'sending');
  rpc.set(false);
});

test('Only public track data can cross Connect or become Discord links',()=>{
  const data=protocol.command({action:'presence',data:{...song,url:'javascript:bad',id:'file:///private',
    secret:'xxx',cover:'https://avatars.yandex.net@host.invalid/token',durationMs:-5,token:'private'}}).data;
  assert.equal(data.url,'');assert.equal(data.cover,'');
  assert.equal(data.id,'');assert.ok(!('secret' in data));assert.ok(!('token' in data));
  assert.deepEqual(Discord.activity(data,now),{type:2,details:song.title,state:'Играет · '+song.artists,
    assets:{large_image:icons+'ym.png'},buttons:[{label:'Скачать Music Island',url:Discord.download}]});
  for(const image of ['data:image/jpeg;base64,abc','file:///picture.jpg','https://i.scdn.co/image/key?secret=abc']){
    assert.equal(protocol.presence({...song,cover:image}).cover,'');
  }
  assert.equal(protocol.presence({...song,source:'yt',id:'abcdefgh123'}).url,'https://www.youtube.com/watch?v=abcdefgh123');
  assert.equal(protocol.presence({...song,source:'sc',url:'https://soundcloud.com/test/track'}).url,'https://soundcloud.com/test/track');
  assert.equal(protocol.presence({...song,source:'media',id:'com.example.player | local'}).id,'');
  assert.equal(protocol.presence(null),null);
  assert.throws(()=>protocol.presence({source:'file',title:'bad'}));
});

test('Listening shows the title once and a service badge for both playback states',()=>{
  const fs=require('node:fs'),path=require('node:path');
  for(const [source,label] of Object.entries({ym:'Яндекс Музыка',sp:'Spotify',sc:'SoundCloud',yt:'YouTube',media:'Системный плеер'})){
    const icon=icons+source+'.png';
    const png=fs.readFileSync(path.join(__dirname,'..','docs','discord',source+'.png'));
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),512);
    assert.equal(png.readUInt32BE(20),512);
    for (const paused of [false,true]) {
      const clean=protocol.presence({...song,source,paused,title:'ROOM 833',small_image:'https://invalid.example/user.png'});
      const card=Discord.activity(clean,now);
      assert.equal(card.type,2);
      assert.equal(card.details,'ROOM 833');
      assert.equal(JSON.stringify(card).split('ROOM 833').length,2);
      assert.deepEqual(card.assets,{large_image:song.cover,small_image:icon,small_text:label});
      assert.deepEqual(Discord.assets({...clean,cover:''}),{large_image:icon});
    }
  }
  assert.equal(Discord.mediaSource('com.spotify.music'),'sp');
  assert.equal(Discord.mediaSource('Spotify.exe'),'sp');
  assert.equal(Discord.mediaSource('com.google.android.apps.youtube.music'),'yt');
  assert.equal(Discord.mediaSource('ru.yandex.music'),'ym');
  assert.equal(Discord.mediaSource('com.soundcloud.android'),'sc');
  assert.equal(Discord.mediaSource('com.example.private'),'media');
  assert.equal(Discord.assets({source:'../private'}).large_image,icons+'media.png');
});

test('A track coming through Connect retains its service and gets the same badge on the PC',()=>{
  const {rpc,ready,last}=mock();
  rpc.set(true);ready();
  for(const source of ['ym','sc','yt','sp']){
    const remote=protocol.command({action:'presence',data:{...song,source}}).data;
    rpc.update(remote,true);
    assert.equal(last().args.activity.assets.small_image,icons+source+'.png');
    assert.equal(last().args.activity.assets.large_text,undefined);
  }
  rpc.set(false);
});

test('Only real changes and a heartbeat repeat presence updates',()=>{
  const next=Discord.timeline();
  assert.ok(next(song,now));
  assert.equal(next({...song,currentMs:20980},now+1000),null);
  assert.ok(next({...song,currentMs:30000},now+10000));
  assert.ok(next({...song,currentMs:120000},now+10100));
  assert.deepEqual(next(null,now+11000),{track:null,start:0});
  assert.equal(next(null,now+41000),null);
});

test('Pause freezes position, keeps artwork and links, and resume restarts time',()=>{
  const playing=Discord.playback();
  assert.equal(playing(song,false),null);
  const {rpc,ready,last,advance}=mock();
  rpc.set(true);ready();rpc.update(playing(song,true));
  const paused=playing({...song,currentMs:219500},false);
  rpc.update(paused);
  const activity=last().args.activity;
  assert.equal(activity.state,'На паузе 3:39 · Океан');
  assert.equal(activity.timestamps,undefined);
  assert.equal(activity.assets.large_image,song.cover);
  assert.equal(activity.buttons[1].url,'https://github.com/luviel19/Music_Island/releases/latest');
  advance(10000);rpc.update(paused);assert.equal(last().args.activity.state,activity.state);
  rpc.update({...song,title:'Телефон'},true);
  assert.equal(last().args.activity.details,'Телефон');
  rpc.update(playing(song,true));
  assert.equal(last().args.activity.timestamps.start,now/1000-10);
  assert.equal(playing({...song,id:'99'},false),null);
  assert.equal(playing(null,false),null);
  assert.equal(protocol.presence({...song,paused:'true'}).paused,false);
});

test('A paused heartbeat does not restart the clock or repeat RPC writes',()=>{
  const {rpc,ready,messages,advance,last}=mock();
  const paused={...song,paused:true};
  rpc.set(true);ready();rpc.update(paused);
  const count=messages.length;
  advance(11000);rpc.update(paused);
  assert.equal(messages.length,count);
  assert.equal(last().args.activity.timestamps,undefined);
  const tick=Discord.timeline();
  tick(song,now);
  assert.ok(tick(paused,now+50));
  assert.equal(tick(paused,now+5000),null);
  assert.ok(tick(song,now+6000));
});

test('A second phone cannot clear or rewind the first phone’s activity',()=>{
  const {rpc,ready,last}=mock();
  const first='1'.repeat(36),second='2'.repeat(36);
  rpc.set(true);ready();
  rpc.update(song,true,first);
  rpc.update({...song,title:'Second',paused:true},true,second);
  assert.equal(last().args.activity.details,song.title);
  rpc.update(null,true,second);
  assert.equal(last().args.activity.details,song.title);
  rpc.update({...song,title:'Second'},true,second);
  rpc.update({...song,paused:true},true,first);
  assert.equal(last().args.activity.details,'Second');
  rpc.update(null,true,second);
  assert.equal(last().args.activity.state,'На паузе 0:20 · Океан');
  rpc.set(false);
  assert.equal(last().args.activity,null);
});
