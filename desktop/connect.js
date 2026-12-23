'use strict';
const os=require('node:os'), net=require('node:net'), https=require('node:https'), crypto=require('node:crypto');
const QR=require('../vendor/QRCode');
const secret=()=>crypto.randomBytes(24).toString('hex');
const lan=ip=>net.isIPv4(ip)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const addresses=()=>Object.entries(os.networkInterfaces()).flatMap(([name,rows])=>rows.filter(r=>!r.internal&&lan(r.address)).map(r=>({name,ip:r.address})));
function cleanTrack(t){
  if(!t||!['ym','sc','yt'].includes(t.source)||!/^[a-zA-Z0-9_-]{1,128}$/.test(t.id))throw Error();
  return {id:String(t.id),source:t.source,title:String(t.title||'').slice(0,180),artists:String(t.artists||'').slice(0,180),durationMs:Math.min(86400000,Math.max(0,+t.durationMs||0))};
}
function command({action,data}) {
  if(['next','prev','toggle'].includes(action))return {action};
  if(['volume','seek'].includes(action)&&Number.isFinite(data))return {action,data:Math.max(0,Math.min(action==='volume'?1:86400000,data))};
  if(action==='pause'||action==='insert')return {action,data:cleanTrack(data)};
  if(action==='style'&&data)return {action,data:{theme:String(data.theme),viz:String(data.viz),eq:data.eq,minimal:!!data.minimal}};
  if(action==='transfer')return {action,data:{track:cleanTrack(data.track),currentMs:Math.min(86400000,Math.max(0,+data.currentMs||0)),queue:(data.queue||[]).slice(0,19).map(cleanTrack)}};
  throw Error();
}
function create(exe,dispatch,interfaces=addresses) {
  let server,active,token,code,expires,qr,latest={},version=0,attempts=0;
  function stop(){
    ++version;code=token=qr=active=null;latest={};attempts=0;
    server?.close();server?.closeAllConnections();server=null;
  }
  function status(){return {ips:interfaces(),active,paired:!!token,expires,qr:Date.now()<expires?qr:null}}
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
        for await(const part of req){body+=part;if(body.length>32000)return send(413)}
        if(gen!==version)return send(403);
        if(req.url==='/pair'){
          if(!code||Date.now()>=expires||++attempts>12||JSON.parse(body).code!==code)return send(403);
          token=secret();code=qr=null;return send(200,{token});
        }
        if(!token||req.headers.authorization!=='Bearer '+token)return send(403);
        if(req.url==='/state')return send(200,latest);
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
    const matrix=new QR(-1,0);matrix.addData(url);matrix.make();
    const arr=Array.from({length:matrix.getModuleCount()},(_,i)=>i);
    qr={url,cells:arr.map(r=>arr.map(c=>matrix.isDark(r,c)))};
    const expire=setTimeout(()=>{if(gen===version&&(!token||Date.now()>=expires+86300000))stop()},181000);expire.unref();
    setTimeout(()=>{if(gen===version)stop()},23*3600000).unref();
    return status();
  }
  return {start,status,stop,update:s=>{if(token)latest=s}};
}
module.exports={create,command,lan};
