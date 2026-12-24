'use strict';
const {randomInt,randomUUID,randomBytes}=require('node:crypto');
const {listeningState}=require('../src/connect-protocol');
const capacity=12;
function fail(status,error){throw Object.assign(Error(error),{status})}

// Rooms exist only in this process. No pairing tokens, group IDs or device
// controls are accepted by this API. Only opaque member IDs enter the roster.
function listeningRooms({now=Date.now,hold=8500,timeout=45000}={}){
  const rooms=new Map(),members=new Map();
  function changed(room){
    room.revision++;
    for(const m of room.people.values())m.wake?.();
  }
  function remove(m){
    const r=m.room;
    if(r.leader===m.id){
      rooms.delete(r.code);
      for(const entry of r.people.values()){members.delete(entry.secret);entry.wake?.()}
      r.people.clear();
    }else{
      members.delete(m.secret);r.people.delete(m.id);m.wake?.();
      if(r.offer?.target===m.id)r.offer=null;
      changed(r);
    }
  }
  function prune(r){
    const time=now();
    if(time-r.people.get(r.leader).seen>=timeout){remove(r.people.get(r.leader));return}
    for(const p of r.people.values())if(time-p.seen>=timeout)remove(p);
    if(r.offer&&time>=r.offer.until){r.offer=null;changed(r)}
  }
  function stateAt(r){
    const {state}=r;
    if(!state?.playing)return state;
    const pos=state.currentMs+Math.max(0,now()-r.at);
    return {...state,currentMs:Math.min(pos,state.track.durationMs||86400000)};
  }
  function view(m){
    const r=m.room;
    if(!members.has(m.secret))fail(410,'closed');
    return {self:m.id,leader:r.leader,epoch:r.epoch,revision:r.revision,
      code:m.id===r.leader?r.code:undefined,
      people:[...r.people.values()].map(({id,name})=>({id,name})),
      offer:r.offer?{id:r.offer.id,target:r.offer.target}:null,state:stateAt(r)};
  }
  function enter(r,name){
    if(r.people.size>=capacity)fail(409,'full');
    const base=Array.from((typeof name==='string'?name:'')
      .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()).slice(0,22).join('')||'Гость';
    const used=new Set([...r.people.values()].map(p=>p.name.toLowerCase()));
    let unique=base;
    for(let i=2;used.has(unique.toLowerCase());i++)unique=base+' '+i;
    const m={id:randomUUID(),secret:randomBytes(32).toString('hex'),room:r,name:unique,seen:now()};
    if(!r.leader)r.leader=m.id;
    members.set(m.secret,m);r.people.set(m.id,m);
    changed(r);
    return {...view(m),token:m.secret};
  }
  function wait(m,res){
    if(m.wake)fail(409,'poll');
    return new Promise(resolve=>{
      const finish=()=>{
        clearTimeout(timer);
        res?.off('close',finish);
        m.wake=null;
        resolve();
      };
      const timer=setTimeout(finish,hold);
      m.wake=finish;
      res?.once('close',finish);
    });
  }
  async function handle(op,body,secret,res){
    if(op==='roomcreate'){
      if(rooms.size>=2000)fail(503,'busy');
      const state=listeningState(body.state);
      let code;
      do{code=String(randomInt(100000,1000000))}while(rooms.has(code));
      const r={code,people:new Map(),epoch:1,revision:0,seq:0,state,at:now(),offer:null};
      rooms.set(code,r);
      return enter(r,body.name);
    }
    if(op==='roomjoin'){
      const r=rooms.get(body.code);
      if(r)prune(r);
      if(!r||!r.people.size)fail(404,'room');
      return enter(r,body.name);
    }
    const m=members.get(secret);
    if(!m)fail(401,'room');
    const r=m.room;
    prune(r);
    if(!members.has(secret))fail(410,'closed');
    m.seen=now();
    const leader=r.leader===m.id;
    if(op==='roomleave'){
      // An old leader closing the room must never close it after a handoff.
      if(body.epoch!==r.epoch)fail(409,'role');
      remove(m);return {ok:true};
    }
    if(op==='roomoffer'){
      if(!leader||body.epoch!==r.epoch)fail(403,'leader');
      if(body.target===null){
        if(!r.offer||r.offer.id!==body.offer)fail(409,'offer');
        r.offer=null;
      }else{
        if(r.offer||!r.people.has(body.target)||body.target===m.id)fail(409,'target');
        r.offer={id:randomUUID(),target:body.target,until:now()+30000};
      }
      changed(r);
    }else if(op==='roomanswer'){
      if(!r.offer||m.id!==r.offer.target||r.offer.id!==body.offer||typeof body.accept!=='boolean')fail(409,'offer');
      if(body.accept){
        // Keep the room clock while changing the single authorized publisher.
        r.leader=m.id;r.epoch++;r.seq=0;
      }
      r.offer=null;changed(r);
    }else if(op==='roomsync'){
      if('state' in body){
        if(!leader||body.epoch!==r.epoch)fail(403,'leader');
        if(!Number.isSafeInteger(body.seq)||body.seq<=r.seq)fail(409,'stale');
        const next=listeningState(body.state),prev=stateAt(r);
        r.seq=body.seq;r.at=now();r.state=next;
        if(prev.playing!==next.playing||prev.track?.id!==next.track?.id||
           prev.track?.source!==next.track?.source||prev.track?.durationMs!==next.track?.durationMs||
           Math.abs(next.currentMs-prev.currentMs)>300)changed(r);
      }else if(!leader&&body.revision===r.revision){
        const start=now();
        await wait(m,res);
        return {...view(m),waited:now()-start};
      }
    }else fail(404,'route');
    return view(m);
  }
  return {handle,expire(){for(const r of rooms.values())prune(r)},
    close(){for(const r of rooms.values())remove(r.people.get(r.leader))}};
}
module.exports={listeningRooms,capacity};
