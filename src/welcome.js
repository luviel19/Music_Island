// One local walkthrough per installation. Service credentials stay in their own providers.
window.Welcome = (() => {
  const panel = document.getElementById('welcome');
  const phone = !!window.Android;
  const doneKey = 'music-island:welcome-v1', unlockKey = 'music-island:unlock-fx';
  const firstRun = () => !localStorage.getItem(doneKey);
  const unlockEnabled = () => localStorage.getItem(unlockKey) !== 'off';
  const setUnlock = value => localStorage.setItem(unlockKey, value ? 'on' : 'off');
  let section = '', version = 0, selected, web, initial, timer, linkStamp, ownsInvite, authenticated;
  const pairing = () => section === 'pair';
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const get = selector => panel.querySelector(selector);
  const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
  const names = {ym:'Яндекс Музыка',sc:'SoundCloud',sp:'Spotify',apple:'Apple Music',deezer:'Deezer',
    yt:'YouTube',media:'Системный',radio:'Радио'};
  const themes = {cover:'Обложка',glass:'Стекло',neon:'Неон',amoled:'AMOLED',aurora:'Аврора',vinyl:'Винил',particles:'Искры'};
  const title = (heading, text) => '<h2>'+heading+'</h2><p>'+text+'</p>';
  const check = '<svg class="welcome-check" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="27"/><path d="M16 28l8 8 16-17" pathLength="1"/></svg>';
  function bars() {
    return '<span class="welcome-bars">'+[8,14,22,10,26,17,30,19,10,23,14,7].map((h,i) =>
      '<i style="height:'+h+'px;animation-delay:-'+(i*137)+'ms"></i>').join('')+'</span>';
  }
  const face = '<svg class="welcome-face" viewBox="0 0 40 40" aria-hidden="true"><path d="M5 14V9q0-4 4-4h5m12 0h5q4 0 4 4v5m0 12v5q0 4-4 4h-5m-12 0H9q-4 0-4-4v-5M13 14v4m14-4v4m-7-4v8h-2m-5 4q7 6 14 0"/><path class="scan" d="M6 20h28"/></svg>';
  function unlock() {
    if (!phone || !motion || !unlockEnabled() || S.open || S.setup || window.miSaver || S.dragging) return;
    const fx = document.getElementById('unlockFx');
    fx.innerHTML = face + check;
    fx.classList.add('visible');
    clearTimeout(timer);
    timer = setTimeout(() => { fx.classList.remove('visible'); fx.replaceChildren(); }, 1640);
  }
  function button(text, fn, cls='') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = text;
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try { await fn(); }
      catch (e) { if (panel.contains(b)) error(e); }
      finally { b.disabled = false; }
    };
    return b;
  }
  function error(e) {
    const msg = get('.welcome-error');
    if (msg) msg.textContent = e.message || String(e);
  }
  function page(key, step, html, back, skip) {
    section = key;
    ++version;
    panel.dataset.step = key;
    panel.innerHTML = '<header><div></div><div class="welcome-steps" aria-label="Шаг '+step+' из 4">'+
      [1,2,3,4].map(n => '<i class="'+(n===step?'active':n<step?'past':'')+'"></i>').join('')+
      '</div><div></div></header><main>'+ html +'</main><div class="welcome-error" role="alert"></div><footer></footer>';
    if (back) get('header div').append(button('Назад',back));
    if (skip) get('header div:last-child').append(button('Позже',skip));
    get('main').setAttribute('aria-live','polite');
    return version;
  }
  function next(label, fn) { get('footer').append(button(label,fn,'welcome-next')); }
  function open(first = false) {
    if (S.setup || !P) return;
    initial = first; selected = P; ownsInvite = false; authenticated = null;
    S.setup = true; S.open = true; S.sub = 'welcome';
    if (S.menuOpen) closeMenu();
    panel.hidden = false;
    panel.classList.toggle('debut',first && motion);
    for (const layer of island.querySelectorAll('.layer:not(#welcome)')) layer.inert = true;
    applyState();
    if (!phone) bridge.send('win:focusable',true);
    welcome();
  }
  function welcome() {
    page('hello',1,'<div class="welcome-art"><div>'+bars()+'</div></div>'+
      title('Music Island','Выберите стиль острова и включите музыку.<br>Телефон можно подключить как пульт.'),null,finish);
    next('Начать',appearance);
  }
  function appearance() {
    page('style',2,title('Ваш остров','Выберите тему для плеера.')+
      '<div class="welcome-sample"><div class="sample-artwork"></div><span><b>Music Island</b><small>Предпросмотр</small></span>'+bars()+'</div>'+
      '<div class="welcome-themes"></div>',welcome,services);
    const group = get('.welcome-themes');
    function preview() {
      get('.welcome-sample').dataset.theme = MI.options.theme;
      for (const b of group.children) b.setAttribute('aria-pressed',String(b.dataset.theme===MI.options.theme));
    }
    for (const [id,label] of Object.entries(themes)) {
      const b = button(label,()=>{MI.setPrefs({theme:id});preview()});
      b.dataset.theme=id; group.append(b);
    }
    preview();
    if (phone) {
      const toggle = button('',()=>{setUnlock(!unlockEnabled());sync()},'welcome-unlock');
      function sync() {
        toggle.innerHTML = face+'<span>Эффект Face ID при любой разблокировке</span><strong>'+(unlockEnabled()?'Вкл':'Выкл')+'</strong>';
        toggle.setAttribute('aria-pressed',String(unlockEnabled()));
      }
      get('main').append(toggle); sync();
    }
    next('Далее',services);
  }
  function services() {
    releaseWeb();
    page('services',3,title('Где слушаем?',phone?'Для Spotify и других приложений выберите «Системный».':'Выберите сервис для первого запуска.')+
      '<div class="welcome-grid"></div>',appearance,pair);
    for (const id of Object.keys(names)) {
      const p=Providers.get(id);
      if (!p || (phone && (p.webPlayer || id==='sp'))) continue;
      const b=button('',()=>choose(p));
      b.dataset.source=id;
      b.innerHTML=icon(p.icon)+'<span>'+names[id]+'</span>';
      if (id===selected.id) b.setAttribute('aria-pressed','true');
      get('.welcome-grid').append(b);
    }
  }
  function releaseWeb() {
    if (!web) return;
    const id=web; web=null;
    if (!initial && P.id===id) { host.raw(id+':hide').catch(()=>{}); return; }
    host.raw(id+':stop').catch(()=>{});
    host.raw('media:stop').catch(()=>{});
  }
  async function choose(provider) {
    const id=provider.id, label=names[id];
    if (['yt','media','radio'].includes(id)) {
      selected=provider;
      return success('Источник выбран',id==='media' ? 'Запустите музыку в своём плеере.' : label+' · вход не требуется');
    }
    const isWeb=provider.webPlayer || id==='sp';
    const run=page('auth',3,'<div class="welcome-logo">'+icon(provider.icon)+'</div>'+
      title(label,isWeb?'Войдите на сайте сервиса в панели плеера.':'Завершите вход в окне сервиса.')+
      '<div class="welcome-wait">Проверяем подключение…</div>',services);
    const active=()=>run===version;
    const note=text=>{if(active())get('.welcome-wait').textContent=text};
    const request=(method)=>host.raw(id+':'+method);
    try {
      let profile;
      if (isWeb) {
        if (!initial && P.id!==id && (P.webPlayer || P.id==='sp' || P.id==='media')) { P.stop(); initial=true; }
        web=id;
        await request('start');
        let opened=false, shown=false;
        for(let i=0;active() && i<600;i++){
          const st=await request('state');
          if(!active())return;
          if(st.error||st.proc==='off')throw Error('Проверьте установку Microsoft Edge WebView2');
          if(st.authed){profile=st; await request('hide');break}
          if(!opened&&st.proc==='ready'){
            if(!await request('show'))throw Error('Не удалось открыть веб-плеер');
            opened=true;note('Ожидаем подтверждения входа…');
            if (provider.webPlayer) next('Продолжить с веб-плеером',async()=>{
              await request('hide');if(active()){selected=provider;pair()}
            });
          }else if(opened&&st.visible)shown=true;
          else if(shown&&!st.visible)throw Error('Окно закрыто. Повторите вход или выберите другой сервис.');
          if (st.notice) note(st.notice);
          if(!opened&&i>25)throw Error('Плеер долго не отвечает');
          await pause(900);
        }
      } else {
        const status=await request('status');
        if(!active())return;
        if(!status?.authed) {
          note('Ожидаем подтверждения входа…');
          if(!await request('login'))throw Error('Вход отменён');
        }
        if(!active())return;
        profile=id==='sc'?await request('profile'):status?.authed?status:await request('status');
      }
      if(!active())return;
      if(!profile?.authed)throw Error('Вход пока не подтверждён');
      selected=authenticated=provider;
      success('Аккаунт подключён',label+(profile.name?' · '+String(profile.name).slice(0,55):''));
    } catch(e) {
      if(!active())return;
      note(e.message==='auth'?'Сервис просит войти ещё раз':e.message);
      get('footer').prepend(button('Другой сервис',services));
    }
  }
  function success(message, detail) {
    page('success',3,check+title(message,''),services);
    get('main p').textContent=detail;
    next('Далее',pair);
  }
  async function pair() {
    const run=page('pair',4,'<p>Проверяем устройства…</p>',null,finish);
    await LinkUI.setupPair.ready;
    if (run!==version) return;
    linkStamp=null;
    refreshPair();
  }
  function refreshPair() {
    if (!pairing()) return;
    const connection=LinkUI.setupPair, ui=connection.ui;
    const stamp=JSON.stringify([ui.phase,ui.code,ui.proof,ui.error,!!ui.qr?.cells,ui.mode]);
    if (stamp===linkStamp) return;
    linkStamp=stamp;
    const main=get('main');
    get('footer').replaceChildren();get('.welcome-error').textContent='';
    if(ui.phase==='paired'||ui.saved){
      main.innerHTML=check+title('Устройства связаны','Пульт доступен в разделе «Устройства».');
      next('Готово',finish);
    }else if(ui.phase==='confirm'){
      main.innerHTML=title('Сверьте цифры','Подключайте только своё устройство.')+'<b class="welcome-code"></b><p></p>';
      get('.welcome-code').textContent=ui.proof;
      if(ui.host)next('Цифры совпадают · Подключить',connection.approve);
      else get('main p:last-child').textContent='Подтвердите совпадение на компьютере.';
    }else if(ui.phase==='waiting'){
      main.innerHTML=title('Связать с телефоном','На телефоне откройте «Устройства» → «Сканировать QR-код».')+'<div class="welcome-qr"></div>';
      const block=get('.welcome-qr');
      if(ui.qr?.cells)block.append(connection.square(ui.qr.cells));
      if(ui.code) {
        const info=document.createElement('div');info.textContent='Или введите код';
        const code=document.createElement('b');code.textContent=ui.code.slice(0,4)+' '+ui.code.slice(4);
        info.append(code);block.append(info);
      }
      next('Пропустить',finish);
    }else if(ui.phase==='loading'){
      main.innerHTML='<div class="welcome-wait">Подключаемся к Music Island Connect…</div>';
    }else{
      main.innerHTML='<div class="welcome-devices"><i></i><i></i><i></i></div>'+
        title(phone?'Подключить компьютер?':'Подключить телефон?',phone?'Откройте QR-код в разделе «Устройства» на ПК.':'Управляйте музыкой с телефона и смотрите общую статистику через Connect.');
      if(ui.error)error(ui.error);
      next(phone?'Сканировать QR-код':'Показать QR-код',async()=>{
        ownsInvite=true;
        if(phone)bridge.send('mi:scan');else await connection.invite();
      });
      get('footer').append(button('Готово без подключения',finish));
    }
  }
  async function finish() {
    if (!S.setup) return;
    const conn=window.LinkUI?.setupPair;
    if(ownsInvite && conn) await conn.cancel();
    section=''; ++version;
    S.setup=false; S.open=false; S.sub='expanded';
    panel.classList.remove('debut');panel.hidden=true;panel.replaceChildren();
    for(const layer of island.querySelectorAll('.layer:not(#welcome)'))layer.inert=false;
    localStorage.setItem(doneKey,'1');
    if (!phone) bridge.send('win:focusable',false);
    const change=selected!==P;
    if (web && selected.id!==web)releaseWeb();
    const keep=web===selected.id;
    web=null;
    if(change)switchTo(selected.id);
    const resume = change || initial || (T.authNeeded && authenticated===P);
    if (resume) T.authNeeded = false;
    applyState();
    if(resume) {
      if(keep && P.webPlayer) {
        try{await P.start(host,S.mode,false)}catch(e){host.flash(e.message)}
      }else await startActive();
    }
  }
  return {open,firstRun,unlock,unlockEnabled,setUnlock,pairing,refreshPair};
})();
