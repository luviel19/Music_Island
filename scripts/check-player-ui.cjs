// Run from the repository root with Playwright available. Test data only. No account or network required.
'use strict';
const fs = require('fs'),
  { chromium } = require('playwright'),
  { pathToFileURL } = require('url'),
  path = require('path'),
  assert = require('node:assert/strict');
const output = path.resolve('dist', 'visual-checks');
fs.mkdirSync(output, { recursive: true });
let failures = [];
const tracks = Function(
  fs.readFileSync('promo/fake-sp.js', 'utf8').split('Providers.register')[0] + ';return TR;',
)();
const native = ['bridge', 'blobaudio', 'local']
  .map((n) => fs.readFileSync('android/app/src/main/res/raw/' + n + '.js', 'utf8'))
  .join('\n');
const run = async (browser, width, height, phone, quick) => {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    deviceScaleFactor: 1,
  });
  const id = phone ? 'phone' + width : 'pc';
  page.on('pageerror', (e) => failures.push([id, e.message]));
  await page.route(/^https?:/, (r) => r.abort());
  await page.addInitScript({
    content:
      '{const tracks=' +
      JSON.stringify(tracks) +
      ';const phone=' +
      phone +
      ';(' +
      function (tracks, phone) {
        localStorage.setItem('music-island:welcome-v1','1');
        const settings = {
          source: 'ym',
          mode: 'wave',
          alwaysOnTop: true,
          hoverExpand: true,
          backdrop: 'cover',
          motion: true,
          pulse: true,
        };
        window.sent = [];
        const call = (n, a) => {
          if(n==='studio:relay'&&window.fakeReply){
            const result=window.fakeReply(a[1],JSON.parse(a[3]||'{}'));
            return {ok:true,data:{status:200,body:JSON.stringify(result)}};
          }
          if (n === 'settings:set') Object.assign(settings, a[0]);
          const data = {
            'settings:get': settings,
            'settings:set': settings,
            'ym:status': { authed: true },
            'ym:wave': { tracks: tracks.map((x) => ({ ...x, available: true })), batchId: 'test' },
            'ym:favIds': [],
            'studio:connect': { ips: [{ name: 'Wi-Fi', ip: '192.168.1.1' }] },
            'studio:config': { keys: a[0]?.hotkeys || {} },
            'studio:account': a[0] === 'read' ? window.testAccount : null,
            'studio:discordAvailable': true,
            'studio:discordStatus': 'direct',
            'studio:presence': a[0] ? (phone ? 'direct' : 'pc') : 'idle',
            'lastfm:status': { user: null },
            'lyrics:get': { synced: true, lines: [] },
          }[n];
          return { ok: true, data };
        };
        window.mockTracks = tracks;
        if (phone) {
          window.__z0 = Math.min(screen.width, screen.height) / 460;
          window.Android = {
            postMessage: (s) => {
              const m = JSON.parse(s);
              sent.push([m.n, ...m.a]);
              if (m.t === 'i') setTimeout(() => __nr(m.id, JSON.stringify(call(m.n, m.a))), 0);
              else if (m.n === 'mi:full' && m.a[0]) __safeArea(31 / __z0, 17 / __z0);
            },
          };
        } else
          window.electronBridge = {
            invoke: async (n, ...a) => { sent.push([n,...a]);return call(n, a); },
            on: (name, cb) => {if(name==='studio:button') window.pressButton=cb},
            send: (...a) => sent.push(a),
          };
      } +
      ' )(tracks,phone);' +
      (phone ? native : '') +
      '\n}',
  });
  await page.goto(pathToFileURL(path.resolve('src/index.html')).href);
  await page.waitForTimeout(540);
  const ev = (script) => page.evaluate(script);
  await ev(
    `S.over=true;T.authNeeded=false;host.setTrack({...mockTracks[0],title:innerWidth===320?'Длинное название песни, которое не укладывается в одну строку':'Город засыпает',artists:'Север',album:'Города',genre:'Электроника',year:2025,app:'Музыка'});host.setPlaying(true);host.setProgress(71000,213000);P.positionMs=()=>71000;T.liked=true;renderLike();island.classList.remove('entering'); window.lines=Array.from({length:42},(_,i)=>({t:i*5000,s:['Город засыпает, за окном мерцают фонари','Снова слышу музыку из старого окна','Мы идём по берегу реки','И за мостом зажглись огни','Ветер с моря дует в наши паруса'][i%5]}));Lyrics.page=()=>({synced:true,lines,words:lines[14].s,sing:{words:lines[14].s.split(' ').map((text,i)=>({text,t:70000+i*400}))}})`,
  );
  const shot = async (name, code) => {
    if (code) await ev(code);
    await page.waitForTimeout(quick ? 360 : 610);
    const info = await ev(`(()=>{
const r=el=>el.getBoundingClientRect(),b=r(island),layer=island.querySelector('.l-'+island.dataset.state);
const active=Array.from(layer.querySelectorAll('button,input,select,.studio-bar,.stage-head b')).filter(x=>r(x).width&&r(x).height);
let bad=active.filter(x=>{let a=r(x);if(x.closest('.eq-presets'))return false; return (a.x<b.x-2||a.right>b.right+2||(!x.closest('.pane,.list,.sing-scroll,.lyr-body,.slist')&& (a.y<b.y-2||a.bottom>b.bottom+2)))&&!x.closest('.tools .hidden')}).map(x=>x.id||x.className||x.textContent.slice(0,18))
const p=layer.querySelector('.pane');if(p&&p.scrollWidth>p.clientWidth+1)bad.push('pane width '+p.scrollWidth+'/'+p.clientWidth);
const h=layer.querySelector('.stage-head b,.studio-bar b'),d=h?r(h):null
return {state:island.dataset.state,bad,center:d?Math.round(d.x+d.width/2-b.x-b.width/2):0,b:[b.x,b.y,b.width,b.height].map(Math.round)}})()`);
    if (info.bad.length || Math.abs(info.center) > 1) failures.push([id, name, info]);
    if (name === 'sing') assert.ok(await ev("document.querySelector('.sing-scroll .current-word')!==null"));
    if (name === 'sing' && width / height >= 1.6)
      assert.ok(await ev("document.querySelector('.sing-box').getBoundingClientRect().height>innerHeight*.45"));
    if (name === 'eq')
      assert.ok(
        await ev(
          "(()=>{const list=document.querySelector('.eq-presets');list.scrollLeft=list.scrollWidth;return list.lastElementChild.getBoundingClientRect().right<=list.getBoundingClientRect().right+1})()",
        ),
      );
    if (name === 'stage' || name === 'sing') assert.equal(info.state, 'stage');
    if (name === 'stack') assert.equal(info.state, 'studio');
    if ((info.state === 'stage' || name === 'stack') && phone) assert.deepEqual(info.b, [0, 0, width, height]);
    await page.screenshot({ path: path.join(output, id + '-' + name + '.png') });
  };
  await shot('stage', 'MI.immersive()');
  await shot('sing', 'document.querySelector(".stage-options button").click()');
  if (!phone) {
    const box = await page.locator('.stage-head b').boundingBox();
    async function drag(x, y) {
      await ev('sent.length=0');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 18, y + 13, { steps: 5 });
      await page.mouse.up();
      return ev('sent.map(x=>x[0]).filter(n=>n.includes("drag"))');
    }
    let msgs = await drag(box.x + 22, box.y + 6);
    assert.ok(msgs.includes('win:drag-start') && msgs.includes('win:drag-end'));
    for (let s of [
      '.stage-seek input',
      '.stage-options input',
      '.sing-scroll',
      '.stage-controls button',
      '.sing-size',
    ]) {
      const b = await page.locator(s).first().boundingBox();
      if (b) assert.equal((await drag(b.x + b.width * 0.5, b.y + b.height * 0.5)).length, 0, s);
    }
    await ev('S.settings.lockPosition=true');
    assert.equal((await drag(box.x + 22, box.y + 6)).length, 0);
    await ev('S.settings.lockPosition=false');
    console.log('PC DRAG PASS');
  }
  await shot('stack', 'document.querySelector(".stage-head button:last-child").click()');
  await ev('MI.back()');
  await shot('size', 'document.querySelector(".sing-size").click()');
  await shot('stackqueue', 'document.querySelector(".stage-controls button:last-child").click()');
  await ev('MI.back();MI.back();');
  if (phone) assert.deepEqual(await ev("sent.filter(m=>m[0]==='mi:full').map(m=>m[1])"), [true, false]);
  console.log('Full player and karaoke checked', id);
  await shot('discord', "MI.command('studio','discord')");
  const discord = page.locator('.discord-card .opt');
  assert.ok(await discord.evaluate(b=>{
    const box=b.getBoundingClientRect(),pane=b.closest('.pane').getBoundingClientRect();
    return box.top>=pane.top-1 && box.bottom<=pane.bottom+1;
  }), 'Discord toggle should be visible after opening the shortcut');
  assert.equal(await discord.getAttribute('aria-pressed'),'false');
  assert.equal(await ev("sent.some(([name])=>name==='studio:presence')"),false);
  await discord.evaluate(b=>b.click());
  await page.waitForFunction(()=>document.querySelector('.discord-state').dataset.state === (window.Android?'direct':'pc'),null,{timeout:3500});
  assert.equal(await ev("sent.filter(([name])=>name==='studio:presence').at(-1)[1].artists"),'Север');
  if (phone) {
    await ev("host.setTrack({...T.track,cover:'https://avatars.yandex.net/get-music-content/123/artist/400x400'})");
    await page.waitForFunction(()=>sent.filter(([n])=>n==='studio:presence').at(-1)?.[1]?.displayAssets?.small_image);
    const assets=await ev("sent.filter(([n])=>n==='studio:presence').at(-1)[1].displayAssets");
    assert.deepEqual(assets,{large_image:'https://avatars.yandex.net/get-music-content/123/artist/400x400',
      small_image:'https://luviel19.github.io/Music_Island/discord/ym.png',small_text:'Яндекс Музыка'});
  }
  await shot('discord-on');
  await ev('host.setPlaying(false)');
  await page.waitForFunction(()=>sent.filter(([name])=>name==='studio:presence').at(-1)?.[1]?.paused===true);
  assert.equal(await ev("sent.filter(([name])=>name==='studio:presence').at(-1)[1].currentMs"),71000);
  await ev('host.setPlaying(true)');
  await page.waitForFunction(()=>sent.filter(([name])=>name==='studio:presence').at(-1)?.[1]?.paused===false);
  await discord.evaluate(b=>b.click());
  await page.waitForFunction(()=>localStorage.getItem('island:discord')==='off');
  if (phone) {
    await shot('discord-connect',"document.querySelector('.discord-pair').click()");
    assert.equal(await ev("localStorage.getItem('island:discordRoute')"),'connect');
    assert.equal(await discord.getAttribute('aria-pressed'),'false');
  }
  await ev('host.setPlaying(true)');
  if (quick) {
    await page.close();
    return;
  }
  for (let t of ['look', 'player', 'stats', 'history', 'link']) {
    await shot(t, 'MI.open("' + t + '")');
    const m = await ev(
      'Math.ceil(document.querySelector(".pane").scrollHeight/document.querySelector(".pane").clientHeight)',
    );
    for (let i = 1; i < m; i++)
      await shot(t + i, '{const p=document.querySelector(".pane");p.scrollTop=p.clientHeight*' + i + '}');
  }
  if (!phone) {
    await ev("MI.open('player')");
    await page.locator('.key-picker').click();
    await shot('shortcuts');
    const visible=await ev(`(()=>{
      const r=document.querySelector('.key-choices').getBoundingClientRect();
      const p=document.querySelector('.pane').getBoundingClientRect();
      return r.height>0 && r.top>=p.top-1 && r.bottom<=p.bottom+1 &&
        r.left>=p.left && r.right<=p.right;
    })()`);
    assert.ok(visible,'All action choices must fit inside the settings pane');
    const key=page.locator('.hotkeys input');
    for (const [command,code,binding] of [['look','a','A'],['next','Shift+a','Shift+A'],['prev',null,'Joy0:7']]){
      await page.locator('.key-option[value="'+command+'"]').click();
      await key.click();
      if(code)await page.keyboard.press(code);
      else await ev("pressButton('Joy0:7')");
      await page.locator('.hotkeys button').filter({hasText:'Задать'}).click();
      await page.waitForFunction(([cmd,value])=>JSON.parse(localStorage.getItem('island:desktop')).hotkeys[cmd]===value,[command,binding],{timeout:2500});
      await page.locator('.key-picker').click();
    }
    await shot('assigned');
  }
  await shot('compact', 'setOpen(false)');
  for (const s of [
    'expanded',
    'queue',
    'details',
    'eq',
    'tune',
    'search',
    'lastfm',
    'karaoke',
    'update',
    'auth',
  ]) {
    await shot(
      s,
      'S.open=true;' +
        ({
          details: 'renderDetails();',
          update: 'showUpdate({version:"0.3.5",current:"0.3.4"});',
          auth: 'T.authNeeded=true;renderAuth();',
        }[s] || '') +
        'setSub("' +
        s +
        '")',
    );
  }
  await page.addInitScript(({phone})=>{
    localStorage.setItem('music-island:welcome-v1','1');
    const hour=3600000;
    window.testAccount='b'.repeat(64);
    localStorage.setItem('island:plays:1',JSON.stringify([{title:'Город засыпает',artists:'Север',start:Date.now(),ms:2*hour,hours:{12:2*hour}}]));
    const devices=[
      {id:'pc1',kind:'pc',name:'Рабочий компьютер'},
      {id:'ph1',kind:'phone',name:'Телефон'},
      {id:'pc2',kind:'pc',name:'Домашний ПК'},
      {id:'ph2',kind:'phone',name:'Телефон 2'}
    ].map((d,i)=>({...d,online:i!==3}));
    const self=phone?'ph1':'pc1',other=phone?'pc1':'ph1';
    window.fakeReply=(op,body)=>{
      if(op==='stats')return {version:'v',reports:[{id:other,days:[['*',5*hour,20,2,5*hour,...Array(23).fill(0)]]}]};
      if(op==='invite')return {token:'c'.repeat(64),code:'12345678',expiresIn:180000};
      if(op==='status')return {phase:'waiting'};
      if(op!=='poll')return {};
      const target=body.target||other;
      return {devices,self,target,version:'v',stamp:target,online:true,watching:false,
        state:{track:{source:'ym',id:'1',title:devices.find(d=>d.id===target).name,artists:'Тест',durationMs:120000}}};
    };
    window.fetch=async (url,options)=>Response.json(window.fakeReply(url.split('/').pop(),JSON.parse(options.body)));
  },{phone});
  await page.reload();
  await page.waitForTimeout(500);
  await ev("MI.open('link')");
  await page.waitForFunction(()=>document.querySelectorAll('.device-switch button').length===4);
  await shot('group');
  await page.locator('.device-switch button').filter({hasText:'Домашний ПК'}).click();
  await page.waitForFunction(()=>document.querySelector('.deck-track b')?.textContent==='Домашний ПК');
  await page.locator('.add-device').click();
  await page.waitForFunction(()=>document.querySelector('.pair-code')?.textContent==='1234 5678');
  await shot('group-invite');
  await page.locator('.cancel-pair').click();
  await ev("MI.open('stats')");
  await page.locator('button').filter({hasText:'За всё время'}).click();
  await page.waitForFunction(()=>document.querySelector('.big-stat b')?.textContent.startsWith('7 ч'));
  await shot('group-stats');
  await page.close();
};
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const t of [
      [360, 800, true],
      [560, 518, false],
      [320, 568, true, true],
      [412, 915, true, true],
      [800, 360, true, true],
    ])
      await run(browser, ...t);
    assert.deepEqual(failures, []);
    console.log('Layout checks passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
