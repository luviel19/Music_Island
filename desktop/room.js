'use strict';
const {randomUUID}=require('node:crypto');
const protocol=require('../src/connect-protocol');
const other=side=>side==='pc'?'phone':'pc';
const fresh=s=>Date.now()-s.last<26000;
function room({timeout=15500,hold=13000}={}){
  const init=()=>({last:0,stamp:randomUUID(),data:null,waiting:null,queue:[],pending:new Map(),watch:false});
  const peers={pc:init(),phone:init()};
  const touch=side=>{
    const peer=peers[side],wake=!fresh(peer);
    peer.last=Date.now();
    if(wake)peers[other(side)].waiting?.();
  };
  function inspect(side){
    const peer=peers[other(side)],online=fresh(peer);
    return {stamp:peer.stamp,online,watching:online&&peer.watch,state:online?peer.data:null};
  }
  function post(side,s){
    const peer=peers[side];
    peer.data=protocol.state(s);peer.stamp=randomUUID();touch(side);
    const otherPeer=peers[other(side)];
    if(otherPeer.watch)otherPeer.waiting?.();
  }
  function watchSide(side,value){
    const peer=peers[side];
    if(peer.watch===!!value)return;
    peer.watch=!!value;
    peers[other(side)].waiting?.();
    peer.waiting?.();
  }
  function poll(side,{stamp,watch,online,watching},res){
    const peer=peers[side],dest=peers[other(side)];
    touch(side);
    watchSide(side,watch);
    peer.waiting?.();
    return new Promise(resolve=>{
      let timer;
      function wake(){
        if(peer.waiting!==wake)return;
        clearTimeout(timer);
        res?.off('close',cancel);peer.waiting=null;
        const value=inspect(side);
        if(!watch||stamp===value.stamp)delete value.state;
        if(!res?.destroyed&&peer.queue.length)value.job=peer.queue.shift();
        resolve(value);
      }
      function cancel(){wake()}
      peer.waiting=wake;res?.once('close',cancel);
      if(peer.queue.length||online!==fresh(dest)||watching!==(fresh(dest)&&dest.watch)||(watch&&stamp!==dest.stamp))wake();
      else timer=setTimeout(wake,hold);
    });
  }
  function ask(side,msg){
    const dest=peers[other(side)];
    const clean=protocol.command(msg);
    if(!fresh(dest))return Promise.resolve('Устройство не в сети');
    if(dest.pending.size>=6)return Promise.resolve('Подождите завершения команды');
    const id=randomUUID();
    return new Promise(resolve=>{
      const wait=clean.action==='transfer'?timeout:Math.min(timeout,5500);
      const timer=setTimeout(()=>done('Нет ответа от плеера'),wait);
      function done(message){
        clearTimeout(timer);dest.pending.delete(id);
        dest.queue=dest.queue.filter(j=>j.id!==id);resolve(message);
      }
      dest.pending.set(id,done);dest.queue.push({id,...clean});dest.waiting?.();
    });
  }
  function answer(side,{id,result}){
    const peer=peers[side];
    peer.pending.get(id)?.(typeof result==='string'?result.slice(0,120):'Ошибка плеера');
  }
  function close(){
    for(const peer of Object.values(peers)){
      for(const finish of peer.pending.values())finish('Подключение завершено');
      peer.last=0;peer.data=null;peer.waiting?.();
    }
  }
  return {watchSide,poll,ask,answer,post,inspect,close,unused:()=>Object.values(peers).every(p=>Date.now()-p.last>60000)};
}
module.exports={room};
