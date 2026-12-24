'use strict';
const {randomUUID}=require('node:crypto');
const protocol=require('../src/connect-protocol');
const fresh=p=>!!p&&Date.now()-p.last<26000;

// A client has one long poll, regardless of how many other devices are online.
// The two fixed ids keep the old LAN API working without a directory.
function room({timeout=15500,hold=13000,members=null}={}){
  const peers=new Map();
  let version=randomUUID();
  function changed(){
    version=randomUUID();
    for(const peer of peers.values())peer.waiting?.();
  }
  function others(id){return [...peers.values()].filter(p=>p.id!==id)}
  function target(peer,id){
    if(id&&peers.has(id)&&peer.id!==id)return peers.get(id);
    const list=others(peer.id);
    // Keep an existing selection even if it is offline.
    return list.find(p=>p.id===peer.target)||list.find(p=>p.kind!==peer.kind)||list[0];
  }
  function watched(id){
    return others(id).some(p=>fresh(p)&&p.watch&&p.target===id);
  }
  function touch(p){
    const was=fresh(p);p.last=Date.now();
    if(!was)for(const other of others(p.id))other.waiting?.();
  }
  function inspect(id){
    const p=peers.get(id),dest=target(p),online=fresh(dest);
    const result={stamp:dest?.stamp||'-',online,watching:watched(id),state:online?dest.data:null};
    if(members){
      result.self=id;result.target=dest?.id;result.version=version;
      result.devices=[...peers.values()].map(q=>({id:q.id,kind:q.kind,name:q.name,online:fresh(q)}));
    }
    return result;
  }
  function post(id,s){
    const p=peers.get(id);
    p.data=protocol.state(s);p.stamp=randomUUID();touch(p);
    for(const q of others(id))if(q.watch&&q.target===id)q.waiting?.();
  }
  function watchSide(id,value,selected){
    const p=peers.get(id),next=target(p,selected)?.id;
    if(p.watch===!!value&&p.target===next)return;
    const previous=p.target;
    p.watch=!!value;p.target=next;
    peers.get(previous)?.waiting?.();
    if(previous!==next)peers.get(next)?.waiting?.();
    p.waiting?.();
  }
  function poll(id,{stamp,watch,online,watching,target:selected,version:known},res){
    const p=peers.get(id);
    touch(p);watchSide(id,watch,selected);
    p.waiting?.();
    return new Promise(resolve=>{
      let timer;
      function wake(){
        if(p.waiting!==wake)return;
        clearTimeout(timer);
        res?.off('close',cancel);p.waiting=null;
        if(!peers.has(id))return resolve({revoked:true});
        const value=inspect(id);
        if(!watch||stamp===value.stamp)delete value.state;
        if(!res?.destroyed&&p.queue.length)value.job=p.queue.shift();
        resolve(value);
      }
      function cancel(){wake()}
      p.waiting=wake;res?.once('close',cancel);
      const dest=peers.get(p.target);
      if(p.queue.length||online!==fresh(dest)||watching!==watched(id)||(watch&&stamp!==dest?.stamp)||
         (selected&&selected!==p.target)||(known&&known!==version))wake();
      else timer=setTimeout(wake,hold);
    });
  }
  function ask(id,msg){
    const p=peers.get(id);
    const dest=msg.target?peers.get(msg.target):peers.size===2?target(p):null;
    const clean=protocol.command(msg);
    if(!dest||dest.id===id)return Promise.resolve('Выберите устройство');
    if(!fresh(dest))return Promise.resolve('Устройство не в сети');
    if(members&&clean.action==='presence'&&(p.kind!=='phone'||dest.kind!=='pc'))return Promise.resolve('off');
    if(dest.pending.size>=6)return Promise.resolve('Подождите завершения команды');
    const jobId=randomUUID();
    return new Promise(resolve=>{
      const wait=clean.action==='transfer'?timeout:Math.min(timeout,5500);
      const timer=setTimeout(()=>done('Нет ответа от плеера'),wait);
      function done(message){
        clearTimeout(timer);dest.pending.delete(jobId);
        dest.queue=dest.queue.filter(j=>j.id!==jobId);resolve(message);
      }
      dest.pending.set(jobId,{sender:id,done});
      dest.queue.push({id:jobId,...clean,...(members?{sender:id}:{})});
      dest.waiting?.();
    });
  }
  function answer(id,{id:jobId,result}){
    peers.get(id).pending.get(jobId)?.done(typeof result==='string'?result.slice(0,120):'Ошибка плеера');
  }
  function sync(list){
    const ids=new Set(list.map(p=>p.id));
    const removed=[];
    for(const p of peers.values()){
      for(const entry of p.pending.values())if(!ids.has(p.id)||!ids.has(entry.sender))entry.done('Подключение завершено');
      if(!ids.has(p.id)){peers.delete(p.id);removed.push(p)}
    }
    for(const {id,name,kind} of list){
      if(!peers.has(id))peers.set(id,{id,last:0,stamp:randomUUID(),data:null,waiting:null,queue:[],pending:new Map(),watch:false});
      Object.assign(peers.get(id),{name,kind});
    }
    for(const p of peers.values())p.target=target(p)?.id;
    for(const p of removed)p.waiting?.();
    changed();
  }
  sync(members||[{id:'pc',kind:'pc'},{id:'phone',kind:'phone'}]);
  return {changed,version:()=>version,watchSide,poll,ask,answer,post,inspect,sync,close:()=>sync([]),
    unused:()=>[...peers.values()].every(p=>Date.now()-p.last>60000)};
}
module.exports={room};
