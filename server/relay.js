'use strict';
const http=require('node:http');
const {randomInt,randomBytes,createHash}=require('node:crypto');
const {listeningRooms,capacity}=require('./listening');
const {room}=require('../desktop/room');
const {sqlite,limit:maxDevices}=require('./groups');
const {totals}=require('../src/connect-protocol');
const makeToken=()=>randomBytes(32).toString('hex');
const digest=token=>createHash('sha256').update(token).digest('hex');
const digits=n=>String(randomInt(10**n)).padStart(n,'0');
const fail=(status,error)=>{throw Object.assign(Error(error),{status})};

function createRelay({store,trustProxy=false,ttl=180000,hold=13000}={}){
  const listening=listeningRooms({hold:Math.min(hold,8500)});
  const pending=new Map(), codes=new Map(), rooms=new Map(),limits=new Map();
  function limit(key,max,interval=60000){
    const now=Date.now();
    let b=limits.get(key);
    if(!b||now>=b.end){
      if(limits.size>25000)fail(503,'busy');
      limits.set(key,b={end:now+interval,n:0});
    }
    if(++b.n>max)fail(429,'slow');
  }
  function drop(p){pending.delete(p.host);if(p.guest)pending.delete(p.guest);codes.delete(p.code)}
  function invite(kind,owner){
    if(pending.size>=4000)fail(503,'busy');
    if(owner&&store.list(owner.groupId).length>=maxDevices)fail(409,'full');
    const token=makeToken();
    let code;do{code=digits(8)}while(codes.has(code));
    const p={host:digest(token),owner,kind,code,until:Date.now()+ttl};
    pending.set(p.host,p);codes.set(code,p);
    return {token,code,expiresIn:ttl};
  }
  function expire(){
    listening.expire();
    const now=Date.now();
    for(const p of pending.values())if(now>=p.until)drop(p);
    for(const [k,b] of limits)if(now>=b.end)limits.delete(k);
    for(const [id,r] of rooms)if(r.unused()){r.close();rooms.delete(id)}
  }
  const sweep=setInterval(expire,15000);sweep.unref();
  const server=http.createServer({maxHeaderSize:4096,requestTimeout:12000},async(req,res)=>{
    const send=(status,body)=>{
      if(res.destroyed||res.writableEnded)return;
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(body));
    };
    try{
      if(req.method==='GET'&&req.url==='/healthz')return send(200,{service:'music-island',protocol:1,ok:true,roomLimit:capacity});
      const origin=req.headers.origin;
      if(origin){
        if(!['null','file://','https://appassets.androidplatform.net'].includes(origin))fail(403,'origin');
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
        res.setHeader('Access-Control-Max-Age','600');
      }
      if(req.method==='OPTIONS')return send(204,{});
      if(req.method!=='POST'||!/^\/v1\/[a-z]+$/.test(req.url))fail(404,'route');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'json');
      const ip=trustProxy&&req.headers['x-real-ip']||req.socket.remoteAddress;
      const op=req.url.slice(4);
      if(['create','join','invite'].includes(op))limit('pair:'+ip,18);
      const chunks=[];let size=0;
      for await(const part of req){size+=part.length;if(size>(op==='state'?92160:40000))fail(413,'limit');chunks.push(part)}
      const body=JSON.parse(Buffer.concat(chunks).toString());
      if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'json');
      if(op.startsWith('room')){
        const key=/^Bearer ([\da-f]{64})$/.exec(req.headers.authorization||'')?.[1];
        if(op==='roomjoin'||op==='roomcreate')limit('listen-entry:'+ip,24);
        else limit('listen:'+ip,2400);
        return send(200,await listening.handle(op,body,key,res));
      }
      if(op==='create')return send(200,invite(body.kind==='phone'?'phone':'pc'));
      if(op==='join'){
        const p=codes.get(body.code);
        if(!p||p.guest||Date.now()>=p.until)fail(404,'invalid');
        const token=makeToken();
        p.guest=digest(token);p.guestKind=body.kind==='pc'?'pc':'phone';p.proof=digits(4);
        pending.set(p.guest,p);
        return send(200,{token,proof:p.proof,expiresIn:p.until-Date.now()});
      }
      const auth=/^Bearer ([\da-f]{64})$/.exec(req.headers.authorization||'');
      if(!auth)fail(401,'login');
      const hash=digest(auth[1]),p=pending.get(hash);
      if(p){
        limit(hash,150);
        if(op==='revoke'){drop(p);return send(200,{ok:true})}
        if(p.until<=Date.now()){drop(p);fail(410,'expired')}
        if(op==='status')return send(200,{phase:p.guest?'confirm':'waiting',proof:p.proof,expiresIn:p.until-Date.now()});
        if(op!=='approve'||hash!==p.host||!p.guest||p.proof!==body.proof)fail(403,'confirmation');
        const team=store.add(p);
        drop(p);
        rooms.get(team)?.sync(store.list(team));
        return send(200,{phase:'paired',side:p.kind});
      }
      const device=store.find(hash);
      if(!device){limit('invalid:'+ip,100);fail(401,'login')}
      const {id,groupId:team,kind}=device;
      limit(id,900);
      if(op==='status')return send(200,{phase:'paired',side:kind});
      if(op==='invite')return send(200,invite(kind,{hash,id,groupId:team}));
      if(op==='rename'){
        store.rename(device,body.name);
        rooms.get(team)?.sync(store.list(team));
        return send(200,{ok:true});
      }
      if(op==='revoke'){
        const target=body.target??id;
        const left=store.remove(device,target);
        if(!left.length){rooms.get(team)?.close();rooms.delete(team)}
        else rooms.get(team)?.sync(left);
        for(const item of pending.values()){
          if(item.owner?.groupId===team&&(!left.length||item.owner.id===target))drop(item);
        }
        return send(200,{ok:true,closed:!left.length});
      }
      if(!rooms.has(team))rooms.set(team,room({hold,members:store.list(team)}));
      const channel=rooms.get(team);
      if(op==='stats'){
        limit('stats:'+id,30);
        if('days' in body){
          const data=body.days===null?null:totals(body.days);
          if(store.save(device,data))channel.changed();
        }
        return send(200,{reports:store.others(device),version:channel.version()});
      }
      if(op==='poll'){
        const value=await channel.poll(id,body,res);
        if(value.revoked)fail(401,'closed');
        return send(200,value);
      }
      if(op==='state'){channel.post(id,body);return send(200,{ok:true})}
      if(op==='run'){limit('run:'+id,90);return send(200,{result:await channel.ask(id,body)})}
      if(op==='reply'){channel.answer(id,body);return send(200,{ok:true})}
      fail(404,'route');
    }catch(err){
      send(err.status||400,{error:err.status?err.message:'request'});
    }
  });
  server.maxConnections=4096;
  server.on('close',()=>{clearInterval(sweep);listening.close();for(const r of rooms.values())r.close();store.close?.()});
  return server;
}
if(require.main===module){
  const port=Number(process.env.PORT||8787);
  const srv=createRelay({store:sqlite(process.env.DB_FILE||'connect.sqlite'),trustProxy:process.env.TRUST_PROXY==='1'});
  srv.listen(port,process.env.LISTEN||'127.0.0.1',()=>console.log('Music Island Connect · '+port));
  const stop=()=>{srv.close();srv.closeAllConnections()};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
module.exports={createRelay,sqlite};
