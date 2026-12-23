'use strict';
const {app,screen,BrowserWindow,clipboard,nativeImage,Menu,globalShortcut}=require('electron');
const {safeStorage}=require('electron'),fs=require('node:fs');
const path=require('node:path');
const {createDiscord}=require('./discord');
module.exports=function({handle,on,send,watch}){
  let wall,keys={};const discord=createDiscord({changed:status=>send('studio:discord',status)}),pending=new Map();
  const link=require('./connect').create(path.join(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'),'bin','AudioWatch.exe'),
    act=>new Promise(resolve=>{
      const id=require('node:crypto').randomUUID();
      const timer=setTimeout(()=>{pending.delete(id);resolve('Время ожидания истекло')},15500);
      pending.set(id,result=>{clearTimeout(timer);pending.delete(id);resolve(result)});
      send('studio:remote',id,act);
    }));
  on('studio:reply',(_,id,result)=>pending.get(id)?.(result));
  on('studio:state',(_,s)=>link.update(s));
  handle('studio:presence',(data,remote)=>discord.update(data,remote===true));
  handle('studio:discordStatus',()=>discord.status());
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
  handle('studio:config',({game,duck,output,discordEnabled,hotkeys})=>{
    watch(!!game,!!duck,!!output);discord.set(discordEnabled===true);
    const next={};
    for(const [cmd,key] of Object.entries(hotkeys||{})){
      if(!commands.includes(cmd)||! /^(Control\+)?(Alt\+)?(Shift\+)?([0-9A-Z]|F([1-9]|1[0-2])|Space|Up|Down|Left|Right)$/.test(key)||!key.includes('+'))continue;
      if(keys[cmd]===key){next[cmd]=key;continue}
      try{if(globalShortcut.register(key,()=>send('cmd',cmd)))next[cmd]=key;else throw Error()}
      catch{if(keys[cmd])next[cmd]=keys[cmd]}
    }
    for(const [cmd,key] of Object.entries(keys))if(next[cmd]!==key)globalShortcut.unregister(key);
    keys=next;return {keys,discordStatus:discord.status()};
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
  app.on('before-quit',()=>{link.stop();discord.set(false);wall?.close()});
};
