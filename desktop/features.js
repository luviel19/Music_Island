'use strict';
const {app,screen,BrowserWindow,clipboard,nativeImage,Menu,globalShortcut}=require('electron');
const {safeStorage}=require('electron'),fs=require('node:fs');
const net=require('node:net'),path=require('node:path');
function presence(){
  let socket,id='',last,ready=false,updated=0,attempt=0,target=null;
  function send(op,obj){
    if(!socket?.writable)return;
    const json=Buffer.from(JSON.stringify(obj)),h=Buffer.alloc(8);
    h.writeUInt32LE(op);h.writeUInt32LE(json.length,4);socket.write(Buffer.concat([h,json]));
  }
  function publish(){
    if(!ready||last===target)return;
    last=target;
    send(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity:last?JSON.parse(last):null},nonce:require('node:crypto').randomUUID()});
  }
  function connect(){
    if(!id||socket||Date.now()-updated<4000)return;
    updated=Date.now();
    const s=socket=net.createConnection('\\\\?\\pipe\\discord-ipc-'+attempt);
    let bytes=Buffer.alloc(0);
    s.once('connect',()=>send(0,{v:1,client_id:id}));
    s.on('data',buf=>{
      bytes=Buffer.concat([bytes,buf]);
      while(bytes.length>=8){
        const op=bytes.readUInt32LE(),n=bytes.readUInt32LE(4);
        if(n>1048576){s.destroy();return}
        if(bytes.length<8+n)return;
        try{
          const frame=JSON.parse(bytes.subarray(8,8+n));bytes=bytes.subarray(8+n);
          if(op===3)send(4,frame);
          if(frame.evt==='READY'){ready=true;publish()}
          if(op===2||frame.evt==='ERROR')s.destroy();
        }catch{s.destroy();return}
      }
    });
    s.on('error',()=>s.destroy());s.on('close',()=>{if(s===socket){attempt=ready?0:(attempt+1)%10;socket=null;ready=false;last=undefined}});
  }
  return {
    set(next){
      if(id===next)return;
      target=null;publish();socket?.end();socket=null;ready=false;last=undefined;updated=attempt=0;
      id=/^\d{15,22}$/.test(next)?next:'';connect();
    },
    tick(s){
      if(!id)return;
      const title=String(s.track?.title||'').slice(0,120),artist=String(s.track?.artists||'').slice(0,120);
      target=s.playing&&title?JSON.stringify({type:2,details:title.length>1?title:title+' ♪',state:artist.length>1?artist:'Music Island'}):null;
      connect();publish();
    },online:()=>ready
  };
}
module.exports=function({handle,on,send,watch}){
  let wall,keys={};const discord=presence(),pending=new Map();
  const link=require('./connect').create(path.join(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'),'bin','AudioWatch.exe'),
    act=>new Promise(resolve=>{
      const id=require('node:crypto').randomUUID();
      const timer=setTimeout(()=>{pending.delete(id);resolve('Время ожидания истекло')},15500);
      pending.set(id,result=>{clearTimeout(timer);pending.delete(id);resolve(result)});
      send('studio:remote',id,act);
    }));
  on('studio:reply',(_,id,result)=>pending.get(id)?.(result));
  on('studio:state',(_,s)=>{link.update(s);discord.tick(s)});
  handle('studio:account',(action,value)=>{
    const file=path.join(app.getPath('userData'),'connect.bin');
    if(action==='clear'){fs.rmSync(file,{force:true});return true}
    if(action==='read'&&!fs.existsSync(file))return null;
    if(!safeStorage.isEncryptionAvailable())throw Error('Хранилище Windows недоступно');
    if(action==='read')return safeStorage.decryptString(fs.readFileSync(file));
    if(action==='save'&&/^[0-9a-f]{64}$/.test(value)){
      fs.writeFileSync(file,safeStorage.encryptString(value));return true;
    }
    throw Error('Неверные данные подключения');
  });
  handle('studio:qr',code=>{
    if(!/^\d{8}$/.test(code))throw Error('Неверный код');
    return require('./connect').qrCode('musicisland://pair?cloud='+code);
  });
  handle('studio:peer',async msg=>({result:await link.ask(msg)}));
  handle('studio:connect',(action,ip)=>{
    if(action==='start')return link.start(ip);
    if(action==='status')return link.status(ip);
    if(action==='stop')link.stop();
    if(action==='copy'&&link.status().qr)clipboard.writeText(link.status().qr.url);
    return link.status();
  });
  const commands=['next','prev','toggle','like','mini','queue','full','stats','volumeUp','volumeDown','sleep','history','look'];
  handle('studio:config',({game,duck,output,id,hotkeys})=>{
    watch(!!game,!!duck,!!output);discord.set(String(id||''));
    const next={};
    for(const [cmd,key] of Object.entries(hotkeys||{})){
      if(!commands.includes(cmd)||! /^(Control\+)?(Alt\+)?(Shift\+)?([0-9A-Z]|F([1-9]|1[0-2])|Space|Up|Down|Left|Right)$/.test(key)||!key.includes('+'))continue;
      if(keys[cmd]===key){next[cmd]=key;continue}
      try{if(globalShortcut.register(key,()=>send('cmd',cmd)))next[cmd]=key;else throw Error()}
      catch{if(keys[cmd])next[cmd]=keys[cmd]}
    }
    for(const [cmd,key] of Object.entries(keys))if(next[cmd]!==key)globalShortcut.unregister(key);
    keys=next;return {keys,online:discord.online()};
  });
  handle('studio:share',png=>{
    if(typeof png!=='string'||!png.startsWith('data:image/png;base64,')||png.length>6000000)throw Error('PNG');
    const card=nativeImage.createFromDataURL(png);if(card.isEmpty())throw Error('PNG');
    clipboard.writeImage(card);return true;
  });
  handle('studio:screen',()=>{
    const template=screen.getAllDisplays().map((d,i)=>({label:'Экран '+(i+1)+'   '+d.size.width+' × '+d.size.height,click:()=>{
      wall?.close();
      const w=wall=new BrowserWindow({...d.workArea,frame:false,show:false,backgroundColor:'#101019',webPreferences:{preload:path.join(__dirname,'wall.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
      w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());
      w.webContents.on('before-input-event',(_,input)=>{if(input.key==='Escape')w.close()});
      w.on('closed',()=>{if(wall===w){wall=null;send('cmd','mirror:off')}});
      w.once('ready-to-show',()=>{w.show();send('cmd','mirror:on')});
      w.loadFile(path.resolve(__dirname,'../src/wall.html'));
    }}));
    if(wall)template.push({label:'Закрыть большой экран',click:()=>wall.close()});
    Menu.buildFromTemplate(template).popup();
  });
  on('studio:mirror',(_,data)=>{if(wall&&!wall.isDestroyed())wall.webContents.send('frame',data)});
  app.on('before-quit',()=>{link.stop();discord.set('');wall?.close()});
};
