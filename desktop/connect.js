'use strict';
const os=require('node:os'), net=require('node:net'), https=require('node:https'), crypto=require('node:crypto');
const QR=require('../vendor/QRCode');
const secret=()=>crypto.randomBytes(24).toString('hex');
const lan=ip=>net.isIPv4(ip)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const addresses=()=>Object.entries(os.networkInterfaces()).flatMap(([name,rows])=>rows.filter(r=>!r.internal&&lan(r.address)).map(r=>({name,ip:r.address})));
const {command}=require('../src/connect-protocol');
const {room}=require('./room');
function qrCode(url){
  const matrix=new QR(-1,0);matrix.addData(url);matrix.make();
  const arr=Array.from({length:matrix.getModuleCount()},(_,i)=>i);
  return {url,cells:arr.map(r=>arr.map(c=>matrix.isDark(r,c)))};
}
function create(exe,dispatch,interfaces=addresses) {
  let reverse=room();
  let server,active,token,code,expires,qr,latest={},version=0,attempts=0;
  function stop(){
    reverse.close();reverse=room();
    ++version;code=token=qr=active=null;latest={};attempts=0;
    server?.close();server?.closeAllConnections();server=null;
  }
  function status(watch){
    if(typeof watch==='boolean')reverse.watchSide('pc',watch);
    const peer=reverse.inspect('pc');
    if(watch===false)delete peer.state;
    return {ips:interfaces(),active,peer,paired:!!token,expires,qr:Date.now()<expires?qr:null}}
  async function start(ip){
    if(!interfaces().some(n=>n.ip===ip))throw Error('Выберите домашнюю сеть');
    stop();const gen=version;
    const {stdout}=await require('node:util').promisify(require('node:child_process').execFile)(exe,['--cert',ip],{windowsHide:true,timeout:12000});
    if(gen!==version)return status();
    const [pfx,der]=stdout.trim().split(/\s+/).map(s=>Buffer.from(s,'base64'));
    const pin=crypto.createHash('sha256').update(der).digest('hex');
    server=https.createServer({pfx,passphrase:'',minVersion:'TLSv1.2',requestTimeout:12000,maxHeaderSize:4096},async(req,res)=>{
      const send=(n,data={})=>{res.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
      if(gen!==version||req.method!=='POST'||req.headers.origin||req.headers['content-type']!=='application/json')return send(403);
      try{
        let body='';req.setEncoding('utf8');
        for await(const part of req){body+=part;if(body.length>92160)return send(413)}
        if(gen!==version)return send(403);
        if(req.url==='/pair'){
          if(!code||Date.now()>=expires||++attempts>12||JSON.parse(body).code!==code)return send(403);
          token=secret();code=qr=null;return send(200,{token,duplex:true});
        }
        if(!token||req.headers.authorization!=='Bearer '+token)return send(403);
        if(req.url==='/state')return send(200,latest);
        if(req.url==='/observe'){reverse.watchSide('phone',JSON.parse(body).data===true);return send(200,{ok:true})}
        if(req.url==='/pulse')return send(200,await reverse.poll('phone',JSON.parse(body).data,res));
        if(req.url==='/publish'){reverse.post('phone',JSON.parse(body).data);return send(200,{ok:true})}
        if(req.url==='/answer'){reverse.answer('phone',JSON.parse(body).data);return send(200,{ok:true})}
        if(req.url!=='/action')return send(404);
        const result=await dispatch(command(JSON.parse(body)));
        return send(200,{result});
      }catch{return send(400)}
    });
    server.maxConnections=8;server.setTimeout(22000);
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,ip,ok)});
    if(gen!==version)return status();
    code=secret();active=ip;expires=Date.now()+180000;
    const url='musicisland://pair?'+new URLSearchParams({ip,port:server.address().port,pin,code});
    qr=qrCode(url);
    const expire=setTimeout(()=>{if(gen===version&&(!token||Date.now()>=expires+86300000))stop()},181000);expire.unref();
    setTimeout(()=>{if(gen===version)stop()},23*3600000).unref();
    return status();
  }
  return {start,status,stop,ask:msg=>reverse.ask('pc',msg),update:s=>{if(token){latest=s;reverse.post('pc',s)}}};
}
module.exports={create,command,lan,qrCode};
