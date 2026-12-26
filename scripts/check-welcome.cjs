// Offline first-run regression test. Use Playwright with CHROMIUM_PATH on Windows.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = 'dist/welcome';
fs.mkdirSync(out,{recursive:true});
const {qrCode} = require('../desktop/connect');
const qr = qrCode('musicisland://connect?code=12345678');
const errors = [];
async function run(browser,phone){
  const page=await browser.newPage({viewport:phone?{width:360,height:720}:{width:560,height:520},hasTouch:phone,isMobile:phone});
  page.setDefaultTimeout(4500);
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack)});
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(({phone,qr})=>{
    if(phone)window.Android={};
    const settings={source:localStorage.getItem('mock-source')||(phone?'media':'ym'),mode:'',motion:true,backdrop:'cover'};
    window.calls=[];
    window.electronBridge={on(n,cb){if(n==='cmd')window.command=cb},send:(...a)=>calls.push(a),invoke:async(n,...a)=>{
      calls.push([n,...a]);
      if(n==='settings:set'){Object.assign(settings,a[0]);localStorage.setItem('mock-source',settings.source)}
      const data={'settings:get':settings,'settings:set':settings,'studio:connect':{},'studio:config':{},
        'studio:qr':qr,'studio:account':a[0]==='invite'?window.scanCode:a[0]==='save','ym:status':{authed:false},'ym:login':false,
        'studio:relay':{status:200,body:JSON.stringify(a[1]==='join'?{token:'b'.repeat(64),expiresIn:180000,proof:'0542'}:{phase:'paired'})},
        'sc:status':{authed:false},'sc:login':true,'sc:profile':{authed:true,name:'Тестовый слушатель'},
        'apple:state':{proc:'ready',visible:true,authed:false},'apple:show':true,
        'deezer:state':{proc:'ready',authed:true},'deezer:hide':true}[n];
      return {ok:true,data};
    }};
    window.fetch=async url=>{
      const op=String(url).split('/').pop();
      const data=op==='create'?{code:'12345678',token:'a'.repeat(64),expiresIn:180000}:op==='status'?
        {phase:window.proof?'confirm':'waiting',proof:window.proof,expiresIn:165000}:{};
      return new Response(JSON.stringify(data),{status:200});
    };
  },{phone,qr});
  await page.goto(pathToFileURL(path.resolve('src/index.html')).href);
  if(phone)await page.addStyleTag({content:'html {zoom:'+360/460+'}'});
  const btn=text=>page.locator('#welcome').getByRole('button',{name:text,exact:true}).click();
  const shot=async label=>{
    await page.waitForTimeout(470);
    const feedback=await page.locator('#welcome').evaluate(p=>{
      const r=p.getBoundingClientRect();
      return [...p.querySelectorAll('button,h2,p,canvas')].filter(n=>{
        const b=n.getBoundingClientRect();
        return b.top<r.top-1||b.left<r.left-1||b.right>r.right+1||b.bottom>r.bottom+1;
      }).map(n=>n.textContent);
    });
    assert.deepEqual(feedback,[]);
    await page.locator('#island').screenshot({path:out+'/'+(phone?'android-':'win-')+label+'.png'});
  };
  await page.waitForSelector('#welcome[data-step="hello"]');
  await page.waitForTimeout(750);
  await shot('hello');
  await btn('Начать');await btn('Аврора');await shot('style');
  await btn('Далее');await shot('services');
  assert.equal(await page.locator('.welcome-grid button').count(),phone?5:8);
  await btn('Яндекс Музыка');await page.getByText('Вход отменён',{exact:true}).waitFor();await btn('Назад');
  await btn('SoundCloud');await page.getByText('SoundCloud · Тестовый слушатель').waitFor();
  await shot('connected');await btn('Назад');
  if(!phone){
    await btn('Apple Music');await page.waitForFunction(()=>calls.some(c=>c[0]==='apple:show'));
    await btn('Назад');await btn('Deezer');await page.getByText('Аккаунт подключён',{exact:true}).waitFor();await btn('Назад');
  }
  await btn('Радио');await btn('Далее');await shot('pair');
  if(phone){
    await btn('Сканировать QR-код');
    assert(await page.evaluate(()=>calls.some(c=>c[0]==='mi:scan')));
    await page.evaluate(()=>{window.scanCode='12345678';window.command('join')});
    await page.getByText('0542',{exact:true}).waitFor();
    await btn('Готово');
  }else{
    await btn('Показать QR-код');await page.waitForSelector('#welcome canvas');await shot('qr');
    await page.evaluate(()=>window.proof='4321');
    await page.getByText('4321',{exact:true}).waitFor();await btn('Цифры совпадают · Подключить');
    await btn('Готово');
  }
  await page.waitForFunction(()=>!S.setup&&P.id==='radio'&&T.track?.id==='paradise');
  assert.equal(await page.evaluate(()=>MI.options.theme),'aurora');
  await page.reload();await page.waitForFunction(()=>window.MI&&T.track?.id==='paradise');
  assert.equal(await page.locator('#welcome').isVisible(),false);
  if(phone) {
    await page.evaluate(()=>Welcome.unlock());
    assert(await page.locator('#unlockFx.visible').isVisible());
    await page.waitForSelector('#unlockFx.visible',{state:'hidden'});
  }
  await page.evaluate(()=>{ setOpen(true); setSub('queue'); });
  assert.equal(await page.locator('#list .qitem').count(),10);
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {for(const phone of [false,true]) await run(browser,phone);assert.deepEqual(errors,[]);console.log('Welcome UI OK');}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
