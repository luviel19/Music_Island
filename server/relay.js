'use strict';
const http=require('node:http');
const {randomInt,randomBytes,createHash}=require('node:crypto');
const {room}=require('../desktop/room');
const makeToken=()=>randomBytes(32).toString('hex');
const digest=token=>createHash('sha256').update(token).digest('hex');
const digits=n=>String(randomInt(10**n)).padStart(n,'0');
const fail=(status,error)=>{throw Object.assign(Error(error),{status})};

function sqlite(filename){
  const db=new (require('node:sqlite').DatabaseSync)(filename);
  db.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS pairs(pc TEXT PRIMARY KEY,phone TEXT UNIQUE NOT NULL);');
  const get=db.prepare('SELECT pc,phone FROM pairs WHERE pc=? OR phone=?');
  const add=db.prepare('INSERT INTO pairs(pc,phone) VALUES(?,?)');
  const del=db.prepare('DELETE FROM pairs WHERE pc=?');
  return {find:id=>get.get(id,id),add:p=>add.run(p.pc,p.phone),remove:p=>del.run(p.pc),close:()=>db.close()};
}
function createRelay({store,trustProxy=false,ttl=180000,hold=13000}={}){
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
  function drop(p){pending.delete(p.pc);if(p.phone)pending.delete(p.phone);codes.delete(p.code)}
  function expire(){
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
      if(req.method==='GET'&&req.url==='/healthz')return send(200,{service:'music-island',protocol:1,ok:true});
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
      if(op==='create'||op==='join')limit('pair:'+ip,18);
      const chunks=[];let size=0;
      for await(const part of req){size+=part.length;if(size>(op==='state'?92160:40000))fail(413,'limit');chunks.push(part)}
      const body=JSON.parse(Buffer.concat(chunks).toString());
      if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'json');
      if(op==='create'){
        if(pending.size>=4000)fail(503,'busy');
        const token=makeToken();
        let code;do{code=digits(8)}while(codes.has(code));
        const p={pc:digest(token),code,until:Date.now()+ttl};
        pending.set(p.pc,p);codes.set(code,p);
        return send(200,{token,code,expiresIn:ttl});
      }
      if(op==='join'){
        const p=codes.get(body.code);
        if(!p||p.phone||Date.now()>=p.until)fail(404,'invalid');
        const token=makeToken();p.phone=digest(token);p.proof=digits(4);
        pending.set(p.phone,p);
        return send(200,{token,proof:p.proof,expiresIn:p.until-Date.now()});
      }
      const auth=/^Bearer ([\da-f]{64})$/.exec(req.headers.authorization||'');
      if(!auth)fail(401,'login');
      const id=digest(auth[1]),p=pending.get(id);
      if(p){
        limit(id,150);
        if(op==='revoke'){drop(p);return send(200,{ok:true})}
        if(p.until<=Date.now()){drop(p);fail(410,'expired')}
        if(op==='status')return send(200,{phase:p.phone?'confirm':'waiting',proof:p.proof,expiresIn:p.until-Date.now()});
        if(op!=='approve'||id!==p.pc||!p.phone||p.proof!==body.proof)fail(403,'confirmation');
        store.add(p);drop(p);
        return send(200,{phase:'paired',side:'pc'});
      }
      const pair=store.find(id);
      if(!pair){limit('invalid:'+ip,100);fail(401,'login')}
      const side=id===pair.pc?'pc':'phone';
      limit(id,900);
      if(op==='status')return send(200,{phase:'paired',side});
      if(op==='revoke'){
        store.remove(pair);rooms.get(pair.pc)?.close();rooms.delete(pair.pc);
        return send(200,{ok:true});
      }
      if(!rooms.has(pair.pc))rooms.set(pair.pc,room({hold}));
      const channel=rooms.get(pair.pc);
      if(op==='poll')return send(200,await channel.poll(side,body,res));
      if(op==='state'){channel.post(side,body);return send(200,{ok:true})}
      if(op==='run'){limit('run:'+id,65);return send(200,{result:await channel.ask(side,body)})}
      if(op==='reply'){channel.answer(side,body);return send(200,{ok:true})}
      fail(404,'route');
    }catch(err){
      send(err.status||400,{error:err.status?err.message:'request'});
    }
  });
  server.maxConnections=4096;
  server.on('close',()=>{clearInterval(sweep);for(const r of rooms.values())r.close();store.close?.()});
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
