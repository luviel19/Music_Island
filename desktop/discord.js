'use strict';

const net = require('node:net');
const {discordApplicationId} = require('../package.json');
const {randomUUID} = require('node:crypto');
const Discord = require('../src/discord');
const {presence} = require('../src/connect-protocol');

// Discord desktop RPC. The renderer cannot choose a pipe, app ID or RPC command.
function createDiscord({connect = name => net.createConnection(name), clock = Date.now,
  changed = () => {}, schedule = setTimeout, unschedule = clearTimeout} = {}) {
  let enabled = false, client = null, ready = false, index = 0, retry, watchdog;
  let sent, nonce, responseTimeout, failure = false, lastStatus, ack = false;
  const local = {timeline: Discord.timeline()}, phones = new Map();
  const active = () => {
    if (local.track && !local.track.paused) return local;
    const remote=[...phones.values()];
    return remote.find(side=>!side.track.paused) || (local.track ? local : remote[0]);
  };

  function status() {
    if (!enabled) return 'off';
    if (failure) return 'error';
    if (!ready) return 'waiting';
    if (!active()) return 'idle';
    if (!ack) return 'sending';
    return active() === local ? 'pc' : 'phone';
  }
  function notify() {
    const next = status();
    if (next !== lastStatus) {lastStatus = next; changed(next);}
  }
  function write(op, payload) {
    if (!client?.writable) return;
    const bytes = Buffer.from(JSON.stringify(payload)), head = Buffer.alloc(8);
    head.writeUInt32LE(op); head.writeUInt32LE(bytes.length,4);
    client.write(Buffer.concat([head,bytes]));
  }
  function publish() {
    const current = active();
    const activity = current ? Discord.activity(current.track,current.start) : null;
    const data = JSON.stringify(activity);
    if (ready && sent !== data) {
      // A new connection has no activity to clear.
      if (sent !== undefined || activity) {
        nonce = randomUUID();
        ack = false;
        unschedule(responseTimeout);
        const socket=client;
        responseTimeout=schedule(()=>{if(client===socket)socket.destroy()},15000);
        responseTimeout?.unref?.();
        write(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity},nonce});
      }
      sent = data;
      failure = false;
    }
    notify();
  }
  function reconnect() {
    ready = false; sent = undefined; ack = false; nonce = undefined;
    unschedule(watchdog);
    unschedule(responseTimeout);
    if (!enabled) return;
    index = (index+1)%10;
    notify();
    retry = schedule(open,index===0 ? 5000 : 240);
    retry?.unref?.();
  }
  function open() {
    if (!enabled || client) return;
    let socket;
    try { socket = client = connect('\\\\?\\pipe\\discord-ipc-'+index); }
    catch {reconnect();return;}
    let bytes = Buffer.alloc(0);
    watchdog = schedule(()=>socket.destroy(),7000);
    watchdog?.unref?.();
    socket.once('connect',()=>{
      if (socket===client) write(0,{v:1,client_id:discordApplicationId});
    });
    socket.on('data',buf=>{
      if (socket!==client) return;
      bytes=Buffer.concat([bytes,buf]);
      while (bytes.length>=8) {
        const op=bytes.readUInt32LE(0),length=bytes.readUInt32LE(4);
        if (length>1048576) return socket.destroy();
        if (bytes.length<length+8) break;
        let frame;
        try {frame=JSON.parse(bytes.subarray(8,length+8));} catch {return socket.destroy();}
        bytes=bytes.subarray(length+8);
        if (op===2 || !frame) return socket.destroy();
        if (op===3) {write(4,frame);continue;}
        if (frame.evt==='READY') {unschedule(watchdog);ready=true;index=0;publish();}
        else if (frame.evt==='ERROR') {
          if (frame.nonce && frame.nonce!==nonce) continue;
          unschedule(responseTimeout);
          failure=true;notify();
          if (!ready || !active()) return socket.destroy();
          // Let the next heartbeat retry. Never retry recursively from the error handler.
          sent='';
        } else if (frame.cmd==='SET_ACTIVITY' && frame.nonce===nonce) {
          unschedule(responseTimeout);
          ack=true;failure=false;notify();
        }
      }
    });
    socket.on('error',()=>socket.destroy());
    socket.once('close',()=>{if(client===socket){client=null;if(ready)index=-1;reconnect();}});
  }
  function reset(side) {
    unschedule(side.timeout);
    if(side.id)phones.delete(side.id);
    side.track = null;
    side.timeline = Discord.timeline();
  }
  function set(value) {
    if (value===enabled) return status();
    enabled = value === true;
    if (enabled) {notify();open();}
    else {
      unschedule(retry);unschedule(watchdog);
      reset(local);for(const side of phones.values())reset(side);publish();
      unschedule(responseTimeout);
      const old = client;
      client = null;ready = false;sent = undefined;index = 0;failure = false;ack = false;
      old?.end();
      old?.unref?.();
    }
    return status();
  }
  function update(data, remote=false, sender='phone') {
    if (!enabled) return 'off';
    const clean = presence(data);
    let side=local;
    if(remote){
      const id=typeof sender==='string'&&/^[a-f0-9-]{36}$/.test(sender)?sender:'phone';
      side=phones.get(id);
      if(!side){
        if(!clean||phones.size>=12)return status();
        side={id,timeline:Discord.timeline()};
        phones.set(id,side);
      }
    }
    const now = clock();
    if (!clean) reset(side);
    else {
      const next = side.timeline(clean,now,true);
      side.track = next.track;
      side.start = next.start;
      unschedule(side.timeout);
      // A closed player, stopped Android service or a lost pair must not leave a stale song.
      const ttl = !clean.paused && clean.durationMs ? Math.min(Discord.lease, clean.durationMs-clean.currentMs+3500) : Discord.lease;
      side.timeout = schedule(()=>{reset(side);publish();},ttl);
      side.timeout?.unref?.();
    }
    publish();
    return status();
  }
  return {set,update,status};
}
module.exports={createDiscord};
