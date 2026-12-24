'use strict';
const {app,screen,BrowserWindow,clipboard,nativeImage,Menu,globalShortcut}=require('electron');
const {safeStorage}=require('electron'),fs=require('node:fs');
const path=require('node:path');
const {createDiscord}=require('./discord');
module.exports=function({handle,on,send,watch}){
  let wall,controller;const discord=createDiscord({changed:status=>send('studio:discord',status)}),pending=new Map();
  const link=require('./connect').create(path.join(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'),'bin','AudioWatch.exe'),
    act=>new Promise(resolve=>{
      const id=require('node:crypto').randomUUID();
      const timer=setTimeout(()=>{pending.delete(id);resolve('Время ожидания истекло')},15500);
      pending.set(id,result=>{clearTimeout(timer);pending.delete(id);resolve(result)});
      send('studio:remote',id,act);
    }));
  on('studio:reply',(_,id,result)=>pending.get(id)?.(result));
  on('studio:state',(_,s)=>link.update(s));
  handle('studio:presence',(data,remote,sender)=>discord.update(data,remote===true,sender));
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
  handle('studio:roomCode',code=>{
    if(typeof code!=='string'||!/^\d{6}$/.test(code))throw Error('Неверный код комнаты');
    clipboard.writeText(code);return true;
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
  let retry,enabled=false;
  const keys=require('./shortcuts').shortcuts({globalShortcut,send,watchPad});
  app.whenReady().then(()=>keys.configure());
  function watchPad(value){
    enabled=value;clearTimeout(retry);
    if(!value){controller?.stdin.end();controller=null;return}
    if(controller||process.platform!=='win32')return;
    const exe=path.join(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'),'bin','AudioWatch.exe');
    if(!fs.existsSync(exe))return;
    const child=controller=require('node:child_process').spawn(exe,['--buttons'],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    child.stdin.on('error',()=>{});child.on('error',()=>{});
    require('node:readline').createInterface({input:child.stdout}).on('line',key=>{
      if(child===controller)keys.button(key);
    });
    child.once('close',()=>{
      if(controller!==child)return;
      controller=null;
      if(enabled)retry=setTimeout(()=>watchPad(true),4000);
    });
  }
  handle('studio:learn',value=>keys.learn(value===true));
  handle('studio:config',({game,duck,output,discordEnabled,hotkeys})=>{
    watch(!!game,!!duck,!!output);discord.set(discordEnabled===true);
    return {keys:keys.configure(hotkeys),discordStatus:discord.status()};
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
  app.on('before-quit',()=>{keys.close();link.stop();discord.set(false);wall?.close()});
};
