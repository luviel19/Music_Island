// Only the active line receives word spans. Manual scroll stays put until the listener returns.
function singPanel(node,seek) {
  const view=document.createElement('div'),home=document.createElement('button');
  view.className='sing-scroll';home.className='sing-home';home.textContent='К текущей строке';
  node.append(view,home);
  let rows=[],signature='',cursor=-1,word=-1,following=true,latest=null,previousText='';
  let size=Number(localStorage.getItem('island:lyric-size')??1);
  if(![0,1,2].includes(size))size=1;
  const resize=()=>node.style.setProperty('--lyrics-size',[21,26,32][size]+'px');
  resize();
  function center(smooth=true) {
    const row=view.children[Math.max(0,cursor)];
    if(!row)return;
    view.scrollTo({top:row.offsetTop-(view.clientHeight-row.offsetHeight)*.43,behavior:smooth&&motion?'smooth':'instant'});
  }
  let frame;
  function reflow(smooth=false){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(following&&node.isConnected&&rows.length&&view.clientHeight)center(smooth);
    });
  }
  function resume(){following=true;home.hidden=true;if(latest)update(...latest);reflow()}
  function hold(){if(latest?.[0]?.synced){following=false;home.hidden=false}}
  view.addEventListener('touchmove',hold,{passive:true});
  view.addEventListener('wheel',hold,{passive:true});
  view.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&e.buttons===1)hold()});
  home.onclick=resume;home.hidden=true;
  function update(data,pos,key){
    if(latest?.[2]!==key){following=true;home.hidden=true;signature=''}
    latest=[data,pos,key];
    const lines=data.lines||[],sig=[key,lines.length,lines[0]?.t,lines[0]?.s,lines.at(-1)?.t,data.synced,data.empty].join('|');
    if(!following)return;
    if(sig!==signature){
      signature=sig;rows=lines;cursor=-2;word=-1;previousText='';
      view.replaceChildren();
      if(!rows.length){
        const msg=document.createElement('p');msg.textContent=data.empty||'Для этого трека текст пока недоступен';view.append(msg);return;
      }
      const frag=document.createDocumentFragment();
      for(const row of rows){
        const b=document.createElement('button');b.textContent=row.s||'♪';
        if(data.synced&&Number.isFinite(row.t))b.onclick=()=>{seek(row.t);resume()};
        else b.disabled=true;
        frag.append(b);
      }
      view.append(frag);view.scrollTop=0;reflow();
    }
    if(!rows.length||!data.synced)return;
    let index=-1;
    for(let i=0;i<rows.length&&rows[i].t<=pos;i++)index=i;
    const active=view.children[index],list=data.sing?.words||[];
    const valid=active&&rows[index].s===data.words&&list.length;
    const text=valid?list[0].text+'|'+list.length:'';
    if(cursor!==index||previousText!==text){
      const old=view.children[cursor];
      if(old){old.classList.remove('current');old.textContent=rows[cursor].s||'♪'}
      const fresh=cursor===-2;cursor=index;word=-1;previousText=text;
      if(active){
        active.classList.add('current');
        if(valid)active.replaceChildren(...list.map(w=>{
          const span=document.createElement('span');span.textContent=w.text+' ';return span;
        }));
      }
      reflow(!fresh);
    }
    if(valid){
      let n=-1;while(n+1<list.length&&list[n+1].t<=pos)n++;
      if(n!==word){
        word=n;
        for(let i=0;i<active.children.length;i++){
          const next=i===n?'current-word':i<n?'sung':'';
          if(active.children[i].className!==next)active.children[i].className=next;
        }
      }
    }
  }
  return {update,resume,reflow,larger(){
    size=(size+1)%3;localStorage.setItem('island:lyric-size',size);resize();reflow();
  }};
}
